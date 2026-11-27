-- =====================================================================
--  DIFFUSION — Migração 007: Segurança, índices, sessões com hash e convites
--  Fase 2 do plano de melhorias.
--
--  Pré-requisito: banco com o schema em português + migração 006 aplicada.
--  Segura e idempotente: NÃO apaga professores, alunos, estados_atividades
--  nem historico_atividades.
--
--  ⚠️ AVISO IMPORTANTE — SESSÕES E FILA OFFLINE (OUTBOX):
--   Esta migração substitui a coluna `sessoes.token` (texto puro) por
--   `sessoes.token_hash` (SHA-256). Como os tokens anteriores não podem ser
--   convertidos retroativamente sem que o navegador os reenvie, TODAS as
--   sessões ativas são encerradas e todos precisarão entrar novamente.
--   - Quem tinha alterações pendentes na fila offline (`outbox`) no navegador
--     NÃO perde nenhum dado: ao receber `SESSAO_INVALIDA`, o `script.js`
--     PAUSA a fila (sem descartá-la), avisa o usuário e retoma o envio
--     automaticamente assim que a mesma pessoa fizer login de novo.
--
--  🔑 COMO GERAR UM CONVITE PARA NOVO PROFESSOR (rodar no SQL Editor):
--   O cadastro de professor agora exige convite de uso único. Para gerar um
--   código no Supabase > SQL Editor > New query > Run:
--
--     select public.admin_gerar_convite() as codigo_convite;
--
--   Entregue o código retornado (`XXXX-XXXX-XXXX-XXXX`) ao professor; no
--   banco fica salvo apenas o hash SHA-256.
-- =====================================================================

BEGIN;

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- 1. TABELA DE CONVITES DE PROFESSOR (acesso apenas via RPC / admin)
-- ---------------------------------------------------------------------
create table if not exists public.convites (
  codigo_hash text primary key,
  criado_em   timestamptz not null default now(),
  usado_em    timestamptz,
  usado_por   uuid references public.professores(id) on delete set null
);

alter table public.convites enable row level security;
revoke all on public.convites from anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. TOKEN DE SESSÃO COM HASH SHA-256 (invalida sessões antigas em texto puro)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'sessoes' and column_name = 'token'
  ) then
    truncate table public.sessoes;
    alter table public.sessoes drop column token;
    alter table public.sessoes add column token_hash text primary key;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. ÍNDICES DE DESEMPENHO E EXPIRAÇÃO
-- ---------------------------------------------------------------------
create index if not exists sessoes_professor_idx
  on public.sessoes(professor_id);

create index if not exists sessoes_aluno_idx
  on public.sessoes(aluno_id);

create index if not exists sessoes_expira_em_idx
  on public.sessoes(expira_em);

create index if not exists historico_atividades_busca_idx
  on public.historico_atividades(aluno_id, codigo_licao, atividade_id);

-- ---------------------------------------------------------------------
-- 4. FUNÇÕES INTERNAS AUXILIARES (hash, IP, rate-limit, códigos e limpeza)
-- ---------------------------------------------------------------------
create or replace function public._hash_token(p_token text)
returns text
language sql
immutable
set search_path = public, extensions
as $$
  select encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
$$;

create or replace function public._ip_cliente()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_raw text;
  v_hdr jsonb;
  v_ip  text;
begin
  v_raw := nullif(current_setting('request.headers', true), '');
  if v_raw is not null then
    begin
      v_hdr := v_raw::jsonb;
      v_ip := coalesce(
        nullif(trim(split_part(coalesce(v_hdr->>'x-forwarded-for', ''), ',', 1)), ''),
        nullif(trim(coalesce(v_hdr->>'cf-connecting-ip', '')), ''),
        nullif(trim(coalesce(v_hdr->>'x-real-ip', '')), '')
      );
    exception when others then
      v_ip := null;
    end;
  end if;
  return left(coalesce(v_ip, 'local'), 64);
end;
$$;

