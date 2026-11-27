-- =====================================================================
--  DIFFUSION — Banco de dados (Supabase / PostgreSQL)
--  Única fonte oficial para criar um banco novo do zero (sincronizada até a Fase 2 / migração 007).
--  Como usar: Supabase > SQL Editor > New query > cole TODO este arquivo > Run.
--  Para apagar um banco de desenvolvimento antes, veja supabase/reset_banco.sql.
--  Para popular dados opcionais de teste local, rode depois supabase/seed.sql.
--  Para gerar um convite de professor no SQL Editor:
--    select public.admin_gerar_convite() as codigo_convite;
--  Pode ser executado mais de uma vez (é idempotente).
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- 1. TABELAS E FUNÇÕES AUXILIARES DE VALIDAÇÃO
-- ---------------------------------------------------------------------

create or replace function public._tam_max_str_jsonb(p_arr jsonb)
returns int
language sql
immutable
as $$
  select case
    when p_arr is null or jsonb_typeof(p_arr) <> 'array' then 0
    else coalesce(
      (select max(char_length(e.val))
         from jsonb_array_elements_text(p_arr) as e(val)),
      0
    )
  end;
$$;

-- Professores (senha e chave de recuperação salvas apenas com hash bcrypt)
create table if not exists public.professores (
  id               uuid primary key default gen_random_uuid(),
  email            text not null unique check (email = lower(email)),
  nome             text not null,
  senha_hash       text not null,
  recuperacao_hash text,
  criado_em        timestamptz not null default now()
);
alter table public.professores add column if not exists recuperacao_hash text;

-- Convites de uso único para cadastro de professor (salvos apenas com hash SHA-256)
create table if not exists public.convites (
  codigo_hash text primary key,
  criado_em   timestamptz not null default now(),
  usado_em    timestamptz,
  usado_por   uuid references public.professores(id) on delete set null
);

-- Sequência legada mantida apenas por compatibilidade histórica; novos alunos usam _gerar_codigo_aluno()
create sequence if not exists public.codigo_aluno_seq start 105;

-- Alunos, sempre vinculados a um professor
create table if not exists public.alunos (
  id           uuid primary key default gen_random_uuid(),
  codigo       text not null unique,
  nome         text not null,
  email        text,
  professor_id uuid not null references public.professores(id) on delete restrict,
  pin_hash     text,
  criado_em    timestamptz not null default now()
);
alter table public.alunos add column if not exists pin_hash text;

-- Gera código não sequencial ALU-XXXXX (5 caracteres de ABCDEFGHJKLMNPQRSTUVWXYZ23456789)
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

alter table public.alunos alter column codigo set default public._gerar_codigo_aluno();
create index if not exists alunos_professor_idx on public.alunos(professor_id);

-- Sessões de login (apenas o hash SHA-256 do token é armazenado no banco)
create table if not exists public.sessoes (
  token_hash   text primary key,
  papel        text not null check (papel in ('teacher', 'student')),
  professor_id uuid references public.professores(id) on delete cascade,
  aluno_id     uuid references public.alunos(id) on delete cascade,
  criado_em    timestamptz not null default now(),
  expira_em    timestamptz not null default now() + interval '30 days',
  check ((papel = 'teacher' and professor_id is not null) or (papel = 'student' and aluno_id is not null))
);

create index if not exists sessoes_professor_idx on public.sessoes(professor_id);
create index if not exists sessoes_aluno_idx     on public.sessoes(aluno_id);
create index if not exists sessoes_expira_em_idx on public.sessoes(expira_em);

-- Estado de cada atividade de cada aluno (respostas e correção do professor)
create table if not exists public.estados_atividades (
  aluno_id      uuid not null references public.alunos(id) on delete cascade,
  codigo_licao  text not null,          -- ex.: 1A
  atividade_id  text not null,          -- ex.: 1A-5
  estado        jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now(),
  primary key (aluno_id, codigo_licao, atividade_id)
);

-- Histórico: tentativas anteriores guardadas quando o professor libera refação ou reinicia assunto
create table if not exists public.historico_atividades (
  id            bigint generated always as identity primary key,
  aluno_id      uuid not null references public.alunos(id) on delete cascade,
  codigo_licao  text not null,
  atividade_id  text not null,
  estado        jsonb not null,
  arquivado_por uuid references public.professores(id) on delete set null,
  arquivado_em  timestamptz not null default now()
);

create index if not exists historico_atividades_busca_idx
  on public.historico_atividades(aluno_id, codigo_licao, atividade_id);