create or replace function public._registrar_falha_janela(
  p_chave text, p_limite int, p_janela interval, p_bloqueio interval
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.tentativas_login (chave, falhas, atualizado_em)
  values (p_chave, 1, now())
  on conflict (chave) do update
     set falhas = case when public.tentativas_login.atualizado_em < now() - p_janela
                       then 1 else public.tentativas_login.falhas + 1 end,
         atualizado_em = now();
  update public.tentativas_login
     set bloqueado_ate = now() + p_bloqueio, falhas = 0
   where chave = p_chave and falhas >= p_limite;
end;
$$;

create or replace function public._registrar_falha(p_chave text)
returns void
language sql
security definer
set search_path = public
as $$
  select public._registrar_falha_janela(p_chave, 5, interval '15 minutes', interval '15 minutes');
$$;

create or replace function public._limpeza_periodica()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.sessoes where expira_em < now();
  delete from public.tentativas_login
   where atualizado_em < now() - interval '1 day'
     and (bloqueado_ate is null or bloqueado_ate < now());
$$;

-- Se pg_cron estiver instalado no projeto, agenda limpeza diária às 03:00 UTC.
-- Caso contrário, _limpeza_periodica() continua sendo executada nos logins.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      if exists (select 1 from cron.job where jobname = 'diffusion-limpeza-diaria') then
        perform cron.unschedule('diffusion-limpeza-diaria');
      end if;
      perform cron.schedule(
        'diffusion-limpeza-diaria',
        '0 3 * * *',
        $job$select public._limpeza_periodica();$job$
      );
    exception when others then
      null;
    end;
  end if;
end;
$$;

-- Gera código não sequencial ALU-XXXXX (alfabeto sem caracteres ambíguos 0/O/1/I)
create or replace function public._gerar_codigo_aluno()
returns text
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  a      text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b      bytea;
  v_cod  text;
  i      int;
  v_tent int := 0;
begin
  loop
    v_tent := v_tent + 1;
    b      := extensions.gen_random_bytes(5);
    v_cod  := 'ALU-';
    for i in 0..4 loop
      v_cod := v_cod || substr(a, (get_byte(b, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.alunos where codigo = v_cod);
    if v_tent >= 30 then
      raise exception 'FALHA_GERAR_CODIGO_ALUNO';
    end if;
  end loop;
  return v_cod;
end;
$$;

-- Novos alunos passam a receber código não sequencial; códigos já existentes não mudam.
alter table public.alunos alter column codigo set default public._gerar_codigo_aluno();

create or replace function public._exigir_sessao(p_token text, p_papel text)
returns public.sessoes
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v public.sessoes;
begin
  if p_token is null or p_token = '' then
    raise exception 'SESSAO_INVALIDA';
  end if;
  select * into v from public.sessoes
   where token_hash = public._hash_token(p_token) and expira_em > now();
  if not found or (p_papel is not null and v.papel <> p_papel) then
    raise exception 'SESSAO_INVALIDA';
  end if;
  return v;
end;
$$;

-- Função administrativa (somente SQL Editor / service_role; sem GRANT para anon)
create or replace function public.admin_gerar_convite()
returns text
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_codigo text;
  v_hash   text;
  v_tent   int := 0;
begin
  loop
    v_tent   := v_tent + 1;
    v_codigo := public._gerar_chave_recuperacao();
    v_hash   := encode(extensions.digest(public._normalizar_chave(v_codigo), 'sha256'), 'hex');
    insert into public.convites (codigo_hash)
    values (v_hash)
    on conflict (codigo_hash) do nothing;
    exit when found;
    if v_tent >= 20 then
      raise exception 'FALHA_GERAR_CONVITE';
    end if;
  end loop;
  return v_codigo;
end;
$$;

revoke execute on function
  public._hash_token(text),
  public._ip_cliente(),
  public._registrar_falha_janela(text, int, interval, interval),
  public._registrar_falha(text),
  public._limpeza_periodica(),
  public._gerar_codigo_aluno(),
  public._exigir_sessao(text, text),
  public.admin_gerar_convite()
from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. FUNÇÕES RPC ATUALIZADAS (sessão com hash, IP rate-limit, convite, limites)
-- ---------------------------------------------------------------------

-- Login do professor (bloqueio por e-mail+IP e limite global anti-abuso por e-mail)
create or replace function public.professor_login(p_email text, p_senha text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_email        text := lower(trim(coalesce(p_email, '')));
  v_ip           text := public._ip_cliente();
  v_chave_ip     text := 'teacher:' || v_email || '|ip:' || v_ip;
  v_chave_global text := 'teacher_global:' || v_email;
  v_p            public.professores;
  v_token        text;
begin
  if public._esta_bloqueado(v_chave_ip) or public._esta_bloqueado(v_chave_global) then
    return jsonb_build_object('error', 'MUITAS_TENTATIVAS');
  end if;
  select * into v_p from public.professores where email = v_email;
  if not found
     or v_p.senha_hash is distinct from extensions.crypt(coalesce(p_senha, ''), v_p.senha_hash) then
    perform public._registrar_falha_janela(v_chave_ip, 5, interval '15 minutes', interval '15 minutes');
    perform public._registrar_falha_janela(v_chave_global, 20, interval '1 hour', interval '15 minutes');
    return jsonb_build_object('error', 'LOGIN_INVALIDO');
  end if;
  perform public._limpar_tentativas(v_chave_ip);
  perform public._limpeza_periodica();
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.sessoes (token_hash, papel, professor_id)
  values (public._hash_token(v_token), 'teacher', v_p.id);
  return jsonb_build_object('token', v_token);
end;
$$;

-- Login do aluno (bloqueio por código+IP e limite mais alto só por código contra bloqueio proposital)
create or replace function public.aluno_login(p_codigo text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_codigo       text := upper(trim(coalesce(p_codigo, '')));
  v_ip           text := public._ip_cliente();
  v_chave_ip     text := 'student:' || v_codigo || '|ip:' || v_ip;
  v_chave_global text := 'student_global:' || v_codigo;
  v_id           uuid;
  v_hash         text;
  v_token        text;
begin
  if public._esta_bloqueado(v_chave_ip) or public._esta_bloqueado(v_chave_global) then
    return jsonb_build_object('error', 'MUITAS_TENTATIVAS');
  end if;
  select id, pin_hash into v_id, v_hash from public.alunos where codigo = v_codigo;
  if not found then
    perform public._registrar_falha_janela(v_chave_ip, 5, interval '15 minutes', interval '15 minutes');
    perform public._registrar_falha_janela(v_chave_global, 20, interval '1 hour', interval '15 minutes');
    return jsonb_build_object('error', 'CODIGO_OU_PIN_INVALIDO');
  end if;
  if v_hash is null then
    return jsonb_build_object('error', 'PIN_NAO_DEFINIDO');
  end if;
  if v_hash is distinct from extensions.crypt(coalesce(p_pin, ''), v_hash) then
    perform public._registrar_falha_janela(v_chave_ip, 5, interval '15 minutes', interval '15 minutes');
    perform public._registrar_falha_janela(v_chave_global, 20, interval '1 hour', interval '15 minutes');
    return jsonb_build_object('error', 'CODIGO_OU_PIN_INVALIDO');
  end if;
  perform public._limpar_tentativas(v_chave_ip);
  perform public._limpeza_periodica();
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.sessoes (token_hash, papel, aluno_id)
  values (public._hash_token(v_token), 'student', v_id);
  return jsonb_build_object('token', v_token);
end;
$$;

-- Remove a assinatura antiga sem convite para impedir contorno
drop function if exists public.professor_cadastro(text, text, text);

-- Cadastro de professor com convite obrigatório, sem truncar nome > 100 e limitado por IP
create or replace function public.professor_cadastro(
  p_nome text, p_email text, p_senha text, p_convite text
)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_email       text := lower(trim(coalesce(p_email, '')));
  v_nome        text := regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g');
  v_ip          text := public._ip_cliente();
  v_chave_ip    text := 'signup_ip:' || v_ip;
  v_chave_email text := 'signup:' || v_email || '|ip:' || v_ip;
  v_conv_norm   text := public._normalizar_chave(p_convite);
  v_conv_hash   text;
  v_rec         text;
  v_id          uuid;
  v_token       text;
begin
  if public._esta_bloqueado(v_chave_ip) or public._esta_bloqueado(v_chave_email) then
    return jsonb_build_object('error', 'MUITAS_TENTATIVAS');
  end if;
  if char_length(v_nome) < 2 or char_length(v_nome) > 100 then
    return jsonb_build_object('error', 'NOME_INVALIDO');
  end if;
  if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('error', 'EMAIL_INVALIDO');
  end if;
  if p_senha is not null and char_length(p_senha) > 72 then
    return jsonb_build_object('error', 'SENHA_LONGA');
  end if;
  if not public._senha_valida(p_senha) then
    return jsonb_build_object('error', 'SENHA_FRACA');
  end if;
  if v_conv_norm = '' then
    perform public._registrar_falha(v_chave_ip);
    return jsonb_build_object('error', 'CONVITE_INVALIDO');
  end if;

  v_conv_hash := encode(extensions.digest(v_conv_norm, 'sha256'), 'hex');
  select codigo_hash into v_conv_hash
    from public.convites
   where codigo_hash = v_conv_hash and usado_em is null
     for update;
  if not found then
    perform public._registrar_falha(v_chave_ip);
    perform public._registrar_falha(v_chave_email);
    return jsonb_build_object('error', 'CONVITE_INVALIDO');
  end if;

  if exists (select 1 from public.professores where email = v_email) then
    perform public._registrar_falha(v_chave_ip);
    perform public._registrar_falha(v_chave_email);
    return jsonb_build_object('error', 'EMAIL_EM_USO');
  end if;

  v_rec := public._gerar_chave_recuperacao();
  insert into public.professores (email, nome, senha_hash, recuperacao_hash)
  values (v_email, v_nome,
          extensions.crypt(p_senha, extensions.gen_salt('bf', 10)),
          extensions.crypt(public._normalizar_chave(v_rec), extensions.gen_salt('bf', 10)))
  on conflict (email) do nothing
  returning id into v_id;
  if v_id is null then
    perform public._registrar_falha(v_chave_ip);
    perform public._registrar_falha(v_chave_email);
    return jsonb_build_object('error', 'EMAIL_EM_USO');
  end if;

  update public.convites
     set usado_em = now(), usado_por = v_id
   where codigo_hash = v_conv_hash;

  perform public._limpar_tentativas(v_chave_ip);
  perform public._limpar_tentativas(v_chave_email);
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.sessoes (token_hash, papel, professor_id)
  values (public._hash_token(v_token), 'teacher', v_id);
  return jsonb_build_object('token', v_token, 'recovery_key', v_rec);
end;
$$;

-- Recuperação de senha com chave de recuperação (rate-limit com IP + token_hash)
create or replace function public.professor_redefinir_senha(
  p_email text, p_chave_recuperacao text, p_nova_senha text
)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_email        text := lower(trim(coalesce(p_email, '')));
  v_ip           text := public._ip_cliente();
  v_chave_ip     text := 'recover:' || v_email || '|ip:' || v_ip;
  v_chave_global text := 'recover_global:' || v_email;
  v_p            public.professores;
  v_rec          text;
  v_token        text;
begin
  if public._esta_bloqueado(v_chave_ip) or public._esta_bloqueado(v_chave_global) then
    return jsonb_build_object('error', 'MUITAS_TENTATIVAS');
  end if;
  if p_nova_senha is not null and char_length(p_nova_senha) > 72 then
    return jsonb_build_object('error', 'SENHA_LONGA');
  end if;
  if not public._senha_valida(p_nova_senha) then
    return jsonb_build_object('error', 'SENHA_FRACA');
  end if;
  select * into v_p from public.professores where email = v_email;
  if not found or v_p.recuperacao_hash is null
     or v_p.recuperacao_hash is distinct from
        extensions.crypt(public._normalizar_chave(p_chave_recuperacao), v_p.recuperacao_hash) then
    perform public._registrar_falha_janela(v_chave_ip, 5, interval '15 minutes', interval '15 minutes');
    perform public._registrar_falha_janela(v_chave_global, 20, interval '1 hour', interval '15 minutes');
    return jsonb_build_object('error', 'RECUPERACAO_INVALIDA');
  end if;
  v_rec := public._gerar_chave_recuperacao();
  update public.professores
     set senha_hash       = extensions.crypt(p_nova_senha, extensions.gen_salt('bf', 10)),
         recuperacao_hash = extensions.crypt(public._normalizar_chave(v_rec), extensions.gen_salt('bf', 10))
   where id = v_p.id;
  delete from public.sessoes where professor_id = v_p.id;
  perform public._limpar_tentativas(v_chave_ip);
  perform public._limpar_tentativas(v_chave_global);
  perform public._limpar_tentativas('teacher_global:' || v_email);
  delete from public.tentativas_login where chave like 'teacher:' || v_email || '|ip:%';
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.sessoes (token_hash, papel, professor_id)
  values (public._hash_token(v_token), 'teacher', v_p.id);
  return jsonb_build_object('token', v_token, 'recovery_key', v_rec);
end;
$$;

-- Minha conta: usa chave separada 'account:' || email para não bloquear o login
create or replace function public.professor_alterar_senha(p_token text, p_atual text, p_nova text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v       public.sessoes;
  v_p     public.professores;
  v_chave text;
begin
  v := public._exigir_sessao(p_token, 'teacher');
  select * into v_p from public.professores where id = v.professor_id;
  v_chave := 'account:' || v_p.email;
  if public._esta_bloqueado(v_chave) then
    return jsonb_build_object('error', 'MUITAS_TENTATIVAS');
  end if;
  if v_p.senha_hash is distinct from extensions.crypt(coalesce(p_atual, ''), v_p.senha_hash) then
    perform public._registrar_falha(v_chave);
    return jsonb_build_object('error', 'SENHA_ATUAL_INCORRETA');
  end if;
  if p_nova is not null and char_length(p_nova) > 72 then
    return jsonb_build_object('error', 'SENHA_LONGA');
  end if;
  if not public._senha_valida(p_nova) then
    return jsonb_build_object('error', 'SENHA_FRACA');
  end if;
  update public.professores set senha_hash = extensions.crypt(p_nova, extensions.gen_salt('bf', 10))
   where id = v_p.id;
  delete from public.sessoes
   where professor_id = v_p.id and token_hash <> public._hash_token(p_token);
  perform public._limpar_tentativas(v_chave);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.professor_nova_chave_recuperacao(p_token text, p_senha text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v       public.sessoes;
  v_p     public.professores;
  v_chave text;
  v_rec   text;
begin
  v := public._exigir_sessao(p_token, 'teacher');
  select * into v_p from public.professores where id = v.professor_id;
  v_chave := 'account:' || v_p.email;
  if public._esta_bloqueado(v_chave) then
    return jsonb_build_object('error', 'MUITAS_TENTATIVAS');
  end if;
  if v_p.senha_hash is distinct from extensions.crypt(coalesce(p_senha, ''), v_p.senha_hash) then
    perform public._registrar_falha(v_chave);
    return jsonb_build_object('error', 'SENHA_ATUAL_INCORRETA');
  end if;
  v_rec := public._gerar_chave_recuperacao();
  update public.professores
     set recuperacao_hash = extensions.crypt(public._normalizar_chave(v_rec), extensions.gen_salt('bf', 10))
   where id = v_p.id;
  perform public._limpar_tentativas(v_chave);
  return jsonb_build_object('recovery_key', v_rec);
end;
$$;

-- Professor cadastra aluno com código ALU-XXXXX não sequencial e checagem de colisão
create or replace function public.criar_aluno(p_token text, p_nome text, p_email text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v       public.sessoes;
  v_nome  text := regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g');
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_cod   text;
  v_id    uuid;
  v_pin   text;
  v_tent  int := 0;
begin
  v := public._exigir_sessao(p_token, 'teacher');
  if char_length(v_nome) < 2 or char_length(v_nome) > 100 then
    raise exception 'NOME_INVALIDO';
  end if;
  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'EMAIL_INVALIDO';
  end if;
  v_pin := public._gerar_pin();
  loop
    v_tent := v_tent + 1;
    v_cod  := public._gerar_codigo_aluno();
    insert into public.alunos (codigo, nome, email, professor_id, pin_hash)
    values (v_cod, v_nome, v_email, v.professor_id, extensions.crypt(v_pin, extensions.gen_salt('bf', 8)))
    on conflict (codigo) do nothing
    returning id into v_id;
    exit when v_id is not null;
    if v_tent >= 20 then
      raise exception 'FALHA_GERAR_CODIGO_ALUNO';
    end if;
  end loop;
  return public._aluno_json(v_id) || jsonb_build_object('pin', v_pin);
end;
$$;

-- Professor gera novo PIN para aluno e limpa bloqueios de IP/global daquele código
create or replace function public.professor_redefinir_pin_aluno(p_token text, p_codigo text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v     public.sessoes;
  v_cod text := upper(trim(coalesce(p_codigo, '')));
  v_aid uuid;
  v_pin text;
begin
  v := public._exigir_sessao(p_token, 'teacher');
  select id into v_aid from public.alunos
   where codigo = v_cod and professor_id = v.professor_id;
  if not found then
    raise exception 'ALUNO_NAO_ENCONTRADO';
  end if;
  v_pin := public._gerar_pin();
  update public.alunos set pin_hash = extensions.crypt(v_pin, extensions.gen_salt('bf', 8))
   where id = v_aid;
  delete from public.sessoes where aluno_id = v_aid;
  perform public._limpar_tentativas('student:' || v_cod);
  perform public._limpar_tentativas('student_global:' || v_cod);
  delete from public.tentativas_login where chave like 'student:' || v_cod || '|ip:%';
  return jsonb_build_object('code', v_cod, 'pin', v_pin);
end;
$$;

-- Aluno salva o próprio progresso: limite total <= 64 KB + vals/checks validados como arrays
create or replace function public.aluno_salvar(p_token text, p_licao text, p_atividade text, p_estado jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v        public.sessoes;
  v_antigo jsonb;
  v_novo   jsonb;
  v_done   boolean;
begin
  v := public._exigir_sessao(p_token, 'student');
  if p_licao is null or p_atividade is null
     or p_licao !~ '^[0-9][A-Z]$' or p_atividade !~ '^[0-9][A-Z]-[0-9]+$' then
    raise exception 'ATIVIDADE_INVALIDA';
  end if;
  if p_estado is not null and jsonb_typeof(p_estado) <> 'object' then
    raise exception 'ESTADO_INVALIDO';
  end if;
  if p_estado is not null and pg_column_size(p_estado) > 65536 then
    raise exception 'ESTADO_GRANDE';
  end if;
  if p_estado is not null and p_estado ? 'vals' and jsonb_typeof(p_estado->'vals') <> 'array' then
    raise exception 'ESTADO_INVALIDO';
  end if;
  if p_estado is not null and p_estado ? 'checks' and jsonb_typeof(p_estado->'checks') <> 'array' then
    raise exception 'ESTADO_INVALIDO';
  end if;
  if public._tam_max_str_jsonb(p_estado->'vals') > 10000 then
    raise exception 'TEXTO_LONGO';
  end if;

  select estado into v_antigo from public.estados_atividades
   where aluno_id = v.aluno_id and codigo_licao = p_licao and atividade_id = p_atividade
   for update;

  if v_antigo is not null and coalesce(v_antigo->'done' = 'true'::jsonb, false) then
    return;
  end if;

  v_done := coalesce(p_estado->'done' = 'true'::jsonb, false);

  v_novo := (coalesce(p_estado, '{}'::jsonb)
              - array['score', 'total', 'feedback', 'teacherScore',
                      'teacherConfirmed', 'reviewedAt', 'submittedAt'])
            || jsonb_strip_nulls(jsonb_build_object(
                 'feedback',         v_antigo->'feedback',
                 'teacherScore',     v_antigo->'teacherScore',
                 'teacherConfirmed', v_antigo->'teacherConfirmed',
                 'reviewedAt',       v_antigo->'reviewedAt'))
            || jsonb_build_object(
                 'done', v_done,
                 'checked', coalesce(p_estado->'checked' = 'true'::jsonb, false)
                            or coalesce(v_antigo->'checked' = 'true'::jsonb, false));

  if v_done then
    v_novo := v_novo || jsonb_build_object('submittedAt', to_jsonb(now()));
  end if;

  insert into public.estados_atividades (aluno_id, codigo_licao, atividade_id, estado, atualizado_em)
  values (v.aluno_id, p_licao, p_atividade, v_novo, now())
  on conflict (aluno_id, codigo_licao, atividade_id)
  do update set estado = excluded.estado, atualizado_em = now();
end;
$$;

-- Sair (compara por token_hash)
create or replace function public.sair(p_token text)
returns void language sql security definer set search_path = public, extensions as $$
  delete from public.sessoes where token_hash = public._hash_token(p_token);
$$;

grant execute on function
  public.professor_login(text, text),
  public.aluno_login(text, text),
  public.professor_cadastro(text, text, text, text),
  public.professor_redefinir_senha(text, text, text),
  public.professor_alterar_senha(text, text, text),
  public.professor_nova_chave_recuperacao(text, text),
  public.obter_dados_sessao(text),
  public.criar_aluno(text, text, text),
  public.professor_redefinir_pin_aluno(text, text),
  public.aluno_salvar(text, text, text, jsonb),
  public.professor_corrigir(text, text, text, text, jsonb),
  public.professor_reabrir(text, text, text, text),
  public.professor_reiniciar_licao_aluno(text, text, text),
  public.sair(text)
to anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. VALIDAÇÃO DAS CONSTRAINTS EXISTENTES (após conferência prévia)
-- ---------------------------------------------------------------------
do $$
declare
  v_violacoes int;
begin
  select count(*) into v_violacoes
    from public.professores
   where char_length(trim(nome)) not between 2 and 100
      or char_length(email) > 254;
  if v_violacoes > 0 then
    raise exception 'Existem % registro(s) em public.professores fora dos limites de caracteres.', v_violacoes;
  end if;

  select count(*) into v_violacoes
    from public.alunos
   where char_length(trim(nome)) not between 2 and 100
      or (email is not null and char_length(email) > 254)
      or char_length(codigo) > 20;
  if v_violacoes > 0 then
    raise exception 'Existem % registro(s) em public.alunos fora dos limites de caracteres.', v_violacoes;
  end if;

  select count(*) into v_violacoes
    from public.estados_atividades
   where char_length(codigo_licao) > 10
      or char_length(atividade_id) > 20
      or ((estado->>'feedback') is not null and char_length(estado->>'feedback') > 3000)
      or public._tam_max_str_jsonb(estado->'vals') > 10000;
  if v_violacoes > 0 then
    raise exception 'Existem % registro(s) em public.estados_atividades fora dos limites.', v_violacoes;
  end if;

  select count(*) into v_violacoes
    from public.historico_atividades
   where char_length(codigo_licao) > 10
      or char_length(atividade_id) > 20
      or ((estado->>'feedback') is not null and char_length(estado->>'feedback') > 3000)
      or public._tam_max_str_jsonb(estado->'vals') > 10000;
  if v_violacoes > 0 then
    raise exception 'Existem % registro(s) em public.historico_atividades fora dos limites.', v_violacoes;
  end if;
end;
$$;

alter table public.professores          validate constraint professores_nome_tam_chk;
alter table public.professores          validate constraint professores_email_tam_chk;
alter table public.alunos               validate constraint alunos_nome_tam_chk;
alter table public.alunos               validate constraint alunos_email_tam_chk;
alter table public.alunos               validate constraint alunos_codigo_tam_chk;
alter table public.estados_atividades   validate constraint estados_atividades_licao_tam_chk;
alter table public.estados_atividades   validate constraint estados_atividades_atividade_tam_chk;
alter table public.estados_atividades   validate constraint estados_atividades_comentario_tam_chk;
alter table public.estados_atividades   validate constraint estados_atividades_vals_tam_chk;
alter table public.historico_atividades validate constraint historico_atividades_licao_tam_chk;
alter table public.historico_atividades validate constraint historico_atividades_atividade_tam_chk;
alter table public.historico_atividades validate constraint historico_atividades_comentario_tam_chk;
alter table public.historico_atividades validate constraint historico_atividades_vals_tam_chk;

COMMIT;

-- =====================================================================
--  CONSULTAS DE VERIFICAÇÃO (somente SELECT)
-- =====================================================================

-- 1. Confirma que sessoes agora usa apenas token_hash (0 linhas para 'token'):
SELECT column_name
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'sessoes'
 ORDER BY ordinal_position;

-- 2. Confirma que admin_gerar_convite NÃO pode ser chamada por anon/authenticated:
SELECT has_function_privilege('anon', 'public.admin_gerar_convite()', 'execute')          AS anon_pode_gerar_convite,
       has_function_privilege('authenticated', 'public.admin_gerar_convite()', 'execute') AS auth_pode_gerar_convite;

-- 3. Confirma que a versão antiga aberta de professor_cadastro(3 args) não existe mais:
SELECT count(*) AS versao_antiga_sem_convite
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.proname = 'professor_cadastro' AND p.pronargs = 3;

-- 4. Confirma que todas as 13 constraints estão validadas (0 linhas para convalidated = false):
SELECT conname
  FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace
 WHERE n.nspname = 'public' AND NOT c.convalidated;

-- 5. Confirma que os índices foram criados:
SELECT indexname
  FROM pg_indexes
 WHERE schemaname = 'public'
   AND indexname IN (
     'sessoes_professor_idx',
     'sessoes_aluno_idx',
     'sessoes_expira_em_idx',
     'historico_atividades_busca_idx'
   )
 ORDER BY indexname;

-- 6. Confirma que os dados existentes permanecem intactos:
SELECT (SELECT count(*) FROM public.professores)          AS total_professores,
       (SELECT count(*) FROM public.alunos)               AS total_alunos,
       (SELECT count(*) FROM public.estados_atividades)   AS total_estados,
       (SELECT count(*) FROM public.historico_atividades) AS total_historico;