-- Controle de tentativas erradas (por chave+IP e limite global por conta/código)
create table if not exists public.tentativas_login (
  chave         text primary key,
  falhas        int not null default 0,
  bloqueado_ate timestamptz,
  atualizado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 1.1 RESTRIÇÕES DE LIMITES DE CARACTERES (idempotentes e validadas)
-- ---------------------------------------------------------------------
alter table public.professores drop constraint if exists professores_nome_tam_chk;
alter table public.professores
  add constraint professores_nome_tam_chk check (char_length(trim(nome)) between 2 and 100) not valid;
alter table public.professores validate constraint professores_nome_tam_chk;

alter table public.professores drop constraint if exists professores_email_tam_chk;
alter table public.professores
  add constraint professores_email_tam_chk check (char_length(email) <= 254) not valid;
alter table public.professores validate constraint professores_email_tam_chk;

alter table public.alunos drop constraint if exists alunos_nome_tam_chk;
alter table public.alunos
  add constraint alunos_nome_tam_chk check (char_length(trim(nome)) between 2 and 100) not valid;
alter table public.alunos validate constraint alunos_nome_tam_chk;

alter table public.alunos drop constraint if exists alunos_email_tam_chk;
alter table public.alunos
  add constraint alunos_email_tam_chk check (email is null or char_length(email) <= 254) not valid;
alter table public.alunos validate constraint alunos_email_tam_chk;

alter table public.alunos drop constraint if exists alunos_codigo_tam_chk;
alter table public.alunos
  add constraint alunos_codigo_tam_chk check (char_length(codigo) <= 20) not valid;
alter table public.alunos validate constraint alunos_codigo_tam_chk;

alter table public.estados_atividades drop constraint if exists estados_atividades_licao_tam_chk;
alter table public.estados_atividades
  add constraint estados_atividades_licao_tam_chk check (char_length(codigo_licao) <= 10) not valid;
alter table public.estados_atividades validate constraint estados_atividades_licao_tam_chk;

alter table public.estados_atividades drop constraint if exists estados_atividades_atividade_tam_chk;
alter table public.estados_atividades
  add constraint estados_atividades_atividade_tam_chk check (char_length(atividade_id) <= 20) not valid;
alter table public.estados_atividades validate constraint estados_atividades_atividade_tam_chk;

alter table public.estados_atividades drop constraint if exists estados_atividades_comentario_tam_chk;
alter table public.estados_atividades
  add constraint estados_atividades_comentario_tam_chk
  check ((estado->>'feedback') is null or char_length(estado->>'feedback') <= 3000) not valid;
alter table public.estados_atividades validate constraint estados_atividades_comentario_tam_chk;

alter table public.estados_atividades drop constraint if exists estados_atividades_vals_tam_chk;
alter table public.estados_atividades
  add constraint estados_atividades_vals_tam_chk
  check (public._tam_max_str_jsonb(estado->'vals') <= 10000) not valid;
alter table public.estados_atividades validate constraint estados_atividades_vals_tam_chk;

alter table public.historico_atividades drop constraint if exists historico_atividades_licao_tam_chk;
alter table public.historico_atividades
  add constraint historico_atividades_licao_tam_chk check (char_length(codigo_licao) <= 10) not valid;
alter table public.historico_atividades validate constraint historico_atividades_licao_tam_chk;

alter table public.historico_atividades drop constraint if exists historico_atividades_atividade_tam_chk;
alter table public.historico_atividades
  add constraint historico_atividades_atividade_tam_chk check (char_length(atividade_id) <= 20) not valid;
alter table public.historico_atividades validate constraint historico_atividades_atividade_tam_chk;

alter table public.historico_atividades drop constraint if exists historico_atividades_comentario_tam_chk;
alter table public.historico_atividades
  add constraint historico_atividades_comentario_tam_chk
  check ((estado->>'feedback') is null or char_length(estado->>'feedback') <= 3000) not valid;
alter table public.historico_atividades validate constraint historico_atividades_comentario_tam_chk;

alter table public.historico_atividades drop constraint if exists historico_atividades_vals_tam_chk;
alter table public.historico_atividades
  add constraint historico_atividades_vals_tam_chk
  check (public._tam_max_str_jsonb(estado->'vals') <= 10000) not valid;
alter table public.historico_atividades validate constraint historico_atividades_vals_tam_chk;

-- ---------------------------------------------------------------------
-- 2. SEGURANÇA: ninguém acessa as tabelas direto pelo site.
--    RLS ligado e SEM políticas = acesso negado para a chave pública.
--    Todo acesso passa pelas funções abaixo, que validam o token.
-- ---------------------------------------------------------------------
alter table public.professores          enable row level security;
alter table public.convites             enable row level security;
alter table public.alunos               enable row level security;
alter table public.sessoes              enable row level security;
alter table public.estados_atividades   enable row level security;
alter table public.historico_atividades enable row level security;
alter table public.tentativas_login     enable row level security;

revoke all on public.professores, public.convites, public.alunos, public.sessoes,
              public.estados_atividades, public.historico_atividades,
              public.tentativas_login from anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. FUNÇÕES INTERNAS E ADMINISTRATIVAS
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

create or replace function public._esta_bloqueado(p_chave text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tentativas_login
                  where chave = p_chave and bloqueado_ate > now());
$$;

create or replace function public._registrar_falha_janela(
  p_chave text, p_limite int, p_janela interval, p_bloqueio interval
)
returns void language plpgsql security definer set search_path = public as $$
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
returns void language sql security definer set search_path = public as $$
  select public._registrar_falha_janela(p_chave, 5, interval '15 minutes', interval '15 minutes');
$$;

create or replace function public._limpar_tentativas(p_chave text)
returns void language sql security definer set search_path = public as $$
  delete from public.tentativas_login where chave = p_chave;
$$;

create or replace function public._limpeza_periodica()
returns void language sql security definer set search_path = public as $$
  delete from public.sessoes where expira_em < now();
  delete from public.tentativas_login
   where atualizado_em < now() - interval '1 day'
     and (bloqueado_ate is null or bloqueado_ate < now());
$$;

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

create or replace function public._gerar_pin()
returns text language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  b bytea := extensions.gen_random_bytes(4);
begin
  return lpad(((get_byte(b,0)::bigint * 16777216 + get_byte(b,1) * 65536
               + get_byte(b,2) * 256 + get_byte(b,3)) % 1000000)::text, 6, '0');
end;
$$;

create or replace function public._gerar_chave_recuperacao()
returns text language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  b bytea := extensions.gen_random_bytes(16);
  a text  := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  r text  := '';
  i int;
begin
  for i in 0..15 loop
    r := r || substr(a, (get_byte(b, i) % 32) + 1, 1);
    if i in (3, 7, 11) then r := r || '-'; end if;
  end loop;
  return r;
end;
$$;

create or replace function public._normalizar_chave(p text)
returns text language sql immutable as $$
  select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- Senha de professor: 6 a 72 caracteres
create or replace function public._senha_valida(p text)
returns boolean language sql immutable as $$
  select p is not null and char_length(p) between 6 and 72;
$$;

create or replace function public._aluno_json(p_aluno_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
           'code', a.codigo, 'name', a.nome, 'email', a.email,
           'teacher_email', p.email, 'created_at', a.criado_em,
           'has_pin', a.pin_hash is not null)
    from public.alunos a
    join public.professores p on p.id = a.professor_id
   where a.id = p_aluno_id;
$$;

-- Função administrativa para gerar convite de professor no SQL Editor (sem acesso via API pública)
create or replace function public.admin_gerar_convite()
returns text language plpgsql volatile security definer set search_path = public, extensions as $$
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
  public._exigir_sessao(text, text),
  public._esta_bloqueado(text),
  public._registrar_falha_janela(text, int, interval, interval),
  public._registrar_falha(text),
  public._limpar_tentativas(text),
  public._limpeza_periodica(),
  public._gerar_pin(),
  public._gerar_chave_recuperacao(),
  public._gerar_codigo_aluno(),
  public._normalizar_chave(text),
  public._senha_valida(text),
  public._aluno_json(uuid),
  public._tam_max_str_jsonb(jsonb),
  public.admin_gerar_convite()
from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. FUNÇÕES CHAMADAS PELO SITE (RPC)
-- ---------------------------------------------------------------------

-- Login do professor (protegido por e-mail+IP e limite global por e-mail)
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

-- Login do aluno por Código + PIN de 6 dígitos (bloqueio por código+IP e limite global por código)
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

drop function if exists public.professor_cadastro(text, text, text);

-- Cadastro de professor mediante código de convite de uso único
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

-- Recuperação de senha com chave de recuperação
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

-- Troca de senha na área logada (Minha conta — chave separada 'account:' || email)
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

-- Geração de nova chave de recuperação (Minha conta — chave separada 'account:' || email)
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

-- Tudo o que a sessão pode ver (isolamento estrito por professor_id / aluno_id)
create or replace function public.obter_dados_sessao(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v           public.sessoes;
  v_professor jsonb;
  v_aluno     jsonb;
  v_alunos    jsonb;
  v_estados   jsonb;
begin
  v := public._exigir_sessao(p_token, null);
  if v.papel = 'teacher' then
    select jsonb_build_object('email', p.email, 'name', p.nome,
                              'has_recovery', p.recuperacao_hash is not null)
      into v_professor from public.professores p where p.id = v.professor_id;
    select coalesce(jsonb_agg(public._aluno_json(a.id) order by a.nome), '[]'::jsonb)
      into v_alunos from public.alunos a where a.professor_id = v.professor_id;
    select coalesce(jsonb_agg(jsonb_build_object(
             'code', a.codigo, 'lesson', e.codigo_licao,
             'activity', e.atividade_id, 'state', e.estado)), '[]'::jsonb)
      into v_estados
      from public.estados_atividades e
      join public.alunos a on a.id = e.aluno_id
     where a.professor_id = v.professor_id;
  else
    v_aluno  := public._aluno_json(v.aluno_id);
    v_alunos := jsonb_build_array(v_aluno);
    select coalesce(jsonb_agg(jsonb_build_object(
             'code', a.codigo, 'lesson', e.codigo_licao,
             'activity', e.atividade_id, 'state', e.estado)), '[]'::jsonb)
      into v_estados
      from public.estados_atividades e
      join public.alunos a on a.id = e.aluno_id
     where e.aluno_id = v.aluno_id;
  end if;
  return jsonb_build_object('role', v.papel, 'teacher', v_professor, 'student', v_aluno,
                            'students', v_alunos, 'states', v_estados);
end;
$$;

-- Professor cadastra aluno (gera código não sequencial ALU-XXXXX + PIN de 6 dígitos)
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

-- Professor gera novo PIN para aluno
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

-- ---------------------------------------------------------------------
-- 4.1 Aluno salva o próprio progresso (envio único; <= 64 KB; nota nunca vem do cliente)
-- ---------------------------------------------------------------------
create or replace function public.aluno_salvar(p_token text, p_licao text, p_atividade text, p_estado jsonb)
returns void language plpgsql security definer set search_path = public, extensions as $$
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

-- ---------------------------------------------------------------------
-- 4.2 Professor corrige: comentário, nota ajustada e confirmação de prática
-- ---------------------------------------------------------------------
create or replace function public.professor_corrigir(p_token text, p_codigo text, p_licao text,
                                                   p_atividade text, p_revisao jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v        public.sessoes;
  v_aid    uuid;
  v_antigo jsonb;
  v_novo   jsonb;
  v_tipo   text;
  v_nota   numeric;
begin
  v := public._exigir_sessao(p_token, 'teacher');

  if p_revisao is null or jsonb_typeof(p_revisao) <> 'object' then
    raise exception 'REVISAO_INVALIDA';
  end if;

  select id into v_aid from public.alunos
   where codigo = upper(trim(coalesce(p_codigo, ''))) and professor_id = v.professor_id;
  if not found then
    raise exception 'ALUNO_NAO_ENCONTRADO';
  end if;

  if jsonb_typeof(p_revisao->'feedback') not in ('string', 'null') then
    raise exception 'REVISAO_INVALIDA';
  end if;
  if (p_revisao->>'feedback') is not null and char_length(p_revisao->>'feedback') > 3000 then
    raise exception 'TEXTO_LONGO';
  end if;

  select estado into v_antigo from public.estados_atividades
   where aluno_id = v_aid and codigo_licao = p_licao and atividade_id = p_atividade
   for update;
  if v_antigo is null or not coalesce(v_antigo->'done' = 'true'::jsonb, false) then
    raise exception 'ATIVIDADE_NAO_ENTREGUE';
  end if;

  v_tipo := jsonb_typeof(p_revisao->'teacherScore');
  if v_tipo is not null and v_tipo <> 'null' then
    if v_tipo <> 'number' then
      raise exception 'NOTA_INVALIDA';
    end if;
    v_nota := (p_revisao->>'teacherScore')::numeric;
    if v_nota < 0 or v_nota <> trunc(v_nota) then
      raise exception 'NOTA_INVALIDA';
    end if;
    if jsonb_typeof(v_antigo->'vals') = 'array'
       and v_nota > jsonb_array_length(v_antigo->'vals') then
      raise exception 'NOTA_INVALIDA';
    end if;
  end if;

  v_novo := (v_antigo - 'feedback' - 'teacherScore' - 'reviewedAt')
            || jsonb_strip_nulls(jsonb_build_object(
                 'feedback',         p_revisao->'feedback',
                 'teacherScore',     case when v_nota is null then null else to_jsonb(v_nota::int) end,
                 'teacherConfirmed', case when p_revisao->'teacherConfirmed' = 'true'::jsonb
                                          then 'true'::jsonb end,
                 'reviewedAt',       to_jsonb(now())));

  update public.estados_atividades
     set estado = v_novo, atualizado_em = now()
   where aluno_id = v_aid and codigo_licao = p_licao and atividade_id = p_atividade;

  return v_novo;
end;
$$;

-- ---------------------------------------------------------------------
-- 4.3 O aluno não pode reiniciar as próprias entregas
-- ---------------------------------------------------------------------
drop function if exists public.aluno_reiniciar_licao(text, text);

-- ---------------------------------------------------------------------
-- 4.4 Professor reinicia um assunto inteiro de um aluno (vai para o histórico)
-- ---------------------------------------------------------------------
create or replace function public.professor_reiniciar_licao_aluno(p_token text, p_codigo text, p_licao text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v       public.sessoes;
  v_aid   uuid;
  v_total int;
begin
  v := public._exigir_sessao(p_token, 'teacher');
  if p_licao is null or p_licao !~ '^[0-9][A-Z]$' then
    raise exception 'LICAO_INVALIDA';
  end if;

  select id into v_aid from public.alunos
   where codigo = upper(trim(coalesce(p_codigo, ''))) and professor_id = v.professor_id;
  if not found then
    raise exception 'ALUNO_NAO_ENCONTRADO';
  end if;

  insert into public.historico_atividades (aluno_id, codigo_licao, atividade_id, estado, arquivado_por)
  select aluno_id, codigo_licao, atividade_id, estado, v.professor_id
    from public.estados_atividades
   where aluno_id = v_aid and codigo_licao = p_licao;
  get diagnostics v_total = row_count;

  delete from public.estados_atividades
   where aluno_id = v_aid and codigo_licao = p_licao;

  return jsonb_build_object('arquivadas', v_total);
end;
$$;

-- Professor libera refação: arquiva no histórico e apaga tentativa atual
create or replace function public.professor_reabrir(p_token text, p_codigo text, p_licao text, p_atividade text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  v     public.sessoes;
  v_aid uuid;
begin
  v := public._exigir_sessao(p_token, 'teacher');

  select id into v_aid from public.alunos
   where codigo = upper(trim(coalesce(p_codigo, ''))) and professor_id = v.professor_id;
  if not found then
    raise exception 'ALUNO_NAO_ENCONTRADO';
  end if;

  insert into public.historico_atividades (aluno_id, codigo_licao, atividade_id, estado, arquivado_por)
  select aluno_id, codigo_licao, atividade_id, estado, v.professor_id
    from public.estados_atividades
   where aluno_id = v_aid and codigo_licao = p_licao and atividade_id = p_atividade;

  delete from public.estados_atividades
   where aluno_id = v_aid and codigo_licao = p_licao and atividade_id = p_atividade;
end;
$$;

-- Sair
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
-- 5. VISÃO PARA CONSULTAR NO PAINEL DO SUPABASE (Table Editor / SQL)
--    Não fica acessível pelo site (security_invoker + RLS sem políticas).
--    Não expõe acertos/total: esses valores vinham do cliente e não são
--    confiáveis. A nota calculada no servidor chega na Fase 3.
-- ---------------------------------------------------------------------
drop view if exists public.v_progresso;
create view public.v_progresso
with (security_invoker = true) as
select p.nome                                                   as professor,
       a.codigo                                                 as codigo,
       a.nome                                                   as aluno,
       e.codigo_licao                                           as assunto,
       e.atividade_id                                           as atividade,
       coalesce(e.estado->'done' = 'true'::jsonb, false)        as concluida,
       coalesce(e.estado->'checked' = 'true'::jsonb, false)     as usou_verificacao,
       (e.estado->>'teacherScore')::numeric                     as nota_professor,
       e.estado->>'feedback'                                    as comentario,
       (e.estado->>'submittedAt')::timestamptz                  as entregue_em,
       e.atualizado_em                                          as atualizado_em
  from public.estados_atividades e
  join public.alunos a on a.id = e.aluno_id
  join public.professores p on p.id = a.professor_id;

revoke all on public.v_progresso from anon, authenticated;
