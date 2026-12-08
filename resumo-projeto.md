This file is a merged representation of the entire codebase, combined into a single document by Repomix.

# File Summary

## Purpose
This file contains a packed representation of the entire repository's contents.
It is designed to be easily consumable by AI systems for analysis, code review,
or other automated processes.

## File Format
The content is organized as follows:
1. This summary section
2. Repository information
3. Directory structure
4. Repository files (if enabled)
5. Multiple file entries, each consisting of:
  a. A header with the file path (## File: path/to/file)
  b. The full contents of the file in a code block

## Usage Guidelines
- This file should be treated as read-only. Any changes should be made to the
  original repository files, not this packed version.
- When processing this file, use the file path to distinguish
  between different files in the repository.
- Be aware that this file may contain sensitive information. Handle it with
  the same level of security as you would the original repository.

## Notes
- Some files may have been excluded based on .gitignore rules and Repomix's configuration
- Binary files are not included in this packed representation. Please refer to the Repository Structure section for a complete list of file paths, including binary files
- Files matching patterns in .gitignore are excluded
- Files matching default ignore patterns are excluded
- Files are sorted by Git change count (files with more changes are at the bottom)

# Directory Structure
````
audio/
  README.md
img/
  README.md
supabase/
  migrations/
    005_limpeza_legado.sql
    006_integridade_notas.sql
    007_seguranca_e_indices.sql
  reset_banco.sql
  schema.sql
  seed.sql
.gitignore
config.js
index.html
README.md
script.js
style.css
````

# Files

## File: img/README.md
````markdown
# Ilustrações e Figuras — Diffusion (`img/`)

Esta pasta armazena ilustrações didáticas opcionais do curso (preferencialmente em `.webp` ou `.svg`), carregadas progressivamente pelo componente `<figure class="visual" data-src="...">` sem depender de servidor (`file://` compatível).

## Convenção de nomes

Organize as imagens em subpastas por assunto (`1A`, `1B`, `1C`, ...), usando nomes em *kebab-case*:

```text
img/
├── 1A/
│   └── sunrise-club-team.webp
├── 1B/
│   └── sunrise-club-map.webp
└── 1C/
    └── room-12-objects.webp
```

## Como usar no HTML

```html
<figure
  class="visual"
  data-src="img/1C/room-12-objects.webp"
  data-alt="Sala 12 com quadro branco, mesa da professora, computador, mesas, cadeiras, janela e porta"
  data-icon="🏫"
>
  <figcaption>Objetos da Sala 12: board, desk, computer, table, chair, picture, wall, door e window.</figcaption>
</figure>
```

- Quando o arquivo indicado em `data-src` existe, o `script.js` exibe a `<img>` com o texto alternativo de `data-alt` acima do `<figcaption>`.
- Quando o arquivo ainda não foi adicionado à pasta `img/`, o componente exibe automaticamente um placeholder limpo com o ícone de `data-icon` e a legenda.
````

## File: supabase/migrations/006_integridade_notas.sql
````sql
-- =====================================================================
--  DIFFUSION — Migração 006: Integridade das notas e envio único
--  Fase 1 do plano de melhorias.
--
--  Pré-requisito: banco com o schema em português (professores, alunos,
--  sessoes, estados_atividades...). Segura e idempotente: NÃO apaga
--  professores, alunos nem estados de atividades.
--
--  O que muda:
--   1. aluno_salvar: descarta score/total e campos do professor vindos do
--      cliente; normaliza done/checked; a verificação prévia, depois de usada,
--      fica registrada; submittedAt passa a ser a hora do servidor.
--   2. professor_corrigir: nota ajustada validada como inteiro >= 0 e
--      <= quantidade de respostas (vals), sem depender de "total".
--   3. aluno_reiniciar_licao é REMOVIDA (o aluno conseguia apagar as
--      próprias entregas pelo console). Em PostgreSQL, funções recebem
--      EXECUTE para PUBLIC por padrão, então só revogar de anon não bastava.
--   4. Nova professor_reiniciar_licao_aluno: só professor, só alunos dele,
--      arquivando em historico_atividades com arquivado_por.
--   5. v_progresso deixa de expor acertos/total (vinham do cliente) e passa
--      a mostrar usou_verificacao. A nota calculada no servidor chega na Fase 3.
--
--  Observação: valores antigos de score/total que já estejam gravados em
--  estado (jsonb) são mantidos, mas o site passou a ignorá-los.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 1. Aluno salva o próprio progresso
-- ---------------------------------------------------------------------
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
  if public._tam_max_str_jsonb(p_estado->'vals') > 10000 then
    raise exception 'TEXTO_LONGO';
  end if;

  select estado into v_antigo from public.estados_atividades
   where aluno_id = v.aluno_id and codigo_licao = p_licao and atividade_id = p_atividade
   for update;

  -- Envio único: depois de entregue, só o professor pode reabrir.
  if v_antigo is not null and coalesce(v_antigo->'done' = 'true'::jsonb, false) then
    return;
  end if;

  v_done := coalesce(p_estado->'done' = 'true'::jsonb, false);

  -- Nota (score/total) e campos do professor NUNCA vêm do cliente.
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
                 -- A verificação prévia, uma vez usada, fica registrada.
                 'checked', coalesce(p_estado->'checked' = 'true'::jsonb, false)
                            or coalesce(v_antigo->'checked' = 'true'::jsonb, false));

  -- Data de entrega confiável: hora do servidor.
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
-- 2. Professor corrige: comentário, nota ajustada e confirmação de prática
-- ---------------------------------------------------------------------
create or replace function public.professor_corrigir(p_token text, p_codigo text, p_licao text,
                                                   p_atividade text, p_revisao jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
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

  -- Nota ajustada: inteiro >= 0 e <= número de respostas (não confia em "total").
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
-- 3. Remove a brecha do "envio único"
-- ---------------------------------------------------------------------
drop function if exists public.aluno_reiniciar_licao(text, text);

-- ---------------------------------------------------------------------
-- 4. Professor reinicia um assunto inteiro de um aluno (vai para o histórico)
-- ---------------------------------------------------------------------
create or replace function public.professor_reiniciar_licao_aluno(p_token text, p_codigo text, p_licao text)
returns jsonb language plpgsql security definer set search_path = public as $$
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

grant execute on function public.professor_reiniciar_licao_aluno(text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. Visão de progresso sem dados de nota vindos do cliente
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

COMMIT;

-- =====================================================================
--  CONSULTAS DE VERIFICAÇÃO (somente SELECT)
-- =====================================================================

-- 1. Deve retornar 0 linhas (a função do aluno foi removida):
SELECT p.proname AS funcao_que_nao_deveria_existir
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.proname = 'aluno_reiniciar_licao';

-- 2. A nova função existe e pode ser chamada pelo site (ela valida o token de professor):
SELECT has_function_privilege('anon', 'public.professor_reiniciar_licao_aluno(text, text, text)', 'execute')
       AS site_pode_chamar_reinicio_do_professor;

-- 3. Colunas da visão (não deve haver "acertos" nem "total"):
SELECT column_name
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'v_progresso'
 ORDER BY ordinal_position;

-- 4. Dados preservados:
SELECT (SELECT count(*) FROM public.professores)          AS total_professores,
       (SELECT count(*) FROM public.alunos)               AS total_alunos,
       (SELECT count(*) FROM public.estados_atividades)   AS total_estados,
       (SELECT count(*) FROM public.historico_atividades) AS total_historico;

-- 5. Teste manual opcional (rode como aluno, com um token válido de sessão):
--    select public.aluno_salvar('<token>', '1A', '1A-1',
--      '{"done": true, "vals": ["x"], "score": 999, "total": 999, "teacherScore": 999}'::jsonb);
--    select estado from public.estados_atividades where atividade_id = '1A-1';
--    -> não deve conter score, total nem teacherScore.
````

## File: supabase/migrations/007_seguranca_e_indices.sql
````sql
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
````

## File: supabase/migrations/005_limpeza_legado.sql
````sql
-- =====================================================================
--  DIFFUSION — Migração 005: Limpeza de artefatos legados
--  Para bancos já existentes que rodaram até a migração 004.
--  Segura e idempotente: preserva todos os professores, alunos, sessões
--  e estados de atividades.
-- =====================================================================

BEGIN;

-- 1. Remove o gatilho e a função ligados ao Supabase Auth (o projeto usa
--    autenticação própria em public.professores / public.sessoes, e o gatilho
--    criaria perfis contornando as validações da RPC professor_cadastro).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
     WHERE table_schema = 'auth' AND table_name = 'users'
  ) THEN
    DROP TRIGGER IF EXISTS on_auth_user_created_teacher ON auth.users;
  END IF;
END;
$$;

DROP FUNCTION IF EXISTS public.handle_new_auth_teacher();

-- 2. Remove a tabela legada de configurações (usada apenas pelo antigo convite).
DROP TABLE IF EXISTS public.app_settings;

COMMIT;

-- =====================================================================
--  CONSULTAS DE VERIFICAÇÃO (somente SELECT)
-- =====================================================================

-- 1. Deve retornar 0 linhas (tabela, função e trigger removidos):
SELECT 'tabela app_settings' AS item
  FROM information_schema.tables
 WHERE table_schema = 'public' AND table_name = 'app_settings'
UNION ALL
SELECT 'funcao handle_new_auth_teacher'
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.proname = 'handle_new_auth_teacher'
UNION ALL
SELECT 'trigger on_auth_user_created_teacher'
  FROM pg_trigger
 WHERE tgname = 'on_auth_user_created_teacher' AND NOT tgisinternal;

-- 2. Confirma que os dados de professores e alunos seguem intactos:
SELECT (SELECT count(*) FROM public.professores) AS total_professores,
       (SELECT count(*) FROM public.alunos) AS total_alunos;
````

## File: supabase/reset_banco.sql
````sql
-- =====================================================================
--  DIFFUSION — Limpeza completa do banco (reset_banco.sql)
--  ⚠️ ATENÇÃO: APAGA TODAS AS TABELAS, VISÕES, SEQUÊNCIAS E FUNÇÕES!
--  NUNCA EXECUTE EM PRODUÇÃO.
--
--  TRAVA DE SEGURANÇA: este script recusa execução por padrão.
--  Para autorizar em ambiente de teste, rode na MESMA query, imediatamente
--  antes deste arquivo:
--
--    set app.permitir_reset = 'sim';
-- =====================================================================

do $$
begin
  if coalesce(current_setting('app.permitir_reset', true), '') <> 'sim' then
    raise exception
      'RESET BLOQUEADO POR SEGURANÇA: para apagar todo o banco de testes, execute na mesma query antes deste script: set app.permitir_reset = ''sim'';';
  end if;
end;
$$;

-- 1. Visões
drop view if exists public.v_progresso cascade;

-- 2. Tabelas antigas (em inglês) e atuais (em português)
drop table if exists public.activity_history cascade;
drop table if exists public.activity_states cascade;
drop table if exists public.sessions cascade;
drop table if exists public.students cascade;
drop table if exists public.teachers cascade;
drop table if exists public.login_attempts cascade;
drop table if exists public.app_settings cascade;

drop table if exists public.historico_atividades cascade;
drop table if exists public.estados_atividades cascade;
drop table if exists public.sessoes cascade;
drop table if exists public.alunos cascade;
drop table if exists public.convites cascade;
drop table if exists public.professores cascade;
drop table if exists public.tentativas_login cascade;

-- 3. Sequências
drop sequence if exists public.student_code_seq cascade;
drop sequence if exists public.codigo_aluno_seq cascade;

-- 4. Funções antigas (em inglês)
drop function if exists public.teacher_login(text, text) cascade;
drop function if exists public.student_login(text, text) cascade;
drop function if exists public.student_login(text) cascade;
drop function if exists public.teacher_signup(text, text, text) cascade;
drop function if exists public.teacher_signup(text, text, text, text) cascade;
drop function if exists public.teacher_reset_password(text, text, text) cascade;
drop function if exists public.teacher_change_password(text, text, text) cascade;
drop function if exists public.teacher_new_recovery_key(text, text) cascade;
drop function if exists public.get_session_data(text) cascade;
drop function if exists public.create_student(text, text, text) cascade;
drop function if exists public.teacher_reset_student_pin(text, text) cascade;
drop function if exists public.student_save(text, text, text, jsonb) cascade;
drop function if exists public.student_reset_lesson(text, text) cascade;
drop function if exists public.teacher_review(text, text, text, text, jsonb) cascade;
drop function if exists public.teacher_reopen(text, text, text, text) cascade;
drop function if exists public.logout(text) cascade;
drop function if exists public.handle_new_auth_teacher() cascade;

drop function if exists public._require_session(text, text) cascade;
drop function if exists public._is_locked(text) cascade;
drop function if exists public._fail(text) cascade;
drop function if exists public._clear(text) cascade;
drop function if exists public._gen_pin() cascade;
drop function if exists public._gen_recovery_key() cascade;
drop function if exists public._normalize_key(text) cascade;
drop function if exists public._valid_password(text) cascade;
drop function if exists public._student_json(uuid) cascade;
drop function if exists public._max_jsonb_str_len(jsonb) cascade;

-- 5. Funções atuais (em português)
drop function if exists public.professor_login(text, text) cascade;
drop function if exists public.aluno_login(text, text) cascade;
drop function if exists public.professor_cadastro(text, text, text) cascade;
drop function if exists public.professor_cadastro(text, text, text, text) cascade;
drop function if exists public.professor_redefinir_senha(text, text, text) cascade;
drop function if exists public.professor_alterar_senha(text, text, text) cascade;
drop function if exists public.professor_nova_chave_recuperacao(text, text) cascade;
drop function if exists public.obter_dados_sessao(text) cascade;
drop function if exists public.criar_aluno(text, text, text) cascade;
drop function if exists public.professor_redefinir_pin_aluno(text, text) cascade;
drop function if exists public.aluno_salvar(text, text, text, jsonb) cascade;
drop function if exists public.aluno_reiniciar_licao(text, text) cascade;
drop function if exists public.professor_corrigir(text, text, text, text, jsonb) cascade;
drop function if exists public.professor_reabrir(text, text, text, text) cascade;
drop function if exists public.professor_reiniciar_licao_aluno(text, text, text) cascade;
drop function if exists public.sair(text) cascade;
drop function if exists public.admin_gerar_convite() cascade;

drop function if exists public._hash_token(text) cascade;
drop function if exists public._ip_cliente() cascade;
drop function if exists public._exigir_sessao(text, text) cascade;
drop function if exists public._esta_bloqueado(text) cascade;
drop function if exists public._registrar_falha_janela(text, int, interval, interval) cascade;
drop function if exists public._registrar_falha(text) cascade;
drop function if exists public._limpar_tentativas(text) cascade;
drop function if exists public._limpeza_periodica() cascade;
drop function if exists public._gerar_pin() cascade;
drop function if exists public._gerar_chave_recuperacao() cascade;
drop function if exists public._gerar_codigo_aluno() cascade;
drop function if exists public._normalizar_chave(text) cascade;
drop function if exists public._senha_valida(text) cascade;
drop function if exists public._aluno_json(uuid) cascade;
drop function if exists public._tam_max_str_jsonb(jsonb) cascade;

-- Desarma a trava ao concluir
set app.permitir_reset = '';
````

## File: config.js
````javascript
/* Configuração do banco de dados (Supabase).
   Pegue os valores em: Supabase > seu projeto > Project Settings > API Keys
   (ou no botão "Connect" do painel).
   Use SOMENTE a chave PUBLICÁVEL (sb_publishable_...). NUNCA coloque a chave secreta (sb_secret_...) aqui. */
window.DIFFUSION_CONFIG = {
  supabaseUrl: 'https://shcoqaratutcrgcqcnpb.supabase.co',
  supabaseKey: 'sb_publishable_JY-0o0Tnb2jq1FQLddUJQg_zUOsxPWV'
};
````

## File: audio/README.md
````markdown
# Áudios Opcionais — Diffusion (`audio/`)

Esta pasta reserva espaço para gravações em `.mp3` opcionais usadas pelos botões de escuta (`.listen-btn`) nas atividades de *Listening* e *Speaking*.

Quando um botão `.listen-btn` possui `data-audio="audio/..."`:
1. O portal tenta reproduzir primeiro o arquivo `.mp3` local indicado em `data-audio` (respeitando o modo **🐢 Lento** com `playbackRate = 0.6`).
2. Se o arquivo `.mp3` ainda não existir na pasta `audio/` (ou falhar ao carregar), o `script.js` aciona automaticamente o fallback de síntese de voz do navegador (*Web Speech API*) usando o texto de `data-say`.
3. Se o navegador também não suportar síntese de voz, é exibido o aviso `.tts-note` orientando o aluno a praticar o áudio com o professor em aula.

## Convenção de nomes

Organize as gravações em letras minúsculas e *kebab-case*:

```text
audio/
├── README.md
├── letters/                    # Letras isoladas do alfabeto (inglês americano, Z = zee)
│   ├── a.mp3
│   ├── b.mp3
│   ├── ...
│   ├── e.mp3
│   ├── g.mp3
│   ├── h.mp3
│   ├── i.mp3
│   ├── j.mp3
│   ├── k.mp3
│   ├── o.mp3
│   ├── q.mp3
│   ├── r.mp3
│   ├── s.mp3
│   ├── v.mp3
│   ├── w.mp3
│   ├── x.mp3
│   ├── y.mp3
│   └── z.mp3
├── 1A/                         # Clipes opcionais do assunto 1A
├── 1B/                         # Clipes opcionais do assunto 1B
└── 1C/                         # Clipes opcionais do assunto 1C (ex.: grupos do alfabeto)
    ├── alpha-group-ei.mp3
    ├── alpha-group-i.mp3
    ├── alpha-group-e.mp3
    ├── alpha-group-ai.mp3
    └── alpha-group-u.mp3
```

## Como usar no HTML

```html
<!-- Letra isolada (ex.: 1C.9 e 1C.10 Parte B) -->
<button type="button" class="listen-btn" data-audio="audio/letters/e.mp3" data-say="E.">▶ Ouvir</button>
```

> **Compatibilidade com CSP:** todos os arquivos devem ser servidos da própria origem (`audio/...`), pois a política `media-src 'self' blob:` bloqueia domínios externos.
````

## File: supabase/seed.sql
````sql
-- =====================================================================
--  DIFFUSION — Dados opcionais de demonstração (seed.sql)
--  ⚠️ ATENÇÃO: NÃO USAR EM PRODUÇÃO!
--  Rode somente em banco de TESTE, depois do schema.sql (e das migrações).
--
--  Credenciais de teste criadas/atualizadas por este arquivo:
--    Professora : eveline@teste.com
--    Senha      : teste123
--    Chave de recuperação: TEST-TEST-TEST-TEST
--    Aluno      : ALU-104 (Lucas Almeida)
--    PIN        : 123456
--
--  Pode ser executado mais de uma vez: as credenciais acima são
--  regravadas a cada execução.
-- =====================================================================

insert into public.professores (email, nome, senha_hash, recuperacao_hash)
values ('eveline@teste.com', 'Eveline',
        extensions.crypt('teste123', extensions.gen_salt('bf', 10)),
        extensions.crypt(public._normalizar_chave('TEST-TEST-TEST-TEST'), extensions.gen_salt('bf', 10)))
on conflict (email) do update
   set senha_hash       = excluded.senha_hash,
       recuperacao_hash = excluded.recuperacao_hash;

insert into public.alunos (codigo, nome, professor_id, pin_hash)
select 'ALU-104', 'Lucas Almeida', id, extensions.crypt('123456', extensions.gen_salt('bf', 8))
  from public.professores
 where email = 'eveline@teste.com'
on conflict (codigo) do update
   set pin_hash = excluded.pin_hash;
````

## File: .gitignore
````
node_modules/
.vercel/
.env*
.DS_Store
Thumbs.db
````

## File: supabase/schema.sql
````sql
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
````

## File: README.md
````markdown
# Diffusion — Portal de Aulas de Inglês

Aplicação estática de página única (**SPA em HTML + CSS + JS puro ES5**, sem frameworks e sem etapa de build) para acompanhamento de aulas particulares e turmas de inglês (nível A1 — Unidade 1: assuntos `1A`, `1B` e `1C`), publicada na **Vercel** e integrada ao **Supabase (PostgreSQL)**.

Todo o acesso ao banco ocorre **exclusivamente por funções RPC `SECURITY DEFINER`** (`@supabase/supabase-js` servido localmente em `vendor/supabase.js` com verificação SRI `sha384` e Content Security Policy ativa), com RLS ativado em todas as tabelas e sem políticas públicas diretas. A autenticação é **própria** (tabelas `public.professores`, `public.alunos` e `public.sessoes`) — o projeto **não utiliza o Supabase Auth**.

---

## Arquitetura e regras do projeto

- **Três arquivos principais na raiz:** exatamente um `index.html`, um `style.css` e um `script.js`, além do `config.js` separado com as credenciais públicas do projeto Supabase e `vendor/supabase.js` fixado localmente.
- **Zero build:** não há `package.json`, bundlers, TypeScript nem pré-processadores.

### Estrutura de pastas

```text
ProjetoDiffusion/
├── .gitignore
├── README.md                                    # Documentação unificada do projeto
├── config.js                                    # URL e chave publicável do Supabase
├── index.html                                   # Marcação única da SPA (login, aluno e professor) + CSP
├── script.js                                    # Motor de atividades, rotas, outbox multi-aba e RPCs
├── style.css                                    # Folha de estilos única e responsiva
├── vendor/
│   └── supabase.js                              # @supabase/supabase-js@2.119.2 local (com SRI sha384)
├── audio/
│   └── README.md                                # Convenção de áudios MP3 opcionais (audio/letters, 1A..1C)
├── img/
│   └── README.md                                # Convenção de ilustrações opcionais (img/1A, 1B, 1C)
└── supabase/
    ├── schema.sql                               # Schema completo consolidado em português (até migração 007)
    ├── seed.sql                                 # Dados opcionais de demonstração (APENAS para teste)
    ├── reset_banco.sql                          # Limpeza completa de teste (protegido por trava de sessão)
    └── migrations/
        ├── 005_limpeza_legado.sql               # Limpeza de artefatos legados
        ├── 006_integridade_notas.sql            # Fase 1: integridade das notas e fim do auto-reinício
        └── 007_seguranca_e_indices.sql          # Fase 2: token_hash, convites, rate-limit por IP e índices
```

---

## Configuração do banco de dados (Supabase)

### 1. Criar ou atualizar a estrutura SQL

#### Opção A — Banco novo (do zero)
1. Crie um projeto gratuito em https://supabase.com (região recomendada: **South America — São Paulo**).
2. No menu lateral, abra **SQL Editor → New query**, cole todo o conteúdo de **`supabase/schema.sql`** e clique em **Run**.
3. *(Opcional — somente para ambiente de testes, nunca em produção)* Execute **`supabase/seed.sql`** caso queira criar a professora de demonstração (`eveline@teste.com` / senha `teste123` / chave de recuperação `TEST-TEST-TEST-TEST`) e o aluno de exemplo `ALU-104` (*Lucas Almeida*, PIN `123456`).

#### Opção B — Banco já existente (atualização sem perder dados)
Execute as migrações pendentes na ordem numérica em **SQL Editor → New query**:
1. **`supabase/migrations/005_limpeza_legado.sql`** *(se o banco veio das migrações até a `004`)*.
2. **`supabase/migrations/006_integridade_notas.sql`** *(Fase 1: blindagem de notas e reinício pelo professor)*.
3. **`supabase/migrations/007_seguranca_e_indices.sql`** *(Fase 2: `sessoes.token_hash` em SHA-256, tabela `convites`, códigos de aluno não sequenciais `ALU-XXXXX`, rate-limit com IP, índices e `VALIDATE CONSTRAINT`)*.
   - **Nota sobre `007`:** ao converter `sessoes` para `token_hash`, todas as sessões ativas são encerradas e os usuários precisarão fazer login novamente. Caso alguém tivesse entregas ou correções pendentes no `outbox` do navegador, a fila fica **pausada** (nunca descartada) e é enviada automaticamente após o novo login do mesmo usuário.

### 1.1 Gerar convite para cadastro de professor (SQL Editor)

O cadastro de novos professores (`#/cadastro-professor`) exige um código de convite de uso único. Para gerar um convite, abra **Supabase → SQL Editor → New query** e execute:

```sql
select public.admin_gerar_convite() as codigo_convite;
```

Copie o código retornado (`XXXX-XXXX-XXXX-XXXX`) e envie ao professor. A função `admin_gerar_convite()` tem `EXECUTE` revogado de `public`, `anon` e `authenticated`, funcionando apenas no SQL Editor / `service_role`.

### 2. Desativar cadastros no Supabase Auth (ação manual recomendada)

Como o Diffusion utiliza autenticação própria em `public.professores` e `public.alunos` (sem usar `auth.users`), acesse o painel do Supabase em **Authentication → Sign In / Providers** (ou **User Signups**) e **desative a opção *"Allow new users to sign up"***. Isso evita a criação de contas órfãs no serviço de Auth padrão.

### 3. Conectar o site ao Supabase (`config.js`)

1. No painel do Supabase, acesse **Project Settings → API Keys** (ou clique em **Connect**).
2. Copie a **Project URL** e a **Publishable key** (`sb_publishable_...` ou `anon`) para o arquivo `config.js`:

```js
window.DIFFUSION_CONFIG = {
  supabaseUrl: 'https://seu-projeto.supabase.co',
  supabaseKey: 'sb_publishable_sua_chave_publica'
};
```

> **Atenção:** use **somente** a chave publicável (`sb_publishable_...` / `anon`). A chave secreta (`service_role` / `sb_secret_...`) **jamais** deve ser colocada no front-end.

---

## Publicação na Vercel e execução local

- **Deploy na Vercel:** conecte o repositório Git à Vercel usando *Framework Preset = Other*, *Build Command* vazio e *Output Directory* na raiz (`.`). Qualquer commit enviado ao branch principal publica os arquivos estáticos diretamente.
- **Teste local:** sirva a raiz do repositório com qualquer servidor HTTP estático (por exemplo, `python -m http.server 8000` ou `npx serve .`) e acesse `http://localhost:8000` (necessário servir via HTTP/HTTPS por causa da CSP e do atributo `integrity` no `vendor/supabase.js`).

### Atualizar o `vendor/supabase.js` e o hash SRI

Para atualizar a versão fixada do cliente `@supabase/supabase-js` (substitua `2.119.2` pela nova versão desejada) e recalcular o hash `sha384` usado no atributo `integrity` do `index.html`:

```powershell
# PowerShell (Windows)
$ver = '2.119.2'
Invoke-WebRequest -UseBasicParsing -Uri "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@$ver/dist/umd/supabase.js" -OutFile vendor\supabase.js
$bytes = [IO.File]::ReadAllBytes((Resolve-Path vendor\supabase.js))
'sha384-' + [Convert]::ToBase64String([Security.Cryptography.SHA384]::Create().ComputeHash($bytes))
```

```bash
# Bash (Linux / macOS)
VER="2.119.2"
curl -fsSL "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@${VER}/dist/umd/supabase.js" -o vendor/supabase.js
printf "sha384-%s\n" "$(openssl dgst -sha384 -binary vendor/supabase.js | openssl base64 -A)"
```

Atualize o valor de `integrity="sha384-..."` em `index.html` com a string gerada.

---

## Fluxo de uso

### Área do Professor (`#/professor`)
- **Cadastro com convite (`#/cadastro-professor`):** criação de conta mediante **código de convite de uso único** (gerado pelo administrador via `admin_gerar_convite()`), **nome completo**, **e-mail** e **senha** (com confirmação e botão *Mostrar/Ocultar*). Ao concluir, o sistema exibe **uma única vez** a **chave de recuperação** (`XXXX-XXXX-XXXX-XXXX`), com botão de cópia.
- **Recuperação e Minha conta (`#/recuperar-senha` e `#/professor/conta`):** redefinição de senha via chave de recuperação, troca de senha atual e geração de nova chave de recuperação (tentativas erradas em *Minha conta* usam chave própria e não bloqueiam o login).
- **Isolamento e segurança:** cada professor visualiza, edita e corrige **exclusivamente** seus próprios alunos. Os tokens de sessão são gravados apenas como hash SHA-256 (`sessoes.token_hash`). O controle de tentativas combina **identificador + IP** (5 falhas / 15 min) com um teto global por conta/código (20 falhas / hora) para evitar bloqueio proposital de terceiros.
- **Gestão pedagógica em blocos:**
  - Cadastro de alunos (`#/professor/cadastrar`) com geração automática de **Código não sequencial** (`ALU-XXXXX`) e **PIN de 6 dígitos** (armazenado apenas como hash bcrypt e exibido uma única vez; códigos antigos `ALU-104`, `ALU-105` continuam funcionando normalmente).
  - Lista alfabética de alunos com busca por nome ou código (sem diferenciar maiúsculas ou acentos).
  - Fila de **Correções pendentes**, **Gabarito do Professor** e acompanhamento detalhado por unidade/assunto com exibição de uso da verificação prévia, ajuste manual de nota, envio de feedback escrito, confirmação de prática oral, botão **Liberar refação** (individual) e botão **Reiniciar este assunto do aluno** (arquiva todas as entregas do assunto em `historico_atividades`).

### Área do Aluno (`#/unidades`, `#/assuntos`, `#/licao/1A|1B|1C`)
- **Login (`#/login`):** entrada com **Código do aluno** (`ALU-XXX`) + **PIN de 6 dígitos**.
- **Atividades e envio único:** 29 atividades interativas em *Reading*, *Writing*, *Speaking* e *Listening* nos modos `graded` (avaliação imediata com até 1 verificação prévia que informa apenas o total de acertos sem revelar o gabarito), `open` (produção escrita enviada ao professor) e `practice` (prática oral/auditiva), com rascunho automático e envio único (reaberto somente pelo professor).
- **Sincronização e modo offline:** respostas e entregas usam uma fila local (`outbox`) coordenada entre abas (`storage` + `navigator.locks`), sem gravar tokens no `localStorage`. Se a sessão expirar, a fila é pausada e retomada automaticamente quando o mesmo usuário entra novamente.
- **Progressão:** assuntos e unidades desbloqueiam em sequência conforme a conclusão das atividades.

---

## Limites de caracteres

Aplicados tanto no front-end (`maxlength`, validação com `trim()`, bloqueio explícito para senhas acima de 72 caracteres sem corte silencioso e contadores visuais) quanto nas restrições `CHECK` do banco:

| Campo / contexto | Mínimo | Máximo | Contador visual | Destino no banco |
|---|---|---|---|---|
| Nome completo (professor ou aluno) | 2 | 100 | Não | `professores.nome`, `alunos.nome` |
| E-mail (professor ou aluno) | — | 254 | Não | `professores.email`, `alunos.email` |
| Senha (login, cadastro, troca e recuperação) | 6 | 72 | Não | Hash bcrypt em `professores.senha_hash` |
| Código do aluno (`ALU-XXX`) e PIN | formato atual | 20 / 6 | Não | `alunos.codigo`, hash em `alunos.pin_hash` |
| Busca de alunos (`#student-search`) | — | 100 | Não | Filtro em memória no navegador |
| Respostas curtas nas lições (`.q[type="text"]`) | — | 20 a 500 | Não | `estados_atividades.estado->'vals'` |
| Produção escrita aberta (`textarea.open-text`) | 1 | 10.000 | Sim (`0/10.000`) | `estados_atividades.estado->'vals'` |
| Feedback do professor (`textarea.teacher-feedback-input`) | — | 3.000 | Sim (`0/3.000`) | `estados_atividades.estado->>'feedback'` |

---

## Mídia opcional

- **Ilustrações (`img/`):** carregadas progressivamente via `<figure class="visual" data-src="...">` com fallback visual automático quando o arquivo não existe. Veja a convenção em [img/README.md](img/README.md).
- **Áudios gravados opcionais (`audio/`):** os botões de áudio aceitam arquivos MP3 opcionais (`data-audio="audio/..."`, incluindo letras isoladas em `audio/letters/<letra>.mp3`); quando ausentes, utilizam automaticamente a síntese de voz do navegador (*Web Speech API*). Veja a convenção em [audio/README.md](audio/README.md).

---

## Comandos úteis de administrador (SQL Editor)

```sql
-- Redefinir manualmente a senha de um professor que perdeu a chave de recuperação:
update public.professores
   set senha_hash = extensions.crypt('NovaSenhaSegura123', extensions.gen_salt('bf', 10))
 where email = 'professor@exemplo.com';

delete from public.sessoes
 where professor_id = (select id from public.professores where email = 'professor@exemplo.com');

-- Limpar bloqueios temporários de tentativas de login:
delete from public.tentativas_login;

-- Consultar visão consolidada de progresso (somente no SQL Editor;
-- não inclui acertos/total do cliente por integridade — apuração no servidor prevista na Fase 3):
select * from public.v_progresso order by aluno, assunto, atividade;
```

---

## Limitações conhecidas

- O gabarito das atividades automáticas (`data-ans`) reside no HTML estático; em cenários de avaliação formal de alto risco, a apuração pode ser migrada para uma RPC no servidor.
- As gravações de voz nas práticas de *Speaking* ficam apenas na memória da aba atual do navegador (sem envio de arquivos de áudio ao servidor).
````

## File: style.css
````css
/* ==========================================================================
 * DIFFUSION — Folha de estilos única (SPA)
 *
 * SEÇÕES:
 *   1. TOKENS DE DESIGN (:root)
 *   2. RESET, ESTRUTURA SPA & UTILITÁRIOS GLOBAIS
 *   3. CABEÇALHO GLOBAL, SESSÃO & BREADCRUMB
 *   4. LOGIN, CADASTRO DE PROFESSOR & RECUPERAÇÃO (.view-login)
 *   5. CARTÕES DE UNIDADE & ASSUNTO
 *   6. LIÇÕES, ATIVIDADES & DIÁLOGO MODAL
 *   7. PAINEL DO PROFESSOR, CONTAS & CREDENCIAIS
 *   8. RESPONSIVIDADE & ACESSIBILIDADE DE MOVIMENTO
 * ========================================================================== */


/* ==================== 1. TOKENS DE DESIGN (:root) ==================== */
:root {
  --color-primary: #1e293b;
  --color-primary-hover: #0f172a;
  --color-on-primary: #ffffff;
  --color-text: #0f172a;
  --color-muted: #475569;
  --color-bg: #f8fafc;
  --color-surface: #ffffff;
  --color-surface-alt: #f1f5f9;
  --color-border: #cbd5e1;
  --color-border-strong: #64748b;
  --color-ok: #15803d;
  --color-ok-bg: #f0fdf4;
  --color-bad: #b91c1c;
  --color-bad-bg: #fef2f2;
  --color-warn-bg: #fff7ed;
  --skill-reading: #1d4ed8;
  --skill-writing: #6d28d9;
  --skill-speaking: #9a3412;
  --skill-listening: #0f766e;
  --radius: 6px;
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 24px;
  --space-6: 32px;
  --font-base: 16px;
}


/* ==================== 2. RESET, ESTRUTURA SPA & UTILITÁRIOS GLOBAIS ==================== */
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

body {
  font-family: Arial, Helvetica, sans-serif;
  font-size: var(--font-base);
  background-color: var(--color-bg);
  color: var(--color-text);
  line-height: 1.5;
  overflow-x: hidden;
}

.view {
  display: none;
  padding: var(--space-4) var(--space-4) var(--space-6);
}

.view.active {
  display: block;
}

[hidden] {
  display: none !important;
}

.page-wrapper {
  max-width: 960px;
  margin: 0 auto;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.noscript-banner {
  background-color: var(--color-bad);
  color: var(--color-on-primary);
  padding: var(--space-3) var(--space-4);
  text-align: center;
  font-size: 15px;
  font-weight: bold;
}

.boot-loading {
  max-width: 960px;
  margin: var(--space-6) auto;
  padding: var(--space-5);
  text-align: center;
  font-size: 15px;
  font-weight: bold;
  color: var(--color-muted);
}

.view-heading {
  font-size: 24px;
  font-weight: bold;
  color: var(--color-primary);
  margin-bottom: var(--space-4);
}

.view-heading:focus,
.unit-panel-header h1:focus,
.view-login .brand-title:focus {
  outline: none;
}

.unit-block {
  display: block;
}

a:focus-visible,
button:focus-visible,
input:focus-visible,
select:focus-visible,
textarea:focus-visible,
summary:focus-visible {
  outline: 3px solid var(--color-primary);
  outline-offset: 2px;
}

.unit-panel-header button:focus-visible {
  outline: 3px solid var(--color-on-primary);
  outline-offset: 2px;
}


/* ==================== 3. CABEÇALHO GLOBAL, SESSÃO & BREADCRUMB ==================== */
.global-header {
  background-color: var(--color-surface);
  border-bottom: 1px solid var(--color-border);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  padding: var(--space-3) var(--space-4);
}

.top-bar {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: var(--space-3);
}

.brand-area {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.brand-title {
  font-size: 24px;
  font-weight: bold;
  color: var(--color-primary);
  text-decoration: none;
}

.brand-home-link:hover {
  text-decoration: underline;
}

.role-area {
  justify-self: center;
}

.role-badge {
  display: inline-block;
  font-size: 13px;
  font-weight: bold;
  text-transform: uppercase;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius);
  padding: var(--space-1) var(--space-3);
  background-color: var(--color-surface-alt);
  color: var(--color-primary);
}

.session-area {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}

.student-session {
  font-size: 14px;
  text-align: right;
  color: var(--color-text);
}

.sync-status {
  font-size: 12px;
  font-weight: bold;
}

.sync-status:empty {
  display: none;
}

.sync-ok {
  color: var(--color-ok);
}

.sync-saving {
  color: var(--color-muted);
}

.sync-offline {
  color: var(--color-bad);
}

.logout-link {
  color: var(--color-primary);
  text-decoration: underline;
  margin-left: var(--space-3);
  font-weight: bold;
}

.breadcrumb-nav {
  padding: var(--space-3) var(--space-4) 0;
}

.breadcrumb-list {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  font-size: 14px;
  color: var(--color-muted);
}

.breadcrumb-list li + li::before {
  content: "\203A";
  margin-right: var(--space-2);
  color: var(--color-muted);
}

.breadcrumb-list a {
  color: var(--color-primary);
  font-weight: bold;
  text-decoration: underline;
}

.breadcrumb-list [aria-current="page"] {
  color: var(--color-text);
  font-weight: bold;
}


/* ==================== 4. LOGIN, CADASTRO DE PROFESSOR & RECUPERAÇÃO (.view-login) ==================== */
.view-login {
  padding: var(--space-6) var(--space-4);
}

.view-login .page-wrapper {
  max-width: 820px;
  margin: 0 auto;
}

.view-login .top-header {
  text-align: center;
  padding-bottom: var(--space-4);
  margin-bottom: var(--space-5);
  border-bottom: 1px solid var(--color-border);
}

.view-login .brand-title {
  font-size: 32px;
  font-weight: bold;
  color: var(--color-primary);
  margin-bottom: var(--space-2);
}

.view-login .brand-subtitle {
  font-size: 16px;
  color: var(--color-muted);
}

.view-login .info-bar {
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-left: 4px solid var(--color-primary);
  border-radius: var(--radius);
  padding: var(--space-3) var(--space-4);
  margin-bottom: var(--space-5);
  font-size: 14px;
  color: var(--color-text);
}

.view-login .login-columns {
  display: flex;
  gap: var(--space-5);
  align-items: stretch;
}

.view-login .login-box {
  flex: 1;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: var(--space-5);
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.05);
}

.view-login .box-header {
  background-color: var(--color-primary);
  color: var(--color-surface);
  padding: var(--space-3) var(--space-4);
  margin: calc(-1 * var(--space-5)) calc(-1 * var(--space-5)) var(--space-4);
  border-radius: var(--radius) var(--radius) 0 0;
  font-size: 16px;
  font-weight: bold;
}

.view-login .login-box.student-box .box-header {
  background-color: var(--skill-reading);
}

.view-login .box-description {
  font-size: 14px;
  color: var(--color-muted);
  margin-bottom: var(--space-4);
}

.view-login .field-group {
  margin-bottom: var(--space-4);
}

.view-login label {
  display: block;
  font-size: 14px;
  font-weight: bold;
  margin-bottom: var(--space-1);
  color: var(--color-text);
}

.view-login input[type="text"],
.view-login input[type="email"],
.view-login input[type="password"] {
  width: 100%;
  padding: 10px 12px;
  font-size: 16px;
  font-family: Arial, Helvetica, sans-serif;
  background-color: var(--color-surface);
  color: var(--color-text);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius);
}

.view-login input:focus {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.view-login .code-input {
  text-transform: uppercase;
  letter-spacing: 1px;
  font-weight: bold;
}

.view-login .field-note {
  font-size: 13px;
  color: var(--color-muted);
  margin-top: var(--space-1);
}

.view-login .submit-btn {
  padding: 10px 18px;
  min-height: 44px;
  font-size: 15px;
  font-weight: bold;
  font-family: Arial, Helvetica, sans-serif;
  background-color: var(--color-primary);
  color: var(--color-surface);
  border: 1px solid var(--color-primary);
  border-radius: var(--radius);
  cursor: pointer;
}

.view-login .submit-btn:hover {
  background-color: var(--color-primary-hover);
}

.view-login .box-footer-links {
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
  font-size: 13px;
}

.view-login .box-footer-links a {
  color: var(--color-primary);
  text-decoration: underline;
  margin-right: var(--space-3);
}

.view-login .login-status {
  margin-top: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius);
  background-color: var(--color-surface-alt);
  font-size: 14px;
  font-weight: bold;
  color: var(--color-text);
}

.view-login .login-status.is-info {
  border-color: var(--color-border-strong);
  background-color: var(--color-surface-alt);
  color: var(--color-text);
}

.view-login .login-status.is-error {
  border-color: var(--color-bad);
  border-left: 4px solid var(--color-bad);
  background-color: var(--color-bad-bg);
  color: var(--color-bad);
}

.view-login .login-status.is-error::before {
  content: "\26A0\00A0";
}

.footer-subtle-link {
  color: var(--color-muted);
  text-decoration: underline;
  font-weight: bold;
  padding: var(--space-1) 2px;
}

.footer-subtle-link:hover {
  color: var(--color-primary);
}

.view-login .pin-input {
  letter-spacing: 6px;
  font-weight: bold;
}

.view-login .box-footer-links + .field-note {
  margin-top: var(--space-2);
}

.auth-check {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
  font-size: 14px;
  margin: var(--space-3) 0;
}


/* ==================== 5. CARTÕES DE UNIDADE & ASSUNTO ==================== */
.units-grid-6,
.units-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--space-4);
}

.unit-box {
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius);
  padding: var(--space-4);
  background-color: var(--color-surface);
  color: var(--color-text);
  text-align: left;
  font-family: Arial, Helvetica, sans-serif;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 165px;
  cursor: pointer;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.06);
}

.page-assuntos .unit-box,
.view-professor-aluno-unidade .unit-box {
  min-height: 175px;
}

.unit-box:hover:not(.locked):not(.soon) {
  border-color: var(--color-primary);
  background-color: var(--color-surface-alt);
}

.unit-box.locked {
  border: 1px dashed var(--color-border-strong);
  background-color: var(--color-surface-alt);
  color: var(--color-muted);
  cursor: not-allowed;
  box-shadow: none;
}

.unit-box.soon {
  border: 1px solid var(--color-border-strong);
  background-color: var(--color-surface);
  color: var(--color-muted);
  cursor: pointer;
}

.unit-box.soon:hover {
  background-color: var(--color-surface-alt);
}

.unit-top-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.unit-number {
  font-size: 13px;
  font-weight: bold;
  text-transform: uppercase;
  color: var(--color-muted);
}

.unit-status-badge {
  font-size: 13px;
  font-weight: bold;
  padding: 2px 8px;
  border-radius: var(--radius);
  border: 1px solid var(--color-border-strong);
  background-color: var(--color-surface-alt);
  color: var(--color-text);
}

.unit-status-badge.badge-progress {
  background-color: var(--skill-reading);
  border-color: var(--skill-reading);
  color: var(--color-on-primary);
}

.unit-status-badge.badge-done {
  background-color: var(--color-ok);
  border-color: var(--color-ok);
  color: var(--color-on-primary);
}

.unit-topics {
  font-size: 13px;
  font-weight: bold;
  margin-bottom: var(--space-1);
  color: var(--color-muted);
}

.page-assuntos .unit-topics,
.view-professor-aluno-unidade .unit-topics {
  margin-bottom: var(--space-2);
}

.unit-name {
  font-size: 16px;
  font-weight: bold;
  margin-bottom: var(--space-3);
  color: var(--color-text);
}

.unit-footer-info {
  font-size: 13px;
  padding-top: var(--space-2);
  border-top: 1px solid var(--color-border);
  color: var(--color-muted);
  font-weight: bold;
}


/* ==================== 6. LIÇÕES, ATIVIDADES & DIÁLOGO MODAL ==================== */
.mb-14 {
  margin-bottom: 14px;
}

.mt-4 {
  margin-top: 4px;
}

.mt-8 {
  margin-top: 8px;
}

.w-70 {
  width: 70px;
  max-width: 100%;
}

.w-80 {
  width: 80px;
  max-width: 100%;
}

.w-90 {
  width: 90px;
  max-width: 100%;
}

.w-100 {
  width: 100px;
  max-width: 100%;
}

.w-110 {
  width: 110px;
  max-width: 100%;
}

.w-130 {
  width: 130px;
  max-width: 100%;
}

.w-160 {
  width: 160px;
  max-width: 100%;
}

.w-200 {
  width: 200px;
  max-width: 100%;
}

.w-330 {
  width: 330px;
  max-width: 100%;
}

.w-430 {
  width: 430px;
  max-width: 100%;
}

.unit-panel {
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background-color: var(--color-surface);
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.05);
}

.unit-panel-header {
  background-color: var(--color-primary);
  color: var(--color-on-primary);
  padding: var(--space-5);
  border-radius: var(--radius) var(--radius) 0 0;
}

.unit-panel-header .eyebrow {
  font-size: 13px;
  font-weight: bold;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-border);
  margin-bottom: var(--space-1);
}

.unit-panel-header h2,
.unit-panel-header h1 {
  font-size: 24px;
  margin-bottom: var(--space-1);
  color: var(--color-on-primary);
}

.unit-panel-header p {
  font-size: 15px;
  color: var(--color-surface-alt);
}

.lesson-audio-bar {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.audio-ctrl-btn {
  font-family: Arial, Helvetica, sans-serif;
  font-size: 13px;
  font-weight: bold;
  padding: 6px 12px;
  background-color: var(--color-surface);
  color: var(--color-primary);
  border: 1px solid var(--color-on-primary);
  border-radius: var(--radius);
  cursor: pointer;
}

.audio-ctrl-btn:hover {
  background-color: var(--color-surface-alt);
}

.audio-ctrl-btn[aria-pressed="true"] {
  background-color: var(--skill-listening);
  color: var(--color-on-primary);
  border-color: var(--color-on-primary);
}

.jump-activities-btn {
  margin-left: auto;
}

/* Blocos visuais independentes nas páginas de lição (.view-licao) */
.view-licao .unit-panel {
  border: none;
  background-color: transparent;
  box-shadow: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.view-licao .unit-panel-header {
  border-radius: var(--radius);
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.06);
}

.view-licao .lesson-section-card {
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background-color: var(--color-surface);
  padding: var(--space-5);
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.05);
}

.view-licao .lesson-section-card .topics-grid {
  margin-bottom: 0;
}

.view-licao .lesson-section-card details.support-material {
  margin-bottom: 0;
}

.view-licao .lesson-activities-section {
  padding: 0;
}

.view-licao .lesson-activities-head {
  padding: var(--space-5);
  border-bottom: 1px solid var(--color-border);
  border-radius: var(--radius) var(--radius) 0 0;
}

.draft-saved-note {
  display: inline-block;
  font-size: 12px;
  font-style: italic;
  color: var(--color-muted);
}

.practice-disabled-note {
  width: 100%;
  font-size: 13px;
  color: var(--color-muted);
  margin-top: 2px;
}

.section-title {
  font-size: 14px;
  font-weight: bold;
  text-transform: uppercase;
  color: var(--color-primary);
  border-bottom: 1px solid var(--color-border);
  padding-bottom: var(--space-1);
  margin-bottom: var(--space-3);
}

.intro-text {
  font-size: var(--font-base);
  margin-bottom: var(--space-4);
}

.intro-text p + p {
  margin-top: var(--space-2);
}

.topics-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: var(--space-3);
  margin-bottom: var(--space-4);
}

.topic-box {
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background-color: var(--color-surface);
  overflow: hidden;
}

.topic-box h3 {
  font-size: 13px;
  font-weight: bold;
  text-transform: uppercase;
  background-color: var(--color-surface-alt);
  color: var(--color-primary);
  border-bottom: 1px solid var(--color-border);
  padding: var(--space-2) var(--space-3);
}

.topic-box .topic-body {
  padding: var(--space-3);
  font-size: 15px;
}

.topic-box ul {
  margin-left: 18px;
}

.topic-box li {
  margin-bottom: var(--space-1);
}

details.support-material {
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius);
  background-color: var(--color-surface);
  margin-bottom: var(--space-4);
}

details.support-material > summary {
  cursor: pointer;
  font-size: 14px;
  font-weight: bold;
  background-color: var(--color-surface-alt);
  color: var(--color-primary);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius);
}

details.support-material[open] > summary {
  border-bottom: 1px solid var(--color-border);
  border-radius: var(--radius) var(--radius) 0 0;
}

.support-material-body {
  padding: var(--space-4);
}

figure.visual {
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background-color: var(--color-surface-alt);
  padding: var(--space-3);
  margin-bottom: var(--space-3);
  text-align: center;
}

figure.visual img {
  max-width: 100%;
  height: auto;
  display: block;
  margin: 0 auto var(--space-2);
  border-radius: var(--radius);
}

.visual-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  padding: var(--space-4) var(--space-2);
  border: 1px dashed var(--color-border-strong);
  border-radius: var(--radius);
  background-color: var(--color-surface);
  margin-bottom: var(--space-2);
}

.visual-placeholder-icon {
  font-size: 28px;
  line-height: 1.2;
}

.visual-placeholder-note {
  font-size: 13px;
  color: var(--color-muted);
  font-weight: bold;
}

figure.visual figcaption {
  font-size: 13px;
  color: var(--color-muted);
}

.table-scroll {
  width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  margin-top: var(--space-1);
}

.table-scroll + .table-scroll {
  margin-top: var(--space-2);
}

.contractions {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
}

.contractions th,
.contractions td {
  border: 1px solid var(--color-border);
  padding: 6px 10px;
  text-align: left;
}

.contractions th {
  background-color: var(--color-primary);
  color: var(--color-on-primary);
  font-size: 13px;
  text-transform: uppercase;
}

.teacher-note {
  font-size: 14px;
  background-color: var(--color-surface-alt);
  border-left: 4px solid var(--color-primary);
  border-radius: 0 var(--radius) var(--radius) 0;
  padding: var(--space-2) var(--space-3);
  margin-top: var(--space-2);
}

details.dict {
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background-color: var(--color-surface);
  margin-top: var(--space-3);
}

details.dict > summary {
  cursor: pointer;
  font-size: 13px;
  font-weight: bold;
  text-transform: uppercase;
  background-color: var(--color-surface-alt);
  color: var(--color-primary);
  padding: var(--space-2) var(--space-3);
}

details.dict[open] > summary {
  border-bottom: 1px solid var(--color-border);
}

details.dict > .table-scroll,
details.dict > table,
details.dict > .teacher-note {
  margin: var(--space-2) var(--space-3);
  width: calc(100% - 2 * var(--space-3));
}

details.mini {
  font-size: 14px;
}

details.mini > summary {
  cursor: pointer;
  font-size: 13px;
  color: var(--color-primary);
  text-decoration: underline;
  font-weight: bold;
}

.skills-overview {
  display: flex;
  flex-wrap: wrap;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background-color: var(--color-surface-alt);
  margin-top: var(--space-1);
}

.skill-overview-item {
  flex: 1;
  min-width: 180px;
  padding: var(--space-3);
  border-right: 1px solid var(--color-border);
  font-size: 14px;
}

.skill-overview-item:last-child {
  border-right: none;
}

.skill-overview-item strong {
  display: block;
  font-size: 13px;
  text-transform: uppercase;
  margin-bottom: 2px;
  color: var(--color-primary);
}

.lesson-sticky-bar {
  position: sticky;
  top: 0;
  z-index: 20;
  background-color: var(--color-surface);
  box-shadow: 0 2px 4px rgba(15, 23, 42, 0.06);
}

.lesson-progress {
  padding: var(--space-3) var(--space-4);
  background-color: var(--color-surface);
  border-bottom: 1px solid var(--color-border);
}

.lesson-progress-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-1);
  font-size: 13px;
  font-weight: bold;
}

.lesson-progress-label {
  text-transform: uppercase;
  color: var(--color-muted);
}

.lesson-progress-track {
  width: 100%;
  height: 10px;
  background-color: var(--color-surface-alt);
  border: 1px solid var(--color-border-strong);
  border-radius: 999px;
  overflow: hidden;
}

.lesson-progress-fill {
  height: 100%;
  width: 0%;
  background-color: var(--color-ok);
}

.filters-container {
  background-color: var(--color-surface-alt);
  border-bottom: 1px solid var(--color-border);
  padding: var(--space-3) var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.filter-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.filter-title {
  font-size: 13px;
  font-weight: bold;
  text-transform: uppercase;
  color: var(--color-primary);
  margin-right: var(--space-1);
}

.filter-btn {
  padding: 6px 12px;
  font-size: 13px;
  font-family: Arial, Helvetica, sans-serif;
  font-weight: bold;
  background-color: var(--color-surface);
  color: var(--color-text);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius);
  cursor: pointer;
}

.filter-btn:hover {
  background-color: var(--color-bg);
}

.filter-btn.active {
  background-color: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-on-primary);
}

.filter-btn.active[data-filter-skill="reading"] {
  background-color: var(--skill-reading);
  border-color: var(--skill-reading);
}

.filter-btn.active[data-filter-skill="writing"] {
  background-color: var(--skill-writing);
  border-color: var(--skill-writing);
}

.filter-btn.active[data-filter-skill="speaking"] {
  background-color: var(--skill-speaking);
  border-color: var(--skill-speaking);
}

.filter-btn.active[data-filter-skill="listening"] {
  background-color: var(--skill-listening);
  border-color: var(--skill-listening);
}

.filter-info {
  font-size: 13px;
  color: var(--color-muted);
}

.activity-list {
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.activity-card {
  border: 1px solid var(--color-border);
  border-left: 5px solid var(--color-primary);
  border-radius: var(--radius);
  background-color: var(--color-surface);
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
}

.activity-card[data-skill="reading"] {
  border-left-color: var(--skill-reading);
}

.activity-card[data-skill="writing"] {
  border-left-color: var(--skill-writing);
}

.activity-card[data-skill="speaking"] {
  border-left-color: var(--skill-speaking);
}

.activity-card[data-skill="listening"] {
  border-left-color: var(--skill-listening);
}

.activity-card.hidden {
  display: none;
}

.card-head {
  padding: var(--space-4);
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-4);
}

.activity-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: var(--space-2);
}

.tag {
  font-size: 13px;
  font-weight: bold;
  padding: 2px 8px;
  border-radius: var(--radius);
  border: 1px solid var(--color-border-strong);
}

.tag-lesson {
  background-color: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-on-primary);
}

.tag-skill {
  background-color: var(--color-surface);
  color: var(--color-text);
}

.activity-card[data-skill="reading"] .tag-skill {
  background-color: var(--skill-reading);
  border-color: var(--skill-reading);
  color: var(--color-on-primary);
}

.activity-card[data-skill="writing"] .tag-skill {
  background-color: var(--skill-writing);
  border-color: var(--skill-writing);
  color: var(--color-on-primary);
}

.activity-card[data-skill="speaking"] .tag-skill {
  background-color: var(--skill-speaking);
  border-color: var(--skill-speaking);
  color: var(--color-on-primary);
}

.activity-card[data-skill="listening"] .tag-skill {
  background-color: var(--skill-listening);
  border-color: var(--skill-listening);
  color: var(--color-on-primary);
}

.tag-mode {
  background-color: var(--color-surface-alt);
  color: var(--color-text);
}

.tag-status-done {
  background-color: var(--color-ok-bg);
  border-color: var(--color-ok);
  color: var(--color-ok);
}

.activity-title {
  font-size: 17px;
  font-weight: bold;
  margin-bottom: var(--space-1);
  color: var(--color-text);
}

.activity-desc {
  font-size: 14px;
  color: var(--color-muted);
}

.activity-action {
  min-width: 165px;
  text-align: right;
}

.btn-action {
  display: inline-block;
  width: 100%;
  padding: 9px 14px;
  font-size: 14px;
  font-weight: bold;
  font-family: Arial, Helvetica, sans-serif;
  text-align: center;
  text-decoration: none;
  border: 1px solid var(--color-primary);
  border-radius: var(--radius);
  cursor: pointer;
}

.btn-primary {
  background-color: var(--color-primary);
  color: var(--color-on-primary);
}

.btn-primary:hover:not(:disabled) {
  background-color: var(--color-primary-hover);
}

.btn-secondary {
  background-color: var(--color-surface);
  color: var(--color-primary);
}

.btn-secondary:hover:not(:disabled) {
  background-color: var(--color-surface-alt);
}

button.btn-action:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.btn-inline {
  width: auto;
}

.single-attempt-note {
  display: block;
  font-size: 13px;
  color: var(--color-muted);
  margin-top: var(--space-1);
}

.empty-filter-msg {
  display: none;
  padding: var(--space-5);
  border: 1px dashed var(--color-border-strong);
  border-radius: var(--radius);
  text-align: center;
  font-size: 14px;
  color: var(--color-muted);
}

.activity-panel {
  display: none;
  border-top: 1px solid var(--color-border);
  background-color: var(--color-bg);
  padding: var(--space-4);
  border-radius: 0 0 var(--radius) var(--radius);
}

.activity-card.open .activity-panel {
  display: block;
}

.ex {
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: var(--space-4);
  margin-bottom: var(--space-3);
}

.ex-title {
  font-size: 14px;
  font-weight: bold;
  text-transform: uppercase;
  color: var(--color-primary);
  border-bottom: 1px solid var(--color-border);
  padding-bottom: var(--space-1);
  margin-bottom: var(--space-2);
}

.ex-instr {
  font-size: 14px;
  color: var(--color-muted);
  margin-bottom: var(--space-3);
}

.ex-list {
  margin-left: 22px;
  font-size: var(--font-base);
}

.ex-list li {
  margin-bottom: var(--space-3);
  line-height: 1.85;
}

.paper {
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background-color: var(--color-surface-alt);
  padding: var(--space-3) var(--space-4);
  font-size: 15px;
  margin-bottom: var(--space-3);
}

.paper p + p {
  margin-top: var(--space-2);
}

.paper-title {
  font-weight: bold;
  text-align: center;
  border-bottom: 1px solid var(--color-border-strong);
  padding-bottom: var(--space-1);
  margin-bottom: var(--space-2);
  color: var(--color-primary);
}

.activity-panel input[type="text"],
.activity-panel select,
.activity-panel textarea {
  font-family: Arial, Helvetica, sans-serif;
  font-size: 15px;
  padding: 5px 8px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius);
  background-color: var(--color-surface);
  color: var(--color-text);
  max-width: 100%;
}

.activity-panel textarea.open-text {
  display: block;
  width: 100%;
  min-height: 120px;
  padding: var(--space-2) var(--space-3);
  line-height: 1.5;
  resize: vertical;
  margin-bottom: var(--space-2);
}

.char-counter {
  display: block;
  text-align: right;
  font-size: 12px;
  color: var(--color-muted);
  margin-top: 4px;
  font-variant-numeric: tabular-nums;
}

.char-counter-limit {
  color: var(--color-bad);
  font-weight: bold;
}

.activity-panel textarea:disabled,
.activity-panel input:disabled,
.activity-panel select:disabled {
  background-color: var(--color-surface-alt);
  color: var(--color-text);
}

.activity-panel input[type="text"]:focus,
.activity-panel select:focus,
.activity-panel textarea:focus,
.chip:focus,
.listen-btn:focus {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.opt {
  display: inline-block;
  font-weight: normal;
  font-size: 15px;
  margin: 0 var(--space-3) 0 0;
}

.opt input {
  margin-right: 4px;
}

.listen-btn {
  font-family: Arial, Helvetica, sans-serif;
  font-size: 13px;
  font-weight: bold;
  padding: 4px 10px;
  background-color: var(--color-surface);
  color: var(--color-primary);
  border: 1px solid var(--color-primary);
  border-radius: var(--radius);
  cursor: pointer;
}

.listen-btn:hover:not(:disabled) {
  background-color: var(--color-primary);
  color: var(--color-on-primary);
}

.tts-note {
  font-size: 13px;
  margin-top: var(--space-2);
  border-left: 3px solid var(--color-primary);
  padding-left: var(--space-2);
  color: var(--color-muted);
}

.q-ok {
  border-color: var(--color-ok) !important;
  outline: 2px solid var(--color-ok);
  outline-offset: 1px;
  background-color: var(--color-ok-bg) !important;
}

.q-bad {
  border-color: var(--color-bad) !important;
  outline: 2px dashed var(--color-bad);
  outline-offset: 1px;
  background-color: var(--color-bad-bg) !important;
}

.fb {
  display: inline-block;
  font-size: 13px;
  font-weight: bold;
  margin-left: 6px;
  padding: 2px 8px;
  border-radius: var(--radius);
}

.fb-ok {
  background-color: var(--color-ok-bg);
  color: var(--color-ok);
  border: 1px solid var(--color-ok);
}

.fb-bad {
  background-color: var(--color-bad);
  color: var(--color-on-primary);
}

.result-box {
  border: 1px solid var(--color-primary);
  border-left: 4px solid var(--color-primary);
  border-radius: var(--radius);
  background-color: var(--color-surface);
  padding: var(--space-3) var(--space-4);
  font-size: 15px;
  font-weight: bold;
  margin-top: var(--space-3);
}

.panel-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.panel-actions .btn-action {
  width: auto;
}

.panel-actions .single-attempt-note {
  display: inline-block;
  margin-top: 0;
  margin-left: var(--space-1);
}

.agenda td:first-child {
  font-weight: bold;
}

.chk-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.chk {
  font-weight: normal;
  font-size: 15px;
  margin: 0;
}

.chk input {
  margin-right: 6px;
}

.num-grid {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.num-card {
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  text-align: center;
  padding: var(--space-2) var(--space-1);
  background-color: var(--color-surface-alt);
}

.num-big {
  font-size: 22px;
  font-weight: bold;
  margin-bottom: 4px;
}

.word-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: var(--space-2) var(--space-4);
}

.word-row {
  font-size: 15px;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.word {
  font-weight: bold;
  min-width: 82px;
}

.chip {
  font-family: Arial, Helvetica, sans-serif;
  font-size: 15px;
  padding: 5px 11px;
  border: 1px solid var(--color-border-strong);
  background-color: var(--color-surface);
  color: var(--color-text);
  border-radius: var(--radius);
  cursor: pointer;
  margin-right: 4px;
}

.chip:hover {
  background-color: var(--color-surface-alt);
}

.chip.sel {
  background-color: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-on-primary);
}

.stress.locked .chip,
.multi.locked .chip {
  cursor: default;
}

.sent-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: var(--space-3);
  font-size: 15px;
}

.compass {
  border-collapse: collapse;
  margin: var(--space-1) 0 var(--space-3) 0;
  max-width: 100%;
}

.compass td {
  border: 1px solid var(--color-border-strong);
  padding: 6px 10px;
  text-align: center;
  background-color: var(--color-surface);
  min-width: 88px;
}

.compass td:empty {
  border: none;
  background: none;
}

.compass .cp-center {
  font-size: 22px;
  background-color: var(--color-surface-alt);
}

.compass .cp-letter {
  display: block;
  font-size: 13px;
  font-weight: bold;
  margin-bottom: 3px;
}

.club-map {
  border-collapse: collapse;
  margin: var(--space-1) 0 var(--space-3) 0;
  font-size: 14px;
  max-width: 100%;
}

.club-map td {
  border: 1px solid var(--color-border-strong);
  padding: 8px 12px;
  text-align: center;
  min-width: 96px;
  background-color: var(--color-surface-alt);
  font-weight: bold;
}

.club-map td:empty {
  border: none;
  background: none;
}

.msg {
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: var(--space-3) var(--space-4);
  margin-bottom: var(--space-3);
  background-color: var(--color-surface-alt);
}

.msg-title {
  font-weight: bold;
  font-size: 14px;
  margin-bottom: var(--space-2);
}

.recorder-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.recorder-controls .btn-action {
  width: auto;
}

.rec-status {
  font-size: 14px;
  font-weight: bold;
  color: var(--color-primary);
}

.rec-player {
  display: block;
  margin-top: var(--space-2);
  max-width: 100%;
}

.lesson-pager {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3);
  margin-top: var(--space-5);
}

.lesson-pager .pager-btn {
  width: auto;
  min-width: 200px;
}

.page-footer {
  margin-top: var(--space-6);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
  text-align: center;
  font-size: 13px;
  color: var(--color-muted);
}

.reset-link {
  background: none;
  border: none;
  padding: var(--space-1) var(--space-2);
  color: var(--color-muted);
  text-decoration: underline;
  cursor: pointer;
  font-size: 13px;
  font-family: Arial, Helvetica, sans-serif;
}

.app-dialog {
  margin: auto;
  padding: 0;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius);
  background-color: var(--color-surface);
  color: var(--color-text);
  max-width: 440px;
  width: calc(100% - 32px);
  box-shadow: 0 10px 25px rgba(15, 23, 42, 0.2);
}

.app-dialog::backdrop {
  background-color: rgba(15, 23, 42, 0.5);
}

.app-dialog-box {
  padding: var(--space-5);
}

.app-dialog-title {
  font-size: 16px;
  font-weight: bold;
  text-transform: uppercase;
  color: var(--color-primary);
  border-bottom: 1px solid var(--color-border);
  padding-bottom: var(--space-2);
  margin-bottom: var(--space-3);
}

.app-dialog-msg {
  font-size: 15px;
  margin-bottom: var(--space-4);
}

.app-dialog-actions {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.app-dialog-actions .btn-action {
  width: auto;
  min-height: 44px;
}


/* ==================== 7. PAINEL DO PROFESSOR, CONTAS & CREDENCIAIS ==================== */
.professor-lead {
  font-size: 15px;
  color: var(--color-muted);
  margin-bottom: var(--space-4);
}

.teacher-box-h2 {
  font-size: 14px;
  font-weight: bold;
  text-transform: uppercase;
  background-color: var(--color-surface-alt);
  color: var(--color-primary);
  border-bottom: 1px solid var(--color-border);
  padding: var(--space-2) var(--space-3);
}

.teacher-sub-h3 {
  font-size: 14px;
  font-weight: bold;
  text-transform: uppercase;
  color: var(--color-primary);
  border-bottom: 1px solid var(--color-border);
  padding-bottom: var(--space-1);
  margin-bottom: var(--space-2);
}

.teacher-open-item {
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  padding: var(--space-3) var(--space-4);
  background-color: var(--color-bg);
  margin-bottom: var(--space-3);
}

.teacher-open-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.teacher-feedback-label {
  display: block;
  font-size: 14px;
  font-weight: bold;
  margin: var(--space-2) 0 var(--space-1);
}

.teacher-feedback-input {
  display: block;
  width: 100%;
  min-height: 85px;
  padding: var(--space-2) var(--space-3);
  font-family: Arial, Helvetica, sans-serif;
  font-size: 15px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius);
  background-color: var(--color-surface);
  color: var(--color-text);
  resize: vertical;
  margin-bottom: var(--space-2);
}

.teacher-feedback-input + .char-counter {
  margin-top: calc(-1 * var(--space-2) + 4px);
  margin-bottom: var(--space-2);
}

.teacher-feedback-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.teacher-feedback-actions .btn-action {
  width: auto;
}

.feedback-saved-msg {
  font-size: 13px;
  font-weight: bold;
  color: var(--color-ok);
}

.feedback-saved-msg.is-saving {
  color: var(--color-muted);
}

.feedback-saved-msg.is-offline {
  color: var(--skill-speaking);
}

.teacher-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
}

.teacher-header-row .view-heading {
  margin-bottom: 0;
}

.teacher-refresh-btn {
  min-height: 44px;
  white-space: nowrap;
}

.teacher-empty-msg {
  padding: var(--space-5);
  border: 1px dashed var(--color-border-strong);
  border-radius: var(--radius);
  background-color: var(--color-surface);
  text-align: center;
  font-size: 15px;
  color: var(--color-muted);
}

.teacher-feedback-display {
  margin-top: var(--space-2);
  padding-top: var(--space-2);
  border-top: 1px solid var(--color-border);
  font-weight: normal;
}

.teacher-form .field-group {
  margin-bottom: var(--space-3);
}

.teacher-form label {
  display: block;
  font-size: 14px;
  font-weight: bold;
  margin-bottom: var(--space-1);
}

.teacher-form input,
.teacher-search {
  width: 100%;
  padding: 10px 12px;
  font-size: 16px;
  font-family: Arial, Helvetica, sans-serif;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius);
  background-color: var(--color-surface);
  color: var(--color-text);
}

.teacher-form input {
  max-width: 420px;
}

.teacher-form .btn-action {
  width: auto;
}

.form-msg {
  margin-top: var(--space-2);
  font-size: 14px;
  font-weight: bold;
  color: var(--color-ok);
}

.form-msg-error {
  color: var(--color-bad);
}

.teacher-search {
  margin-bottom: var(--space-2);
}

.teacher-student-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.student-letter {
  font-size: 13px;
  font-weight: bold;
  color: var(--color-muted);
  border-bottom: 1px solid var(--color-border);
  padding-top: var(--space-2);
}

.student-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  color: var(--color-text);
  text-decoration: none;
}

.student-row:hover {
  border-color: var(--color-primary);
  background: var(--color-surface-alt);
}

.student-row:focus-visible {
  outline: 3px solid var(--color-primary);
  outline-offset: 2px;
}

.student-row-main {
  display: flex;
  flex-direction: column;
}

.student-row-meta {
  font-size: 13px;
  color: var(--color-muted);
}

.student-row-side {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.mini-track {
  display: inline-block;
  width: 120px;
  height: 8px;
  background: var(--color-surface-alt);
  border: 1px solid var(--color-border-strong);
  border-radius: 999px;
  overflow: hidden;
}

.mini-fill {
  display: block;
  height: 100%;
  background: var(--color-ok);
}

.tag-pending {
  background: var(--color-warn-bg);
  border-color: var(--skill-speaking);
  color: var(--skill-speaking);
}

.stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: var(--space-3);
  margin-bottom: var(--space-4);
}

.stat-card {
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  padding: var(--space-3);
}

.stat-label {
  display: block;
  font-size: 12px;
  font-weight: bold;
  text-transform: uppercase;
  color: var(--color-muted);
}

.stat-value {
  font-size: 17px;
  color: var(--color-primary);
}

.skill-bar-row {
  display: grid;
  grid-template-columns: 80px 1fr 70px;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
  font-size: 14px;
}

.skill-bar-row .mini-track {
  width: 100%;
}

.review-body {
  padding: var(--space-3);
}

.cell-ok {
  color: var(--color-ok);
  font-weight: bold;
}

.cell-bad {
  color: var(--color-bad);
  font-weight: bold;
}

.teacher-score-input {
  width: 100px;
  padding: 6px 8px;
  font-size: 15px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius);
  margin-bottom: var(--space-2);
}

.back-link {
  display: inline-block;
  margin-bottom: var(--space-3);
  color: var(--color-primary);
  font-weight: bold;
}

/* Blocos do painel do professor e navegação por aluno */

.teacher-hub-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  gap: var(--space-4);
  margin-bottom: var(--space-4);
}

.teacher-hub-grid .unit-box {
  width: 100%;
}

.block-pending {
  display: inline-block;
  margin-top: var(--space-2);
  align-self: flex-start;
}

.form-msg-link {
  font-weight: bold;
  color: var(--color-primary);
}

.teacher-lesson-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin: var(--space-3) 0;
}

.teacher-lesson-list .teacher-open-item {
  margin-bottom: 0;
}

#student-home .units-grid-6,
#student-unit .units-grid-3 {
  margin-top: var(--space-3);
  margin-bottom: var(--space-4);
}

/* Credenciais de uso único, alertas e alternância de senha */

.credential-wrap {
  margin-top: var(--space-3);
}

.credential-card {
  border: 2px dashed var(--color-primary);
  border-radius: var(--radius);
  background: var(--color-surface);
  padding: var(--space-4);
  margin: var(--space-3) 0;
  max-width: 520px;
}

.credential-title {
  display: block;
  font-size: 15px;
  margin-bottom: var(--space-2);
  color: var(--color-primary);
}

.credential-list {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: var(--space-1) var(--space-3);
  margin-bottom: var(--space-3);
  font-size: 15px;
}

.credential-list dt {
  font-weight: bold;
  color: var(--color-muted);
}

.credential-list dd {
  margin: 0;
  word-break: break-all;
}

.credential-value {
  font-family: Consolas, "Courier New", monospace;
  font-size: 17px;
  font-weight: bold;
  letter-spacing: 1px;
  color: var(--color-text);
}

.credential-note {
  font-size: 13px;
  font-weight: bold;
  color: var(--color-bad);
  margin-bottom: var(--space-2);
}

.warn-box {
  border: 1px solid var(--skill-speaking);
  background: var(--color-warn-bg);
  color: var(--skill-speaking);
  border-radius: var(--radius);
  padding: var(--space-3) var(--space-4);
  font-size: 14px;
  font-weight: bold;
  margin-bottom: var(--space-4);
}

.pwd-field-wrap {
  display: flex;
  align-items: stretch;
  gap: var(--space-2);
  width: 100%;
}

.teacher-form .pwd-field-wrap {
  max-width: 420px;
}

.pwd-field-wrap input {
  flex: 1;
  min-width: 0;
  max-width: none;
}

.pwd-toggle-btn {
  padding: 0 12px;
  min-height: 44px;
  font-size: 13px;
  font-weight: bold;
  font-family: Arial, Helvetica, sans-serif;
  background-color: var(--color-surface-alt);
  color: var(--color-primary);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius);
  cursor: pointer;
  white-space: nowrap;
}

.pwd-toggle-btn:hover {
  background-color: var(--color-border);
}


/* ==================== 8. RESPONSIVIDADE & ACESSIBILIDADE DE MOVIMENTO ==================== */
@media (max-width: 820px) {
  .units-grid-6,
  .units-grid-3 {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 720px) {
  .top-bar {
    grid-template-columns: 1fr;
    justify-items: start;
    gap: var(--space-2);
  }

  .role-area {
    justify-self: start;
  }

  .student-session {
    text-align: left;
  }

  .topics-grid {
    grid-template-columns: 1fr;
  }

  .jump-activities-btn {
    margin-left: 0;
  }

  .listen-btn,
  .chip,
  .filter-btn,
  .btn-action,
  .audio-ctrl-btn {
    min-height: 44px;
    min-width: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .session-area {
    align-items: flex-start;
  }
}

@media (max-width: 680px) {
  .view-login .login-columns {
    flex-direction: column;
  }
}

@media (max-width: 560px) {
  .units-grid-6,
  .units-grid-3 {
    grid-template-columns: 1fr;
  }

  .student-row-side {
    width: 100%;
  }

  .mini-track {
    flex: 1;
  }

  .view {
    padding: var(--space-3) var(--space-3) var(--space-5);
  }

  .unit-panel-header,
  .view-licao .lesson-section-card,
  .view-licao .lesson-activities-head,
  .support-material-body,
  .activity-list,
  .activity-panel,
  .ex {
    padding: var(--space-3);
  }

  .view-licao .lesson-activities-section {
    padding: 0;
  }

  .card-head {
    flex-direction: column;
    padding: var(--space-3);
  }

  .activity-action {
    width: 100%;
    min-width: 0;
    text-align: left;
  }

  .activity-action .btn-action {
    width: 100%;
  }

  .skill-overview-item {
    min-width: 100%;
    border-right: none;
    border-bottom: 1px solid var(--color-border);
  }

  .skill-overview-item:last-child {
    border-bottom: none;
  }

  .num-grid {
    grid-template-columns: repeat(3, 1fr);
  }

  .word-grid {
    grid-template-columns: 1fr;
  }

  .w-200,
  .w-330,
  .w-430 {
    width: 100%;
    display: block;
    margin-top: 4px;
  }

  .panel-actions .btn-action {
    width: 100%;
  }

  .panel-actions .single-attempt-note {
    display: block;
    margin-left: 0;
    margin-top: var(--space-1);
  }

  .lesson-pager .pager-btn {
    width: 100%;
    min-width: 0;
  }

  .compass,
  .club-map {
    width: 100%;
  }

  .compass td,
  .club-map td {
    min-width: 0;
    padding: 6px 4px;
  }

  .compass input {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
````

## File: script.js
````javascript
(function () {
  'use strict';

  /* ==========================================================================
   * DIFFUSION — Aplicação SPA (HTML + CSS + JS puro em ES5)
   *
   * ÍNDICE DE SEÇÕES:
   *   1. CONFIGURAÇÃO, CONSTANTES & UTILITÁRIOS GERAIS
   *   2. SESSÃO, CACHE, FILA OFFLINE (OUTBOX) & RPCs SUPABASE
   *   3. COMPONENTES DE UI (DIÁLOGO, SENHA, CREDENCIAIS & CABEÇALHO)
   *   4. MÍDIA & ACESSIBILIDADE (SELECTS, FIGURAS, TTS & GRAVAÇÃO)
   *   5. MOTOR DE LIÇÕES & ATIVIDADES DO ALUNO
   *   6. PAINEL DO PROFESSOR (ALUNOS, PROGRESSO & CORREÇÕES)
   *   7. AUTENTICAÇÃO & ROTEAMENTO SPA POR HASH
   *   8. INICIALIZAÇÃO
   * ========================================================================== */


  /* ==================== 1. CONFIGURAÇÃO, CONSTANTES & UTILITÁRIOS GERAIS ==================== */
  var MIGRATION_KEY = 'diffusion_v2_migrated';
  var SESSION_KEY = 'diffusion_v2_db_session';
  var OUTBOX_KEY = 'diffusion_v2_db_outbox';
  var CACHE_KEY = 'diffusion_v2_db_cache';
  var TEACHER_REVIEW_FIELDS = ['feedback', 'teacherScore', 'teacherConfirmed', 'reviewedAt'];

  var NAME_MIN_LEN = 2;
  var NAME_MAX_LEN = 100;
  var EMAIL_MAX_LEN = 254;
  var PASSWORD_MIN_LEN = 6;
  var PASSWORD_MAX_LEN = 72;
  var SEARCH_MAX_LEN = 100;
  var SHORT_ANSWER_MAX_LEN = 500;
  var OPEN_ANSWER_MAX_LEN = 10000;
  var FEEDBACK_MAX_LEN = 3000;

  var LESSON_ORDER = ['1A', '1B', '1C'];
  var SKILL_LABELS = { reading: 'Reading', writing: 'Writing', speaking: 'Speaking', listening: 'Listening' };
  var MODE_LABELS = { graded: 'Avaliada', open: 'Produ\u00E7\u00E3o escrita', practice: 'Pr\u00E1tica em aula' };

  var UNITS_META = [
    { num: 1, btnId: 'box-u1', lessons: ['1A', '1B', '1C'] },
    { num: 2, btnId: 'box-u2', lessons: [] },
    { num: 3, btnId: 'box-u3', lessons: [] },
    { num: 4, btnId: 'box-u4', lessons: [] },
    { num: 5, btnId: 'box-u5', lessons: [] },
    { num: 6, btnId: 'box-u6', lessons: [] }
  ];

  var OPT_LISTS = {
    'pronouns': ['I', 'You', 'He', 'She', 'It', 'We', 'They'],
    'days': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    'vowels-1a': [
      ['i1', '/\u026A/ (in)'],
      ['i2', '/i/ (me)'],
      ['ae', '/\u00E6/ (cat)'],
      ['e', '/\u025B/ (bed)'],
      ['ei', '/e\u026A/ (cake)'],
      ['ai', '/a\u026A/ (like)']
    ],
    'countries-1b': ['Japan', 'Japanese', 'Canada', 'Canadian', 'Peru', 'Peruvian', 'Brazil', 'Brazilian'],
    'cardinals': ['north', 'east', 'south', 'west'],
    'continents': ['Africa', 'Asia', 'Australia', 'Europe', 'North America', 'South America'],
    'short-answers': [
      'Yes, I am.',
      "No, I'm not.",
      'Yes, he is.',
      "No, he isn't.",
      'Yes, she is.',
      "No, she isn't.",
      'Yes, it is.',
      "No, it isn't.",
      'Yes, they are.',
      "No, they aren't."
    ],
    'sounds-1b': [
      ['ch', '/t\u0283/ (chair)'],
      ['sh', '/\u0283/ (ship)'],
      ['j', '/d\u0292/ (jam)']
    ],
    'possessives': ['my', 'your', 'his', 'her', 'its', 'our', 'their'],
    'classroom-objects': ['board', 'chair', 'computer', 'desk', 'door', 'picture', 'table', 'wall', 'window'],
    'teacher-phrases': [
      'Open your books, please.',
      'Go to page 14.',
      'Look at the board.',
      'Work in pairs.',
      'Turn off your cell phone.',
      'Stand up, please.'
    ],
    'student-phrases': [
      "Sorry I'm late.",
      'Can you repeat that, please?',
      'How do you spell it?',
      'What page is it?',
      "I don't understand.",
      'What\'s "arm\u00E1rio" in English?'
    ],
    'its-choice': ['its', "it's"],
    'alpha-sounds': [
      ['ei', '/e\u026A/ (A, train)'],
      ['i', '/i/ (B, tree)'],
      ['e', '/\u025B/ (F, egg)'],
      ['ai', '/a\u026A/ (I, bike)'],
      ['ou', '/o\u028A/ (O, phone)'],
      ['u', '/u/ (Q, boot)'],
      ['ar', '/\u0251r/ (R, car)']
    ]
  };

  /* ---------- Utilitários gerais, DOM e validações de formulário ---------- */
  function cloneJson(obj) {
    return obj == null ? null : JSON.parse(JSON.stringify(obj));
  }
  function stateKey(code, lesson, activity) {
    return code + '|' + lesson + '|' + activity;
  }
  function readJsonKey(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function writeJsonKey(key, value) {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function formatDate(iso) {
    var d = iso ? new Date(iso) : null;
    return d && !isNaN(d.getTime()) ? d.toLocaleDateString('pt-BR') : '\u2014';
  }
  function pctOf(sc) { return sc.total ? Math.round(sc.score / sc.total * 100) : 0; }

  function siteUrl() {
    return window.location.origin + window.location.pathname;
  }

  function copyText(text) {
    if (window.navigator.clipboard && window.navigator.clipboard.writeText) {
      return window.navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'absolute';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      if (ok) resolve(); else reject();
    });
  }

  function normalizeSearch(t) {
    t = String(t || '');
    if (t.normalize) t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return t.toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function prefersReducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
  }

  function formatCharNum(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function attachCharCounter(field, maxLen) {
    if (!field || field._charCounterEl) return;
    var counter = document.createElement('div');
    counter.className = 'char-counter';
    counter.setAttribute('aria-live', 'polite');
    var update = function () {
      var len = (field.value || '').length;
      counter.textContent = formatCharNum(len) + '/' + formatCharNum(maxLen);
      counter.classList.toggle('char-counter-limit', len >= maxLen);
    };
    field._charCounterEl = counter;
    field._syncCharCounter = update;
    field.addEventListener('input', update);
    if (field.parentNode) {
      field.parentNode.insertBefore(counter, field.nextSibling);
    }
    update();
  }

  function validateNameInput(rawName, emptyMsg) {
    var clean = String(rawName || '').replace(/\s+/g, ' ').trim();
    if (!clean) return { value: '', error: emptyMsg || 'Informe o nome completo.' };
    if (clean.length < NAME_MIN_LEN) {
      return { value: clean, error: 'O nome precisa ter pelo menos ' + NAME_MIN_LEN + ' caracteres.' };
    }
    if (clean.length > NAME_MAX_LEN) {
      return { value: clean, error: 'O nome pode ter no m\u00E1ximo ' + NAME_MAX_LEN + ' caracteres.' };
    }
    return { value: clean, error: '' };
  }

  function validateEmailInput(rawEmail, isOptional) {
    var clean = String(rawEmail || '').trim().toLowerCase();
    if (!clean) {
      return { value: '', error: isOptional ? '' : 'Informe o e-mail.' };
    }
    if (clean.length > EMAIL_MAX_LEN) {
      return { value: clean, error: 'O e-mail pode ter no m\u00E1ximo ' + EMAIL_MAX_LEN + ' caracteres.' };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      return { value: clean, error: 'E-mail inv\u00E1lido.' };
    }
    return { value: clean, error: '' };
  }

  // Nunca corta a senha em silêncio: bloqueia e avisa caso passe de 72 caracteres.
  function validatePasswordInput(rawPwd, requireMin, emptyMsg) {
    var pwd = String(rawPwd == null ? '' : rawPwd);
    if (!pwd) return emptyMsg || 'Informe a senha.';
    if (pwd.length > PASSWORD_MAX_LEN) {
      return 'A senha n\u00E3o pode ultrapassar ' + PASSWORD_MAX_LEN + ' caracteres.';
    }
    if (requireMin && pwd.length < PASSWORD_MIN_LEN) {
      return 'A senha precisa ter pelo menos ' + PASSWORD_MIN_LEN + ' caracteres.';
    }
    return '';
  }


  /* ==================== 2. SESSÃO, CACHE, FILA OFFLINE (OUTBOX) & RPCs SUPABASE ==================== */
  // Os dados ficam no Supabase (PostgreSQL). O navegador mantém só:
  //  - a sessão (token) do usuário logado;
  //  - um cache para funcionar rápido e offline;
  //  - uma fila (outbox) de gravações pendentes, reenviadas quando a conexão volta.
  // Rascunhos e "material já visto" continuam locais (por aparelho).
  var dbConfig = window.DIFFUSION_CONFIG || {};
  var sb = (window.supabase && typeof window.supabase.createClient === 'function' &&
            dbConfig.supabaseUrl && dbConfig.supabaseKey)
    ? window.supabase.createClient(dbConfig.supabaseUrl, dbConfig.supabaseKey, {
        auth: { persistSession: false, autoRefreshToken: false }
      })
    : null;

  var DB = {
    session: null,   // { token, role: 'teacher'|'student', email, name, code }
    students: {},    // código -> { code, name, email, teacher, createdAt }
    states: {}       // 'código|lição|atividade' -> estado da atividade
  };
  var outbox = [];
  var outboxWaiters = {};        // id -> { resolve, reject, onOffline }
  var outboxBusy = false;
  var outboxLockPending = false;
  var outboxRetryTimer = null;
  var outboxPaused = false;      // sessão expirou: a fila fica guardada até o mesmo usuário entrar de novo
  var syncIssue = '';            // '' | 'offline' | 'server'
  var needsServerReload = false; // o boot não conseguiu carregar os dados do servidor
  var pendingBootNotice = '';    // aviso exibido depois que a primeira tela aparece
  var lastTeacherRefresh = 0;
  var lastStudentRefresh = 0;

  function dbRpc(fn, args) {
    if (!sb) {
      return Promise.reject({ message: 'BANCO_NAO_CONFIGURADO' });
    }
    return sb.rpc(fn, args || {}).then(function (res) {
      if (res.error) throw res.error;
      return res.data;
    });
  }
  // Erro devolvido pelo PostgreSQL/PostgREST (tem código) x falha de rede.
  function isServerError(err) {
    return !!(err && typeof err.code === 'string' && err.code.length > 0);
  }
  function errorHas(err, token) {
    return !!(err && String(err.message || '').indexOf(token) > -1);
  }
  // Falha temporária (sem rede, timeout, rate-limit ou erro 5xx/indisponibilidade)
  // x recusa definitiva da operação pelo servidor.
  function isTransientError(err) {
    if (!err) return true;
    if (errorHas(err, 'BANCO_NAO_CONFIGURADO')) return true;
    var status = typeof err.status === 'number' ? err.status : 0;
    if (status >= 500 || status === 429 || status === 408) return true;
    if (!isServerError(err)) return true;
    var c = String(err.code || '');
    if (c === '429' || c === 'over_request_rate_limit' || errorHas(err, 'rate limit')) return true;
    return /^08|^5[3478]|^XX/.test(c);
  }

  /* ---------- Dono das operações na fila (role + code/email, sem p_token) ---------- */
  function buildOwner(sess) {
    if (!sess || !sess.role) return null;
    if (sess.role === 'teacher' && sess.email) {
      return { role: 'teacher', email: String(sess.email).trim().toLowerCase() };
    }
    if (sess.role === 'student' && sess.code) {
      return { role: 'student', code: String(sess.code).trim().toUpperCase() };
    }
    return null;
  }
  function ownerKey(owner) {
    if (!owner) return '';
    if (typeof owner === 'string') return owner;
    if (owner.role === 'teacher' && owner.email) return 'teacher:' + String(owner.email).trim().toLowerCase();
    if (owner.role === 'student' && owner.code) return 'student:' + String(owner.code).trim().toUpperCase();
    return '';
  }
  function sameOwner(a, b) {
    var ka = ownerKey(a), kb = ownerKey(b);
    return !!(ka && kb && ka === kb);
  }
  function formatOwner(owner) {
    if (!owner) return 'outro usu\u00E1rio';
    if (typeof owner === 'string') return owner.replace(/^[a-z]+:/, '');
    if (owner.role === 'teacher') return owner.email || 'professor';
    if (owner.role === 'student') return owner.code || 'aluno';
    return 'outro usu\u00E1rio';
  }
  function newOpId() {
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function friendlyDbError(err) {
    var code = err && err.code ? String(err.code) : '';
    var status = err && typeof err.status === 'number' ? err.status : 0;
    if (status === 429 || code === '429' || code === 'over_request_rate_limit' || errorHas(err, 'rate limit')) {
      return 'Limite de tentativas atingido. Aguarde alguns minutos e tente novamente.';
    }
    if (code === '23505') {
      return 'J\u00E1 existe um professor cadastrado com este e-mail.';
    }
    if (code === '23514' || errorHas(err, 'TEXTO_LONGO')) {
      return 'Um dos campos ultrapassou o limite m\u00E1ximo de caracteres permitido.';
    }
    var MSG = {
      LOGIN_INVALIDO: 'E-mail ou senha inv\u00E1lidos.',
      CODIGO_OU_PIN_INVALIDO: 'C\u00F3digo ou PIN incorretos. Confira com seu professor.',
      PIN_NAO_DEFINIDO: 'Este aluno ainda n\u00E3o tem PIN. Pe\u00E7a ao professor para gerar um.',
      MUITAS_TENTATIVAS: 'Muitas tentativas erradas. Aguarde 15 minutos e tente de novo.',
      EMAIL_EM_USO: 'J\u00E1 existe um professor cadastrado com este e-mail.',
      EMAIL_INVALIDO: 'E-mail inv\u00E1lido.',
      SENHA_FRACA: 'A senha precisa ter de ' + PASSWORD_MIN_LEN + ' a ' + PASSWORD_MAX_LEN + ' caracteres.',
      SENHA_LONGA: 'A senha n\u00E3o pode ultrapassar ' + PASSWORD_MAX_LEN + ' caracteres.',
      RECUPERACAO_INVALIDA: 'E-mail ou chave de recupera\u00E7\u00E3o incorretos.',
      SENHA_ATUAL_INCORRETA: 'Senha atual incorreta.',
      CONVITE_INVALIDO: 'C\u00F3digo de convite inv\u00E1lido ou j\u00E1 utilizado.'
    };
    var k;
    for (k in MSG) {
      if (MSG.hasOwnProperty(k) && errorHas(err, k)) return MSG[k];
    }
    if (errorHas(err, 'BANCO_NAO_CONFIGURADO')) return 'Banco de dados indispon\u00EDvel: confira o arquivo config.js e a conex\u00E3o com a internet.';
    if (errorHas(err, 'SESSAO_INVALIDA')) return 'Sua sess\u00E3o expirou. Entre novamente.';
    if (errorHas(err, 'NOME_INVALIDO')) return 'O nome precisa ter entre ' + NAME_MIN_LEN + ' e ' + NAME_MAX_LEN + ' caracteres.';
    if (errorHas(err, 'NOTA_INVALIDA')) return 'Nota inv\u00E1lida.';
    if (errorHas(err, 'ALUNO_NAO_ENCONTRADO')) return 'Aluno n\u00E3o encontrado.';
    if (errorHas(err, 'ATIVIDADE_NAO_ENTREGUE')) return 'O aluno ainda n\u00E3o entregou esta atividade.';
    if (errorHas(err, 'LICAO_INVALIDA') || errorHas(err, 'ATIVIDADE_INVALIDA')) return 'Assunto ou atividade inv\u00E1lidos.';
    if (errorHas(err, 'ESTADO_GRANDE')) return 'Os dados enviados ultrapassaram o limite m\u00E1ximo de tamanho.';
    if (errorHas(err, 'ESTADO_INVALIDO') || errorHas(err, 'REVISAO_INVALIDA')) return 'Os dados enviados est\u00E3o em um formato inv\u00E1lido.';
    if (!isServerError(err)) return 'Sem conex\u00E3o com o servidor. Verifique a internet e tente de novo.';
    return 'N\u00E3o foi poss\u00EDvel concluir a opera\u00E7\u00E3o no servidor. Tente novamente em instantes.';
  }

  /* ---------- Sessão, cache local e restauração no boot ---------- */
  function persistCache() {
    writeJsonKey(CACHE_KEY, { students: DB.students, states: DB.states });
  }
  function readOutbox() {
    var raw = readJsonKey(OUTBOX_KEY, []);
    if (!Array.isArray(raw)) raw = [];
    var dirty = false;
    var clean = [];
    for (var i = 0; i < raw.length; i++) {
      var op = raw[i];
      if (!op || typeof op.fn !== 'string') { dirty = true; continue; }
      var args = op.args && typeof op.args === 'object' ? cloneJson(op.args) : {};
      // Nunca mantém p_token salvo no localStorage; ele é injetado apenas no envio.
      if (Object.prototype.hasOwnProperty.call(args, 'p_token')) {
        delete args.p_token;
        dirty = true;
      }
      var id = op.id;
      if (!id) { id = newOpId(); dirty = true; }
      var owner = op.owner || null;
      if (!ownerKey(owner)) {
        if (DB.session) owner = buildOwner(DB.session);
        else if (op.fn === 'aluno_salvar' && op.local && op.local.code) {
          owner = { role: 'student', code: String(op.local.code).toUpperCase() };
        }
        if (owner) dirty = true;
      }
      clean.push({ id: id, fn: op.fn, args: args, owner: owner, local: op.local || null });
    }
    outbox = clean;
    if (dirty) writeJsonKey(OUTBOX_KEY, outbox.length ? outbox : null);
    return outbox;
  }
  function getOutboxOwner() {
    for (var i = 0; i < outbox.length; i++) {
      if (ownerKey(outbox[i].owner)) return outbox[i].owner;
    }
    return null;
  }
  function resolveOutboxWaiter(opId) {
    var w = outboxWaiters[opId];
    if (!w) return;
    delete outboxWaiters[opId];
    if (typeof w.resolve === 'function') w.resolve({ ok: true });
  }
  function rejectOutboxWaiter(opId, err) {
    var w = outboxWaiters[opId];
    if (!w) return;
    delete outboxWaiters[opId];
    if (typeof w.reject === 'function') w.reject(err);
  }
  function notifyOutboxWaitersOffline() {
    Object.keys(outboxWaiters).forEach(function (id) {
      var w = outboxWaiters[id];
      if (w && typeof w.onOffline === 'function') {
        try { w.onOffline(); } catch (e) {}
      }
    });
  }
  function removeOutboxOp(opId) {
    var list = readOutbox().filter(function (item) { return item.id !== opId; });
    outbox = list;
    writeJsonKey(OUTBOX_KEY, outbox.length ? outbox : null);
  }
  function clearOutbox() {
    var ids = Object.keys(outboxWaiters);
    outbox = [];
    outboxPaused = false;
    if (outboxRetryTimer) { clearTimeout(outboxRetryTimer); outboxRetryTimer = null; }
    writeJsonKey(OUTBOX_KEY, null);
    ids.forEach(function (id) {
      rejectOutboxWaiter(id, { message: 'FILA_DESCARTADA', code: 'APP' });
    });
  }
  function prefillLoginFromOwner(owner) {
    if (!owner) return;
    if (owner.role === 'student' && owner.code) {
      var sInp = document.getElementById('student-id');
      if (sInp && !sInp.value) sInp.value = owner.code;
    } else if (owner.role === 'teacher' && owner.email) {
      var tInp = document.getElementById('teacher-email');
      if (tInp && !tInp.value) tInp.value = owner.email;
    }
  }
  function applyServerPayload(data) {
    var students = {};
    var states = {};
    (data.students || []).forEach(function (s) {
      students[s.code] = {
        code: s.code, name: s.name, email: s.email || '',
        teacher: s.teacher_email, createdAt: s.created_at, hasPin: !!s.has_pin
      };
    });
    (data.states || []).forEach(function (r) {
      var st = cloneJson(r.state || {});
      delete st.score;
      delete st.total;
      states[stateKey(r.code, r.lesson, r.activity)] = st;
    });
    DB.students = students;
    DB.states = states;
    // Reaplica gravações locais ainda não enviadas do mesmo usuário, para não "voltar no tempo".
    readOutbox();
    var sessOwner = buildOwner(DB.session);
    outbox.forEach(function (op) {
      if (op.local && (!ownerKey(op.owner) || sameOwner(op.owner, sessOwner))) {
        applyLocalOp(op.local);
      }
    });
    persistCache();
  }
  function setSession(sess) {
    DB.session = sess;
    writeJsonKey(SESSION_KEY, sess);
  }
  function clearLocalData() {
    setSession(null);
    DB.students = {};
    DB.states = {};
    syncIssue = '';
    needsServerReload = false;
    clearOutbox();
    writeJsonKey(CACHE_KEY, null);
    updateSyncStatus();
  }
  function refreshCurrentView() {
    if (!initialRouteHandled) return;
    var canonical = normalizeHash(window.location.hash);
    updateGlobalHeader(canonical);
    if (isTeacherRoute(canonical)) {
      renderTeacherPage(canonical);
    } else if (!isPublicRoute(canonical)) {
      Object.keys(lessonControllers).forEach(function (lc) {
        lessonControllers[lc].sync();
      });
      updateUnitsAndAssuntosProgress();
    }
  }
  function pauseForExpiredSession(fromBoot) {
    readOutbox();
    var count = outbox.length;
    var prevOwner = getOutboxOwner() || buildOwner(DB.session);
    setSession(null);
    DB.students = {};
    DB.states = {};
    syncIssue = '';
    needsServerReload = false;
    writeJsonKey(CACHE_KEY, null);
    lastSyncedStudentCode = '';
    if (outboxRetryTimer) { clearTimeout(outboxRetryTimer); outboxRetryTimer = null; }
    prefillLoginFromOwner(prevOwner);
    if (!count) {
      outboxPaused = false;
      updateSyncStatus();
      if (!fromBoot) {
        window.location.hash = '#/login';
        handleRoute();
      }
      return;
    }
    var alreadyPaused = outboxPaused;
    outboxPaused = true;
    updateSyncStatus();
    var msg = 'Sua sess\u00E3o expirou. Entre novamente para enviar ' + count + ' altera\u00E7\u00E3o(\u00F5es) pendente(s).';
    if (fromBoot) {
      pendingBootNotice = msg;
    } else {
      window.location.hash = '#/login';
      handleRoute();
      if (!alreadyPaused) uiAlert(msg);
    }
  }

  // Busca no servidor tudo o que a sessão pode ver.
  function dbLoadSession(token) {
    return dbRpc('obter_dados_sessao', { p_token: token }).then(function (data) {
      setSession({
        token: token,
        role: data.role,
        email: data.teacher ? data.teacher.email : '',
        name: data.teacher ? data.teacher.name : (data.student ? data.student.name : ''),
        code: data.student ? data.student.code : '',
        hasRecovery: data.teacher ? !!data.teacher.has_recovery : false
      });
      syncIssue = '';
      needsServerReload = false;
      outboxPaused = false;
      applyServerPayload(data);
      if (data.role === 'teacher') lastTeacherRefresh = Date.now();
      else lastStudentRefresh = Date.now();
      return data;
    });
  }

  // Chamado na abertura da página: restaura a sessão salva.
  // Só limpa dados locais se a sessão for comprovadamente inválida (SESSAO_INVALIDA)
  // e não houver fila pendente; para outros erros (rede, 500, projeto pausado), usa o cache.
  function dbBoot() {
    var saved = readJsonKey(SESSION_KEY, null);
    if (saved && saved.token) DB.session = saved;
    readOutbox();
    if (!saved || !saved.token) {
      if (outbox.length > 0) {
        outboxPaused = true;
        prefillLoginFromOwner(getOutboxOwner());
      }
      return Promise.resolve();
    }
    return dbLoadSession(saved.token).then(function () {
      flushOutbox();
    }, function (err) {
      if (errorHas(err, 'SESSAO_INVALIDA')) {
        if (outbox.length > 0) {
          pauseForExpiredSession(true);
        } else {
          clearLocalData();
        }
        return;
      }
      var cache = readJsonKey(CACHE_KEY, null) || {};
      DB.students = cache.students || {};
      DB.states = cache.states || {};
      var sessOwner = buildOwner(DB.session);
      outbox.forEach(function (op) {
        if (op.local && (!ownerKey(op.owner) || sameOwner(op.owner, sessOwner))) {
          applyLocalOp(op.local);
        }
      });
      needsServerReload = true;
      syncIssue = (isServerError(err) || (err && typeof err.status === 'number' && err.status >= 500)) ? 'server' : 'offline';
      updateSyncStatus();
      if (outboxRetryTimer) clearTimeout(outboxRetryTimer);
      outboxRetryTimer = setTimeout(flushOutbox, 15000);
    });
  }

  function dbRefresh(minIntervalMs) {
    readOutbox();
    if (!DB.session || !DB.session.token || outbox.length) return Promise.resolve(false);
    var isTeacher = DB.session.role === 'teacher';
    var last = isTeacher ? lastTeacherRefresh : lastStudentRefresh;
    if (Date.now() - last < (minIntervalMs || 0)) return Promise.resolve(false);
    var before = JSON.stringify([DB.students, DB.states]);
    return dbLoadSession(DB.session.token).then(function () {
      updateSyncStatus();
      return JSON.stringify([DB.students, DB.states]) !== before;
    }, function (err) {
      if (errorHas(err, 'SESSAO_INVALIDA')) {
        pauseForExpiredSession(false);
      }
      return false;
    });
  }

  function migrateLegacyStorage() {
    try {
      if (localStorage.getItem(MIGRATION_KEY) === '1') return;
      Object.keys(localStorage).forEach(function (k) {
        if (k.indexOf('diffusion_') === 0 && k.indexOf('diffusion_v2_') !== 0) {
          localStorage.removeItem(k);
        }
      });
      localStorage.setItem(MIGRATION_KEY, '1');
    } catch (e) {}
  }

  function getStudentCode() {
    return DB.session && DB.session.role === 'student' ? DB.session.code : '';
  }

  function hasStudentSession() {
    return !!getStudentCode();
  }

  function getTeacherEmail() {
    return DB.session && DB.session.role === 'teacher' ? DB.session.email : '';
  }

  function hasTeacherSession() {
    return !!getTeacherEmail();
  }


  /* ---------- Fila de gravações offline (outbox) ---------- */
  function applyLocalOp(local) {
    var k = stateKey(local.code, local.lesson, local.activity);
    if (local.type === 'delete') {
      delete DB.states[k];
    } else if (local.type === 'set') {
      var stCopy = cloneJson(local.state || {});
      delete stCopy.score;
      delete stCopy.total;
      DB.states[k] = stCopy;
    } else if (local.type === 'review') {
      var st = DB.states[k];
      if (!st) return;
      ['feedback', 'teacherScore', 'reviewedAt'].forEach(function (f) { delete st[f]; });
      Object.keys(local.review).forEach(function (f) {
        if (local.review[f] !== null && local.review[f] !== undefined) st[f] = local.review[f];
      });
    }
  }
  function withOutboxLock(work) {
    if (window.navigator && window.navigator.locks && typeof window.navigator.locks.request === 'function') {
      return window.navigator.locks.request('diffusion-outbox', function () {
        return work();
      });
    }
    return Promise.resolve().then(work);
  }
  // Enfileira uma operação e devolve uma Promise que só resolve após confirmação do servidor.
  function enqueue(fn, args, local, onOffline) {
    var cleanArgs = cloneJson(args || {});
    delete cleanArgs.p_token;
    if (local) applyLocalOp(local);
    persistCache();
    var id = newOpId();
    var promise = new Promise(function (resolve, reject) {
      outboxWaiters[id] = {
        resolve: resolve,
        reject: reject,
        onOffline: typeof onOffline === 'function' ? onOffline : null
      };
    });
    // Evita UnhandledPromiseRejection quando o chamador não encadeia .catch().
    promise.then(null, function () {});
    var list = readOutbox();
    list.push({
      id: id,
      fn: fn,
      args: cleanArgs,
      owner: buildOwner(DB.session),
      local: local || null
    });
    outbox = list;
    writeJsonKey(OUTBOX_KEY, outbox);
    if (window.navigator && window.navigator.onLine === false) {
      notifyOutboxWaitersOffline();
    }
    flushOutbox();
    return promise;
  }
  function drainOutboxLoop() {
    if (outboxBusy) return Promise.resolve();
    readOutbox();
    if (!outbox.length) {
      outboxPaused = false;
      updateSyncStatus();
      return Promise.resolve();
    }
    if (outboxPaused || !DB.session || !DB.session.token) {
      if (!DB.session || !DB.session.token) outboxPaused = true;
      notifyOutboxWaitersOffline();
      updateSyncStatus();
      return Promise.resolve();
    }
    var op = outbox[0];
    var sessOwner = buildOwner(DB.session);
    if (ownerKey(op.owner) && !sameOwner(op.owner, sessOwner)) {
      outboxPaused = true;
      notifyOutboxWaitersOffline();
      updateSyncStatus();
      return Promise.resolve();
    }
    outboxBusy = true;
    updateSyncStatus('saving');
    var rpcArgs = cloneJson(op.args || {});
    rpcArgs.p_token = DB.session.token;
    return dbRpc(op.fn, rpcArgs).then(function () {
      syncIssue = '';
      removeOutboxOp(op.id);
      resolveOutboxWaiter(op.id);
      outboxBusy = false;
      if (outbox.length > 0) {
        return drainOutboxLoop();
      }
      outboxPaused = false;
      if (needsServerReload && DB.session && DB.session.token) {
        return dbLoadSession(DB.session.token).then(function () {
          refreshCurrentView();
          updateSyncStatus();
        }, function () {
          updateSyncStatus();
        });
      }
      updateSyncStatus();
    }, function (err) {
      outboxBusy = false;
      if (errorHas(err, 'SESSAO_INVALIDA')) {
        notifyOutboxWaitersOffline();
        pauseForExpiredSession(false);
        return;
      }
      if (!isTransientError(err)) {
        // O servidor recusou a operação por regra de negócio/validação:
        // descarta, avisa e recarrega o estado real do servidor.
        removeOutboxOp(op.id);
        rejectOutboxWaiter(op.id, err);
        uiAlert('N\u00E3o foi poss\u00EDvel salvar uma altera\u00E7\u00E3o. ' + friendlyDbError(err));
        var reloadPromise = (DB.session && DB.session.token)
          ? dbLoadSession(DB.session.token).then(function () {
              refreshCurrentView();
            }, function (loadErr) {
              if (errorHas(loadErr, 'SESSAO_INVALIDA')) pauseForExpiredSession(false);
            })
          : Promise.resolve();
        return reloadPromise.then(function () {
          if (outbox.length > 0 && DB.session && DB.session.token && !outboxPaused) {
            return drainOutboxLoop();
          }
          updateSyncStatus();
        });
      }
      syncIssue = (isServerError(err) || (err && typeof err.status === 'number' && err.status >= 500)) ? 'server' : 'offline';
      notifyOutboxWaitersOffline();
      updateSyncStatus();
      if (outboxRetryTimer) clearTimeout(outboxRetryTimer);
      outboxRetryTimer = setTimeout(flushOutbox, 15000);
    });
  }
  function flushOutbox() {
    if (outboxRetryTimer) {
      clearTimeout(outboxRetryTimer);
      outboxRetryTimer = null;
    }
    readOutbox();
    if (!outbox.length) {
      outboxPaused = false;
      if (needsServerReload && DB.session && DB.session.token && !outboxBusy) {
        dbLoadSession(DB.session.token).then(function () {
          refreshCurrentView();
          updateSyncStatus();
        }, function (err) {
          if (errorHas(err, 'SESSAO_INVALIDA')) {
            pauseForExpiredSession(false);
            return;
          }
          syncIssue = (isServerError(err) || (err && typeof err.status === 'number' && err.status >= 500)) ? 'server' : 'offline';
          updateSyncStatus();
          if (outboxRetryTimer) clearTimeout(outboxRetryTimer);
          outboxRetryTimer = setTimeout(flushOutbox, 15000);
        });
      } else {
        updateSyncStatus();
      }
      return;
    }
    if (outboxPaused || !DB.session || !DB.session.token) {
      if (!DB.session || !DB.session.token) outboxPaused = true;
      updateSyncStatus();
      return;
    }
    if (outboxLockPending || outboxBusy) return;
    outboxLockPending = true;
    withOutboxLock(function () {
      outboxLockPending = false;
      return drainOutboxLoop();
    }).then(null, function () {
      outboxLockPending = false;
      outboxBusy = false;
      updateSyncStatus();
    });
  }
  window.addEventListener('online', function () {
    flushOutbox();
  });
  window.addEventListener('storage', function (e) {
    if (!e) return;
    if (e.key === OUTBOX_KEY || e.key === null) {
      readOutbox();
      if (DB.session && DB.session.token && !outboxPaused) {
        var remainingIds = {};
        outbox.forEach(function (item) { remainingIds[item.id] = true; });
        Object.keys(outboxWaiters).forEach(function (id) {
          if (!remainingIds[id]) resolveOutboxWaiter(id);
        });
      }
      updateSyncStatus();
      if (outbox.length > 0 && DB.session && DB.session.token && !outboxPaused) {
        flushOutbox();
      }
    }
    if (e.key === CACHE_KEY || e.key === null) {
      var cache = readJsonKey(CACHE_KEY, null) || {};
      DB.students = cache.students || {};
      DB.states = cache.states || {};
      readOutbox();
      var sOwner = buildOwner(DB.session);
      outbox.forEach(function (op) {
        if (op.local && (!ownerKey(op.owner) || sameOwner(op.owner, sOwner))) applyLocalOp(op.local);
      });
      if (initialRouteHandled) {
        var curRoute = normalizeHash(window.location.hash);
        if (isTeacherRoute(curRoute)) {
          renderTeacherPage(curRoute);
        } else if (curRoute === '#/unidades' || curRoute === '#/assuntos') {
          updateUnitsAndAssuntosProgress();
        } else if (curRoute.indexOf('#/licao/') === 0) {
          var lc = curRoute.slice('#/licao/'.length);
          var ctrl = lessonControllers[lc];
          if (ctrl) {
            ctrl.panelHandlers.forEach(function (h) {
              var st = loadActivityState(lc, h.id);
              if (Boolean(st && st.done) !== h.isDone()) h.sync();
            });
            ctrl.updateProgress();
          }
        }
      }
    }
    if (e.key === SESSION_KEY || e.key === null) {
      var prevKey = ownerKey(buildOwner(DB.session));
      var nextSess = readJsonKey(SESSION_KEY, null);
      var nextKey = ownerKey(buildOwner(nextSess));
      DB.session = nextSess;
      readOutbox();
      if (!nextSess || !nextSess.token) {
        if (outbox.length > 0) {
          outboxPaused = true;
        } else {
          outboxPaused = false;
          DB.students = {};
          DB.states = {};
        }
        lastSyncedStudentCode = '';
        updateSyncStatus();
        if (initialRouteHandled) handleRoute();
      } else if (prevKey !== nextKey) {
        var c2 = readJsonKey(CACHE_KEY, null) || {};
        DB.students = c2.students || {};
        DB.states = c2.states || {};
        outboxPaused = false;
        syncIssue = '';
        lastSyncedStudentCode = null;
        updateSyncStatus();
        if (initialRouteHandled) handleRoute();
        flushOutbox();
      } else {
        outboxPaused = false;
        syncIssue = '';
        updateSyncStatus();
        flushOutbox();
      }
    }
  });

  function updateSyncStatus(mode) {
    var elx = document.getElementById('sync-status');
    if (!elx) return;
    var n = outbox.length;
    if (outboxPaused && n) {
      elx.textContent = '\u26A0 Sess\u00E3o expirada \u2014 ' + n + ' altera\u00E7\u00E3o(\u00F5es) pendente(s)';
      elx.className = 'sync-status sync-offline';
    } else if (mode === 'saving' || outboxBusy) {
      elx.textContent = 'Salvando\u2026';
      elx.className = 'sync-status sync-saving';
    } else if (syncIssue === 'server') {
      elx.textContent = '\u26A0 Servidor indispon\u00EDvel \u2014 usando dados locais' + (n ? ' (' + n + ' pendente(s))' : '');
      elx.className = 'sync-status sync-offline';
    } else if (mode === 'offline' || syncIssue === 'offline' || (n && !outboxBusy)) {
      elx.textContent = '\u26A0 Sem conex\u00E3o' + (n ? ' \u2014 ' + n + ' altera\u00E7\u00E3o(\u00F5es) pendente(s)' : '');
      elx.className = 'sync-status sync-offline';
    } else {
      elx.textContent = DB.session ? '\u2713 Salvo' : '';
      elx.className = 'sync-status sync-ok';
    }
  }

  /* ---------- Consultas em memória, rascunhos e chamadas RPC ---------- */
  function loadStudents() { return DB.students; }
  function getStudent(code) { return DB.students[code] || null; }
  function getStudentName(code) { var s = getStudent(code); return s ? s.name : ''; }

  function getStudentsOfTeacher(email) {
    var map = loadStudents();
    return Object.keys(map).map(function (k) { return map[k]; })
      .filter(function (s) { return s.teacher === email; })
      .sort(function (a, b) { return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }); });
  }

  // Logins e contas devolvem { error } em vez de lançar exceção,
  // para o banco conseguir registrar a tentativa errada (limite de tentativas).
  function unwrapResult(data) {
    if (data && data.error) throw { message: data.error, code: 'APP' };
    return data;
  }
  function dbStudentLogin(code, pin) {
    return dbRpc('aluno_login', { p_codigo: code, p_pin: pin }).then(unwrapResult)
      .then(function (r) {
        return dbLoadSession(r.token).then(function (data) {
          flushOutbox();
          return data;
        });
      });
  }
  function dbTeacherLogin(email, password) {
    return dbRpc('professor_login', { p_email: email, p_senha: password }).then(unwrapResult)
      .then(function (r) {
        return dbLoadSession(r.token).then(function (data) {
          flushOutbox();
          return data;
        });
      });
  }

  function handleAuthRpcError(err) {
    if (errorHas(err, 'SESSAO_INVALIDA')) {
      pauseForExpiredSession(false);
    }
    throw err;
  }

  function dbTeacherSignup(name, email, password, invite) {
    return dbRpc('professor_cadastro', { p_nome: name, p_email: email, p_senha: password, p_convite: invite })
      .then(unwrapResult)
      .then(function (r) {
        return dbLoadSession(r.token).then(function () {
          flushOutbox();
          return r.recovery_key || '';
        });
      });
  }

  function dbTeacherResetPassword(email, recoveryKey, newPassword) {
    return dbRpc('professor_redefinir_senha', { p_email: email, p_chave_recuperacao: recoveryKey, p_nova_senha: newPassword })
      .then(unwrapResult)
      .then(function (r) {
        return dbLoadSession(r.token).then(function () {
          flushOutbox();
          return r.recovery_key;
        });
      });
  }
  function dbTeacherChangePassword(current, next) {
    return dbRpc('professor_alterar_senha', { p_token: DB.session && DB.session.token, p_atual: current, p_nova: next })
      .then(unwrapResult, handleAuthRpcError);
  }
  function dbTeacherNewRecoveryKey(password) {
    return dbRpc('professor_nova_chave_recuperacao', { p_token: DB.session && DB.session.token, p_senha: password })
      .then(unwrapResult, handleAuthRpcError)
      .then(function (r) {
        DB.session.hasRecovery = true;
        setSession(DB.session);
        return r.recovery_key;
      });
  }
  function dbResetStudentPin(code) {
    return dbRpc('professor_redefinir_pin_aluno', { p_token: DB.session && DB.session.token, p_codigo: code })
      .then(function (r) {
        if (DB.students[code]) { DB.students[code].hasPin = true; persistCache(); }
        return r.pin;
      }, handleAuthRpcError);
  }
  function dbLogout() {
    var token = DB.session && DB.session.token;
    clearLocalData();
    if (token) dbRpc('sair', { p_token: token }).then(null, function () {});
  }
  function dbCreateStudent(name, email) {
    return dbRpc('criar_aluno', {
      p_token: DB.session && DB.session.token, p_nome: name, p_email: email || null
    }).then(function (s) {
      DB.students[s.code] = {
        code: s.code, name: s.name, email: s.email || '',
        teacher: s.teacher_email, createdAt: s.created_at, hasPin: !!s.has_pin
      };
      persistCache();
      return { student: DB.students[s.code], pin: s.pin };   // o PIN NÃO é guardado em DB/cache
    }, handleAuthRpcError);
  }
  // Aluno grava o próprio progresso (nota e campos do professor nunca vêm do cliente).
  function dbStudentSave(lessonCode, activityId, state) {
    var code = getStudentCode();
    if (!code) return;
    var old = DB.states[stateKey(code, lessonCode, activityId)];
    if (old && old.done) return;   // envio único
    var merged = cloneJson(state);
    delete merged.score;
    delete merged.total;
    TEACHER_REVIEW_FIELDS.forEach(function (f) { delete merged[f]; });
    if (old) TEACHER_REVIEW_FIELDS.forEach(function (f) { if (old[f] !== undefined) merged[f] = old[f]; });
    enqueue('aluno_salvar',
      { p_licao: lessonCode, p_atividade: activityId, p_estado: merged },
      { type: 'set', code: code, lesson: lessonCode, activity: activityId, state: merged });
  }
  // Professor corrige: feedback, nota ajustada e confirmação de prática.
  function dbTeacherReview(code, lessonCode, activityId, review, onOffline) {
    return enqueue('professor_corrigir',
      { p_codigo: code, p_licao: lessonCode, p_atividade: activityId, p_revisao: review },
      { type: 'review', code: code, lesson: lessonCode, activity: activityId, review: review },
      onOffline);
  }
  // Professor libera refação (a tentativa anterior vai para o histórico no banco).
  function dbTeacherReopen(code, lessonCode, activityId) {
    return enqueue('professor_reabrir',
      { p_codigo: code, p_licao: lessonCode, p_atividade: activityId },
      { type: 'delete', code: code, lesson: lessonCode, activity: activityId });
  }
  // Professor reinicia um assunto inteiro do aluno (arquiva tudo em historico_atividades).
  function dbTeacherResetStudentLesson(code, lessonCode) {
    return dbRpc('professor_reiniciar_licao_aluno', {
      p_token: DB.session && DB.session.token,
      p_codigo: code,
      p_licao: lessonCode
    }).then(function (res) {
      var prefix = code + '|' + lessonCode + '|';
      Object.keys(DB.states).forEach(function (k) {
        if (k.indexOf(prefix) === 0) delete DB.states[k];
      });
      var remaining = readOutbox().filter(function (op) {
        return !(op.local && op.local.code === code && op.local.lesson === lessonCode);
      });
      outbox = remaining;
      writeJsonKey(OUTBOX_KEY, outbox.length ? outbox : null);
      persistCache();
      updateSyncStatus();
      return res;
    });
  }

  function getDraftPrefix(lessonCode) {
    var code = getStudentCode();
    return code ? ('diffusion_v2_draft_' + lessonCode + '_' + code + '_') : '';
  }

  function getVisitedKey(lessonCode) {
    var code = getStudentCode();
    return code ? ('diffusion_v2_visited_' + lessonCode + '_' + code) : '';
  }

  function loadActivityStateFor(lessonCode, studentCode, activityId) {
    if (!studentCode) return null;
    return cloneJson(DB.states[stateKey(studentCode, lessonCode, activityId)] || null);
  }

  function loadActivityState(lessonCode, activityId) {
    return loadActivityStateFor(lessonCode, getStudentCode(), activityId);
  }

  function saveActivityState(lessonCode, activityId, state) {
    dbStudentSave(lessonCode, activityId, state);
  }

  function loadDraftState(lessonCode, activityId) {
    var prefix = getDraftPrefix(lessonCode);
    if (!prefix) return null;
    try {
      var raw = localStorage.getItem(prefix + activityId);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function saveDraftState(lessonCode, activityId, draft) {
    var prefix = getDraftPrefix(lessonCode);
    if (!prefix) return;
    try {
      localStorage.setItem(prefix + activityId, JSON.stringify(draft));
    } catch (e) {}
  }

  function removeDraftState(lessonCode, activityId) {
    var prefix = getDraftPrefix(lessonCode);
    if (!prefix) return;
    try {
      localStorage.removeItem(prefix + activityId);
    } catch (e) {}
  }


  /* ==================== 3. COMPONENTES DE UI (DIÁLOGO, SENHA, CREDENCIAIS & CABEÇALHO) ==================== */
  /* ---------- Diálogo modal acessível (<dialog>) ---------- */
  var dialogEl = document.getElementById('app-dialog');
  var dialogTitleEl = document.getElementById('app-dialog-title');
  var dialogMsgEl = document.getElementById('app-dialog-msg');
  var dialogCancelBtn = document.getElementById('app-dialog-cancel');
  var dialogOkBtn = document.getElementById('app-dialog-ok');
  var activeDialogResolver = null;
  var activeDialogMode = 'alert';
  var dialogTriggerEl = null;

  function closeAppDialog(result) {
    if (!dialogEl) return;
    var resolver = activeDialogResolver;
    activeDialogResolver = null;
    try {
      if (typeof dialogEl.close === 'function' && dialogEl.open) {
        dialogEl.close();
      } else {
        dialogEl.removeAttribute('open');
      }
    } catch (e) {
      dialogEl.removeAttribute('open');
    }
    if (dialogTriggerEl && typeof dialogTriggerEl.focus === 'function') {
      try { dialogTriggerEl.focus(); } catch (e) {}
    }
    dialogTriggerEl = null;
    if (resolver) resolver(result);
  }

  function openAppDialog(mode, message) {
    if (!dialogEl) {
      return Promise.resolve(mode === 'alert');
    }
    if (activeDialogResolver) {
      closeAppDialog(false);
    }
    activeDialogMode = mode;
    dialogTriggerEl = document.activeElement || null;
    dialogTitleEl.textContent = mode === 'confirm' ? 'Confirma\u00E7\u00E3o' : 'Aviso';
    dialogMsgEl.textContent = message;
    dialogCancelBtn.hidden = (mode !== 'confirm');
    dialogOkBtn.textContent = mode === 'confirm' ? 'Confirmar' : 'OK';

    return new Promise(function (resolve) {
      activeDialogResolver = resolve;
      try {
        if (typeof dialogEl.showModal === 'function') {
          dialogEl.showModal();
        } else {
          dialogEl.setAttribute('open', '');
        }
      } catch (e) {
        dialogEl.setAttribute('open', '');
      }
      if (typeof dialogOkBtn.focus === 'function') {
        try { dialogOkBtn.focus(); } catch (e) {}
      }
    });
  }

  function uiAlert(msg) {
    return openAppDialog('alert', msg);
  }

  function uiConfirm(msg) {
    return openAppDialog('confirm', msg);
  }

  if (dialogEl) {
    dialogOkBtn.addEventListener('click', function () {
      closeAppDialog(true);
    });
    dialogCancelBtn.addEventListener('click', function () {
      closeAppDialog(false);
    });
    dialogEl.addEventListener('cancel', function (e) {
      e.preventDefault();
      closeAppDialog(activeDialogMode === 'alert');
    });
    dialogEl.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAppDialog(activeDialogMode === 'alert');
        return;
      }
      if (e.key === 'Tab') {
        var focusables = dialogCancelBtn.hidden ? [dialogOkBtn] : [dialogCancelBtn, dialogOkBtn];
        var idx = focusables.indexOf(document.activeElement);
        if (e.shiftKey) {
          e.preventDefault();
          var prevIdx = idx <= 0 ? focusables.length - 1 : idx - 1;
          focusables[prevIdx].focus();
        } else {
          e.preventDefault();
          var nextIdx = (idx === -1 || idx >= focusables.length - 1) ? 0 : idx + 1;
          focusables[nextIdx].focus();
        }
      }
    });
  }

  /* ---------- Mostrar/ocultar senha e cartões de credenciais ---------- */
  function resetPasswordTogglesIn(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('.pwd-toggle-btn').forEach(function (btn) {
      var wrap = btn.parentNode;
      var inp = wrap ? wrap.querySelector('input') : null;
      if (inp && inp.type === 'text') inp.type = 'password';
      btn.setAttribute('aria-pressed', 'false');
      btn.textContent = 'Mostrar';
      var lbl = btn.getAttribute('aria-label') || 'Mostrar senha';
      btn.setAttribute('aria-label', lbl.replace(/^Ocultar\b/, 'Mostrar'));
    });
  }

  function initPasswordToggles() {
    document.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('.pwd-toggle-btn') : null;
      if (!btn) return;
      var wrap = btn.parentNode;
      var inp = wrap ? wrap.querySelector('input') : null;
      if (!inp) return;
      var show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      btn.setAttribute('aria-pressed', show ? 'true' : 'false');
      btn.textContent = show ? 'Ocultar' : 'Mostrar';
      var lbl = btn.getAttribute('aria-label') || 'Mostrar senha';
      btn.setAttribute('aria-label', show
        ? lbl.replace(/^Mostrar\b/, 'Ocultar')
        : lbl.replace(/^Ocultar\b/, 'Mostrar'));
    });
    document.addEventListener('reset', function (e) {
      if (e.target) resetPasswordTogglesIn(e.target);
    });
  }

  function studentAccessRows(name, code, pin) {
    return [['Aluno', name], ['C\u00F3digo', code], ['PIN', pin], ['Site', siteUrl()]];
  }

  function buildCredentialCard(title, rows, note) {
    var card = el('div', 'credential-card');
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', title);
    card.appendChild(el('strong', 'credential-title', title));
    var dl = el('dl', 'credential-list');
    rows.forEach(function (r) {
      dl.appendChild(el('dt', null, r[0]));
      dl.appendChild(el('dd', 'credential-value', r[1]));
    });
    card.appendChild(dl);
    if (note) card.appendChild(el('p', 'credential-note', note));
    var text = title + '\n' + rows.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n');
    var actions = el('div', 'teacher-feedback-actions');
    var btn = el('button', 'btn-action btn-secondary btn-inline', 'Copiar');
    btn.type = 'button';
    var msg = el('span', 'feedback-saved-msg');
    msg.setAttribute('role', 'status');
    btn.addEventListener('click', function () {
      copyText(text).then(function () { msg.textContent = 'Copiado!'; },
        function () { msg.textContent = 'N\u00E3o foi poss\u00EDvel copiar. Selecione o texto e copie manualmente.'; });
    });
    actions.appendChild(btn);
    actions.appendChild(msg);
    card.appendChild(actions);
    return card;
  }

  /* ---------- Cabeçalho global e trilha de navegação (breadcrumb) ---------- */
  function updateGlobalHeader(canonicalRoute) {
    var globalHeader = document.getElementById('global-header');
    var roleBadge = document.getElementById('global-role-badge');
    var sessionBox = document.getElementById('global-session');
    var homeLink = globalHeader ? globalHeader.querySelector('.brand-home-link') : null;
    if (!globalHeader || !sessionBox) return;

    if (isPublicRoute(canonicalRoute)) {
      globalHeader.hidden = true;
      return;
    }

    globalHeader.hidden = false;
    sessionBox.innerHTML = '';

    if (isTeacherRoute(canonicalRoute)) {
      if (roleBadge) roleBadge.textContent = '\u00C1rea do Professor';
      if (homeLink) homeLink.href = '#/professor';
      sessionBox.appendChild(document.createTextNode('Professor: '));
      var strongTeacher = document.createElement('strong');
      var tName = DB.session && DB.session.name;
      strongTeacher.textContent = tName ? tName + ' (' + getTeacherEmail() + ')' : getTeacherEmail();
      sessionBox.appendChild(strongTeacher);
      sessionBox.appendChild(document.createTextNode(' '));
      var logoutT = document.createElement('a');
      logoutT.href = '#/login';
      logoutT.className = 'logout-link';
      logoutT.textContent = 'Sair';
      sessionBox.appendChild(logoutT);
      return;
    }

    if (roleBadge) roleBadge.textContent = '\u00C1rea do Aluno';
    if (homeLink) homeLink.href = '#/unidades';

    var code = getStudentCode();
    if (!code) return;

    var knownName = getStudentName(code);
    if (knownName) {
      sessionBox.appendChild(document.createTextNode('Aluno: '));
      var strongName = document.createElement('strong');
      strongName.textContent = knownName;
      sessionBox.appendChild(strongName);
      sessionBox.appendChild(document.createTextNode(' | C\u00F3digo: '));
    } else {
      sessionBox.appendChild(document.createTextNode('C\u00F3digo: '));
    }
    var strongCode = document.createElement('strong');
    strongCode.className = 'student-code-display';
    strongCode.textContent = code;
    sessionBox.appendChild(strongCode);
    sessionBox.appendChild(document.createTextNode(' '));

    var logout = document.createElement('a');
    logout.href = '#/login';
    logout.className = 'logout-link';
    logout.textContent = 'Sair';
    sessionBox.appendChild(logout);
  }

  function updateBreadcrumb(canonicalRoute) {
    var nav = document.getElementById('global-breadcrumb');
    var list = document.getElementById('breadcrumb-list');
    if (!nav || !list) return;

    if (isPublicRoute(canonicalRoute)) {
      nav.hidden = true;
      list.innerHTML = '';
      return;
    }

    nav.hidden = false;
    list.innerHTML = '';

    var items = [];
    if (isTeacherRoute(canonicalRoute)) {
      var trb = parseTeacherRoute(canonicalRoute) || { page: '#/professor' };
      if (trb.page === '#/professor') {
        items.push({ label: 'Painel do Professor', href: null });
      } else {
        items.push({ label: 'Painel do Professor', href: '#/professor' });
        if (TEACHER_PAGES[trb.page]) {
          items.push({ label: TEACHER_PAGES[trb.page].title, href: null });
        } else {
          var studentHref = studentBase(trb.code);
          items.push({ label: 'Meus alunos', href: '#/professor/alunos' });
          items.push({ label: getStudentName(trb.code) || trb.code, href: trb.page === 'aluno' ? null : studentHref });
          if (trb.page === 'unidade' || trb.page === 'licao') {
            items.push({ label: 'Unidade ' + trb.unit, href: trb.page === 'licao' ? studentHref + '/unidade/' + trb.unit : null });
          }
          if (trb.page === 'licao') items.push({ label: trb.lesson, href: null });
        }
      }
    } else if (canonicalRoute === '#/unidades') {
      items.push({ label: 'Unidades', href: null });
    } else if (canonicalRoute === '#/assuntos') {
      items.push({ label: 'Unidades', href: '#/unidades' });
      items.push({ label: 'Unidade 1', href: null });
    } else if (canonicalRoute.indexOf('#/licao/') === 0) {
      var lc = canonicalRoute.slice('#/licao/'.length);
      items.push({ label: 'Unidades', href: '#/unidades' });
      items.push({ label: 'Unidade 1', href: '#/assuntos' });
      items.push({ label: lc, href: null });
    }

    items.forEach(function (item) {
      var li = document.createElement('li');
      if (item.href) {
        var a = document.createElement('a');
        a.href = item.href;
        a.textContent = item.label;
        li.appendChild(a);
      } else {
        var cur = document.createElement('span');
        cur.setAttribute('aria-current', 'page');
        cur.textContent = item.label;
        li.appendChild(cur);
      }
      list.appendChild(li);
    });
  }


  /* ==================== 4. MÍDIA & ACESSIBILIDADE (SELECTS, FIGURAS, TTS & GRAVAÇÃO) ==================== */
  /* ---------- Dicionário de <select data-opts>, rótulos ARIA e figuras ---------- */
  function populateSelectOptions() {
    document.querySelectorAll('select[data-opts]').forEach(function (sel) {
      var list = OPT_LISTS[sel.getAttribute('data-opts')];
      if (!list) return;
      sel.innerHTML = '';
      var placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = '\u2014';
      sel.appendChild(placeholder);
      list.forEach(function (item) {
        var opt = document.createElement('option');
        opt.setAttribute('lang', 'en');
        if (Array.isArray(item)) {
          opt.value = item[0];
          opt.textContent = item[1];
        } else {
          opt.value = item;
          opt.textContent = item;
        }
        sel.appendChild(opt);
      });
    });

    // Marcar lang="en" também nas <option> não vazias estáticas (ex.: 1C.10 Parte A)
    document.querySelectorAll('.activity-panel select option').forEach(function (opt) {
      if (opt.value && !opt.getAttribute('lang')) {
        opt.setAttribute('lang', 'en');
      }
    });
  }

  function extractCleanContext(containerEl, targetQ) {
    if (!containerEl) return '';
    var parts = [];
    function walk(node) {
      if (node === targetQ) {
        parts.push('___');
        return;
      }
      if (node.nodeType === 3) {
        parts.push(node.textContent);
        return;
      }
      if (node.nodeType !== 1) return;
      if (node.classList && (node.classList.contains('listen-btn') || node.classList.contains('fb'))) {
        return;
      }
      if (node.classList && node.classList.contains('q') && node !== targetQ) {
        parts.push('___');
        return;
      }
      for (var i = 0; i < node.children.length; i++) {
        walk(node.children[i]);
      }
    }
    walk(containerEl);
    var text = parts.join(' ').replace(/\s+/g, ' ').trim();
    if (text.length > 90) {
      text = text.slice(0, 87).trim() + '...';
    }
    return text;
  }

  function assignDescriptiveAriaLabels() {
    var usedLabels = {};
    document.querySelectorAll('.activity-panel').forEach(function (panel) {
      var rawAct = panel.getAttribute('data-activity') || '';
      var actLabel = rawAct.replace('-', '.');

      panel.querySelectorAll('.ex').forEach(function (exEl, exIdx) {
        var titleEl = exEl.querySelector('.ex-title');
        var partLabel = titleEl ? titleEl.textContent.replace(/\s+/g, ' ').trim() : ('Parte ' + (exIdx + 1));
        var exQs = exEl.querySelectorAll('.q');

        exQs.forEach(function (q, qIdx) {
          var existing = q.getAttribute('aria-label');
          var qType = q.getAttribute('data-type');
          if (qType === 'radio' || qType === 'stress' || qType === 'multi') {
            if (!q.getAttribute('role')) q.setAttribute('role', 'group');
          }

          if (existing && existing !== 'resposta') {
            // Preserva rótulos já específicos (ex.: "País da Hana", "First name"), garantindo unicidade por atividade
            var prefixed = actLabel + ' \u2014 ' + existing;
            if (!usedLabels[prefixed]) {
              q.setAttribute('aria-label', prefixed);
              usedLabels[prefixed] = 1;
              return;
            }
          }

          var row = q.closest ? (q.closest('li') || q.closest('tr') || q.closest('.word-row') || q.closest('.sent-row')) : null;
          var ctx = extractCleanContext(row, q);
          if ((qType === 'stress' || qType === 'multi') && (!ctx || ctx === '___')) {
            ctx = Array.prototype.map.call(q.querySelectorAll('.chip'), function (c) {
              return c.textContent.trim();
            }).join(' ');
          }

          var label = actLabel + ' ' + partLabel + ', quest\u00E3o ' + (qIdx + 1);
          if (ctx) {
            label += ': ' + ctx;
          }
          if (usedLabels[label]) {
            usedLabels[label]++;
            label += ' (item ' + usedLabels[label] + ')';
          } else {
            usedLabels[label] = 1;
          }
          q.setAttribute('aria-label', label);
        });
      });
    });
  }

  function initVisualFigures() {
    document.querySelectorAll('figure.visual[data-src]').forEach(function (fig) {
      var src = fig.getAttribute('data-src');
      var alt = fig.getAttribute('data-alt') || '';
      var icon = fig.getAttribute('data-icon') || '\uD83D\uDDBC\uFE0F';
      var caption = fig.querySelector('figcaption');

      var ph = document.createElement('div');
      ph.className = 'visual-placeholder';
      var iconSpan = document.createElement('span');
      iconSpan.className = 'visual-placeholder-icon';
      iconSpan.setAttribute('aria-hidden', 'true');
      iconSpan.textContent = icon;
      ph.appendChild(iconSpan);

      var noteSpan = document.createElement('span');
      noteSpan.className = 'visual-placeholder-note';
      noteSpan.textContent = alt || 'Ilustra\u00E7\u00E3o de apoio';
      ph.appendChild(noteSpan);

      if (caption) {
        fig.insertBefore(ph, caption);
      } else {
        fig.appendChild(ph);
      }

      if (src && typeof window.Image === 'function') {
        var probe = new window.Image();
        probe.onload = function () {
          var img = document.createElement('img');
          img.src = src;
          img.alt = alt;
          if (ph.parentNode === fig) {
            fig.insertBefore(img, ph);
            fig.removeChild(ph);
          }
        };
        probe.onerror = function () {};
        probe.src = src;
      }
    });
  }

  /* ---------- Leitura de voz (TTS) e áudio gravado ---------- */
  var ttsOk = ('speechSynthesis' in window) && ('SpeechSynthesisUtterance' in window);
  var speechSynthesis = ttsOk ? window.speechSynthesis : null;
  var SpeechSynthesisUtterance = ttsOk ? window.SpeechSynthesisUtterance : null;
  var enVoice = null;
  var slowAudio = false;
  var currentAudio = null;

  function pickVoice() {
    var vs = speechSynthesis.getVoices();
    enVoice = vs.find(function (v) { return /^en[-_]US/i.test(v.lang); }) ||
              vs.find(function (v) { return /^en/i.test(v.lang); }) || null;
  }
  if (ttsOk) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

  function stopSpeech() {
    if (currentAudio) {
      try {
        currentAudio.pause();
        currentAudio.currentTime = 0;
      } catch (e) {}
      currentAudio = null;
    }
    if (ttsOk) {
      try { speechSynthesis.cancel(); } catch (e) {}
    }
  }

  function say(text, rate) {
    if (!ttsOk || !text) return;
    stopSpeech();
    (text.match(/[^.!?]+[.!?]*/g) || [text]).forEach(function (part) {
      var u = new SpeechSynthesisUtterance(part.trim());
      u.lang = 'en-US';
      if (enVoice) u.voice = enVoice;
      u.rate = rate || 0.85;
      speechSynthesis.speak(u);
    });
  }

  function getSelectedSpeechRate() {
    return slowAudio ? 0.6 : 0.85;
  }

  function playButtonAudio(btn) {
    var audioSrc = btn.getAttribute('data-audio');
    var sayText = btn.getAttribute('data-say');
    var rate = getSelectedSpeechRate();

    if (audioSrc && typeof window.Audio === 'function') {
      stopSpeech();
      var audio = new window.Audio(audioSrc);
      currentAudio = audio;
      audio.playbackRate = slowAudio ? 0.6 : 1.0;
      var fellBack = false;
      var fallbackToTts = function () {
        if (fellBack) return;
        fellBack = true;
        if (currentAudio === audio) currentAudio = null;
        say(sayText, rate);
      };
      audio.addEventListener('error', fallbackToTts);
      try {
        var playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise.then(null, fallbackToTts);
        }
      } catch (e) {
        fallbackToTts();
      }
      return;
    }

    say(sayText, rate);
  }

  function syncSlowButtons() {
    document.querySelectorAll('.audio-slow-btn').forEach(function (btn) {
      btn.setAttribute('aria-pressed', slowAudio ? 'true' : 'false');
    });
  }

  document.addEventListener('click', function (e) {
    var listenBtn = e.target.closest ? e.target.closest('.listen-btn') : null;
    if (listenBtn) {
      playButtonAudio(listenBtn);
      return;
    }
    var slowBtn = e.target.closest ? e.target.closest('.audio-slow-btn') : null;
    if (slowBtn) {
      slowAudio = !slowAudio;
      syncSlowButtons();
      return;
    }
    var stopBtn = e.target.closest ? e.target.closest('.audio-stop-btn') : null;
    if (stopBtn) {
      stopSpeech();
      return;
    }
    var jumpBtn = e.target.closest ? e.target.closest('.jump-activities-btn') : null;
    if (jumpBtn) {
      var lessonSec = jumpBtn.closest('.view-licao');
      var target = lessonSec ? (lessonSec.querySelector('.lesson-sticky-bar') || lessonSec.querySelector('.activity-list')) : null;
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          block: 'start'
        });
      }
    }
  });

  /* ---------- Gravação de fala no Speaking (MediaRecorder) ---------- */
  var activeRecorderStop = null;
  var REC_FORMATS = [
    { mime: 'audio/webm;codecs=opus', ext: '.webm' },
    { mime: 'audio/webm',             ext: '.webm' },
    { mime: 'audio/mp4;codecs=mp4a.40.2', ext: '.m4a' },
    { mime: 'audio/mp4',              ext: '.m4a' },
    { mime: 'audio/ogg;codecs=opus',  ext: '.ogg' },
    { mime: 'audio/ogg',              ext: '.ogg' }
  ];

  function pickRecordingFormat() {
    if (typeof window.MediaRecorder === 'function' && typeof window.MediaRecorder.isTypeSupported === 'function') {
      for (var i = 0; i < REC_FORMATS.length; i++) {
        try {
          if (window.MediaRecorder.isTypeSupported(REC_FORMATS[i].mime)) {
            return REC_FORMATS[i];
          }
        } catch (e) {}
      }
    }
    return { mime: '', ext: '.webm' };
  }

  function extForMimeType(mime, fallbackExt) {
    var m = String(mime || '').toLowerCase();
    if (m.indexOf('mp4') > -1 || m.indexOf('aac') > -1 || m.indexOf('m4a') > -1) return '.m4a';
    if (m.indexOf('ogg') > -1) return '.ogg';
    if (m.indexOf('webm') > -1) return '.webm';
    return fallbackExt || '.webm';
  }

  function stopActiveRecording() {
    if (typeof activeRecorderStop === 'function') {
      activeRecorderStop();
      activeRecorderStop = null;
    }
  }

  function initSpeakingRecorder(panel, activityId) {
    var exBox = document.createElement('div');
    exBox.className = 'ex recorder-box';

    var title = document.createElement('div');
    title.className = 'ex-title';
    title.textContent = 'Grave sua fala';
    exBox.appendChild(title);

    var supported = !!(
      window.navigator &&
      window.navigator.mediaDevices &&
      typeof window.navigator.mediaDevices.getUserMedia === 'function' &&
      typeof window.MediaRecorder === 'function'
    );

    if (!supported) {
      var noSup = document.createElement('p');
      noSup.className = 'ex-instr rec-unsupported';
      noSup.textContent = 'Grava\u00E7\u00E3o de \u00E1udio n\u00E3o suportada neste navegador ou contexto.';
      exBox.appendChild(noSup);
    } else {
      var chosenFmt = pickRecordingFormat();
      var instr = document.createElement('p');
      instr.className = 'ex-instr';
      instr.textContent = 'Grave sua pr\u00E1tica para se ouvir e, se quiser, baixe o arquivo de \u00E1udio (' + chosenFmt.ext + ') para enviar ao professor.';
      exBox.appendChild(instr);

      var controls = document.createElement('div');
      controls.className = 'recorder-controls';

      var recBtn = document.createElement('button');
      recBtn.type = 'button';
      recBtn.className = 'btn-action btn-secondary rec-toggle-btn';
      recBtn.textContent = '\u25CF Gravar';
      controls.appendChild(recBtn);

      var dlLink = document.createElement('a');
      dlLink.className = 'btn-action btn-secondary rec-download';
      dlLink.download = 'diffusion-' + activityId + chosenFmt.ext;
      dlLink.textContent = 'Baixar ' + chosenFmt.ext;
      dlLink.hidden = true;
      controls.appendChild(dlLink);

      var statusSpan = document.createElement('span');
      statusSpan.className = 'rec-status';
      statusSpan.setAttribute('role', 'status');
      controls.appendChild(statusSpan);

      exBox.appendChild(controls);

      var player = document.createElement('audio');
      player.className = 'rec-player';
      player.controls = true;
      player.hidden = true;
      exBox.appendChild(player);

      var mediaRecorder = null;
      var streamRef = null;
      var chunks = [];
      var blobUrl = null;

      var releaseStream = function () {
        if (streamRef) {
          streamRef.getTracks().forEach(function (t) {
            try { t.stop(); } catch (e) {}
          });
          streamRef = null;
        }
      };

      var stopThisRecorder = function () {
        if (mediaRecorder && mediaRecorder.state === 'recording') {
          try { mediaRecorder.stop(); } catch (e) { releaseStream(); }
        } else {
          releaseStream();
        }
        recBtn.textContent = '\u25CF Gravar';
      };

      recBtn.addEventListener('click', function () {
        if (mediaRecorder && mediaRecorder.state === 'recording') {
          stopThisRecorder();
          activeRecorderStop = null;
          return;
        }
        stopSpeech();
        stopActiveRecording();
        statusSpan.textContent = 'Solicitando microfone...';
        window.navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
          streamRef = stream;
          chunks = [];
          try {
            mediaRecorder = chosenFmt.mime
              ? new window.MediaRecorder(stream, { mimeType: chosenFmt.mime })
              : new window.MediaRecorder(stream);
          } catch (e) {
            mediaRecorder = new window.MediaRecorder(stream);
          }
          mediaRecorder.ondataavailable = function (ev) {
            if (ev.data && ev.data.size > 0) chunks.push(ev.data);
          };
          mediaRecorder.onstop = function () {
            releaseStream();
            recBtn.textContent = '\u25CF Gravar';
            if (chunks.length > 0 && typeof window.Blob === 'function' && window.URL && window.URL.createObjectURL) {
              if (blobUrl && window.URL.revokeObjectURL) {
                try { window.URL.revokeObjectURL(blobUrl); } catch (e) {}
              }
              var actualMime = (mediaRecorder && mediaRecorder.mimeType) || chosenFmt.mime || 'audio/webm';
              var actualExt = extForMimeType(actualMime, chosenFmt.ext);
              var blob = new window.Blob(chunks, { type: actualMime });
              blobUrl = window.URL.createObjectURL(blob);
              player.src = blobUrl;
              player.hidden = false;
              dlLink.download = 'diffusion-' + activityId + actualExt;
              dlLink.textContent = 'Baixar ' + actualExt;
              dlLink.href = blobUrl;
              dlLink.hidden = false;
              statusSpan.textContent = 'Grava\u00E7\u00E3o pronta.';
            } else {
              statusSpan.textContent = '';
            }
          };
          mediaRecorder.start();
          activeRecorderStop = stopThisRecorder;
          recBtn.textContent = '\u25A0 Parar';
          statusSpan.textContent = 'Gravando...';
        }, function () {
          statusSpan.textContent = 'Permiss\u00E3o de microfone negada ou indispon\u00EDvel.';
        });
      });
    }

    var chkEx = panel.querySelector('.chk-list') ? panel.querySelector('.chk-list').closest('.ex') : null;
    var actionsEl = panel.querySelector('.panel-actions');
    if (chkEx && chkEx.parentNode === panel) {
      panel.insertBefore(exBox, chkEx);
    } else if (actionsEl && actionsEl.parentNode === panel) {
      panel.insertBefore(exBox, actionsEl);
    } else {
      panel.appendChild(exBox);
    }
  }


  /* ==================== 5. MOTOR DE LIÇÕES & ATIVIDADES DO ALUNO ==================== */
  var lessonControllers = {};

  /* ---------- Normalização e controles de questão ---------- */
  function norm(t, cs, punct) {
    t = (t || '').replace(/[\u2018\u2019`\u00B4]/g, "'").replace(/\s+/g, ' ').trim();
    if (!punct) {
      t = t.replace(/[.?!]$/, '');
    }
    if (t.normalize) {
      t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }
    return cs ? t : t.toLowerCase();
  }

  function getVal(el) {
    var t = el.getAttribute('data-type');
    if (t === 'radio') {
      var c = el.querySelector('input:checked');
      return c ? c.value : '';
    }
    if (t === 'stress' || t === 'multi') {
      return el.getAttribute('data-value') || '';
    }
    return el.value || '';
  }

  function setVal(el, v) {
    var t = el.getAttribute('data-type');
    if (t === 'radio') {
      el.querySelectorAll('input').forEach(function (r) { r.checked = (r.value === v); });
    } else if (t === 'stress') {
      el.setAttribute('data-value', v);
      el.querySelectorAll('.chip').forEach(function (c) {
        var isSel = c.getAttribute('data-idx') === v;
        c.classList.toggle('sel', isSel);
        c.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      });
    } else if (t === 'multi') {
      el.setAttribute('data-value', v);
      var picked = v ? v.split(',') : [];
      el.querySelectorAll('.chip').forEach(function (c) {
        var isSel = picked.indexOf(c.getAttribute('data-idx')) > -1;
        c.classList.toggle('sel', isSel);
        c.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      });
    } else {
      el.value = v;
    }
  }

  function toggleMulti(el, idx) {
    var cur = (el.getAttribute('data-value') || '').split(',').filter(Boolean);
    var pos = cur.indexOf(idx);
    if (pos > -1) cur.splice(pos, 1); else cur.push(idx);
    cur.sort(function (a, b) { return Number(a) - Number(b); });
    setVal(el, cur.join(','));
  }

  function focusQuestionElement(qEl) {
    if (!qEl) return;
    var t = qEl.getAttribute('data-type');
    var target = qEl;
    if (t === 'radio') {
      target = qEl.querySelector('input:checked') || qEl.querySelector('input');
    } else if (t === 'stress' || t === 'multi') {
      target = qEl.querySelector('.chip');
    }
    if (target && typeof target.focus === 'function') {
      target.focus();
    }
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT' && e.target.closest) {
      var panel = e.target.closest('.activity-panel');
      if (!panel) return;
      e.preventDefault();
      var qWrapper = e.target.closest('.q');
      var qs = Array.prototype.slice.call(panel.querySelectorAll('.q'));
      var idx = qWrapper ? qs.indexOf(qWrapper) : -1;
      if (idx > -1 && idx + 1 < qs.length) {
        focusQuestionElement(qs[idx + 1]);
      } else {
        var submitBtn = panel.querySelector('.submit-act');
        if (submitBtn && !submitBtn.disabled && typeof submitBtn.focus === 'function') {
          submitBtn.focus();
        }
      }
    }
  });

  /* ---------- Progresso das unidades e assuntos ---------- */
  function countCompletedInLesson(lessonCode, studentCode) {
    var ctrl = lessonControllers[lessonCode];
    if (!ctrl) return { done: 0, total: 0 };
    var code = studentCode || getStudentCode();
    var doneCount = 0;
    ctrl.activityIds.forEach(function (actId) {
      var s = loadActivityStateFor(lessonCode, code, actId);
      if (s && s.done) doneCount++;
    });
    return { done: doneCount, total: ctrl.activityIds.length };
  }

  function getUnitsStatusFor(code) {
    var prevDone = true;
    return UNITS_META.map(function (u) {
      var info = { num: u.num, lessons: u.lessons, done: 0, total: 0, status: 'available' };
      if (!prevDone) { info.status = 'locked'; return info; }
      if (u.lessons.length === 0) { info.status = 'soon'; prevDone = false; return info; }
      u.lessons.forEach(function (lc) {
        var s = countCompletedInLesson(lc, code);
        info.done += s.done;
        info.total += s.total;
      });
      if (info.total > 0 && info.done >= info.total) {
        info.status = 'done';
      } else {
        info.status = info.done > 0 ? 'progress' : 'available';
        prevDone = false;
      }
      return info;
    });
  }
  function isUnitAccessibleFor(code, num) {
    var u = getUnitsStatusFor(code)[num - 1];
    return !!u && u.status !== 'locked' && u.lessons.length > 0;
  }
  function readBoxText(btnId, cls) {
    var b = document.getElementById(btnId);
    var e = b ? b.querySelector('.' + cls) : null;
    return e ? e.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  function applyCardBadge(badgeEl, statusKind) {
    if (!badgeEl) return;
    badgeEl.classList.remove('badge-progress', 'badge-done');
    if (statusKind === 'done') {
      badgeEl.textContent = 'Conclu\u00EDda';
      badgeEl.classList.add('badge-done');
    } else if (statusKind === 'progress') {
      badgeEl.textContent = 'Em andamento';
      badgeEl.classList.add('badge-progress');
    } else if (statusKind === 'soon') {
      badgeEl.textContent = 'Em breve';
    } else if (statusKind === 'locked') {
      badgeEl.textContent = '\uD83D\uDD12 Bloqueada';
    } else {
      badgeEl.textContent = 'Dispon\u00EDvel';
    }
  }

  function updateUnitsAndAssuntosProgress() {
    var subjectMap = { '1A': 'box-1a', '1B': 'box-1b', '1C': 'box-1c' };
    Object.keys(subjectMap).forEach(function (lessonCode) {
      var btn = document.getElementById(subjectMap[lessonCode]);
      if (!btn) return;
      var badge = btn.querySelector('.unit-status-badge');
      var footer = btn.querySelector('.unit-footer-info');
      var stats = countCompletedInLesson(lessonCode);

      if (stats.total > 0 && stats.done >= stats.total) {
        applyCardBadge(badge, 'done');
        if (footer) footer.textContent = 'Conclu\u00EDdo';
      } else if (stats.done > 0) {
        applyCardBadge(badge, 'progress');
        if (footer) footer.textContent = stats.done + '/' + stats.total + ' atividades conclu\u00EDdas';
      } else {
        applyCardBadge(badge, 'available');
        if (footer) footer.textContent = '0/' + stats.total + ' atividades conclu\u00EDdas';
      }
    });

    var prevUnitCompleted = true;
    UNITS_META.forEach(function (uMeta) {
      var btn = document.getElementById(uMeta.btnId);
      if (!btn) {
        prevUnitCompleted = false;
        return;
      }
      var badge = btn.querySelector('.unit-status-badge');
      var footer = btn.querySelector('.unit-footer-info');

      if (!prevUnitCompleted) {
        btn.classList.add('locked');
        btn.classList.remove('soon');
        btn.removeAttribute('aria-disabled');
        btn.disabled = true;
        applyCardBadge(badge, 'locked');
        if (footer) footer.textContent = 'Requer conclus\u00E3o da Unidade ' + (uMeta.num - 1);
        prevUnitCompleted = false;
        return;
      }

      if (uMeta.lessons.length === 0) {
        btn.classList.remove('locked');
        btn.classList.add('soon');
        btn.disabled = false;
        btn.setAttribute('aria-disabled', 'true');
        applyCardBadge(badge, 'soon');
        if (footer) footer.textContent = 'Em breve \u2014 conte\u00FAdo em prepara\u00E7\u00E3o';
        prevUnitCompleted = false;
        return;
      }

      var doneSum = 0;
      var totalSum = 0;
      uMeta.lessons.forEach(function (lc) {
        var st = countCompletedInLesson(lc);
        doneSum += st.done;
        totalSum += st.total;
      });

      btn.classList.remove('locked', 'soon');
      btn.removeAttribute('aria-disabled');
      btn.disabled = false;
      if (footer) {
        footer.textContent = doneSum + '/' + totalSum + ' atividades';
      }

      if (totalSum > 0 && doneSum >= totalSum) {
        applyCardBadge(badge, 'done');
        prevUnitCompleted = true;
      } else if (doneSum > 0) {
        applyCardBadge(badge, 'progress');
        prevUnitCompleted = false;
      } else {
        applyCardBadge(badge, 'available');
        prevUnitCompleted = false;
      }
    });
  }

  function handleSupportMaterialFirstVisit(lessonCode) {
    var ctrl = lessonControllers[lessonCode];
    if (!ctrl || !ctrl.supportDetails || !hasStudentSession()) return;
    var vKey = getVisitedKey(lessonCode);
    if (!vKey) return;
    var alreadyVisited = false;
    try {
      alreadyVisited = localStorage.getItem(vKey) === '1';
    } catch (e) {}
    if (alreadyVisited) {
      ctrl.supportDetails.open = false;
      ctrl.supportDetails.removeAttribute('open');
    } else {
      ctrl.supportDetails.open = true;
      ctrl.supportDetails.setAttribute('open', '');
      try { localStorage.setItem(vKey, '1'); } catch (e) {}
    }
  }

  function renderOpenResultBox(resultBox, statusTag, savedState) {
    resultBox.innerHTML = '';
    if (savedState && savedState.feedback) {
      statusTag.textContent = 'Status: Corrigida';
      statusTag.classList.add('tag-status-done');
      var head = document.createElement('div');
      head.textContent = 'Atividade corrigida pelo professor!';
      resultBox.appendChild(head);
      var fbDiv = document.createElement('div');
      fbDiv.className = 'teacher-feedback-display';
      var strong = document.createElement('strong');
      strong.textContent = 'Coment\u00E1rio do professor: ';
      fbDiv.appendChild(strong);
      fbDiv.appendChild(document.createTextNode(savedState.feedback));
      resultBox.appendChild(fbDiv);
    } else {
      statusTag.textContent = 'Status: Aguardando corre\u00E7\u00E3o';
      statusTag.classList.add('tag-status-done');
      resultBox.textContent = 'Resposta enviada! Seu texto foi registrado e est\u00E1 aguardando a corre\u00E7\u00E3o e os coment\u00E1rios do professor.';
    }
    resultBox.hidden = false;
  }

  /* ---------- Inicializador de lição (1A, 1B, 1C) ---------- */
  function initLesson(sectionEl, lessonCode) {
    var filterButtons = sectionEl.querySelectorAll('[data-filter-skill]');
    var cards = sectionEl.querySelectorAll('.activity-card');
    var emptyMsg = sectionEl.querySelector('.empty-filter-msg');
    var filterInfo = sectionEl.querySelector('.filter-info');
    var progressText = sectionEl.querySelector('.lesson-progress-text');
    var progressTrack = sectionEl.querySelector('.lesson-progress-track');
    var progressFill = sectionEl.querySelector('.lesson-progress-fill');
    var supportDetails = sectionEl.querySelector('details.support-material');
    var panels = sectionEl.querySelectorAll('.activity-panel');
    var skillNames = {
      all: 'todas as habilidades',
      reading: 'Reading',
      writing: 'Writing',
      speaking: 'Speaking',
      listening: 'Listening'
    };

    var activityIds = Array.prototype.map.call(panels, function (p) {
      return p.getAttribute('data-activity');
    });

    function filterSkill(skill) {
      var visible = 0;
      filterButtons.forEach(function (btn) {
        var isActive = btn.getAttribute('data-filter-skill') === skill;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      });
      cards.forEach(function (card) {
        var match = skill === 'all' || card.getAttribute('data-skill') === skill;
        card.classList.toggle('hidden', !match);
        if (match) visible++;
      });
      emptyMsg.style.display = visible === 0 ? 'block' : 'none';
      filterInfo.textContent = 'Exibindo ' + visible + ' de ' + cards.length + ' atividades \u2014 ' + skillNames[skill] + '.';
    }

    filterButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        filterSkill(btn.getAttribute('data-filter-skill'));
      });
    });

    function updateProgressUI() {
      var doneCount = 0;
      activityIds.forEach(function (actId) {
        var s = loadActivityState(lessonCode, actId);
        if (s && s.done) doneCount++;
      });
      var total = activityIds.length;
      var pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
      var labelText = doneCount + ' de ' + total + ' atividades conclu\u00EDdas';
      if (progressText) {
        progressText.textContent = labelText;
      }
      if (progressFill) {
        progressFill.style.width = pct + '%';
      }
      if (progressTrack) {
        progressTrack.setAttribute('aria-valuenow', String(pct));
        progressTrack.setAttribute('aria-valuetext', labelText);
      }
      updateUnitsAndAssuntosProgress();
    }

    var panelHandlers = [];

    panels.forEach(function (panel) {
      var id = panel.getAttribute('data-activity');
      var mode = panel.getAttribute('data-mode');
      var card = panel.closest('.activity-card');
      var skill = card.getAttribute('data-skill');
      var statusTag = card.querySelector('.status-tag');
      var toggleBtn = card.querySelector('.toggle-btn');
      var actionsBar = panel.querySelector('.panel-actions');
      var submitBtn = panel.querySelector('.submit-act');
      var resultBox = panel.querySelector('.result-box');
      var checkBtn = null;

      if (!panel.id) panel.setAttribute('id', 'panel-' + id);
      if (toggleBtn && !toggleBtn.getAttribute('aria-controls')) {
        toggleBtn.setAttribute('aria-controls', panel.id);
      }
      if (resultBox && !resultBox.getAttribute('role')) {
        resultBox.setAttribute('role', 'status');
      }

      if (mode === 'graded' && actionsBar && submitBtn) {
        checkBtn = document.createElement('button');
        checkBtn.type = 'button';
        checkBtn.className = 'btn-action btn-secondary check-act';
        checkBtn.textContent = 'Verificar (pr\u00E1tica)';
        actionsBar.insertBefore(checkBtn, submitBtn);
      }

      var practiceHintEl = null;
      if (mode === 'practice' && actionsBar && submitBtn) {
        practiceHintEl = el('p', 'practice-disabled-note', 'Marque pelo menos um item da autoavalia\u00E7\u00E3o para registrar a pr\u00E1tica.');
        practiceHintEl.id = 'practice-hint-' + id;
        submitBtn.setAttribute('aria-describedby', practiceHintEl.id);
        actionsBar.appendChild(practiceHintEl);
      }

      var draftNoteEl = null;
      if (actionsBar) {
        draftNoteEl = el('span', 'draft-saved-note', 'Rascunho salvo neste aparelho');
        draftNoteEl.setAttribute('role', 'status');
        draftNoteEl.setAttribute('aria-live', 'polite');
        draftNoteEl.hidden = true;
        actionsBar.appendChild(draftNoteEl);
      }

      if (mode === 'practice' && skill === 'speaking') {
        initSpeakingRecorder(panel, id);
      }

      var qs = panel.querySelectorAll('.q');
      var checks = panel.querySelectorAll('.chk input');
      var locked = false;
      var done = false;
      var checkedOnce = false;
      var draftTimer = null;

      qs.forEach(function (q) {
        var qType = q.getAttribute('data-type');
        if (qType === 'textarea') {
          var tMax = parseInt(q.getAttribute('maxlength'), 10) || OPEN_ANSWER_MAX_LEN;
          q.setAttribute('maxlength', String(tMax));
          attachCharCounter(q, tMax);
        } else if (qType === 'text') {
          var iMax = parseInt(q.getAttribute('maxlength'), 10) || SHORT_ANSWER_MAX_LEN;
          q.setAttribute('maxlength', String(iMax));
          if (iMax > 500) attachCharCounter(q, iMax);
        }
      });

      function refreshToggle() {
        var open = card.classList.contains('open');
        toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        toggleBtn.textContent = open ? 'Fechar atividade' : (done ? 'Ver atividade' : 'Abrir atividade');
        toggleBtn.className = 'btn-action toggle-btn ' + (done && !open ? 'btn-secondary' : 'btn-primary');
      }

      function hasDraftContent(d) {
        if (!d) return false;
        var hasVal = Array.isArray(d.vals) && d.vals.some(function (v) { return String(v || '').trim() !== ''; });
        var hasChk = Array.isArray(d.checks) && d.checks.some(function (c) { return !!c; });
        return hasVal || hasChk;
      }

      function refreshPracticeSubmitState() {
        if (mode !== 'practice') return;
        if (locked || done) {
          if (practiceHintEl) practiceHintEl.hidden = true;
          return;
        }
        var anyChecked = Array.prototype.some.call(checks, function (c) { return c.checked; });
        submitBtn.disabled = !anyChecked;
        if (practiceHintEl) practiceHintEl.hidden = anyChecked;
      }

      function clearSingleMark(qEl) {
        if (!qEl) return;
        qEl.classList.remove('q-ok', 'q-bad');
        var next = qEl.nextSibling;
        if (next && next.classList && next.classList.contains('fb')) {
          next.parentNode.removeChild(next);
        }
      }

      function clearAllMarks() {
        panel.querySelectorAll('.fb').forEach(function (fb) {
          if (fb.parentNode) fb.parentNode.removeChild(fb);
        });
        qs.forEach(function (q) {
          q.classList.remove('q-ok', 'q-bad');
        });
      }

      function scheduleDraftSave() {
        if (done || locked || !hasStudentSession()) return;
        if (draftTimer) clearTimeout(draftTimer);
        draftTimer = setTimeout(function () {
          draftTimer = null;
          if (done || locked || !hasStudentSession()) return;
          var draftObj = {
            vals: Array.prototype.map.call(qs, getVal),
            checks: Array.prototype.map.call(checks, function (c) { return c.checked; })
          };
          if (hasDraftContent(draftObj)) {
            saveDraftState(lessonCode, id, draftObj);
            if (draftNoteEl) draftNoteEl.hidden = false;
          } else {
            removeDraftState(lessonCode, id);
            if (draftNoteEl) draftNoteEl.hidden = true;
          }
        }, 400);
      }

      toggleBtn.addEventListener('click', function () {
        card.classList.toggle('open');
        refreshToggle();
      });

      panel.addEventListener('click', function (e) {
        var chip = e.target.classList && e.target.classList.contains('chip') ? e.target : null;
        if (!chip || locked) return;
        var box = chip.parentNode;
        clearSingleMark(box);
        if (box.getAttribute('data-type') === 'multi') {
          toggleMulti(box, chip.getAttribute('data-idx'));
        } else {
          setVal(box, chip.getAttribute('data-idx'));
        }
        scheduleDraftSave();
      });

      panel.addEventListener('input', function (e) {
        if (locked) return;
        var qEl = e.target && e.target.closest ? e.target.closest('.q') : null;
        if (qEl) {
          clearSingleMark(qEl);
          scheduleDraftSave();
        }
      });

      panel.addEventListener('change', function (e) {
        if (locked) return;
        var qEl = e.target && e.target.closest ? e.target.closest('.q') : null;
        if (qEl) {
          clearSingleMark(qEl);
          scheduleDraftSave();
        }
        if (e.target && e.target.closest && e.target.closest('.chk')) {
          refreshPracticeSubmitState();
          scheduleDraftSave();
        }
      });

      function lock() {
        locked = true;
        panel.querySelectorAll('input, select, textarea').forEach(function (el) { el.disabled = true; });
        panel.querySelectorAll('.stress, .multi').forEach(function (el) { el.classList.add('locked'); });
        submitBtn.disabled = true;
        if (checkBtn) checkBtn.disabled = true;
        if (practiceHintEl) practiceHintEl.hidden = true;
        if (draftNoteEl) draftNoteEl.hidden = true;
      }

      function clearFeedbackAndUnlock() {
        if (draftTimer) {
          clearTimeout(draftTimer);
          draftTimer = null;
        }
        locked = false;
        done = false;
        checkedOnce = false;
        clearAllMarks();
        qs.forEach(function (q) {
          setVal(q, '');
        });
        checks.forEach(function (c) { c.checked = false; });
        panel.querySelectorAll('input, select, textarea').forEach(function (el) { el.disabled = false; });
        panel.querySelectorAll('.stress, .multi').forEach(function (el) { el.classList.remove('locked'); });
        submitBtn.disabled = false;
        if (checkBtn) checkBtn.disabled = false;
        if (draftNoteEl) draftNoteEl.hidden = true;
        resultBox.hidden = true;
        resultBox.innerHTML = '';
        var after = panel.querySelector('.after-submit');
        if (after) after.hidden = true;
        statusTag.textContent = 'Status: Pendente';
        statusTag.classList.remove('tag-status-done');
        refreshPracticeSubmitState();
        refreshToggle();
      }

      function isQuestionCorrect(q) {
        var cs = q.getAttribute('data-cs') === '1';
        var punct = q.getAttribute('data-punct') === '1';
        var answers = q.getAttribute('data-ans').split('|').map(function (a) { return norm(a, cs, punct); });
        var user = norm(getVal(q), cs, punct);
        return answers.indexOf(user) > -1;
      }

      if (checkBtn) {
        checkBtn.addEventListener('click', function () {
          if (locked || done || checkedOnce) return;
          checkedOnce = true;
          checkBtn.disabled = true;
          clearAllMarks();
          var ok = 0;
          qs.forEach(function (q) {
            if (isQuestionCorrect(q)) ok++;
          });
          resultBox.textContent = 'Voc\u00EA acertou ' + ok + ' de ' + qs.length + ' at\u00E9 agora. Revise antes de enviar.';
          resultBox.hidden = false;
          saveActivityState(lessonCode, id, { done: false, checked: true });
          var checkDraft = {
            vals: Array.prototype.map.call(qs, getVal),
            checks: Array.prototype.map.call(checks, function (c) { return c.checked; })
          };
          if (hasDraftContent(checkDraft)) {
            saveDraftState(lessonCode, id, checkDraft);
            if (draftNoteEl) draftNoteEl.hidden = false;
          }
        });
      }

      function grade() {
        // TODO(backend): correção no servidor na Fase 3.
        clearAllMarks();
        var ok = 0;
        qs.forEach(function (q) {
          var good = isQuestionCorrect(q);
          if (good) ok++;
          q.classList.add(good ? 'q-ok' : 'q-bad');
          var fb = document.createElement('span');
          fb.className = 'fb ' + (good ? 'fb-ok' : 'fb-bad');
          if (good) {
            fb.textContent = '\u2714';
          } else {
            var show = q.getAttribute('data-show') || q.getAttribute('data-ans').split('|')[0];
            var hint = q.getAttribute('data-hint');
            fb.appendChild(document.createTextNode('\u2718 ' + show));
            if (hint) {
              fb.appendChild(document.createTextNode(' \u2014 '));
              var hintSpan = el('span', null, hint);
              hintSpan.setAttribute('lang', 'pt-BR');
              fb.appendChild(hintSpan);
            }
          }
          q.parentNode.insertBefore(fb, q.nextSibling);
        });
        resultBox.textContent = 'Resultado: ' + ok + ' de ' + qs.length + ' acertos. As respostas corretas aparecem ao lado das marcadas com \u2718.';
        resultBox.hidden = false;
        var after = panel.querySelector('.after-submit');
        if (after) after.hidden = false;
        statusTag.textContent = 'Status: Conclu\u00EDda (' + ok + '/' + qs.length + ' acertos)';
        statusTag.classList.add('tag-status-done');
        return ok;
      }

      function appendTeacherReview(st) {
        if (!st) return;
        if (typeof st.teacherScore === 'number') {
          statusTag.textContent = 'Status: Corrigida pelo professor (' + st.teacherScore + '/' + qs.length + ')';
        } else if (st.teacherConfirmed) {
          statusTag.textContent = 'Status: Pr\u00E1tica confirmada pelo professor';
        }
        if (st.feedback) {
          var fbDiv = document.createElement('div');
          fbDiv.className = 'teacher-feedback-display';
          var strong = document.createElement('strong');
          strong.textContent = 'Coment\u00E1rio do professor: ';
          fbDiv.appendChild(strong);
          fbDiv.appendChild(document.createTextNode(st.feedback));
          resultBox.appendChild(fbDiv);
        }
      }

      function finish(savedState) {
        done = true;
        var okCount = 0;
        if (mode === 'graded') {
          okCount = grade();
          appendTeacherReview(savedState || loadActivityState(lessonCode, id));
        } else if (mode === 'open') {
          renderOpenResultBox(resultBox, statusTag, savedState || loadActivityState(lessonCode, id));
        } else {
          resultBox.textContent = 'Pr\u00E1tica registrada. Seu professor vai conferir na pr\u00F3xima aula.';
          resultBox.hidden = false;
          statusTag.textContent = 'Status: Praticada (autoavalia\u00E7\u00E3o)';
          statusTag.classList.add('tag-status-done');
          appendTeacherReview(savedState || loadActivityState(lessonCode, id));
        }
        lock();
        refreshToggle();
        return okCount;
      }

      function syncCharCounters() {
        qs.forEach(function (q) {
          if (typeof q._syncCharCounter === 'function') q._syncCharCounter();
        });
      }

      function syncPanel() {
        clearFeedbackAndUnlock();
        var saved = loadActivityState(lessonCode, id);
        if (saved && saved.done) {
          checkedOnce = !!saved.checked;
          qs.forEach(function (q, i) { setVal(q, (saved.vals && saved.vals[i]) || ''); });
          checks.forEach(function (c, i) { c.checked = !!(saved.checks && saved.checks[i]); });
          syncCharCounters();
          finish(saved);
          return;
        }
        if (saved && saved.checked) {
          checkedOnce = true;
          if (checkBtn) checkBtn.disabled = true;
        }
        var draft = loadDraftState(lessonCode, id);
        if (draft) {
          qs.forEach(function (q, i) { setVal(q, (draft.vals && draft.vals[i]) || ''); });
          checks.forEach(function (c, i) { c.checked = !!(draft.checks && draft.checks[i]); });
          if (draftNoteEl) draftNoteEl.hidden = !hasDraftContent(draft);
        }
        syncCharCounters();
        refreshPracticeSubmitState();
      }

      function findOverLimitQuestion() {
        var bad = null;
        qs.forEach(function (q) {
          if (bad) return;
          var qType = q.getAttribute('data-type');
          if (qType !== 'text' && qType !== 'textarea') return;
          var maxL = parseInt(q.getAttribute('maxlength'), 10) ||
            (qType === 'textarea' ? OPEN_ANSWER_MAX_LEN : SHORT_ANSWER_MAX_LEN);
          var trimmed = getVal(q).trim();
          if (trimmed.length > maxL) {
            bad = { el: q, max: maxL };
          }
        });
        return bad;
      }

      submitBtn.addEventListener('click', function () {
        if (locked || done) return;

        var over = findOverLimitQuestion();
        if (over) {
          uiAlert('Uma das respostas ultrapassou o limite m\u00E1ximo de ' + formatCharNum(over.max) + ' caracteres. Reduza o texto antes de enviar.');
          if (over.el && typeof over.el.focus === 'function') over.el.focus();
          return;
        }

        if (mode === 'practice') {
          var anyChecked = Array.prototype.some.call(checks, function (c) { return c.checked; });
          if (!anyChecked) return;
          var practiceState = {
            done: true,
            vals: Array.prototype.map.call(qs, function (q) { return getVal(q).trim(); }),
            checks: Array.prototype.map.call(checks, function (c) { return c.checked; }),
            submittedAt: new Date().toISOString()
          };
          if (draftTimer) { clearTimeout(draftTimer); draftTimer = null; }
          removeDraftState(lessonCode, id);
          saveActivityState(lessonCode, id, practiceState);
          finish(practiceState);
          updateProgressUI();
          return;
        }

        if (mode === 'open') {
          var emptyOpen = Array.prototype.some.call(qs, function (q) { return !getVal(q).trim(); });
          if (emptyOpen) {
            uiAlert(qs.length > 1
              ? 'Preencha todos os campos da ficha e escreva sua apresenta\u00E7\u00E3o antes de enviar.'
              : 'Escreva sua mini-apresenta\u00E7\u00E3o antes de enviar.');
            return;
          }
        }

        var confirmMsg = 'Envio \u00FAnico: depois de enviar, voc\u00EA n\u00E3o poder\u00E1 alterar as respostas. Deseja enviar?';
        if (mode === 'graded') {
          var blanks = 0;
          qs.forEach(function (q) {
            if (!getVal(q).trim()) blanks++;
          });
          if (blanks > 0) {
            confirmMsg = 'Voc\u00EA deixou ' + blanks + ' quest\u00E3o(\u00F5es) em branco. Envio \u00FAnico: n\u00E3o ser\u00E1 poss\u00EDvel alterar. Deseja enviar?';
          }
        }

        uiConfirm(confirmMsg).then(function (confirmed) {
          if (!confirmed || locked || done) return;
          if (draftTimer) { clearTimeout(draftTimer); draftTimer = null; }
          removeDraftState(lessonCode, id);
          var valsSnapshot = Array.prototype.map.call(qs, function (q) { return getVal(q).trim(); });
          var checksSnapshot = Array.prototype.map.call(checks, function (c) { return c.checked; });
          var state = {
            done: true,
            checked: checkedOnce,
            vals: valsSnapshot,
            checks: checksSnapshot,
            submittedAt: new Date().toISOString()
          };
          finish(state);
          saveActivityState(lessonCode, id, state);
          updateProgressUI();
        });
      });

      panelHandlers.push({
        id: id,
        mode: mode,
        qs: qs,
        card: card,
        sync: syncPanel,
        isDone: function () { return done; }
      });
    });

    function syncAll() {
      panelHandlers.forEach(function (h) { h.sync(); });
      updateProgressUI();
    }

    filterSkill('all');
    syncAll();

    return {
      lessonCode: lessonCode,
      activityIds: activityIds,
      panelHandlers: panelHandlers,
      supportDetails: supportDetails,
      sync: syncAll,
      updateProgress: updateProgressUI
    };
  }


  /* ==================== 6. PAINEL DO PROFESSOR (ALUNOS, PROGRESSO & CORREÇÕES) ==================== */
  var teacherLessonFilter = 'all';
  var pendingFocus = '';
  var revealedPin = null;   // { code, pin } — só em memória, some ao sair da página do aluno

  /* ---------- Apuração de notas e progresso do aluno ---------- */
  // Sempre recalcula a partir de vals e do gabarito; nunca confia em score/total salvos.
  function computeSavedGradedScore(lessonCode, activityId, savedState) {
    if (!savedState) return { score: 0, total: 0 };
    var ctrl = lessonControllers[lessonCode];
    if (!ctrl) return { score: 0, total: 0 };
    var handler = null;
    ctrl.panelHandlers.forEach(function (h) {
      if (h.id === activityId) handler = h;
    });
    if (!handler) return { score: 0, total: 0 };
    var ok = 0;
    handler.qs.forEach(function (q, idx) {
      var cs = q.getAttribute('data-cs') === '1';
      var punct = q.getAttribute('data-punct') === '1';
      var answers = q.getAttribute('data-ans').split('|').map(function (a) { return norm(a, cs, punct); });
      var userVal = (savedState.vals && savedState.vals[idx]) || '';
      if (answers.indexOf(norm(userVal, cs, punct)) > -1) ok++;
    });
    return { score: ok, total: handler.qs.length };
  }

  function isAnswerCorrect(q, val) {
    var cs = q.getAttribute('data-cs') === '1';
    var punct = q.getAttribute('data-punct') === '1';
    var answers = (q.getAttribute('data-ans') || '').split('|').map(function (a) { return norm(a, cs, punct); });
    return answers.indexOf(norm(val, cs, punct)) > -1;
  }
  function getEffectiveScore(lc, id, st) {
    var base = computeSavedGradedScore(lc, id, st);
    if (typeof st.teacherScore === 'number') {
      return { score: st.teacherScore, total: base.total, adjusted: true };
    }
    return base;
  }

  function getStudentProgress(code) {
    var p = { done: 0, total: 0, pending: 0, gradedSum: 0, gradedTotal: 0,
              current: null, next: null, last: null, lessons: {}, skills: {} };
    LESSON_ORDER.forEach(function (lc) {
      var ctrl = lessonControllers[lc];
      if (!ctrl) return;
      var ls = { done: 0, total: ctrl.panelHandlers.length, pending: 0, gradedSum: 0, gradedTotal: 0, items: [] };
      ctrl.panelHandlers.forEach(function (h) {
        var st = loadActivityStateFor(lc, code, h.id);
        var titleEl = h.card.querySelector('.activity-title');
        var item = { lesson: lc, id: h.id, mode: h.mode, skill: h.card.getAttribute('data-skill'),
                     title: titleEl ? titleEl.textContent.trim() : h.id, state: st, handler: h, pending: false };
        if (st && st.done) {
          ls.done++;
          if (h.mode === 'graded') {
            item.score = getEffectiveScore(lc, h.id, st);
            ls.gradedSum += item.score.score;
            ls.gradedTotal += item.score.total;
            var sk = p.skills[item.skill] || (p.skills[item.skill] = { sum: 0, total: 0 });
            sk.sum += item.score.score;
            sk.total += item.score.total;
          }
          item.pending = (h.mode === 'open' && !st.feedback) || (h.mode === 'practice' && !st.teacherConfirmed);
          if (item.pending) ls.pending++;
          if (st.submittedAt && (!p.last || st.submittedAt > p.last)) p.last = st.submittedAt;
        } else if (!p.next) {
          p.next = item;
        }
        ls.items.push(item);
      });
      p.done += ls.done;
      p.total += ls.total;
      p.pending += ls.pending;
      p.gradedSum += ls.gradedSum;
      p.gradedTotal += ls.gradedTotal;
      if (!p.current && ls.done < ls.total) p.current = lc;
      p.lessons[lc] = ls;
    });
    return p;
  }

  /* ---------- Lista de alunos, blocos e pendências ---------- */
  function renderTeacherStudentList() {
    var listEl = document.getElementById('teacher-student-list');
    if (!listEl) return;
    var searchEl = document.getElementById('student-search');
    var infoEl = document.getElementById('student-search-info');
    var countEl = document.getElementById('student-count');
    var all = getStudentsOfTeacher(getTeacherEmail());
    var rawQ = searchEl ? searchEl.value.trim().slice(0, SEARCH_MAX_LEN) : '';
    var q = normalizeSearch(rawQ);
    var filtered = all.filter(function (s) {
      return !q || normalizeSearch(s.name).indexOf(q) > -1 || normalizeSearch(s.code).indexOf(q) > -1;
    });
    if (countEl) countEl.textContent = '(' + all.length + ')';
    if (infoEl) infoEl.textContent = q ? ('Exibindo ' + filtered.length + ' de ' + all.length + ' aluno(s).') : '';
    listEl.innerHTML = '';
    if (filtered.length === 0) {
      if (all.length === 0) {
        var emptyLi = el('li', 'teacher-empty-msg', 'Nenhum aluno cadastrado ainda. ');
        var newLink = el('a', 'form-msg-link', 'Cadastrar novo aluno \u2192');
        newLink.href = '#/professor/cadastrar';
        emptyLi.appendChild(newLink);
        listEl.appendChild(emptyLi);
      } else {
        listEl.appendChild(el('li', 'teacher-empty-msg', 'Nenhum aluno encontrado para "' + rawQ + '".'));
      }
      return;
    }
    var lastLetter = '';
    filtered.forEach(function (s) {
      var letter = normalizeSearch(s.name).charAt(0).toUpperCase();
      if (letter !== lastLetter) {
        lastLetter = letter;
        var sep = el('li', 'student-letter', letter);
        sep.setAttribute('aria-hidden', 'true');
        listEl.appendChild(sep);
      }
      var p = getStudentProgress(s.code);
      var pct = p.total ? Math.round(p.done / p.total * 100) : 0;
      var a = el('a', 'student-row');
      a.href = studentBase(s.code);
      var main = el('span', 'student-row-main');
      main.appendChild(el('strong', null, s.name));
      main.appendChild(el('span', 'student-row-meta', s.code + ' \u2022 ' +
        (p.current ? 'Assunto ' + p.current : 'Unidade 1 conclu\u00EDda') + ' \u2022 ' +
        p.done + '/' + p.total + ' atividades (' + pct + '%)'));
      a.appendChild(main);
      var side = el('span', 'student-row-side');
      var track = el('span', 'mini-track');
      track.setAttribute('role', 'progressbar');
      track.setAttribute('aria-valuemin', '0');
      track.setAttribute('aria-valuemax', '100');
      track.setAttribute('aria-valuenow', String(pct));
      track.setAttribute('aria-label', 'Progresso de ' + s.name);
      var fill = el('span', 'mini-fill');
      fill.style.width = pct + '%';
      track.appendChild(fill);
      side.appendChild(track);
      if (p.pending > 0) side.appendChild(el('span', 'tag tag-pending', p.pending + ' a corrigir'));
      if (!s.hasPin) side.appendChild(el('span', 'tag tag-pending', 'Sem PIN'));
      a.appendChild(side);
      var li = el('li');
      li.appendChild(a);
      listEl.appendChild(li);
    });
  }

  /* ---------- Bloco no estilo .unit-box ---------- */
  function buildBlock(o) {
    var btn = el('button', 'unit-box');
    btn.type = 'button';
    if (o.status === 'locked') btn.classList.add('locked');
    if (o.status === 'soon') btn.classList.add('soon');
    if (o.disabled) btn.disabled = true;
    var top = el('span', 'unit-block');
    var row = el('span', 'unit-block unit-top-row');
    row.appendChild(el('span', 'unit-number', o.label));
    var badge = el('span', 'unit-status-badge');
    applyCardBadge(badge, o.status || 'available');
    if (o.badgeText) badge.textContent = o.badgeText;
    row.appendChild(badge);
    top.appendChild(row);
    if (o.topics) top.appendChild(el('span', 'unit-block unit-topics', o.topics));
    if (o.name) top.appendChild(el('span', 'unit-block unit-name', o.name));
    if (o.pending) top.appendChild(el('span', 'tag tag-pending block-pending', o.pending + ' a corrigir'));
    btn.appendChild(top);
    btn.appendChild(el('span', 'unit-block unit-footer-info', o.footer || ''));
    if (o.href && !o.disabled) btn.setAttribute('data-teacher-href', o.href);
    return btn;
  }

  function renderTeacherPage(canonical) {
    var tr = parseTeacherRoute(canonical);
    if (!tr) return;
    if (tr.page === '#/professor') renderTeacherHub();
    else if (tr.page === '#/professor/alunos') renderTeacherStudentList();
    else if (tr.page === '#/professor/pendentes') renderPendingPage();
    else if (tr.page === '#/professor/conta') renderTeacherAccount();
    else if (tr.page === '#/professor/cadastrar') {
      var cred = document.getElementById('new-student-credentials');
      var st = document.getElementById('new-student-status');
      if (cred) { cred.innerHTML = ''; cred.hidden = true; }
      if (st) st.textContent = '';
    }
    else if (tr.page === 'aluno') renderStudentHome(tr.code);
    else if (tr.page === 'unidade') renderStudentUnit(tr.code, tr.unit);
    else if (tr.page === 'licao') renderStudentLesson(tr.code, tr.lesson, false);
  }

  /* ---------- Painel (5 blocos) ---------- */
  function collectPendingItems(email) {
    var out = [];
    getStudentsOfTeacher(email).forEach(function (s) {
      var p = getStudentProgress(s.code);
      LESSON_ORDER.forEach(function (lc) {
        var ls = p.lessons[lc];
        if (!ls) return;
        ls.items.forEach(function (it) { if (it.pending) out.push({ student: s, item: it }); });
      });
    });
    out.sort(function (a, b) {
      var x = a.item.state.submittedAt || '', y = b.item.state.submittedAt || '';
      return x < y ? -1 : (x > y ? 1 : 0);   // mais antigas primeiro
    });
    return out;
  }

  function renderTeacherHub() {
    var box = document.getElementById('teacher-hub');
    if (!box) return;
    box.innerHTML = '';
    var email = getTeacherEmail();
    var nStudents = getStudentsOfTeacher(email).length;
    var nPending = collectPendingItems(email).length;
    box.appendChild(buildBlock({ label: 'Cadastro', badgeText: 'Novo aluno',
      name: 'Cadastrar novo aluno', topics: 'Gera o c\u00F3digo de acesso do aluno',
      footer: 'Abrir formul\u00E1rio', href: '#/professor/cadastrar' }));
    box.appendChild(buildBlock({ label: 'Alunos', badgeText: nStudents + ' cadastrado(s)',
      name: 'Meus alunos', topics: 'Lista alfab\u00E9tica com pesquisa',
      footer: 'Ver evolu\u00E7\u00E3o por unidade e assunto', href: '#/professor/alunos' }));
    box.appendChild(buildBlock({ label: 'Corre\u00E7\u00F5es', status: nPending ? 'progress' : 'done',
      badgeText: nPending ? nPending + ' pendente(s)' : 'Em dia',
      name: 'Corre\u00E7\u00F5es pendentes', topics: 'Produ\u00E7\u00F5es escritas e pr\u00E1ticas de speaking',
      footer: nPending ? 'Clique para corrigir' : 'Nenhuma pend\u00EAncia', href: '#/professor/pendentes' }));
    box.appendChild(buildBlock({ label: 'Material', badgeText: 'Consulta',
      name: 'Gabarito do Professor', topics: 'Respostas de apoio para atividades em aula',
      footer: 'Abrir gabaritos', href: '#/professor/gabaritos' }));
    var hasRec = !!(DB.session && DB.session.hasRecovery);
    box.appendChild(buildBlock({ label: 'Conta', status: hasRec ? 'done' : 'progress',
      badgeText: hasRec ? 'Protegida' : '\u26A0 Configurar',
      name: 'Minha conta', topics: 'Senha e chave de recupera\u00E7\u00E3o',
      footer: hasRec ? 'Trocar senha ou gerar nova chave' : 'Gere sua chave de recupera\u00E7\u00E3o',
      href: '#/professor/conta' }));
    var alertEl = document.getElementById('teacher-hub-alert');
    if (alertEl) {
      alertEl.textContent = hasRec ? '' :
        'Sua conta ainda n\u00E3o tem chave de recupera\u00E7\u00E3o. Sem ela, n\u00E3o \u00E9 poss\u00EDvel recuperar a senha. Abra "Minha conta" para gerar a chave e trocar a senha.';
      alertEl.hidden = hasRec;
    }
  }

  /* ---------- Correções pendentes ---------- */
  function renderPendingPage() {
    var listEl = document.getElementById('pending-list');
    var info = document.getElementById('pending-info');
    if (!listEl) return;
    listEl.innerHTML = '';
    var rows = collectPendingItems(getTeacherEmail());
    if (info) {
      info.textContent = rows.length
        ? rows.length + ' atividade(s) aguardando sua corre\u00E7\u00E3o, das mais antigas para as mais recentes.'
        : '';
    }
    if (!rows.length) {
      listEl.appendChild(el('li', 'teacher-empty-msg', 'Tudo em dia! Nenhuma corre\u00E7\u00E3o pendente.'));
      return;
    }
    rows.forEach(function (r) {
      var a = el('a', 'student-row');
      a.href = studentBase(r.student.code) + '/licao/' + r.item.lesson;
      a.addEventListener('click', function () { pendingFocus = r.item.id; });
      var main = el('span', 'student-row-main');
      main.appendChild(el('strong', null, r.student.name + ' \u2014 ' + r.item.title));
      main.appendChild(el('span', 'student-row-meta', MODE_LABELS[r.item.mode] + ' \u2022 Assunto ' +
        r.item.lesson + ' \u2022 entregue em ' + formatDate(r.item.state.submittedAt)));
      a.appendChild(main);
      a.appendChild(el('span', 'tag tag-pending', r.item.mode === 'open' ? 'Corrigir texto' : 'Confirmar pr\u00E1tica'));
      var li = el('li');
      li.appendChild(a);
      listEl.appendChild(li);
    });
  }

  /* ---------- Visão individual do aluno e correções ---------- */
  function buildStudentSummary(s, p) {
    var wrap = el('div');
    wrap.appendChild(el('p', 'professor-lead',
      'C\u00F3digo de acesso: ' + s.code + (s.email ? ' \u2022 ' + s.email : '') +
      ' \u2022 Cadastrado em ' + formatDate(s.createdAt) +
      (p.last ? ' \u2022 \u00DAltima entrega: ' + formatDate(p.last) : ' \u2022 Nenhuma entrega ainda')));
    var grid = el('div', 'stat-grid');
    [
      ['Onde est\u00E1', p.current ? 'Unidade 1 \u2022 Assunto ' + p.current : 'Unidade 1 conclu\u00EDda'],
      ['Pr\u00F3xima atividade', p.next ? p.next.title : '\u2014'],
      ['Atividades feitas', p.done + ' de ' + p.total],
      ['M\u00E9dia (avaliadas)', p.gradedTotal ? Math.round(p.gradedSum / p.gradedTotal * 100) + '%' : '\u2014'],
      ['A corrigir', String(p.pending)]
    ].forEach(function (pair) {
      var c = el('div', 'stat-card');
      c.appendChild(el('span', 'stat-label', pair[0]));
      c.appendChild(el('strong', 'stat-value', pair[1]));
      grid.appendChild(c);
    });
    wrap.appendChild(grid);
    return wrap;
  }
  function buildSkillSection(p) {
    var det = el('details', 'support-material mt-4');
    det.appendChild(el('summary', null, 'Desempenho por habilidade (atividades avaliadas)'));
    var body = el('div', 'support-material-body');
    Object.keys(SKILL_LABELS).forEach(function (sk) {
      var d = p.skills[sk];
      var pct = d && d.total ? Math.round(d.sum / d.total * 100) : null;
      var row = el('div', 'skill-bar-row');
      row.appendChild(el('span', null, SKILL_LABELS[sk]));
      var track = el('span', 'mini-track');
      track.setAttribute('role', 'progressbar');
      track.setAttribute('aria-valuemin', '0');
      track.setAttribute('aria-valuemax', '100');
      track.setAttribute('aria-valuenow', String(pct || 0));
      track.setAttribute('aria-label', 'Desempenho em ' + SKILL_LABELS[sk]);
      var fill = el('span', 'mini-fill');
      fill.style.width = (pct || 0) + '%';
      track.appendChild(fill);
      row.appendChild(track);
      row.appendChild(el('span', null, pct === null ? 'sem dados' : pct + '%'));
      body.appendChild(row);
    });
    det.appendChild(body);
    return det;
  }

  /* ---------- Aluno: blocos das unidades ---------- */
  function buildStudentAccessBox(s) {
    var sec = el('section', 'topic-box mb-14');
    sec.appendChild(el('h2', 'teacher-box-h2', 'Acesso do aluno'));
    var body = el('div', 'topic-body');
    var state = el('p', s.hasPin ? 'ex-instr' : 'warn-box',
      'C\u00F3digo: ' + s.code + ' \u2022 PIN: ' +
      (s.hasPin ? 'definido (oculto por seguran\u00E7a)' : 'N\u00C3O definido \u2014 o aluno n\u00E3o consegue entrar'));
    body.appendChild(state);
    var btn = el('button', 'btn-action btn-primary btn-inline', s.hasPin ? 'Gerar novo PIN' : 'Gerar PIN');
    btn.type = 'button';
    body.appendChild(btn);
    var out = el('div', 'credential-wrap');
    if (revealedPin && revealedPin.code === s.code) {
      out.appendChild(buildCredentialCard('Diffusion \u2014 acesso do aluno',
        studentAccessRows(s.name, s.code, revealedPin.pin), 'Copie ou anote agora: o PIN n\u00E3o ser\u00E1 mostrado de novo.'));
    }
    body.appendChild(out);
    btn.addEventListener('click', function () {
      var ask = s.hasPin
        ? uiConfirm('Gerar um novo PIN para ' + s.name + '? O PIN atual deixar\u00E1 de funcionar e o aluno ser\u00E1 desconectado.')
        : Promise.resolve(true);
      ask.then(function (ok) {
        if (!ok) return;
        btn.disabled = true;
        dbResetStudentPin(s.code).then(function (pin) {
          revealedPin = { code: s.code, pin: pin };
          renderStudentHome(s.code);
        }, function (err) {
          uiAlert('N\u00E3o foi poss\u00EDvel gerar o PIN. ' + friendlyDbError(err));
          btn.disabled = false;
        });
      });
    });
    sec.appendChild(body);
    return sec;
  }

  function renderStudentHome(code) {
    var s = getStudent(code);
    var box = document.getElementById('student-home');
    var title = document.getElementById('student-home-title');
    if (!s || !box) return;
    title.textContent = s.name;
    box.innerHTML = '';
    var p = getStudentProgress(code);
    box.appendChild(buildStudentSummary(s, p));
    box.appendChild(buildStudentAccessBox(s));
    box.appendChild(el('h2', 'section-title mt-4', 'Unidades do curso'));
    var grid = el('div', 'units-grid-6');
    getUnitsStatusFor(code).forEach(function (u) {
      var pend = 0;
      u.lessons.forEach(function (lc) { if (p.lessons[lc]) pend += p.lessons[lc].pending; });
      var footer = u.status === 'locked' ? 'Bloqueada para o aluno (requer Unidade ' + (u.num - 1) + ')'
        : u.status === 'soon' ? 'Em breve \u2014 conte\u00FAdo em prepara\u00E7\u00E3o'
        : u.done + '/' + u.total + ' atividades conclu\u00EDdas';
      grid.appendChild(buildBlock({
        label: 'Unidade ' + u.num, status: u.status,
        topics: readBoxText('box-u' + u.num, 'unit-topics'),
        name: readBoxText('box-u' + u.num, 'unit-name'),
        footer: footer, pending: pend,
        disabled: u.status === 'locked' || u.status === 'soon',
        href: studentBase(code) + '/unidade/' + u.num
      }));
    });
    box.appendChild(grid);
    box.appendChild(buildSkillSection(p));
  }

  /* ---------- Aluno: blocos dos assuntos da unidade ---------- */
  function renderStudentUnit(code, num) {
    var s = getStudent(code);
    var box = document.getElementById('student-unit');
    var title = document.getElementById('student-unit-title');
    var back = document.getElementById('student-unit-back');
    var meta = UNITS_META[num - 1];
    if (!s || !box || !meta) return;
    title.textContent = s.name + ' \u2014 Unidade ' + num;
    if (back) {
      back.href = studentBase(code);
      back.textContent = '\u2190 Voltar \u00E0s unidades de ' + s.name;
    }
    box.innerHTML = '';
    var p = getStudentProgress(code);
    box.appendChild(el('p', 'professor-lead', readBoxText('box-u' + num, 'unit-name') +
      '. Escolha um assunto para ver as atividades, notas e corre\u00E7\u00F5es do aluno.'));
    var grid = el('div', 'units-grid-3');
    meta.lessons.forEach(function (lc) {
      var ls = p.lessons[lc] || { done: 0, total: 0, pending: 0, gradedSum: 0, gradedTotal: 0 };
      var status = ls.total && ls.done >= ls.total ? 'done' : (ls.done > 0 ? 'progress' : 'available');
      var avg = ls.gradedTotal ? ' \u2022 m\u00E9dia ' + Math.round(ls.gradedSum / ls.gradedTotal * 100) + '%' : '';
      grid.appendChild(buildBlock({
        label: 'Unidade ' + num + ' \u2022 ' + lc, status: status,
        topics: readBoxText('box-' + lc.toLowerCase(), 'unit-topics'),
        name: readBoxText('box-' + lc.toLowerCase(), 'unit-name'),
        footer: ls.done + '/' + ls.total + ' atividades' + avg,
        pending: ls.pending,
        href: studentBase(code) + '/licao/' + lc
      }));
    });
    box.appendChild(grid);
  }

  /* ---------- Aluno: atividades de um assunto ---------- */
  function renderStudentLesson(code, lc, keepFilter) {
    var s = getStudent(code);
    var box = document.getElementById('student-lesson');
    var title = document.getElementById('student-lesson-title');
    var back = document.getElementById('student-lesson-back');
    if (!s || !box) return;
    if (!keepFilter) teacherLessonFilter = 'all';
    var unit = parseInt(lc, 10);
    var p = getStudentProgress(code);
    var ls = p.lessons[lc];
    if (!ls) return;
    title.textContent = s.name + ' \u2014 Assunto ' + lc;
    if (back) {
      back.href = studentBase(code) + '/unidade/' + unit;
      back.textContent = '\u2190 Voltar aos assuntos da Unidade ' + unit;
    }
    box.innerHTML = '';

    var lessonSec = document.querySelector('.view-licao[data-lesson="' + lc + '"]');
    var lessonH1 = lessonSec ? lessonSec.querySelector('.unit-panel-header h1') : null;
    box.appendChild(el('p', 'professor-lead', (lessonH1 ? lessonH1.textContent.trim() + ' \u2022 ' : '') +
      readBoxText('box-' + lc.toLowerCase(), 'unit-topics')));

    var grid = el('div', 'stat-grid');
    [
      ['Conclu\u00EDdas', ls.done + ' de ' + ls.total],
      ['M\u00E9dia (avaliadas)', ls.gradedTotal ? Math.round(ls.gradedSum / ls.gradedTotal * 100) + '%' : '\u2014'],
      ['A corrigir', String(ls.pending)]
    ].forEach(function (pair) {
      var c = el('div', 'stat-card');
      c.appendChild(el('span', 'stat-label', pair[0]));
      c.appendChild(el('strong', 'stat-value', pair[1]));
      grid.appendChild(c);
    });
    box.appendChild(grid);

    // Reinício completo do assunto pelo professor (arquiva tentativas no histórico)
    var resetBar = el('div', 'teacher-feedback-actions mb-14');
    var resetLessonBtn = el('button', 'btn-action btn-secondary btn-inline', 'Reiniciar este assunto do aluno');
    resetLessonBtn.type = 'button';
    var resetMsg = el('span', 'feedback-saved-msg');
    resetMsg.setAttribute('role', 'status');
    resetBar.appendChild(resetLessonBtn);
    resetBar.appendChild(resetMsg);
    box.appendChild(resetBar);

    resetLessonBtn.addEventListener('click', function () {
      uiConfirm(
        'Reiniciar o assunto ' + lc + ' de ' + s.name +
        '? Todas as respostas e notas atuais deste assunto ser\u00E3o arquivadas no hist\u00F3rico e o aluno poder\u00E1 responder novamente.'
      ).then(function (ok) {
        if (!ok) return;
        resetLessonBtn.disabled = true;
        resetMsg.textContent = 'Reiniciando\u2026';
        dbTeacherResetStudentLesson(code, lc).then(function () {
          renderStudentLesson(code, lc, false);
          uiAlert('Assunto ' + lc + ' reiniciado para ' + s.name + '. As respostas anteriores foram arquivadas no hist\u00F3rico.');
        }, function (err) {
          if (errorHas(err, 'SESSAO_INVALIDA')) {
            pauseForExpiredSession(false);
            return;
          }
          resetLessonBtn.disabled = false;
          resetMsg.textContent = '';
          uiAlert('N\u00E3o foi poss\u00EDvel reiniciar o assunto. ' + friendlyDbError(err));
        });
      });
    });

    // Filtro por habilidade + "só pendentes"
    var bar = el('div', 'filter-row');
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Filtrar atividades do aluno');
    bar.appendChild(el('span', 'filter-title', 'Mostrar:'));
    [['all', 'Todas'], ['reading', 'Reading'], ['writing', 'Writing'], ['speaking', 'Speaking'],
     ['listening', 'Listening'], ['pending', 'A corrigir']].forEach(function (f) {
      var b = el('button', 'filter-btn' + (teacherLessonFilter === f[0] ? ' active' : ''), f[1]);
      b.type = 'button';
      b.setAttribute('aria-pressed', teacherLessonFilter === f[0] ? 'true' : 'false');
      b.addEventListener('click', function () {
        teacherLessonFilter = f[0];
        renderStudentLesson(code, lc, true);
      });
      bar.appendChild(b);
    });
    box.appendChild(bar);

    var list = el('div', 'teacher-lesson-list');
    var shown = 0;
    ls.items.forEach(function (item) {
      var f = teacherLessonFilter;
      if (f === 'pending' ? !item.pending : (f !== 'all' && item.skill !== f)) return;
      list.appendChild(buildActivityReview(code, item));
      shown++;
    });
    if (!shown) list.appendChild(el('p', 'teacher-empty-msg', 'Nenhuma atividade para este filtro.'));
    box.appendChild(list);

    // Navegação entre assuntos da mesma unidade
    var lessons = UNITS_META[unit - 1] ? UNITS_META[unit - 1].lessons : [];
    var idx = lessons.indexOf(lc);
    var pager = el('nav', 'lesson-pager');
    pager.setAttribute('aria-label', 'Navega\u00E7\u00E3o entre assuntos do aluno');
    var prev = el('a', 'btn-action btn-secondary pager-btn',
      idx > 0 ? '\u2190 Assunto anterior (' + lessons[idx - 1] + ')' : '\u2190 Assuntos da Unidade ' + unit);
    prev.href = idx > 0 ? studentBase(code) + '/licao/' + lessons[idx - 1] : studentBase(code) + '/unidade/' + unit;
    pager.appendChild(prev);
    if (idx > -1 && idx < lessons.length - 1) {
      var next = el('a', 'btn-action btn-primary pager-btn', 'Pr\u00F3ximo assunto (' + lessons[idx + 1] + ' \u2192)');
      next.href = studentBase(code) + '/licao/' + lessons[idx + 1];
      pager.appendChild(next);
    }
    box.appendChild(pager);

    // Vindo de "Correções pendentes": abre e rola até a atividade
    if (pendingFocus) {
      var target = document.getElementById('rev-' + code + '-' + pendingFocus);
      pendingFocus = '';
      if (target) {
        target.open = true;
        setTimeout(function () {
          if (typeof target.scrollIntoView === 'function') {
            target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
          }
        }, 0);
      }
    }
  }

  function buildActivityReview(code, item) {
    var st = item.state;
    var wrap = el('div', 'teacher-open-item');
    var head = el('div', 'teacher-open-head');
    head.appendChild(el('strong', null, item.title));
    var text = 'Pendente', cls = 'tag tag-mode';
    if (st && st.done) {
      if (item.mode === 'graded') {
        text = item.score.score + '/' + item.score.total + ' (' + pctOf(item.score) + '%)' + (item.score.adjusted ? ' \u2022 ajustada' : '');
        cls = 'tag tag-status-done';
      } else if (item.mode === 'open') {
        text = st.feedback ? 'Corrigida' : 'Aguardando corre\u00E7\u00E3o';
        cls = st.feedback ? 'tag tag-status-done' : 'tag tag-pending';
      } else {
        text = st.teacherConfirmed ? 'Pr\u00E1tica confirmada' : 'Aguardando confirma\u00E7\u00E3o';
        cls = st.teacherConfirmed ? 'tag tag-status-done' : 'tag tag-pending';
      }
    }
    head.appendChild(el('span', cls, text));
    wrap.appendChild(head);
    wrap.appendChild(el('p', 'ex-instr', SKILL_LABELS[item.skill] + ' \u2022 ' + MODE_LABELS[item.mode] +
      (st && st.submittedAt ? ' \u2022 entregue em ' + formatDate(st.submittedAt) : '')));
    if (!st || !st.done) return wrap;

    var det = el('details', 'dict');
    det.id = 'rev-' + code + '-' + item.id;
    det.appendChild(el('summary', null, 'Ver respostas e corrigir'));
    var inner = el('div', 'review-body');
    if (item.mode === 'graded') {
      inner.appendChild(el('p', 'ex-instr', 'Usou a verifica\u00E7\u00E3o pr\u00E9via: ' + (st.checked ? 'sim' : 'n\u00E3o')));
    }
    inner.appendChild(buildAnswersView(item));
    inner.appendChild(buildCorrectionForm(code, item));
    det.appendChild(inner);
    wrap.appendChild(det);
    return wrap;
  }

  function displayAnswer(q, v) {
    if (!v) return '(em branco)';
    var t = q.getAttribute('data-type'), i;
    if (t === 'radio') {
      var radios = q.querySelectorAll('input');
      for (i = 0; i < radios.length; i++) {
        if (radios[i].value === v && radios[i].parentNode) return radios[i].parentNode.textContent.trim();
      }
    } else if (t === 'select') {
      var opts = q.options || q.querySelectorAll('option');
      for (i = 0; i < opts.length; i++) if (opts[i].value === v) return opts[i].textContent;
    } else if (t === 'stress' || t === 'multi') {
      return v.split(',').map(function (idx) {
        var c = q.querySelector('.chip[data-idx="' + idx + '"]');
        return c ? c.textContent : idx;
      }).join(' + ');
    }
    return v;
  }

  function buildAnswersView(item) {
    var st = item.state, qs = item.handler.qs, vals = st.vals || [];
    var out = el('div');
    var cleanLabel = function (q, i) {
      return (q.getAttribute('aria-label') || ('Quest\u00E3o ' + (i + 1))).replace(/^\d[A-Z]\.\d+\s*(\u2014\s*)?/, '');
    };
    if (item.mode === 'open') {
      var paper = el('div', 'paper');
      paper.setAttribute('lang', 'en');
      Array.prototype.forEach.call(qs, function (q, i) {
        var pEl = el('p');
        if (qs.length > 1) pEl.appendChild(el('strong', null, cleanLabel(q, i) + ': '));
        pEl.appendChild(document.createTextNode(vals[i] || ''));
        paper.appendChild(pEl);
      });
      out.appendChild(paper);
      return out;
    }
    if (qs.length) {
      var tw = el('div', 'table-scroll');
      var tbl = el('table', 'contractions');
      var trh = el('tr');
      (item.mode === 'graded' ? ['Quest\u00E3o', 'Resposta do aluno', 'Correta', 'Resultado'] : ['Campo', 'Resposta do aluno'])
        .forEach(function (c) { trh.appendChild(el('th', null, c)); });
      var thead = el('thead'); thead.appendChild(trh); tbl.appendChild(thead);
      var tb = el('tbody');
      Array.prototype.forEach.call(qs, function (q, i) {
        var v = vals[i] || '';
        var tr = el('tr');
        tr.appendChild(el('td', null, cleanLabel(q, i)));
        tr.appendChild(el('td', null, displayAnswer(q, v)));
        if (item.mode === 'graded') {
          var ok = isAnswerCorrect(q, v);
          tr.appendChild(el('td', null, q.getAttribute('data-show') || (q.getAttribute('data-ans') || '').split('|')[0]));
          tr.appendChild(el('td', ok ? 'cell-ok' : 'cell-bad', ok ? '\u2714 Certa' : '\u2718 Errada'));
        }
        tb.appendChild(tr);
      });
      tbl.appendChild(tb); tw.appendChild(tbl); out.appendChild(tw);
    }
    if (item.mode === 'practice') {
      out.appendChild(el('p', 'teacher-sub-h3', 'Autoavalia\u00E7\u00E3o do aluno'));
      var ul = el('ul', 'ex-list');
      Array.prototype.forEach.call(item.handler.card.querySelectorAll('.chk'), function (lbl, i) {
        ul.appendChild(el('li', null, (st.checks && st.checks[i] ? '\u2611 ' : '\u2610 ') + lbl.textContent.trim()));
      });
      out.appendChild(ul);
    }
    return out;
  }

  function buildCorrectionForm(code, item) {
    var st = item.state, uid = code + '-' + item.id;
    var box = el('div', 'correction-box');
    var scoreInput = null;
    if (item.mode === 'graded') {
      var lblS = el('label', 'teacher-feedback-label',
        'Nota ajustada (0 a ' + item.score.total + ') \u2014 vazio = corre\u00E7\u00E3o autom\u00E1tica:');
      lblS.setAttribute('for', 'score-' + uid);
      scoreInput = el('input', 'teacher-score-input');
      scoreInput.type = 'number'; scoreInput.id = 'score-' + uid;
      scoreInput.min = '0'; scoreInput.max = String(item.score.total); scoreInput.step = '1';
      if (typeof st.teacherScore === 'number') scoreInput.value = String(st.teacherScore);
      box.appendChild(lblS); box.appendChild(scoreInput);
    }
    var lbl = el('label', 'teacher-feedback-label', 'Coment\u00E1rio e corre\u00E7\u00E3o para o aluno:');
    lbl.setAttribute('for', 'fb-' + uid);
    var ta = el('textarea', 'teacher-feedback-input');
    ta.id = 'fb-' + uid; ta.rows = 3; ta.setAttribute('maxlength', String(FEEDBACK_MAX_LEN));
    ta.value = st.feedback || '';
    ta.placeholder = 'Escreva elogios, corre\u00E7\u00F5es e sugest\u00F5es...';
    box.appendChild(lbl); box.appendChild(ta);
    attachCharCounter(ta, FEEDBACK_MAX_LEN);

    var actions = el('div', 'teacher-feedback-actions');
    var saveBtn = el('button', 'btn-action btn-primary', item.mode === 'practice' ? 'Confirmar pr\u00E1tica e salvar' : 'Salvar corre\u00E7\u00E3o');
    saveBtn.type = 'button';
    var reopenBtn = el('button', 'btn-action btn-secondary', 'Liberar refa\u00E7\u00E3o');
    reopenBtn.type = 'button';
    var msg = el('span', 'feedback-saved-msg');
    msg.setAttribute('role', 'status');
    actions.appendChild(saveBtn); actions.appendChild(reopenBtn); actions.appendChild(msg);
    box.appendChild(actions);

    saveBtn.addEventListener('click', function () {
      var fb = ta.value.trim();
      if (fb.length > FEEDBACK_MAX_LEN) {
        uiAlert('O coment\u00E1rio pode ter no m\u00E1ximo ' + formatCharNum(FEEDBACK_MAX_LEN) + ' caracteres.');
        ta.focus();
        return;
      }
      if (item.mode === 'open' && !fb) { uiAlert('Escreva um coment\u00E1rio antes de devolver a corre\u00E7\u00E3o.'); return; }
      var review = { feedback: fb || null, reviewedAt: new Date().toISOString() };
      if (scoreInput) {
        var raw = scoreInput.value.trim();
        if (raw === '') {
          review.teacherScore = null;
        } else {
          var n = Number(raw);
          if (!isFinite(n) || n < 0 || n > item.score.total || Math.floor(n) !== n) {
            uiAlert('A nota deve ser um n\u00FAmero inteiro entre 0 e ' + item.score.total + '.');
            return;
          }
          review.teacherScore = n;
        }
      }
      if (item.mode === 'practice') review.teacherConfirmed = true;
      var setReviewFeedbackMsg = function (text, stateCls) {
        var d = document.getElementById('rev-' + uid);
        if (!d) return;
        var m = d.querySelector('.feedback-saved-msg');
        if (!m) return;
        m.textContent = text;
        m.className = 'feedback-saved-msg' + (stateCls ? ' ' + stateCls : '');
      };
      var reviewPromise = dbTeacherReview(code, item.lesson, item.id, review, function () {
        setReviewFeedbackMsg('Sem conex\u00E3o \u2014 ser\u00E1 enviada automaticamente', 'is-offline');
      });
      renderStudentLesson(code, item.lesson, true);
      var d = document.getElementById('rev-' + uid);
      if (d) {
        d.open = true;
        var lessonDet = d.parentNode.closest('details.support-material');
        if (lessonDet) lessonDet.open = true;
      }
      if ((window.navigator && window.navigator.onLine === false) || outboxPaused || syncIssue !== '') {
        setReviewFeedbackMsg('Sem conex\u00E3o \u2014 ser\u00E1 enviada automaticamente', 'is-offline');
      } else {
        setReviewFeedbackMsg('Salvando\u2026', 'is-saving');
      }
      reviewPromise.then(function () {
        setReviewFeedbackMsg('Corre\u00E7\u00E3o salva!', '');
      }, function () {
        setReviewFeedbackMsg('', '');
      });
    });

    reopenBtn.addEventListener('click', function () {
      uiConfirm('Liberar a refa\u00E7\u00E3o de "' + item.title + '"? As respostas e a nota atuais ser\u00E3o apagadas.').then(function (ok) {
        if (!ok) return;
        dbTeacherReopen(code, item.lesson, item.id);
        renderStudentLesson(code, item.lesson, true);
      });
    });
    return box;
  }

  /* ---------- Cadastro de aluno, busca e Minha conta ---------- */
  function setRefreshButtonsBusy(busy) {
    document.querySelectorAll('.teacher-refresh-btn').forEach(function (b) {
      b.disabled = busy;
      b.innerHTML = '';
      var ico = el('span', null, '\u21BB ');
      ico.setAttribute('aria-hidden', 'true');
      b.appendChild(ico);
      b.appendChild(document.createTextNode(busy ? 'Atualizando\u2026' : 'Atualizar'));
    });
  }

  function initTeacherArea() {
    document.addEventListener('click', function (e) {
      var refBtn = e.target.closest ? e.target.closest('.teacher-refresh-btn') : null;
      if (refBtn) {
        if (!hasTeacherSession()) return;
        setRefreshButtonsBusy(true);
        flushOutbox();
        dbRefresh(0).then(function () {
          var cur = normalizeHash(window.location.hash);
          if (isTeacherRoute(cur)) {
            updateGlobalHeader(cur);
            renderTeacherPage(cur);
          }
        }).then(function () {
          setRefreshButtonsBusy(false);
        }, function () {
          setRefreshButtonsBusy(false);
        });
        return;
      }
      var blk = e.target.closest ? e.target.closest('[data-teacher-href]') : null;
      if (blk && !blk.disabled) window.location.hash = blk.getAttribute('data-teacher-href');
    });
    var form = document.getElementById('new-student-form');
    var nameEl = document.getElementById('new-student-name');
    var emailEl = document.getElementById('new-student-email');
    var statusEl = document.getElementById('new-student-status');
    var searchEl = document.getElementById('student-search');
    if (searchEl) searchEl.addEventListener('input', renderTeacherStudentList);
    if (!form) return;
    var setMsg = function (text, isError) {
      statusEl.textContent = text;
      statusEl.className = 'form-msg' + (isError ? ' form-msg-error' : '');
    };
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var nameCheck = validateNameInput(nameEl.value, 'Informe o nome completo do aluno.');
      if (nameCheck.error) { setMsg(nameCheck.error, true); nameEl.focus(); return; }
      var emailCheck = validateEmailInput(emailEl.value, true);
      if (emailCheck.error) { setMsg(emailCheck.error, true); emailEl.focus(); return; }
      var name = nameCheck.value;
      var email = emailCheck.value;
      var teacher = getTeacherEmail();
      var dup = getStudentsOfTeacher(teacher).some(function (s) { return normalizeSearch(s.name) === normalizeSearch(name); });
      var go = dup ? uiConfirm('J\u00E1 existe um aluno chamado "' + name + '". Cadastrar mesmo assim?') : Promise.resolve(true);
      go.then(function (ok) {
        if (!ok) return;
        var submitBtn = form.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.disabled = true;
        setMsg('Cadastrando...', false);
        dbCreateStudent(name, email).then(function (res) {
          var code = res.student.code;
          form.reset();
          setMsg(name + ' cadastrado(a)!', false);
          var box = document.getElementById('new-student-credentials');
          box.innerHTML = '';
          box.appendChild(buildCredentialCard('Diffusion \u2014 acesso do aluno',
            studentAccessRows(name, code, res.pin),
            'Copie ou anote agora: por seguran\u00E7a, o PIN n\u00E3o ser\u00E1 mostrado de novo. Se o aluno esquecer, gere um novo PIN na p\u00E1gina dele.'));
          var goLink = el('a', 'form-msg-link', 'Abrir p\u00E1gina do aluno \u2192');
          goLink.href = studentBase(code);
          box.appendChild(goLink);
          box.hidden = false;
          renderTeacherStudentList();
        }, function (err) {
          setMsg('N\u00E3o foi poss\u00EDvel cadastrar. ' + friendlyDbError(err), true);
        }).then(function () {
          if (submitBtn) submitBtn.disabled = false;
        });
      });
    });
  }

  function renderTeacherAccount() {
    var info = document.getElementById('account-info');
    var state = document.getElementById('recovery-state');
    var out = document.getElementById('recovery-key-output');
    var f1 = document.getElementById('change-password-form');
    var f2 = document.getElementById('recovery-key-form');
    if (info) info.textContent = ((DB.session && DB.session.name) || '') + ' \u2022 ' + getTeacherEmail();
    if (state) state.textContent = (DB.session && DB.session.hasRecovery)
      ? 'Situa\u00E7\u00E3o: chave de recupera\u00E7\u00E3o configurada.'
      : 'Situa\u00E7\u00E3o: SEM chave de recupera\u00E7\u00E3o. Gere uma agora.';
    if (out) { out.innerHTML = ''; out.hidden = true; }
    if (f1) { f1.reset(); resetPasswordTogglesIn(f1); }
    if (f2) { f2.reset(); resetPasswordTogglesIn(f2); }
    ['cp-status', 'rk-status'].forEach(function (id) {
      var x = document.getElementById(id);
      if (x) { x.textContent = ''; x.className = 'form-msg'; }
    });
  }
  function setFormMsg(id, text, isError) {
    var x = document.getElementById(id);
    if (!x) return;
    x.textContent = text;
    x.className = 'form-msg' + (isError ? ' form-msg-error' : '');
  }
  function initAccountForms() {
    var f1 = document.getElementById('change-password-form');
    if (f1) f1.addEventListener('submit', function (e) {
      e.preventDefault();
      var cur = document.getElementById('cp-current').value;
      var p1 = document.getElementById('cp-new').value;
      var p2 = document.getElementById('cp-new2').value;
      var curErr = validatePasswordInput(cur, false, 'Informe a senha atual.');
      if (curErr) return setFormMsg('cp-status', curErr, true);
      var newErr = validatePasswordInput(p1, true, 'Informe a nova senha.');
      if (newErr) return setFormMsg('cp-status', newErr, true);
      var new2Err = validatePasswordInput(p2, false, 'Confirme a nova senha.');
      if (new2Err) return setFormMsg('cp-status', new2Err, true);
      if (p1 !== p2) return setFormMsg('cp-status', 'As senhas n\u00E3o coincidem.', true);
      var btn = f1.querySelector('button[type="submit"]');
      btn.disabled = true;
      dbTeacherChangePassword(cur, p1).then(function () {
        f1.reset();
        resetPasswordTogglesIn(f1);
        setFormMsg('cp-status', 'Senha alterada! Outros aparelhos conectados foram desconectados.', false);
      }, function (err) {
        setFormMsg('cp-status', friendlyDbError(err), true);
      }).then(function () { btn.disabled = false; });
    });

    var f2 = document.getElementById('recovery-key-form');
    if (f2) f2.addEventListener('submit', function (e) {
      e.preventDefault();
      var pwd = document.getElementById('rk-password').value;
      var pwdErr = validatePasswordInput(pwd, false, 'Confirme sua senha.');
      if (pwdErr) return setFormMsg('rk-status', pwdErr, true);
      var go = DB.session.hasRecovery
        ? uiConfirm('Gerar uma nova chave? A chave atual deixar\u00E1 de funcionar.')
        : Promise.resolve(true);
      go.then(function (ok) {
        if (!ok) return;
        var btn = f2.querySelector('button[type="submit"]');
        btn.disabled = true;
        dbTeacherNewRecoveryKey(pwd).then(function (key) {
          f2.reset();
          resetPasswordTogglesIn(f2);
          setFormMsg('rk-status', 'Nova chave gerada.', false);
          var st = document.getElementById('recovery-state');
          if (st) st.textContent = 'Situa\u00E7\u00E3o: chave de recupera\u00E7\u00E3o configurada.';
          var out = document.getElementById('recovery-key-output');
          out.innerHTML = '';
          out.appendChild(buildCredentialCard('Diffusion \u2014 chave de recupera\u00E7\u00E3o',
            [['E-mail', getTeacherEmail()], ['Chave', key]],
            'Guarde esta chave em local seguro. Ela n\u00E3o ser\u00E1 mostrada de novo.'));
          out.hidden = false;
        }, function (err) {
          setFormMsg('rk-status', friendlyDbError(err), true);
        }).then(function () { btn.disabled = false; });
      });
    });
  }


  /* ==================== 7. AUTENTICAÇÃO & ROTEAMENTO SPA POR HASH ==================== */
  /* ---------- Telas de login, cadastro de professor, recuperação e saída ---------- */
  function showAuthMsg(id, text, isError) {
    var box = document.getElementById(id);
    if (!box) return;
    box.textContent = text;
    box.className = 'login-status' + (text ? (isError ? ' is-error' : ' is-info') : '');
    box.hidden = !text;
  }
  function resetAuthPage(route) {
    var isSignup = route === '#/cadastro-professor';
    var form = document.getElementById(isSignup ? 'signup-form' : 'reset-password-form');
    var result = document.getElementById(isSignup ? 'signup-result' : 'reset-result');
    if (form) { form.reset(); resetPasswordTogglesIn(form); form.hidden = false; }
    if (result) { result.innerHTML = ''; result.hidden = true; }
    showAuthMsg(isSignup ? 'signup-status' : 'reset-status', '');
  }
  // Mostra a chave uma única vez e só libera o painel depois que o professor confirmar que anotou
  function showRecoveryResult(form, result, key, intro) {
    form.hidden = true;
    result.innerHTML = '';
    result.appendChild(el('p', 'field-note', intro));
    result.appendChild(buildCredentialCard('Diffusion \u2014 chave de recupera\u00E7\u00E3o',
      [['E-mail', getTeacherEmail()], ['Chave', key]],
      'Guarde esta chave em local seguro (ex.: gerenciador de senhas). Ela n\u00E3o ser\u00E1 mostrada de novo.'));
    var lbl = el('label', 'auth-check');
    var chk = document.createElement('input');
    chk.type = 'checkbox';
    lbl.appendChild(chk);
    lbl.appendChild(document.createTextNode('Guardei minha chave de recupera\u00E7\u00E3o em local seguro.'));
    result.appendChild(lbl);
    var go = el('button', 'submit-btn', 'Ir para o painel');
    go.type = 'button';
    go.disabled = true;
    chk.addEventListener('change', function () { go.disabled = !chk.checked; });
    go.addEventListener('click', function () { window.location.hash = '#/professor'; });
    result.appendChild(go);
    result.hidden = false;
    chk.focus();
  }

  // Antes de autenticar (login, cadastro ou recuperação):
  //  - se ainda há sessão ativa e outbox não vazio, exige a mesma confirmação de logoutAll();
  //  - se a sessão expirou com outbox pausado: retoma se for o mesmo usuário, ou pergunta antes de descartar se for outro.
  function prepareAuthSwitch(targetOwner) {
    readOutbox();
    if (DB.session && DB.session.token) {
      if (!outbox.length) {
        dbLogout();
        return Promise.resolve(true);
      }
      return uiConfirm('Ainda h\u00E1 ' + outbox.length + ' altera\u00E7\u00E3o(\u00F5es) n\u00E3o enviada(s) ao servidor. Se sair agora, elas ser\u00E3o perdidas. Sair mesmo assim?')
        .then(function (ok) {
          if (!ok) return false;
          dbLogout();
          return true;
        });
    }
    if (outbox.length > 0) {
      var prevOwner = getOutboxOwner();
      if (targetOwner && sameOwner(prevOwner, targetOwner)) {
        return Promise.resolve(true);
      }
      return uiConfirm('H\u00E1 ' + outbox.length + ' altera\u00E7\u00E3o(\u00F5es) pendente(s) do usu\u00E1rio anterior (' + formatOwner(prevOwner) + '). Deseja descartar essas pend\u00EAncias?')
        .then(function (ok) {
          if (!ok) return false;
          clearOutbox();
          updateSyncStatus();
          return true;
        });
    }
    return Promise.resolve(true);
  }

  function initAuthPages() {
    var su = document.getElementById('signup-form');
    if (su) su.addEventListener('submit', function (e) {
      e.preventDefault();
      var inviteEl = document.getElementById('signup-invite');
      var invite = inviteEl ? inviteEl.value.trim() : '';
      if (!invite) {
        showAuthMsg('signup-status', 'Informe o c\u00F3digo de convite.', true);
        if (inviteEl) inviteEl.focus();
        return;
      }
      if (invite.length > 30) {
        showAuthMsg('signup-status', 'O c\u00F3digo de convite informado \u00E9 longo demais.', true);
        if (inviteEl) inviteEl.focus();
        return;
      }
      var nameCheck = validateNameInput(document.getElementById('signup-name').value, 'Informe seu nome completo.');
      if (nameCheck.error) return showAuthMsg('signup-status', nameCheck.error, true);
      var emailCheck = validateEmailInput(document.getElementById('signup-email').value, false);
      if (emailCheck.error) return showAuthMsg('signup-status', emailCheck.error, true);
      var p1 = document.getElementById('signup-password').value;
      var p2 = document.getElementById('signup-password2').value;
      var pwdErr = validatePasswordInput(p1, true, 'Informe uma senha.');
      if (pwdErr) return showAuthMsg('signup-status', pwdErr, true);
      var pwd2Err = validatePasswordInput(p2, false, 'Confirme sua senha.');
      if (pwd2Err) return showAuthMsg('signup-status', pwd2Err, true);
      if (p1 !== p2) return showAuthMsg('signup-status', 'As senhas n\u00E3o coincidem.', true);
      var btn = su.querySelector('button[type="submit"]');
      btn.disabled = true;
      prepareAuthSwitch({ role: 'teacher', email: emailCheck.value }).then(function (proceed) {
        if (!proceed) { btn.disabled = false; return; }
        showAuthMsg('signup-status', 'Criando conta...', false);
        return dbTeacherSignup(nameCheck.value, emailCheck.value, p1, invite).then(function (recoveryKey) {
          showAuthMsg('signup-status', '');
          resetPasswordTogglesIn(su);
          showRecoveryResult(su, document.getElementById('signup-result'), recoveryKey,
            'Conta criada! Esta \u00E9 a sua chave de recupera\u00E7\u00E3o, para usar se esquecer a senha.');
        }, function (err) {
          showAuthMsg('signup-status', friendlyDbError(err), true);
        }).then(function () { btn.disabled = false; });
      });
    });

    var rp = document.getElementById('reset-password-form');
    if (rp) rp.addEventListener('submit', function (e) {
      e.preventDefault();
      var emailCheck = validateEmailInput(document.getElementById('reset-email').value, false);
      var key = document.getElementById('reset-key').value.trim();
      if (!emailCheck.value || !key) return showAuthMsg('reset-status', 'Informe o e-mail e a chave de recupera\u00E7\u00E3o.', true);
      if (emailCheck.error) return showAuthMsg('reset-status', emailCheck.error, true);
      if (key.length > 30) return showAuthMsg('reset-status', 'A chave de recupera\u00E7\u00E3o informada \u00E9 longa demais.', true);
      var p1 = document.getElementById('reset-new-password').value;
      var p2 = document.getElementById('reset-new-password2').value;
      var pwdErr = validatePasswordInput(p1, true, 'Informe a nova senha.');
      if (pwdErr) return showAuthMsg('reset-status', pwdErr, true);
      var pwd2Err = validatePasswordInput(p2, false, 'Confirme a nova senha.');
      if (pwd2Err) return showAuthMsg('reset-status', pwd2Err, true);
      if (p1 !== p2) return showAuthMsg('reset-status', 'As senhas n\u00E3o coincidem.', true);
      var btn = rp.querySelector('button[type="submit"]');
      btn.disabled = true;
      prepareAuthSwitch({ role: 'teacher', email: emailCheck.value }).then(function (proceed) {
        if (!proceed) { btn.disabled = false; return; }
        showAuthMsg('reset-status', 'Redefinindo...', false);
        return dbTeacherResetPassword(emailCheck.value, key, p1).then(function (newKey) {
          showAuthMsg('reset-status', '');
          resetPasswordTogglesIn(rp);
          showRecoveryResult(rp, document.getElementById('reset-result'), newKey,
            'Senha redefinida! A chave antiga deixou de valer. Esta \u00E9 a sua NOVA chave de recupera\u00E7\u00E3o.');
        }, function (err) {
          showAuthMsg('reset-status', friendlyDbError(err), true);
        }).then(function () { btn.disabled = false; });
      });
    });
  }

  function logoutAll() {
    readOutbox();
    var go = outbox.length
      ? uiConfirm('Ainda h\u00E1 ' + outbox.length + ' altera\u00E7\u00E3o(\u00F5es) n\u00E3o enviada(s) ao servidor. Se sair agora, elas ser\u00E3o perdidas. Sair mesmo assim?')
      : Promise.resolve(true);
    go.then(function (ok) {
      if (!ok) return;
      stopSpeech();
      stopActiveRecording();
      revealedPin = null;
      dbLogout();
      lastSyncedStudentCode = '';
      window.location.hash = '#/login';
    });
  }

  document.addEventListener('click', function (e) {
    var logoutLink = e.target.closest ? e.target.closest('.logout-link') : null;
    if (logoutLink) {
      e.preventDefault();
      logoutAll();
    }
  });

  function initLoginAndMenus() {
    var studentInput = document.getElementById('student-id');
    var studentForm = document.getElementById('student-login-form');
    var teacherForm = document.getElementById('teacher-login-form');
    var teacherEmailInput = document.getElementById('teacher-email');
    var teacherPassInput = document.getElementById('teacher-password');


    if (studentForm) {
      studentForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var studentStatus = document.getElementById('student-login-status');
        var studentBtn = studentForm.querySelector('button[type="submit"]');
        var showStudentMsg = function (text, isError) {
          if (!studentStatus) return;
          studentStatus.textContent = text;
          studentStatus.className = 'login-status' + (text ? (isError ? ' is-error' : ' is-info') : '');
          studentStatus.hidden = !text;
        };
        var code = studentInput ? studentInput.value.trim().toUpperCase() : '';
        if (!code) {
          showStudentMsg('Informe o c\u00F3digo do aluno.', true);
          if (studentInput) studentInput.focus();
          return;
        }
        var pinInput = document.getElementById('student-pin');
        var pin = pinInput ? pinInput.value.trim() : '';
        if (!/^\d{6}$/.test(pin)) {
          showStudentMsg('O PIN tem 6 n\u00FAmeros.', true);
          if (pinInput) pinInput.focus();
          return;
        }
        if (studentBtn) studentBtn.disabled = true;
        prepareAuthSwitch({ role: 'student', code: code }).then(function (proceed) {
          if (!proceed) {
            if (studentBtn) studentBtn.disabled = false;
            return;
          }
          showStudentMsg('Entrando...', false);
          return dbStudentLogin(code, pin).then(function () {
            if (pinInput) pinInput.value = '';
            showStudentMsg('');
            lastSyncedStudentCode = code;
            Object.keys(lessonControllers).forEach(function (lc) {
              lessonControllers[lc].sync();
            });
            window.location.hash = '#/unidades';
          }, function (err) {
            if (pinInput) pinInput.value = '';
            showStudentMsg(friendlyDbError(err), true);
          }).then(function () {
            if (studentBtn) studentBtn.disabled = false;
          });
        });
      });
    }

    if (teacherForm) {
      var teacherStatus = document.getElementById('teacher-login-status');
      teacherForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var emailRaw = teacherEmailInput ? teacherEmailInput.value : '';
        var pass = teacherPassInput ? teacherPassInput.value : '';
        var teacherBtn = teacherForm.querySelector('button[type="submit"]');
        var showTeacherMsg = function (text, isError) {
          if (!teacherStatus) return;
          teacherStatus.textContent = text;
          teacherStatus.className = 'login-status' + (text ? (isError ? ' is-error' : ' is-info') : '');
          teacherStatus.hidden = !text;
        };
        if (!emailRaw.trim() || !pass) { showTeacherMsg('Informe e-mail e senha.', true); return; }
        var emailCheck = validateEmailInput(emailRaw, false);
        if (emailCheck.error) { showTeacherMsg(emailCheck.error, true); return; }
        var pwdErr = validatePasswordInput(pass, false, 'Informe e-mail e senha.');
        if (pwdErr) { showTeacherMsg(pwdErr, true); return; }
        var email = emailCheck.value;
        if (teacherBtn) teacherBtn.disabled = true;
        prepareAuthSwitch({ role: 'teacher', email: email }).then(function (proceed) {
          if (!proceed) {
            if (teacherBtn) teacherBtn.disabled = false;
            return;
          }
          showTeacherMsg('Entrando...', false);
          return dbTeacherLogin(email, pass).then(function () {
            showTeacherMsg('');
            lastSyncedStudentCode = '';
            if (teacherPassInput) teacherPassInput.value = '';
            resetPasswordTogglesIn(teacherForm);
            window.location.hash = '#/professor';
          }, function (err) {
            showTeacherMsg(friendlyDbError(err), true);
          }).then(function () {
            if (teacherBtn) teacherBtn.disabled = false;
          });
        });
      });
    }

    UNITS_META.forEach(function (uMeta) {
      var uBtn = document.getElementById(uMeta.btnId);
      if (!uBtn) return;
      uBtn.addEventListener('click', function () {
        if (uBtn.classList.contains('locked')) return;
        if (uBtn.classList.contains('soon')) {
          uiAlert('A Unidade ' + uMeta.num + ' est\u00E1 em prepara\u00E7\u00E3o e ser\u00E1 liberada em breve.');
          return;
        }
        if (uMeta.num === 1) {
          window.location.hash = '#/assuntos';
        }
      });
    });

    var navMap = {
      'box-1a': '#/licao/1A',
      'box-1b': '#/licao/1B',
      'box-1c': '#/licao/1C'
    };
    Object.keys(navMap).forEach(function (btnId) {
      var btn = document.getElementById(btnId);
      if (btn) {
        btn.addEventListener('click', function () {
          window.location.hash = navMap[btnId];
        });
      }
    });
  }

  /* ---------- Tabelas de rotas, proteção de sessão e navegação por hash ---------- */
  var PUBLIC_ROUTES = ['#/login', '#/recuperar-senha', '#/cadastro-professor'];
  function isPublicRoute(r) { return PUBLIC_ROUTES.indexOf(r) > -1; }


  var TEACHER_PAGES = {
    '#/professor':           { view: 'professor',           title: 'Painel do Professor' },
    '#/professor/cadastrar': { view: 'professor-cadastrar', title: 'Cadastrar novo aluno' },
    '#/professor/alunos':    { view: 'professor-alunos',    title: 'Meus alunos' },
    '#/professor/pendentes': { view: 'professor-pendentes', title: 'Corre\u00E7\u00F5es pendentes' },
    '#/professor/gabaritos': { view: 'professor-gabaritos', title: 'Gabarito do Professor' },
    '#/professor/conta':     { view: 'professor-conta',     title: 'Minha conta' }
  };

  var ROUTES = {
    '#/login':              { view: 'login',              title: 'Diffusion \u2014 Login' },
    '#/recuperar-senha':    { view: 'recuperar-senha',    title: 'Diffusion \u2014 Recuperar senha' },
    '#/cadastro-professor': { view: 'cadastro-professor', title: 'Diffusion \u2014 Cadastrar professor' },
    '#/professor':          { view: 'professor',          title: 'Diffusion \u2014 Painel do Professor' },
    '#/unidades':           { view: 'unidades',           title: 'Diffusion \u2014 \u00C1rea do Aluno' },
    '#/assuntos':           { view: 'assuntos',           title: 'Diffusion \u2014 Unidade 1 (1A \u2013 1C)' },
    '#/licao/1A':           { view: 'licao/1A',           title: 'Diffusion \u2014 Unidade 1 \u2022 1A \u2022 Welcome to the Sunrise Club' },
    '#/licao/1B':           { view: 'licao/1B',           title: 'Diffusion \u2014 Unidade 1 \u2022 1B \u2022 International Week at the Sunrise Club' },
    '#/licao/1C':           { view: 'licao/1C',           title: 'Diffusion \u2014 Unidade 1 \u2022 1C \u2022 Sign-up Day at the Sunrise Club' }
  };

  var lastSyncedStudentCode = null;
  var initialRouteHandled = false;


  function isTeacherRoute(r) {
    return r === '#/professor' || r.indexOf('#/professor/') === 0;
  }
  function studentBase(code) {
    return '#/professor/aluno/' + encodeURIComponent(code);
  }
  function parseTeacherRoute(r) {
    if (TEACHER_PAGES[r]) return { page: r };
    var m = r.match(/^#\/professor\/aluno\/([A-Z0-9-]+)(?:\/unidade\/(\d+)|\/licao\/(\d[A-Z]))?$/);
    if (!m) return null;
    if (m[3]) return { page: 'licao', code: m[1], lesson: m[3], unit: parseInt(m[3], 10) };
    if (m[2]) return { page: 'unidade', code: m[1], unit: parseInt(m[2], 10) };
    return { page: 'aluno', code: m[1] };
  }

  function normalizeHash(rawHash) {
    if (!rawHash || rawHash === '#' || rawHash === '#/') return '#/login';
    if (/^#\/licao\/1[abc]$/i.test(rawHash)) {
      return '#/licao/' + rawHash.slice(-2).toUpperCase();
    }
    if (/^#\/professor(\/.*)?$/i.test(rawHash)) {
      var low = rawHash.toLowerCase();
      if (TEACHER_PAGES[low]) return low;
      var mA = rawHash.match(/^#\/professor\/aluno\/([A-Za-z0-9-]+)(\/unidade\/(\d+)|\/licao\/(\d[A-Za-z]))?$/i);
      if (mA) {
        var base = '#/professor/aluno/' + mA[1].toUpperCase();
        if (mA[4]) return base + '/licao/' + mA[4].toUpperCase();
        if (mA[3]) return base + '/unidade/' + parseInt(mA[3], 10);
        return base;
      }
      return '#/professor';
    }
    var lowRoute = rawHash.toLowerCase();
    if (isPublicRoute(lowRoute)) return lowRoute;
    return ROUTES[rawHash] ? rawHash : '#/login';
  }

  function getRouteInfo(canonical) {
    if (isTeacherRoute(canonical)) {
      var tr = parseTeacherRoute(canonical) || { page: '#/professor' };
      if (TEACHER_PAGES[tr.page]) {
        return { view: TEACHER_PAGES[tr.page].view, title: 'Diffusion \u2014 ' + TEACHER_PAGES[tr.page].title };
      }
      var nm = getStudentName(tr.code) || tr.code;
      if (tr.page === 'licao') return { view: 'professor-aluno-licao', title: 'Diffusion \u2014 ' + nm + ' \u2022 ' + tr.lesson };
      if (tr.page === 'unidade') return { view: 'professor-aluno-unidade', title: 'Diffusion \u2014 ' + nm + ' \u2022 Unidade ' + tr.unit };
      return { view: 'professor-aluno', title: 'Diffusion \u2014 ' + nm };
    }
    return ROUTES[canonical];
  }

  function handleRoute() {
    var rawHash = window.location.hash;
    var canonical = normalizeHash(rawHash);

    if (isTeacherRoute(canonical)) {
      if (!hasTeacherSession()) {
        canonical = '#/login';
      } else {
        var tr = parseTeacherRoute(canonical);
        if (!tr) {
          canonical = '#/professor';
        } else if (tr.code) {
          var stRoute = getStudent(tr.code);
          if (!stRoute || stRoute.teacher !== getTeacherEmail()) {
            canonical = '#/professor/alunos';            // só alunos da própria professora
          } else if (tr.lesson && !lessonControllers[tr.lesson]) {
            canonical = studentBase(tr.code);
          } else if (tr.unit && !isUnitAccessibleFor(tr.code, tr.unit)) {
            canonical = studentBase(tr.code);            // unidade bloqueada/sem conteúdo
          }
        }
      }
    } else if (!isPublicRoute(canonical)) {
      if (!hasStudentSession()) canonical = '#/login';
    }

    if (rawHash !== canonical) {
      try {
        window.history.replaceState(null, '', canonical);
      } catch (e) {
        window.location.hash = canonical;
        return;
      }
    }

    stopSpeech();
    stopActiveRecording();

    var currentStudent = getStudentCode();
    if (lastSyncedStudentCode !== currentStudent) {
      lastSyncedStudentCode = currentStudent;
      Object.keys(lessonControllers).forEach(function (lc) {
        lessonControllers[lc].sync();
      });
    }

    updateGlobalHeader(canonical);
    updateBreadcrumb(canonical);
    updateUnitsAndAssuntosProgress();

    // O PIN revelado só fica visível enquanto o professor estiver na página daquele aluno
    if (revealedPin && canonical !== studentBase(revealedPin.code)) revealedPin = null;

    if (isTeacherRoute(canonical)) {
      renderTeacherPage(canonical);
      // Busca entregas novas dos alunos (no máximo a cada 10 s) e redesenha se algo mudou.
      dbRefresh(10000).then(function (changed) {
        if (changed && normalizeHash(window.location.hash) === canonical) {
          updateGlobalHeader(canonical);
          renderTeacherPage(canonical);
        }
      });
    } else if (canonical === '#/unidades' || canonical === '#/assuntos') {
      // Traz correções novas do professor (no máximo a cada 30 s).
      dbRefresh(30000).then(function (changed) {
        if (!changed) return;
        Object.keys(lessonControllers).forEach(function (lc) {
          lessonControllers[lc].sync();
        });
        updateUnitsAndAssuntosProgress();
      });
    }

    if (canonical === '#/recuperar-senha' || canonical === '#/cadastro-professor') {
      resetAuthPage(canonical);
    }

    var route = getRouteInfo(canonical);
    var activeSection = null;
    document.querySelectorAll('.view').forEach(function (sec) {
      var isMatch = sec.getAttribute('data-view') === route.view;
      sec.classList.toggle('active', isMatch);
      sec.hidden = !isMatch;
      if (isMatch) activeSection = sec;
    });

    if (canonical.indexOf('#/licao/') === 0) {
      handleSupportMaterialFirstVisit(canonical.slice('#/licao/'.length));
    }

    document.title = route.title;
    window.scrollTo(0, 0);

    // Levar o foco para o <h1> da tela ativa ao navegar entre rotas
    if (initialRouteHandled && activeSection) {
      var h1 = activeSection.querySelector('h1');
      if (h1 && typeof h1.focus === 'function') {
        if (!h1.getAttribute('tabindex')) h1.setAttribute('tabindex', '-1');
        try {
          h1.focus({ preventScroll: true });
        } catch (e) {
          try { h1.focus(); } catch (err) {}
        }
      }
    }
    initialRouteHandled = true;
  }


  /* ==================== 8. INICIALIZAÇÃO ==================== */
  migrateLegacyStorage();
  populateSelectOptions();
  initVisualFigures();
  syncSlowButtons();

  if (!ttsOk) {
    document.querySelectorAll('.tts-note').forEach(function (n) { n.hidden = false; });
    document.querySelectorAll('.listen-btn').forEach(function (b) { b.disabled = true; });
  }

  document.querySelectorAll('.view-licao[data-lesson]').forEach(function (sectionEl) {
    var lessonCode = sectionEl.getAttribute('data-lesson');
    lessonControllers[lessonCode] = initLesson(sectionEl, lessonCode);
  });

  assignDescriptiveAriaLabels();

  initPasswordToggles();
  initLoginAndMenus();
  initTeacherArea();
  initAuthPages();
  initAccountForms();

  // Restaura a sessão a partir do banco antes de exibir qualquer tela.
  var bootEl = document.getElementById('boot-loading');
  if (!sb) {
    console.error('Diffusion: Supabase n\u00E3o configurado. Confira config.js e o <script> do supabase-js.');
  }
  dbBoot().then(null, function () {}).then(function () {
    if (bootEl) bootEl.hidden = true;
    lastSyncedStudentCode = null;   // força sincronizar as lições com o cache carregado
    var studentInput = document.getElementById('student-id');
    if (studentInput && getStudentCode()) studentInput.value = getStudentCode();
    updateSyncStatus();
    window.addEventListener('hashchange', handleRoute);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible' || !initialRouteHandled) return;
      flushOutbox();
      var cur = normalizeHash(window.location.hash);
      if (hasTeacherSession()) {
        dbRefresh(10000).then(function (changed) {
          if (changed && normalizeHash(window.location.hash) === cur && isTeacherRoute(cur)) {
            updateGlobalHeader(cur);
            renderTeacherPage(cur);
          }
        });
      } else if (hasStudentSession()) {
        dbRefresh(30000).then(function (changed) {
          if (!changed) return;
          var nowRoute = normalizeHash(window.location.hash);
          if (nowRoute.indexOf('#/licao/') === 0) {
            var lc = nowRoute.slice('#/licao/'.length);
            var ctrl = lessonControllers[lc];
            if (ctrl) {
              ctrl.panelHandlers.forEach(function (h) {
                var st = loadActivityState(lc, h.id);
                if (Boolean(st && st.done) !== h.isDone()) h.sync();
              });
              ctrl.updateProgress();
            }
          } else {
            Object.keys(lessonControllers).forEach(function (lc2) {
              lessonControllers[lc2].sync();
            });
            updateUnitsAndAssuntosProgress();
          }
        });
      }
    });
    handleRoute();
    if (pendingBootNotice) {
      var notice = pendingBootNotice;
      pendingBootNotice = '';
      uiAlert(notice);
    }
  });
})();
````

## File: index.html
````html
<!DOCTYPE html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; connect-src 'self' https://shcoqaratutcrgcqcnpb.supabase.co https://*.supabase.co; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'">
    <title>Diffusion — Login</title>
    <link rel="stylesheet" href="style.css">
  </head>
  <body>
    <noscript>
      <div class="noscript-banner">Este portal precisa de JavaScript habilitado no navegador para carregar as lições e corrigir as atividades.</div>
    </noscript>

    <!-- ==================== CABEÇALHO & BREADCRUMB GLOBAIS ==================== -->
    <header id="global-header" class="global-header" hidden>
      <div class="page-wrapper top-bar">
        <div class="brand-area">
          <a href="#/unidades" class="brand-title brand-home-link">Diffusion</a>
        </div>
        <div class="role-area">
          <span id="global-role-badge" class="role-badge">Área do Aluno</span>
        </div>
        <div class="session-area">
          <div id="global-session" class="student-session"></div>
          <span id="sync-status" class="sync-status" role="status" aria-live="polite"></span>
        </div>
      </div>
    </header>

    <nav id="global-breadcrumb" class="breadcrumb-nav" aria-label="Você está em" hidden>
      <div class="page-wrapper">
        <ol id="breadcrumb-list" class="breadcrumb-list"></ol>
      </div>
    </nav>

    <!-- ==================== CARREGANDO (restaurando sessão do banco) ==================== -->
    <div id="boot-loading" class="boot-loading" role="status">Carregando o Diffusion…</div>

    <!-- ==================== TELA DE LOGIN ==================== -->
    <section class="view view-login" data-view="login" hidden>
      <div class="page-wrapper">
        <header class="top-header">
          <h1 class="brand-title" tabindex="-1">Diffusion</h1>
          <p class="brand-subtitle">Bem-vindo ao seu portal de aprendizado de língua inglesa</p>
        </header>

        <div class="info-bar"><strong>Acesso rápido:</strong> alunos entram com o código e o PIN fornecidos pelo professor. Professores entram com e-mail e senha.</div>

        <main class="login-columns">
          <!-- Acesso do Aluno -->
          <section class="login-box student-box">
            <h2 class="box-header">Acesso do Aluno</h2>
            <p class="box-description">Digite o código e o PIN de 6 números que seu professor entregou.</p>

            <form id="student-login-form" action="#/unidades" method="get" novalidate>
              <div class="field-group">
                <label for="student-id">Código / ID do aluno:</label>
                <input type="text" id="student-id" name="student_id" class="code-input" maxlength="20" placeholder="Ex.: ALU-104" autocomplete="username" required>
              </div>

              <div class="field-group">
                <label for="student-pin">PIN (6 números):</label>
                <input type="password" id="student-pin" name="student_pin" class="pin-input" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" required>
                <p class="field-note">Esqueceu o PIN? Peça ao seu professor para gerar um novo.</p>
              </div>

              <button type="submit" class="submit-btn">Entrar</button>

              <div id="student-login-status" class="login-status" role="status" hidden></div>
            </form>
          </section>

          <!-- Acesso do Professor -->
          <section class="login-box">
            <h2 class="box-header">Acesso do Professor</h2>
            <p class="box-description">Acesse sua conta para gerenciar alunos, atribuir lições e corrigir tarefas.</p>

            <form id="teacher-login-form" action="#/login" method="post" novalidate>
              <div class="field-group">
                <label for="teacher-email">E-mail:</label>
                <input type="email" id="teacher-email" name="email" maxlength="254" placeholder="professor@dominio.com" autocomplete="username" required>
              </div>

              <div class="field-group">
                <label for="teacher-password">Senha:</label>
                <div class="pwd-field-wrap">
                  <input type="password" id="teacher-password" name="password" autocomplete="current-password" required>
                  <button type="button" class="pwd-toggle-btn" aria-label="Mostrar senha" aria-pressed="false">Mostrar</button>
                </div>
              </div>

              <button type="submit" class="submit-btn">Entrar</button>

              <div id="teacher-login-status" class="login-status" role="status" hidden></div>

              <div class="box-footer-links">
                <a href="#/recuperar-senha">Esqueci minha senha</a>
              </div>
            </form>
          </section>
        </main>

        <footer class="page-footer">Diffusion — Portal de apoio a aulas particulares de inglês • <a href="#/cadastro-professor" class="footer-subtle-link">É professor? Crie sua conta</a></footer>
      </div>
    </section>

    <!-- ==================== RECUPERAR SENHA (PÚBLICA) ==================== -->
    <section class="view view-login" data-view="recuperar-senha" hidden>
      <div class="page-wrapper">
        <header class="top-header">
          <h1 class="brand-title" tabindex="-1">Recuperar senha</h1>
          <p class="brand-subtitle">Use a chave de recuperação que você recebeu ao criar sua conta.</p>
        </header>
        <main class="login-columns">
          <section class="login-box">
            <h2 class="box-header">Nova senha do professor</h2>
            <form id="reset-password-form" novalidate>
              <div class="field-group">
                <label for="reset-email">E-mail:</label>
                <input type="email" id="reset-email" maxlength="254" autocomplete="username" required>
              </div>
              <div class="field-group">
                <label for="reset-key">Chave de recuperação:</label>
                <input type="text" id="reset-key" class="code-input" maxlength="30" placeholder="XXXX-XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" required>
              </div>
              <div class="field-group">
                <label for="reset-new-password">Nova senha:</label>
                <div class="pwd-field-wrap">
                  <input type="password" id="reset-new-password" minlength="6" autocomplete="new-password" required>
                  <button type="button" class="pwd-toggle-btn" aria-label="Mostrar nova senha" aria-pressed="false">Mostrar</button>
                </div>
                <p class="field-note">Mínimo de 6 e máximo de 72 caracteres.</p>
              </div>
              <div class="field-group">
                <label for="reset-new-password2">Repita a nova senha:</label>
                <div class="pwd-field-wrap">
                  <input type="password" id="reset-new-password2" minlength="6" autocomplete="new-password" required>
                  <button type="button" class="pwd-toggle-btn" aria-label="Mostrar confirmação da nova senha" aria-pressed="false">Mostrar</button>
                </div>
              </div>
              <button type="submit" class="submit-btn">Redefinir senha</button>
              <div id="reset-status" class="login-status" role="status" hidden></div>
            </form>
            <div id="reset-result" hidden></div>
            <div class="box-footer-links">
              <a href="#/login">← Voltar ao login</a>
            </div>
            <p class="field-note">Não tem a chave? Peça ao administrador do Diffusion para redefinir sua senha.</p>
          </section>
        </main>
      </div>
    </section>

    <!-- ==================== CADASTRAR PROFESSOR (PÚBLICA) ==================== -->
    <section class="view view-login" data-view="cadastro-professor" hidden>
      <div class="page-wrapper">
        <header class="top-header">
          <h1 class="brand-title" tabindex="-1">Cadastrar professor</h1>
          <p class="brand-subtitle">Use seu código de convite para criar sua conta de professor e acompanhar atividades.</p>
        </header>
        <main class="login-columns">
          <section class="login-box">
            <h2 class="box-header">Nova conta de professor</h2>
            <form id="signup-form" novalidate>
              <div class="field-group">
                <label for="signup-invite">Código de convite:</label>
                <input type="text" id="signup-invite" class="code-input" maxlength="30" placeholder="XXXX-XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" required>
                <p class="field-note">Solicite o código de convite ao administrador do Diffusion.</p>
              </div>
              <div class="field-group">
                <label for="signup-name">Nome completo:</label>
                <input type="text" id="signup-name" minlength="2" maxlength="100" autocomplete="name" required>
              </div>
              <div class="field-group">
                <label for="signup-email">E-mail:</label>
                <input type="email" id="signup-email" maxlength="254" autocomplete="username" required>
              </div>
              <div class="field-group">
                <label for="signup-password">Senha:</label>
                <div class="pwd-field-wrap">
                  <input type="password" id="signup-password" minlength="6" autocomplete="new-password" required>
                  <button type="button" class="pwd-toggle-btn" aria-label="Mostrar senha" aria-pressed="false">Mostrar</button>
                </div>
                <p class="field-note">Mínimo de 6 e máximo de 72 caracteres.</p>
              </div>
              <div class="field-group">
                <label for="signup-password2">Repita a senha:</label>
                <div class="pwd-field-wrap">
                  <input type="password" id="signup-password2" minlength="6" autocomplete="new-password" required>
                  <button type="button" class="pwd-toggle-btn" aria-label="Mostrar confirmação de senha" aria-pressed="false">Mostrar</button>
                </div>
              </div>
              <button type="submit" class="submit-btn">Criar conta</button>
              <div id="signup-status" class="login-status" role="status" hidden></div>
            </form>
            <div id="signup-result" hidden></div>
            <div class="box-footer-links">
              <a href="#/login">← Voltar ao login</a>
            </div>
          </section>
        </main>
      </div>
    </section>

    <!-- ==================== ÁREA DO ALUNO: UNIDADES ==================== -->
    <section class="view view-unidades page-unidades" data-view="unidades" hidden>
      <div class="page-wrapper">
        <h1 class="view-heading" tabindex="-1">Diffusion — Unidades do Curso</h1>
        <main class="units-grid-6" aria-label="Unidades do curso">
          <!-- UNIDADE 1 (DESBLOQUEADA) -->
          <button type="button" class="unit-box" id="box-u1"> <span class="unit-block"> <span class="unit-block unit-top-row"> <span class="unit-number">Unidade 1</span> <span class="unit-status-badge">Disponível</span> </span> <span class="unit-block unit-topics">Assuntos: 1A • 1B • 1C</span> <span class="unit-block unit-name">Primeiros Contatos, Origens &amp; Sala de Aula</span> </span> <span class="unit-block unit-footer-info">Disponível para concluir (1A a 1C)</span> </button>

          <!-- UNIDADE 2 (BLOQUEADA) -->
          <button type="button" class="unit-box locked" id="box-u2" disabled> <span class="unit-block"> <span class="unit-block unit-top-row"> <span class="unit-number">Unidade 2</span> <span class="unit-status-badge">🔒 Bloqueada</span> </span> <span class="unit-block unit-topics">Assuntos: 2A • 2B • 2C</span> <span class="unit-block unit-name">Objetos, Descrições &amp; Estados</span> </span> <span class="unit-block unit-footer-info">Requer conclusão da Unidade 1</span> </button>

          <!-- UNIDADE 3 (BLOQUEADA) -->
          <button type="button" class="unit-box locked" id="box-u3" disabled> <span class="unit-block"> <span class="unit-block unit-top-row"> <span class="unit-number">Unidade 3</span> <span class="unit-status-badge">🔒 Bloqueada</span> </span> <span class="unit-block unit-topics">Assuntos: 3A • 3B • 3C</span> <span class="unit-block unit-name">Hábitos, Profissões &amp; Perguntas</span> </span> <span class="unit-block unit-footer-info">Requer conclusão da Unidade 2</span> </button>

          <!-- UNIDADE 4 (BLOQUEADA) -->
          <button type="button" class="unit-box locked" id="box-u4" disabled> <span class="unit-block"> <span class="unit-block unit-top-row"> <span class="unit-number">Unidade 4</span> <span class="unit-status-badge">🔒 Bloqueada</span> </span> <span class="unit-block unit-topics">Assuntos: 4A • 4B • 4C</span> <span class="unit-block unit-name">Família, Rotina &amp; Frequência</span> </span> <span class="unit-block unit-footer-info">Requer conclusão da Unidade 3</span> </button>

          <!-- UNIDADE 5 (BLOQUEADA) -->
          <button type="button" class="unit-box locked" id="box-u5" disabled> <span class="unit-block"> <span class="unit-block unit-top-row"> <span class="unit-number">Unidade 5</span> <span class="unit-status-badge">🔒 Bloqueada</span> </span> <span class="unit-block unit-topics">Assuntos: 5A • 5B • 5C</span> <span class="unit-block unit-name">Habilidades, Ações Agora &amp; Clima</span> </span> <span class="unit-block unit-footer-info">Requer conclusão da Unidade 4</span> </button>

          <!-- UNIDADE 6 (BLOQUEADA) -->
          <button type="button" class="unit-box locked" id="box-u6" disabled> <span class="unit-block"> <span class="unit-block unit-top-row"> <span class="unit-number">Unidade 6</span> <span class="unit-status-badge">🔒 Bloqueada</span> </span> <span class="unit-block unit-topics">Assuntos: 6A • 6B • 6C</span> <span class="unit-block unit-name">Leitura, Datas &amp; Música</span> </span> <span class="unit-block unit-footer-info">Requer conclusão da Unidade 5</span> </button>
        </main>
      </div>
    </section>

    <!-- ==================== UNIDADE 1: ASSUNTOS (1A – 1C) ==================== -->
    <section class="view view-assuntos page-assuntos" data-view="assuntos" hidden>
      <div class="page-wrapper">
        <h1 class="view-heading" tabindex="-1">Diffusion — Unidade 1 (1A – 1C)</h1>
        <main class="units-grid-3" aria-label="Assuntos da Unidade 1">
          <!-- BLOCO 1A (DESBLOQUEADO) -->
          <button type="button" class="unit-box" id="box-1a"> <span class="unit-block"> <span class="unit-block unit-top-row"> <span class="unit-number">Unidade 1 • 1A</span> <span class="unit-status-badge">Disponível</span> </span> <span class="unit-block unit-topics">Verbo be (+) • Dias • Números 0–20</span> <span class="unit-block unit-name">Primeiros Contatos &amp; Apresentações</span> </span> <span class="unit-block unit-footer-info">Disponível para concluir</span> </button>

          <!-- BLOCO 1B (DESBLOQUEADO) -->
          <button type="button" class="unit-box" id="box-1b"> <span class="unit-block"> <span class="unit-block unit-top-row"> <span class="unit-number">Unidade 1 • 1B</span> <span class="unit-status-badge">Disponível</span> </span> <span class="unit-block unit-topics">Verbo be (? / –) • Países • Números 21–100</span> <span class="unit-block unit-name">Origens, Países &amp; Nacionalidades</span> </span> <span class="unit-block unit-footer-info">Disponível para concluir</span> </button>

          <!-- BLOCO 1C (DESBLOQUEADO) -->
          <button type="button" class="unit-box" id="box-1c"> <span class="unit-block"> <span class="unit-block unit-top-row"> <span class="unit-number">Unidade 1 • 1C</span> <span class="unit-status-badge">Disponível</span> </span> <span class="unit-block unit-topics">Possessivos (my, your...) • Sala de aula</span> <span class="unit-block unit-name">Em Sala de Aula &amp; Identificação</span> </span> <span class="unit-block unit-footer-info">Disponível para concluir</span> </button>
        </main>
      </div>
    </section>

    <!-- ==================== LIÇÃO 1A ==================== -->
    <!--
      MODELO PADRÃO DE PÁGINA DE LIÇÃO (seguir nas próximas unidades):
        <main class="unit-panel">
          1. Bloco A — Cabeçalho (.unit-panel-header): eyebrow, <h1>, subtítulo e .lesson-audio-bar
          2. Bloco B — Introdução (<section class="lesson-section-card" aria-labelledby="intro-XX">):
                       <h2 id="intro-XX"> + .intro-text + .topics-grid (com <h3>)
          3. Bloco C — Material de apoio (<section class="lesson-section-card" aria-labelledby="apoio-XX">):
                       <h2 id="apoio-XX"> + <details class="support-material"> (com .topic-box <h3> / .dict)
          4. Bloco D — Atividades (<section class="lesson-section-card lesson-activities-section" aria-labelledby="atividades-XX">):
                       .lesson-activities-head (<h2 id="atividades-XX"> + .skills-overview)
                       + .lesson-sticky-bar (sticky) + .activity-list (<article> com <h3>)
        </main>
    -->
    <section class="view view-licao page-capitulo" data-view="licao/1A" data-lesson="1A" hidden>
      <div class="page-wrapper">
        <main class="unit-panel">
          <!-- Bloco A — Cabeçalho do capítulo -->
          <div class="unit-panel-header">
            <div class="eyebrow">Unidade 1 • Assunto 1A</div>
            <h1 tabindex="-1">Welcome to the Sunrise Club</h1>
            <p>Primeiros Contatos &amp; Apresentações — Verbo be (+), dias da semana e números de 0 a 20.</p>
            <div class="lesson-audio-bar" role="group" aria-label="Controles globais de áudio">
              <button type="button" class="audio-ctrl-btn audio-slow-btn" aria-pressed="false">🐢 Lento</button>
              <button type="button" class="audio-ctrl-btn audio-stop-btn">■ Parar</button>
              <button type="button" class="audio-ctrl-btn jump-activities-btn">Ir para atividades ↓</button>
            </div>
          </div>

          <!-- Bloco B — Introdução ao capítulo -->
          <section class="lesson-section-card" aria-labelledby="intro-1A">
            <h2 id="intro-1A" class="section-title">Introdução ao capítulo</h2>

            <div class="intro-text">
              <p>Imagine que hoje é o seu primeiro dia no <strong>Sunrise Club</strong>, um clube comunitário (fictício) com aulas de cerâmica, natação e xadrez. Na recepção, você vai se apresentar, conhecer outros membros e descobrir os horários das atividades. É nesse cenário que vamos estudar o verbo <em>be</em> nas frases afirmativas, os pronomes sujeito (<em>I, you, he, she, it, we, they</em>) e as contrações usadas no dia a dia (<em>I'm, she's, they're</em>).</p>
              <p>Você também vai praticar os dias da semana para ler a agenda do clube e os números de 0 a 20 para dizer o número do seu armário e o telefone da recepção. Na pronúncia, o foco está nos sons vocálicos, na sílaba tônica (<em>word stress</em>) e no ritmo das contrações.</p>
            </div>

            <div class="topics-grid">
              <div class="topic-box">
                <h3>O que você vai estudar</h3>
                <div class="topic-body">
                  <ul>
                    <li><strong>Gramática:</strong> verbo <em>be</em> (+), formas plenas e contrações, pronomes sujeito.</li>
                    <li><strong>Vocabulário:</strong> saudações, apresentações, dias da semana e números 0–20.</li>
                    <li><strong>Pronúncia:</strong> vogais, <em>word stress</em> e ritmo.</li>
                  </ul>
                </div>
              </div>

              <div class="topic-box">
                <h3>Ao final, você será capaz de</h3>
                <div class="topic-body">
                  <ul>
                    <li>Se apresentar e apresentar outra pessoa.</li>
                    <li>Transformar formas plenas em contrações (<em>I am → I'm</em>).</li>
                    <li>Escrever e falar os dias da semana corretamente.</li>
                    <li>Dizer e entender números e telefones.</li>
                  </ul>
                </div>
              </div>
            </div>
          </section>

          <!-- Bloco C — Material de apoio -->
          <section class="lesson-section-card" aria-labelledby="apoio-1A">
            <h2 id="apoio-1A" class="section-title">Material de apoio</h2>
            <details class="support-material" open>
              <summary>Material de apoio (personagens, tabelas-resumo, vocabulário e dicas)</summary>
              <div class="support-material-body">
                <figure class="visual" data-src="img/1A/sunrise-club-team.webp" data-alt="Equipe do Sunrise Club na recepção: Tomás, Dora, Kenji e Priya" data-icon="👥">
                  <figcaption>Personagens do Sunrise Club: Tomás (recepção), Dora (cerâmica), Kenji (natação) e Priya (xadrez).</figcaption>
                </figure>
                <div class="topic-box mb-14">
                  <h3>Conheça as pessoas do clube</h3>
                  <div class="topic-body">
                    <ul>
                      <li><strong>Tomás</strong> — recepcionista. Ele recebe os novos membros de segunda a sexta.</li>
                      <li><strong>Dora</strong> — professora de cerâmica. Ela dá aula às terças e quintas.</li>
                      <li><strong>Kenji</strong> — instrutor de natação. Ele dá aula às segundas e sextas.</li>
                      <li><strong>Priya</strong> — organizadora do clube de xadrez. Ela é a responsável pelas quartas-feiras.</li>
                    </ul>
                    <div class="teacher-note"><strong>Cena de abertura:</strong><br> Tomás: Hi! I'm Tomás. You're a new member, right?<br> You: Yes, I am. I'm ____.<br> Tomás: Welcome! Dora and Kenji are in the garden. They're friendly.</div>
                  </div>
                </div>

                <div class="topic-box mb-14">
                  <h3>Resumo rápido: verbo be (+)</h3>
                  <div class="topic-body">
                    <div class="table-scroll">
                      <table class="contractions">
                        <thead>
                          <tr>
                            <th>Pronome</th>
                            <th>Forma plena</th>
                            <th>Contração</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td>I</td>
                            <td>I am</td>
                            <td>I'm</td>
                          </tr>
                          <tr>
                            <td>you</td>
                            <td>you are</td>
                            <td>you're</td>
                          </tr>
                          <tr>
                            <td>he</td>
                            <td>he is</td>
                            <td>he's</td>
                          </tr>
                          <tr>
                            <td>she</td>
                            <td>she is</td>
                            <td>she's</td>
                          </tr>
                          <tr>
                            <td>it</td>
                            <td>it is</td>
                            <td>it's</td>
                          </tr>
                          <tr>
                            <td>we</td>
                            <td>we are</td>
                            <td>we're</td>
                          </tr>
                          <tr>
                            <td>they</td>
                            <td>they are</td>
                            <td>they're</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    <div class="teacher-note"><strong>Dicas:</strong> use contrações com frequência na fala e na escrita informal; <em>you</em> serve para singular e plural; os dias da semana sempre começam com letra maiúscula; em números de telefone, o <em>0</em> pode ser lido como <em>zero</em> ou <em>oh</em>. Atenção a <em>13/30</em>, <em>14/40</em> e <em>15/50</em>, que mudam de acentuação.</div>
                  </div>
                </div>
              </div>
            </details>
          </section>

          <!-- Bloco D — Atividades deste capítulo -->
          <section class="lesson-section-card lesson-activities-section" aria-labelledby="atividades-1A">
            <div class="lesson-activities-head">
              <h2 id="atividades-1A" class="section-title">Atividades deste capítulo</h2>
              <div class="skills-overview">
              <div class="skill-overview-item"><strong>Reading</strong> Folheto de boas-vindas e agenda semanal do clube.</div>
              <div class="skill-overview-item"><strong>Writing</strong> Contrações, dias embaralhados e mini-apresentação.</div>
              <div class="skill-overview-item"><strong>Speaking</strong> Cena na recepção e números de armário e telefone.</div>
              <div class="skill-overview-item"><strong>Listening</strong> Recados da recepção e pronúncia de dias e números.</div>
            </div>
            </div>
            <!-- Barra fixa: progresso + filtro por habilidade -->
          <div class="lesson-sticky-bar">
            <div class="lesson-progress" aria-live="polite">
              <div class="lesson-progress-top">
                <span class="lesson-progress-label">Progresso da lição</span>
                <span class="lesson-progress-text">— de — atividades concluídas</span>
              </div>
              <div class="lesson-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="Progresso da lição 1A">
                <div class="lesson-progress-fill"></div>
              </div>
            </div>
            <div class="filters-container">
              <div class="filter-row" role="toolbar" aria-label="Filtrar por habilidade">
                <span class="filter-title">Habilidade:</span>
                <button type="button" class="filter-btn active" aria-pressed="true" data-filter-skill="all">Todas</button>
                <button type="button" class="filter-btn" aria-pressed="false" data-filter-skill="reading">Reading</button>
                <button type="button" class="filter-btn" aria-pressed="false" data-filter-skill="writing">Writing</button>
                <button type="button" class="filter-btn" aria-pressed="false" data-filter-skill="speaking">Speaking</button>
                <button type="button" class="filter-btn" aria-pressed="false" data-filter-skill="listening">Listening</button>
              </div>
              <div class="filter-info" aria-live="polite"></div>
            </div>
          </div>

          <!-- Lista de atividades do 1A -->
          <div class="activity-list">

            <!-- READING -->
            <article class="activity-card" data-skill="reading" id="card-1A-1">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1A</span>
                    <span class="tag tag-skill">Reading</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1A.1 — Folheto de Boas-vindas do Sunrise Club</h3>
                  <p class="activity-desc">Leia o folheto do clube sobre Tomás, Dora, Kenji e Priya e responda sobre nomes, pronomes e o verbo be.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1A-1">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1A-1" data-activity="1A-1" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Parte A — Leia o folheto</div>
                  <p class="ex-instr">Leia o texto abaixo com atenção. Se quiser, clique em "Ouvir" para escutar o folheto.</p>
                  <div class="paper" lang="en">
                    <div class="paper-title">SUNRISE CLUB — Welcome!</div>
                    <p>Hello! I'm Tomás. I'm the receptionist. I'm at the desk from Monday to Friday.</p>
                    <p>This is Dora. She's the ceramics teacher. She's in the pottery room on Tuesday and Thursday.</p>
                    <p>This is Kenji. He's the swimming instructor. He's at the pool on Monday and Friday.</p>
                    <p>This is Priya. She's the chess organizer. She's in room 12 on Wednesday.</p>
                    <p>Dora and Priya are friends. They're very friendly. The club is open six days a week, but it's closed on Sunday.</p>
                    <p>And you? You're a new member. Welcome!</p>
                  </div>
                  <button type="button" class="listen-btn" data-say="Hello! I'm Tomás. I'm the receptionist. I'm at the desk from Monday to Friday. This is Dora. She's the ceramics teacher. She's in the pottery room on Tuesday and Thursday. This is Kenji. He's the swimming instructor. He's at the pool on Monday and Friday. This is Priya. She's the chess organizer. She's in room 12 on Wednesday. Dora and Priya are friends. They're very friendly. The club is open six days a week, but it's closed on Sunday. And you? You're a new member. Welcome!">▶ Ouvir</button>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                </div>
                <div class="ex">
                  <div class="ex-title">Parte B — True or False?</div>
                  <p class="ex-instr">Marque T (verdadeiro) ou F (falso) de acordo com o folheto.</p>
                  <ol class="ex-list">
                    <li lang="en">Tomás is the receptionist. <span class="q rg" lang="en" data-type="radio" data-ans="T" data-show="True"><label class="opt"><input type="radio" name="1A-rg1" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1A-rg1" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">Dora is the swimming instructor. <span class="q rg" lang="en" data-type="radio" data-ans="F" data-show="False"><label class="opt"><input type="radio" name="1A-rg2" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1A-rg2" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">Kenji is at the pool on Friday. <span class="q rg" lang="en" data-type="radio" data-ans="T" data-show="True"><label class="opt"><input type="radio" name="1A-rg3" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1A-rg3" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">Priya is in the pottery room on Wednesday. <span class="q rg" lang="en" data-type="radio" data-ans="F" data-show="False"><label class="opt"><input type="radio" name="1A-rg4" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1A-rg4" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">The club is open on Sunday. <span class="q rg" lang="en" data-type="radio" data-ans="F" data-show="False"><label class="opt"><input type="radio" name="1A-rg5" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1A-rg5" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">You're a new member. <span class="q rg" lang="en" data-type="radio" data-ans="T" data-show="True"><label class="opt"><input type="radio" name="1A-rg6" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1A-rg6" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                  </ol>
                </div>
                <div class="ex">
                  <div class="ex-title">Parte C — Pronomes sujeito</div>
                  <p class="ex-instr">Escolha o pronome que completa cada frase.</p>
                  <ol class="ex-list">
                    <li lang="en">Dora is the ceramics teacher. <select class="q" data-type="select" data-ans="She" data-hint="Dora = ela (singular) → She" data-opts="pronouns" aria-label="resposta"></select> is very kind.</li>
                    <li lang="en">Tomás is at the desk. <select class="q" data-type="select" data-ans="He" data-hint="Tomás = ele (singular) → He" data-opts="pronouns" aria-label="resposta"></select>'s the receptionist.</li>
                    <li lang="en">The pool is big. <select class="q" data-type="select" data-ans="It" data-hint="the pool = objeto/lugar no singular → It" data-opts="pronouns" aria-label="resposta"></select>'s near the garden.</li>
                    <li lang="en">Dora and Priya are friends. <select class="q" data-type="select" data-ans="They" data-hint="Dora and Priya = elas (plural) → They" data-opts="pronouns" aria-label="resposta"></select>'re happy.</li>
                    <li lang="en">Luna and I are new members. <select class="q" data-type="select" data-ans="We" data-hint="Luna and I = nós → We" data-opts="pronouns" aria-label="resposta"></select>'re in the chess club.</li>
                  </ol>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <article class="activity-card" data-skill="reading" id="card-1A-2">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1A</span>
                    <span class="tag tag-skill">Reading</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1A.2 — Agenda da Semana e Armários 0–20</h3>
                  <p class="activity-desc">Leia a agenda semanal do clube e responda: em que dia é cada aula? Depois, continue as sequências numéricas dos armários.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1A-2">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1A-2" data-activity="1A-2" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Parte A — Agenda semanal</div>
                  <p class="ex-instr">Leia a agenda do clube e escolha o dia correto.</p>
                  <div class="table-scroll">
                    <table class="contractions agenda" lang="en">
                      <thead>
                        <tr>
                          <th>Day</th>
                          <th>Activity</th>
                          <th>Who</th>
                          <th>Place</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>Monday</td>
                          <td>Swimming</td>
                          <td>Kenji</td>
                          <td>Pool</td>
                        </tr>
                        <tr>
                          <td>Tuesday</td>
                          <td>Ceramics</td>
                          <td>Dora</td>
                          <td>Pottery room</td>
                        </tr>
                        <tr>
                          <td>Wednesday</td>
                          <td>Chess</td>
                          <td>Priya</td>
                          <td>Room 12</td>
                        </tr>
                        <tr>
                          <td>Thursday</td>
                          <td>Ceramics</td>
                          <td>Dora</td>
                          <td>Pottery room</td>
                        </tr>
                        <tr>
                          <td>Friday</td>
                          <td>Swimming</td>
                          <td>Kenji</td>
                          <td>Pool</td>
                        </tr>
                        <tr>
                          <td>Saturday</td>
                          <td>Club Day</td>
                          <td>Tomás</td>
                          <td>Garden</td>
                        </tr>
                        <tr>
                          <td>Sunday</td>
                          <td colspan="3">Closed</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <ol class="ex-list">
                    <li lang="en">Swimming is on Monday and <select class="q" data-type="select" data-ans="Friday" data-opts="days" aria-label="resposta"></select>.</li>
                    <li lang="en">Chess is on <select class="q" data-type="select" data-ans="Wednesday" data-opts="days" aria-label="resposta"></select>.</li>
                    <li lang="en">The club is closed on <select class="q" data-type="select" data-ans="Sunday" data-opts="days" aria-label="resposta"></select>.</li>
                    <li lang="en">Dora is in the pottery room on Tuesday and <select class="q" data-type="select" data-ans="Thursday" data-opts="days" aria-label="resposta"></select>.</li>
                    <li lang="en">Tomás is in the garden on <select class="q" data-type="select" data-ans="Saturday" data-opts="days" aria-label="resposta"></select>.</li>
                  </ol>
                </div>
                <div class="ex">
                  <div class="ex-title">Parte B — Números dos armários (0–20)</div>
                  <p class="ex-instr">Continue as sequências. Escreva os números <strong>por extenso</strong>, em inglês.</p>
                  <ol class="ex-list">
                    <li lang="en">three, six, nine, <input type="text" maxlength="500" class="q w-70" data-type="text" data-ans="twelve" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">, <input type="text" maxlength="500" class="q w-70" data-type="text" data-ans="fifteen" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">, <input type="text" maxlength="500" class="q w-70" data-type="text" data-ans="eighteen" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">twenty, eighteen, sixteen, <input type="text" maxlength="500" class="q w-70" data-type="text" data-ans="fourteen" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">, <input type="text" maxlength="500" class="q w-70" data-type="text" data-ans="twelve" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">, <input type="text" maxlength="500" class="q w-70" data-type="text" data-ans="ten" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">eleven, twelve, thirteen, <input type="text" maxlength="500" class="q w-70" data-type="text" data-ans="fourteen" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">, <input type="text" maxlength="500" class="q w-70" data-type="text" data-ans="fifteen" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">, <input type="text" maxlength="500" class="q w-70" data-type="text" data-ans="sixteen" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">zero, five, ten, <input type="text" maxlength="500" class="q w-70" data-type="text" data-ans="fifteen" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">, <input type="text" maxlength="500" class="q w-70" data-type="text" data-ans="twenty" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                  </ol>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <!-- WRITING -->
            <article class="activity-card" data-skill="writing" id="card-1A-3">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1A</span>
                    <span class="tag tag-skill">Writing</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1A.3 — Quem é quem no clube? Formas plenas e contrações</h3>
                  <p class="activity-desc">Escreva as contrações (I'm, he's, we're, they're) e use-as para falar sobre os membros do clube.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1A-3">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1A-3" data-activity="1A-3" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Parte A — Formas plenas e contrações</div>
                  <p class="ex-instr">Escreva a contração de cada forma plena.</p>
                  <div class="table-scroll">
                    <table class="contractions">
                      <thead>
                        <tr>
                          <th>Pronome</th>
                          <th>Forma plena</th>
                          <th>Contração</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>I</td>
                          <td>I am</td>
                          <td><input type="text" maxlength="500" class="q w-90" data-type="text" data-ans="I'm" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                        </tr>
                        <tr>
                          <td>you</td>
                          <td>you are</td>
                          <td><input type="text" maxlength="500" class="q w-90" data-type="text" data-ans="you're" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                        </tr>
                        <tr>
                          <td>he</td>
                          <td>he is</td>
                          <td><input type="text" maxlength="500" class="q w-90" data-type="text" data-ans="he's" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                        </tr>
                        <tr>
                          <td>she</td>
                          <td>she is</td>
                          <td><input type="text" maxlength="500" class="q w-90" data-type="text" data-ans="she's" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                        </tr>
                        <tr>
                          <td>it</td>
                          <td>it is</td>
                          <td><input type="text" maxlength="500" class="q w-90" data-type="text" data-ans="it's" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                        </tr>
                        <tr>
                          <td>we</td>
                          <td>we are</td>
                          <td><input type="text" maxlength="500" class="q w-90" data-type="text" data-ans="we're" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                        </tr>
                        <tr>
                          <td>they</td>
                          <td>they are</td>
                          <td><input type="text" maxlength="500" class="q w-90" data-type="text" data-ans="they're" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
                <div class="ex">
                  <div class="ex-title">Parte B — Quem é quem no clube?</div>
                  <p class="ex-instr">Complete cada frase com <strong>uma contração</strong> do verbo <em>be</em>. O sujeito aparece entre parênteses.</p>
                  <ol class="ex-list">
                    <li lang="en">(Tomás) <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="He's" data-hint="Tomás → he is → He's" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> at the desk.</li>
                    <li lang="en">(Dora and Kenji) <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="They're" data-hint="Dora and Kenji → they are → They're" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> friendly.</li>
                    <li lang="en">(me) <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="I'm" data-hint="me → I am → I'm" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> a new member.</li>
                    <li lang="en">(the pool) <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="It's" data-hint="the pool → it is → It's" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> big.</li>
                    <li lang="en">(Priya and I) <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="We're" data-hint="Priya and I → we are → We're" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> in room 12.</li>
                    <li lang="en">(Dora) <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="She's" data-hint="Dora → she is → She's" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> the ceramics teacher.</li>
                    <li lang="en">(you) <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="You're" data-hint="you → you are → You're" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> early today.</li>
                  </ol>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <article class="activity-card" data-skill="writing" id="card-1A-4">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1A</span>
                    <span class="tag tag-skill">Writing</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1A.4 — Dias da semana embaralhados</h3>
                  <p class="activity-desc">Desembaralhe as letras, escreva os dias das aulas do clube e use letras maiúsculas corretamente.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1A-4">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1A-4" data-activity="1A-4" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Parte A — Dias embaralhados</div>
                  <p class="ex-instr">Coloque as letras em ordem para formar os dias da semana. <strong>Comece com letra maiúscula.</strong></p>
                  <ol class="ex-list">
                    <li lang="en">YAFRDI &rarr; <input type="text" maxlength="500" class="q w-130" data-type="text" data-ans="Friday" data-cs="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">YNDAMO &rarr; <input type="text" maxlength="500" class="q w-130" data-type="text" data-ans="Monday" data-cs="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">DYNEWSAED &rarr; <input type="text" maxlength="500" class="q w-130" data-type="text" data-ans="Wednesday" data-cs="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">DASUTRAY &rarr; <input type="text" maxlength="500" class="q w-130" data-type="text" data-ans="Saturday" data-cs="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">SDAYUET &rarr; <input type="text" maxlength="500" class="q w-130" data-type="text" data-ans="Tuesday" data-cs="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">YDUNSA &rarr; <input type="text" maxlength="500" class="q w-130" data-type="text" data-ans="Sunday" data-cs="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">YSDHTRUA &rarr; <input type="text" maxlength="500" class="q w-130" data-type="text" data-ans="Thursday" data-cs="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                  </ol>
                </div>
                <div class="ex">
                  <div class="ex-title">Parte B — Letras maiúsculas</div>
                  <p class="ex-instr">Reescreva as frases com letras maiúsculas onde necessário.</p>
                  <ol class="ex-list">
                    <li lang="en">chess is on wednesday.<br><input type="text" maxlength="500" class="q w-330" data-type="text" data-ans="Chess is on Wednesday." data-cs="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">the club is closed on sunday.<br><input type="text" maxlength="500" class="q w-330" data-type="text" data-ans="The club is closed on Sunday." data-cs="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">dora is in the pottery room on tuesday and thursday.<br><input type="text" maxlength="500" class="q w-430" data-type="text" data-ans="Dora is in the pottery room on Tuesday and Thursday." data-cs="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                  </ol>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <article class="activity-card" data-skill="writing" id="card-1A-5">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1A</span>
                    <span class="tag tag-skill">Writing</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1A.5 — Mini-apresentação: Novo Membro do Clube</h3>
                  <p class="activity-desc">Escreva de 3 a 4 frases curtas em inglês se apresentando para a recepção do Sunrise Club (correção do professor).</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1A-5">Abrir atividade</button>
                  <span class="single-attempt-note">Envio único • Correção do professor</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1A-5" data-activity="1A-5" data-mode="open">
                <div class="ex">
                  <div class="ex-title">Produção escrita — Apresente-se ao Sunrise Club</div>
                  <p class="ex-instr">Escreva de <strong>3 a 4 frases curtas em inglês</strong> como novo membro do clube. Inclua: uma saudação (<em>Hello / Hi</em>), seu nome com contração (<em>I'm...</em>), um dia da semana (com letra maiúscula) e um número de armário (0–20) ou telefone (pode ser fictício).</p>
                  <div class="paper" lang="en">
                    <div class="paper-title" lang="pt-BR">Modelo de apoio</div>
                    <p>Hi! I'm Lucas. I'm a new member at the Sunrise Club. I'm in the swimming class on Monday. My locker is number 12. See you on Monday!</p>
                  </div>
                  <textarea maxlength="10000" class="q open-text" data-type="textarea" rows="5" placeholder="Escreva suas 3 a 4 frases em inglês aqui..." aria-label="Mini-apresentação em inglês"></textarea>
                  <div class="teacher-note"><strong>Antes de enviar, confira:</strong> usou contrações do verbo <em>be</em> (<em>I'm</em>, <em>It's</em>)? Colocou letra maiúscula no início das frases e no dia da semana? Incluiu um número?</div>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar para correção</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, seu professor fará a correção e os comentários.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <!-- SPEAKING -->
            <article class="activity-card" data-skill="speaking" id="card-1A-6">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1A</span>
                    <span class="tag tag-skill">Speaking</span>
                    <span class="tag tag-mode">Em aula</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1A.6 — Cartões de Cena: Na Recepção do Clube</h3>
                  <p class="activity-desc">Role-play com o professor: você é o novo membro e ele é o Tomás. Pratique saudações, nome e apresentação de outras pessoas.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1A-6">Abrir atividade</button>
                  <span class="single-attempt-note">Prática mediada</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1A-6" data-activity="1A-6" data-mode="practice">
                <div class="ex">
                  <div class="ex-title">1. Role-play na recepção</div>
                  <p class="ex-instr">Pratique em voz alta com o professor: ele é o Tomás (e a Dora), você é o novo membro. Troque de papéis depois.</p>
                  <div class="paper" lang="en">
                    <p><strong>Tomás:</strong> Good morning! I'm Tomás. What's your name?</p>
                    <p><strong>You:</strong> Hi, I'm ______.</p>
                    <p><strong>Tomás:</strong> Sorry?</p>
                    <p><strong>You:</strong> (Say your name again, slowly.)</p>
                    <p><strong>Tomás:</strong> Nice to meet you. This is Dora. She's the ceramics teacher.</p>
                    <p><strong>You:</strong> Nice to meet you, Dora.</p>
                    <p><strong>Dora:</strong> Welcome to the club! How are you?</p>
                    <p><strong>You:</strong> I'm very well, thank you. And you?</p>
                    <p><strong>Dora:</strong> Fine, thanks. See you on Tuesday!</p>
                    <p><strong>You:</strong> Bye!</p>
                  </div>
                  <button type="button" class="listen-btn" data-say="Tomás: Good morning! I'm Tomás. What's your name? You: Hi, I'm Ana. Tomás: Sorry? You: Ana. A, N, A. Tomás: Nice to meet you. This is Dora. She's the ceramics teacher. You: Nice to meet you, Dora. Dora: Welcome to the club! How are you? You: I'm very well, thank you. And you? Dora: Fine, thanks. See you on Tuesday! You: Bye!">▶ Ouvir um exemplo</button>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                </div>
                <div class="ex">
                  <div class="ex-title">2. Apresente os membros</div>
                  <p class="ex-instr">Use os cartões abaixo e apresente cada pessoa. Modelo: <em>This is Luna. She's in the ceramics class. She's there on Thursday.</em></p>
                  <div class="table-scroll">
                    <table class="contractions">
                      <thead>
                        <tr>
                          <th>Member</th>
                          <th>Class</th>
                          <th>Day</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>Luna</td>
                          <td>Ceramics</td>
                          <td>Thursday</td>
                        </tr>
                        <tr>
                          <td>Otto</td>
                          <td>Swimming</td>
                          <td>Friday</td>
                        </tr>
                        <tr>
                          <td>Nina</td>
                          <td>Chess</td>
                          <td>Wednesday</td>
                        </tr>
                        <tr>
                          <td>Rafa</td>
                          <td>Club Day</td>
                          <td>Saturday</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
                <div class="ex">
                  <div class="ex-title">3. Autoavaliação</div>
                  <p class="ex-instr">Marque o que você conseguiu fazer.</p>
                  <div class="chk-list">
                    <label class="chk"><input type="checkbox"> Disse meu nome com <em>I'm</em>.</label>
                    <label class="chk"><input type="checkbox"> Usei <em>Sorry?</em> quando não entendi.</label>
                    <label class="chk"><input type="checkbox"> Apresentei alguém com <em>He's</em> ou <em>She's</em>.</label>
                    <label class="chk"><input type="checkbox"> Usei pelo menos três contrações.</label>
                    <label class="chk"><input type="checkbox"> Me despedi dizendo um dia da semana (<em>See you on ...</em>).</label>
                  </div>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Marcar como praticado</button>
                  <span class="single-attempt-note">Autoavaliação: o professor confirma na próxima aula.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <article class="activity-card" data-skill="speaking" id="card-1A-7">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1A</span>
                    <span class="tag tag-skill">Speaking</span>
                    <span class="tag tag-mode">Em aula</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1A.7 — Armário e Telefone em Voz Alta</h3>
                  <p class="activity-desc">Diga números de 0 a 20 e telefones em voz alta, lendo o 0 como zero ou oh. Treine também 13/30 e 14/40.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1A-7">Abrir atividade</button>
                  <span class="single-attempt-note">Prática mediada</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1A-7" data-activity="1A-7" data-mode="practice">
                <div class="ex">
                  <div class="ex-title">1. Pares que confundem (13 / 30, 14 / 40...)</div>
                  <p class="ex-instr">Clique em ▶, repita e perceba onde fica a força: <em>thir<strong>TEEN</strong></em> (13) e <em><strong>THIR</strong>ty</em> (30).</p>
                  <div class="num-grid">
                    <div class="num-card">
                      <div class="num-big">7</div>
                      <button type="button" class="listen-btn" data-say="seven">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">12</div>
                      <button type="button" class="listen-btn" data-say="twelve">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">13</div>
                      <button type="button" class="listen-btn" data-say="thirteen">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">30</div>
                      <button type="button" class="listen-btn" data-say="thirty">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">14</div>
                      <button type="button" class="listen-btn" data-say="fourteen">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">40</div>
                      <button type="button" class="listen-btn" data-say="forty">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">15</div>
                      <button type="button" class="listen-btn" data-say="fifteen">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">50</div>
                      <button type="button" class="listen-btn" data-say="fifty">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">17</div>
                      <button type="button" class="listen-btn" data-say="seventeen">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">70</div>
                      <button type="button" class="listen-btn" data-say="seventy">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">19</div>
                      <button type="button" class="listen-btn" data-say="nineteen">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">90</div>
                      <button type="button" class="listen-btn" data-say="ninety">▶</button>
                    </div>
                  </div>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                </div>
                <div class="ex">
                  <div class="ex-title">2. Telefones do clube</div>
                  <p class="ex-instr">Leia cada número em voz alta, dígito por dígito. O <strong>0</strong> pode ser dito <em>oh</em> ou <em>zero</em>.</p>
                  <div class="table-scroll">
                    <table class="contractions">
                      <thead>
                        <tr>
                          <th>Place</th>
                          <th>Phone</th>
                          <th>Ouvir</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>Club reception</td>
                          <td>617-555-0142</td>
                          <td><button type="button" class="listen-btn" data-say="six, one, seven, five, five, five, oh, one, four, two">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td>Swimming pool</td>
                          <td>617-555-0119</td>
                          <td><button type="button" class="listen-btn" data-say="six, one, seven, five, five, five, oh, one, one, nine">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td>Pottery room</td>
                          <td>617-555-0108</td>
                          <td><button type="button" class="listen-btn" data-say="six, one, seven, five, five, five, oh, one, oh, eight">▶ Ouvir</button></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
                <div class="ex">
                  <div class="ex-title">3. Ditado em pares</div>
                  <p class="ex-instr">Escolha 10 números entre 0 e 20, diga-os ao professor e peça que ele escreva. Depois troquem de papel e confiram juntos.</p>
                </div>
                <div class="ex">
                  <div class="ex-title">4. Autoavaliação</div>
                  <p class="ex-instr">Marque o que você conseguiu fazer.</p>
                  <div class="chk-list">
                    <label class="chk"><input type="checkbox"> Li os números de 0 a 20 sem olhar a tradução.</label>
                    <label class="chk"><input type="checkbox"> Diferenciei 13 de 30 e 14 de 40.</label>
                    <label class="chk"><input type="checkbox"> Li os três telefones dígito por dígito.</label>
                    <label class="chk"><input type="checkbox"> Disse o 0 como <em>oh</em> pelo menos uma vez.</label>
                  </div>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Marcar como praticado</button>
                  <span class="single-attempt-note">Autoavaliação: o professor confirma na próxima aula.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <!-- LISTENING -->
            <article class="activity-card" data-skill="listening" id="card-1A-8">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1A</span>
                    <span class="tag tag-skill">Listening</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1A.8 — Recados na Secretária Eletrônica</h3>
                  <p class="activity-desc">Ouça 4 recados curtos deixados por membros do clube e identifique o dia, o número do armário e o telefone.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1A-8">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1A-8" data-activity="1A-8" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Recados na secretária eletrônica</div>
                  <p class="ex-instr">Ouça cada recado (você pode ouvir quantas vezes quiser) e escolha a resposta correta. A transcrição aparece depois do envio.</p>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                  <div class="msg">
                    <div class="msg-title">Recado 1 &nbsp; <button type="button" class="listen-btn" data-say="Hello, Tomás. This is Luna. I'm a new member. I'm in the ceramics class on Thursday. My phone number is four, one, five, five, five, five, oh, one, three, eight. Bye!">▶ Ouvir recado</button></div>
                    <ol class="ex-list">
                      <li lang="en">Luna is in the ceramics class on… <span class="q rg" lang="en" data-type="radio" data-ans="b" data-show="Thursday"><label class="opt"><input type="radio" name="1A-rg7" value="a"> Tuesday</label><label class="opt"><input type="radio" name="1A-rg7" value="b"> Thursday</label><label class="opt"><input type="radio" name="1A-rg7" value="c"> Saturday</label></span></li>
                      <li lang="en">Luna's phone number is… <span class="q rg" lang="en" data-type="radio" data-ans="a" data-show="415-555-0138"><label class="opt"><input type="radio" name="1A-rg8" value="a"> 415-555-0138</label><label class="opt"><input type="radio" name="1A-rg8" value="b"> 415-555-0183</label><label class="opt"><input type="radio" name="1A-rg8" value="c"> 415-555-1038</label></span></li>
                    </ol>
                  </div>
                  <div class="msg">
                    <div class="msg-title">Recado 2 &nbsp; <button type="button" class="listen-btn" data-say="Hi, this is Otto. Kenji and I are at the pool on Friday. We're ready! My locker is number thirteen. See you!">▶ Ouvir recado</button></div>
                    <ol class="ex-list">
                      <li lang="en">Otto is at the pool on… <span class="q rg" lang="en" data-type="radio" data-ans="b" data-show="Friday"><label class="opt"><input type="radio" name="1A-rg9" value="a"> Monday</label><label class="opt"><input type="radio" name="1A-rg9" value="b"> Friday</label><label class="opt"><input type="radio" name="1A-rg9" value="c"> Sunday</label></span></li>
                      <li lang="en">Otto's locker is number… <span class="q rg" lang="en" data-type="radio" data-ans="a" data-show="13"><label class="opt"><input type="radio" name="1A-rg10" value="a"> 13</label><label class="opt"><input type="radio" name="1A-rg10" value="b"> 30</label><label class="opt"><input type="radio" name="1A-rg10" value="c"> 3</label></span></li>
                    </ol>
                  </div>
                  <div class="msg">
                    <div class="msg-title">Recado 3 &nbsp; <button type="button" class="listen-btn" data-say="Good morning, Tomás. I'm Nina. Priya and I are in room twelve on Wednesday. We're in the chess club! My locker is number fifteen.">▶ Ouvir recado</button></div>
                    <ol class="ex-list">
                      <li lang="en">Nina is in room… <span class="q rg" lang="en" data-type="radio" data-ans="b" data-show="12"><label class="opt"><input type="radio" name="1A-rg11" value="a"> 2</label><label class="opt"><input type="radio" name="1A-rg11" value="b"> 12</label><label class="opt"><input type="radio" name="1A-rg11" value="c"> 20</label></span></li>
                      <li lang="en">Nina's locker is number… <span class="q rg" lang="en" data-type="radio" data-ans="a" data-show="15"><label class="opt"><input type="radio" name="1A-rg12" value="a"> 15</label><label class="opt"><input type="radio" name="1A-rg12" value="b"> 50</label><label class="opt"><input type="radio" name="1A-rg12" value="c"> 5</label></span></li>
                    </ol>
                  </div>
                  <div class="msg">
                    <div class="msg-title">Recado 4 &nbsp; <button type="button" class="listen-btn" data-say="Hi, Tomás. It's Rafa. The club is closed on Sunday, so I'm in the garden on Saturday. My locker is number fourteen.">▶ Ouvir recado</button></div>
                    <ol class="ex-list">
                      <li lang="en">Rafa is at the club on… <span class="q rg" lang="en" data-type="radio" data-ans="a" data-show="Saturday"><label class="opt"><input type="radio" name="1A-rg13" value="a"> Saturday</label><label class="opt"><input type="radio" name="1A-rg13" value="b"> Sunday</label><label class="opt"><input type="radio" name="1A-rg13" value="c"> Monday</label></span></li>
                      <li lang="en">Rafa's locker is number… <span class="q rg" lang="en" data-type="radio" data-ans="a" data-show="14"><label class="opt"><input type="radio" name="1A-rg14" value="a"> 14</label><label class="opt"><input type="radio" name="1A-rg14" value="b"> 40</label><label class="opt"><input type="radio" name="1A-rg14" value="c"> 4</label></span></li>
                    </ol>
                  </div>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
                <div class="after-submit" hidden>
                  <div class="ex">
                    <div class="ex-title">Transcrições</div>
                    <div class="paper" lang="en">
                      <p><strong><span lang="pt-BR">Recado 1:</span></strong> Hello, Tomás. This is Luna. I'm a new member. I'm in the ceramics class on Thursday. My phone number is 415-555-0138. Bye!</p>
                      <p><strong><span lang="pt-BR">Recado 2:</span></strong> Hi, this is Otto. Kenji and I are at the pool on Friday. We're ready! My locker is number thirteen. See you!</p>
                      <p><strong><span lang="pt-BR">Recado 3:</span></strong> Good morning, Tomás. I'm Nina. Priya and I are in room twelve on Wednesday. We're in the chess club! My locker is number fifteen.</p>
                      <p><strong><span lang="pt-BR">Recado 4:</span></strong> Hi, Tomás. It's Rafa. The club is closed on Sunday, so I'm in the garden on Saturday. My locker is number fourteen.</p>
                    </div>
                  </div>
                </div>
              </div>
            </article>

            <article class="activity-card" data-skill="listening" id="card-1A-9">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1A</span>
                    <span class="tag tag-skill">Listening</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1A.9 — Pronúncia: Vogais e Sílaba Tônica</h3>
                  <p class="activity-desc">Ouça palavras do vocabulário do clube, identifique os sons vocálicos e marque a sílaba tônica.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1A-9">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1A-9" data-activity="1A-9" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Parte A — Sons das vogais</div>
                  <p class="ex-instr">Ouça cada palavra do clube e escolha o som da vogal da sílaba forte da palavra (as palavras de exemplo estão entre parênteses).</p>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                  <div class="word-grid">
                    <div class="word-row"><span class="word" lang="en">swim</span> <button type="button" class="listen-btn" data-say="swim">▶</button> <select class="q" data-type="select" data-ans="i1" data-show="/ɪ/ (in)" data-opts="vowels-1a" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">three</span> <button type="button" class="listen-btn" data-say="three">▶</button> <select class="q" data-type="select" data-ans="i2" data-show="/i/ (me)" data-opts="vowels-1a" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">class</span> <button type="button" class="listen-btn" data-say="class">▶</button> <select class="q" data-type="select" data-ans="ae" data-show="/æ/ (cat)" data-opts="vowels-1a" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">ten</span> <button type="button" class="listen-btn" data-say="ten">▶</button> <select class="q" data-type="select" data-ans="e" data-show="/ɛ/ (bed)" data-opts="vowels-1a" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">clay</span> <button type="button" class="listen-btn" data-say="clay">▶</button> <select class="q" data-type="select" data-ans="ei" data-show="/eɪ/ (cake)" data-opts="vowels-1a" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">nine</span> <button type="button" class="listen-btn" data-say="nine">▶</button> <select class="q" data-type="select" data-ans="ai" data-show="/aɪ/ (like)" data-opts="vowels-1a" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">six</span> <button type="button" class="listen-btn" data-say="six">▶</button> <select class="q" data-type="select" data-ans="i1" data-show="/ɪ/ (in)" data-opts="vowels-1a" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">week</span> <button type="button" class="listen-btn" data-say="week">▶</button> <select class="q" data-type="select" data-ans="i2" data-show="/i/ (me)" data-opts="vowels-1a" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">Saturday</span> <button type="button" class="listen-btn" data-say="Saturday">▶</button> <select class="q" data-type="select" data-ans="ae" data-show="/æ/ (cat)" data-opts="vowels-1a" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">chess</span> <button type="button" class="listen-btn" data-say="chess">▶</button> <select class="q" data-type="select" data-ans="e" data-show="/ɛ/ (bed)" data-opts="vowels-1a" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">name</span> <button type="button" class="listen-btn" data-say="name">▶</button> <select class="q" data-type="select" data-ans="ei" data-show="/eɪ/ (cake)" data-opts="vowels-1a" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">Friday</span> <button type="button" class="listen-btn" data-say="Friday">▶</button> <select class="q" data-type="select" data-ans="ai" data-show="/aɪ/ (like)" data-opts="vowels-1a" aria-label="resposta"></select></div>
                  </div>
                </div>
                <div class="ex">
                  <div class="ex-title">Parte B — Sílaba tônica</div>
                  <p class="ex-instr">Ouça a palavra e clique na sílaba <strong>mais forte</strong>.</p>
                  <div class="word-grid">
                    <div class="word-row"><button type="button" class="listen-btn" data-say="ceramics">▶</button> <span class="q stress" data-type="stress" data-ans="2" data-show="RAM"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">ce</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">ram</button><button type="button" class="chip" data-idx="3" aria-pressed="false" lang="en">ics</button></span></div>
                    <div class="word-row"><button type="button" class="listen-btn" data-say="receptionist">▶</button> <span class="q stress" data-type="stress" data-ans="2" data-show="CEP"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">re</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">cep</button><button type="button" class="chip" data-idx="3" aria-pressed="false" lang="en">tion</button><button type="button" class="chip" data-idx="4" aria-pressed="false" lang="en">ist</button></span></div>
                    <div class="word-row"><button type="button" class="listen-btn" data-say="instructor">▶</button> <span class="q stress" data-type="stress" data-ans="2" data-show="STRUC"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">in</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">struc</button><button type="button" class="chip" data-idx="3" aria-pressed="false" lang="en">tor</button></span></div>
                    <div class="word-row"><button type="button" class="listen-btn" data-say="thirteen">▶</button> <span class="q stress" data-type="stress" data-ans="2" data-show="TEEN"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">thir</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">teen</button></span></div>
                    <div class="word-row"><button type="button" class="listen-btn" data-say="thirty">▶</button> <span class="q stress" data-type="stress" data-ans="1" data-show="THIR"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">thir</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">ty</button></span></div>
                    <div class="word-row"><button type="button" class="listen-btn" data-say="nineteen">▶</button> <span class="q stress" data-type="stress" data-ans="2" data-show="TEEN"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">nine</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">teen</button></span></div>
                    <div class="word-row"><button type="button" class="listen-btn" data-say="Saturday">▶</button> <span class="q stress" data-type="stress" data-ans="1" data-show="SAT"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">Sat</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">ur</button><button type="button" class="chip" data-idx="3" aria-pressed="false" lang="en">day</button></span></div>
                    <div class="word-row"><button type="button" class="listen-btn" data-say="Wednesday">▶</button> <span class="q stress" data-type="stress" data-ans="1" data-show="WEDNES"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">Wednes</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">day</button></span></div>
                  </div>
                  <p class="ex-instr mt-8"><strong>Dica:</strong> em <em>Wednesday</em> o primeiro <em>d</em> é mudo (/ˈwɛnzdeɪ/). Em números como 13 e 30, a força muda de lugar: <em>thirTEEN</em> × <em>THIRty</em>.</p>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <div class="empty-filter-msg">Nenhuma atividade encontrada para a habilidade selecionada.</div>
          </div>
          </section>
        </main>

        <nav class="lesson-pager" aria-label="Navegação entre lições">
          <a href="#/assuntos" class="btn-action btn-secondary pager-btn">← Assuntos da Unidade 1</a>
          <a href="#/licao/1B" class="btn-action btn-primary pager-btn">Próxima lição (1B →)</a>
        </nav>

        <footer class="page-footer">Diffusion — Área do Aluno</footer>
      </div>
    </section>

    <!-- ==================== LIÇÃO 1B ==================== -->
    <section class="view view-licao page-capitulo" data-view="licao/1B" data-lesson="1B" hidden>
      <div class="page-wrapper">
        <main class="unit-panel">
          <!-- Bloco A — Cabeçalho do capítulo -->
          <div class="unit-panel-header">
            <div class="eyebrow">Unidade 1 • Assunto 1B</div>
            <h1 tabindex="-1">International Week at the Sunrise Club</h1>
            <p>Origens, Países &amp; Nacionalidades — Verbo be (?) e (–), o mundo e números de 21 a 100.</p>
            <div class="lesson-audio-bar" role="group" aria-label="Controles globais de áudio">
              <button type="button" class="audio-ctrl-btn audio-slow-btn" aria-pressed="false">🐢 Lento</button>
              <button type="button" class="audio-ctrl-btn audio-stop-btn">■ Parar</button>
              <button type="button" class="audio-ctrl-btn jump-activities-btn">Ir para atividades ↓</button>
            </div>
          </div>

          <!-- Bloco B — Introdução ao capítulo -->
          <section class="lesson-section-card" aria-labelledby="intro-1B">
            <h2 id="intro-1B" class="section-title">Introdução ao capítulo</h2>

            <div class="intro-text">
              <p>Esta semana o <strong>Sunrise Club</strong> está em festa: é a <strong>Semana Internacional</strong>! Membros e visitantes de vários países chegam à recepção, a feira de comidas do mundo abre no jardim e a noite termina com uma rifa. Neste cenário você vai aprender a perguntar e dizer de onde as pessoas são, usando o verbo <em>be</em> nas formas <strong>interrogativa</strong> (<em>Is Kenji Japanese? Where are you from?</em>) e <strong>negativa</strong> (<em>He isn't Chinese. I'm not from Chile.</em>), além das respostas curtas (<em>Yes, he is. / No, they aren't.</em>).</p>
              <p>Você também vai conhecer continentes, pontos cardeais, países e nacionalidades, e aprender os números de <strong>21 a 100</strong> para falar de idades, preços e bilhetes da rifa. Na pronúncia, o foco é o som <em>schwa</em> /ə/, os sons /tʃ/, /ʃ/ e /dʒ/ e o ritmo da frase (<em>sentence stress</em>).</p>
            </div>

            <div class="topics-grid">
              <div class="topic-box">
                <h3>O que você vai estudar</h3>
                <div class="topic-body">
                  <ul>
                    <li><strong>Gramática:</strong> verbo <em>be</em> nas formas negativa (–) e interrogativa (?), perguntas Yes/No, <em>Where...from?</em> e respostas curtas.</li>
                    <li><strong>Vocabulário:</strong> continentes, pontos cardeais, países, nacionalidades, idiomas e números 21–100.</li>
                    <li><strong>Pronúncia:</strong> schwa /ə/, sons /tʃ/, /ʃ/, /dʒ/ e <em>sentence stress</em>.</li>
                  </ul>
                </div>
              </div>

              <div class="topic-box">
                <h3>Ao final, você será capaz de</h3>
                <div class="topic-body">
                  <ul>
                    <li>Perguntar e dizer de onde você e outras pessoas são.</li>
                    <li>Fazer perguntas com <em>Is...?</em> e <em>Are...?</em> e responder com respostas curtas.</li>
                    <li>Corrigir informações com <em>isn't</em>, <em>aren't</em> e <em>I'm not</em>.</li>
                    <li>Dizer e entender números de 21 a 100.</li>
                  </ul>
                </div>
              </div>
            </div>
          </section>

          <!-- Bloco C — Material de apoio -->
          <section class="lesson-section-card" aria-labelledby="apoio-1B">
            <h2 id="apoio-1B" class="section-title">Material de apoio</h2>
            <details class="support-material" open>
              <summary>Material de apoio (personagens, tabelas-resumo, vocabulário e dicas)</summary>
              <div class="support-material-body">
                <div class="topic-box mb-14">
                  <h3>De onde vem o pessoal do clube?</h3>
                  <div class="topic-body">
                    <div class="table-scroll">
                      <table class="contractions">
                        <thead>
                          <tr>
                            <th>Pessoa</th>
                            <th>País</th>
                            <th>Nacionalidade</th>
                            <th>Cidade</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td>Tomás</td>
                            <td>Chile</td>
                            <td>Chilean</td>
                            <td>Santiago</td>
                          </tr>
                          <tr>
                            <td>Dora</td>
                            <td>Brazil</td>
                            <td>Brazilian</td>
                            <td>Curitiba</td>
                          </tr>
                          <tr>
                            <td>Kenji</td>
                            <td>Japan</td>
                            <td>Japanese</td>
                            <td>Osaka</td>
                          </tr>
                          <tr>
                            <td>Priya</td>
                            <td>Canada</td>
                            <td>Canadian</td>
                            <td>Halifax</td>
                          </tr>
                          <tr>
                            <td>Luna</td>
                            <td>Peru</td>
                            <td>Peruvian</td>
                            <td>Lima</td>
                          </tr>
                          <tr>
                            <td>Otto</td>
                            <td>Germany</td>
                            <td>German</td>
                            <td>Munich</td>
                          </tr>
                          <tr>
                            <td>Nina</td>
                            <td>Russia</td>
                            <td>Russian</td>
                            <td>Moscow</td>
                          </tr>
                          <tr>
                            <td>Rafa</td>
                            <td>Spain</td>
                            <td>Spanish</td>
                            <td>Seville</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    <div class="teacher-note"><strong>Cena de abertura:</strong><br> Tomás: Hi! Are you here for International Week?<br> You: Yes, I am. I'm ____.<br> Tomás: Where are you from?<br> You: I'm from ____. I'm ____.</div>
                  </div>
                </div>

                <div class="topic-box mb-14">
                  <h3>Resumo rápido: verbo be (–) e (?)</h3>
                  <div class="topic-body">
                    <div class="table-scroll">
                      <table class="contractions">
                        <thead>
                          <tr>
                            <th>Pronome</th>
                            <th>Forma plena</th>
                            <th>Contração 1</th>
                            <th>Contração 2</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td>I</td>
                            <td>I am not</td>
                            <td>I'm not</td>
                            <td>—</td>
                          </tr>
                          <tr>
                            <td>you</td>
                            <td>you are not</td>
                            <td>you aren't</td>
                            <td>you're not</td>
                          </tr>
                          <tr>
                            <td>he / she / it</td>
                            <td>he is not</td>
                            <td>he isn't</td>
                            <td>he's not</td>
                          </tr>
                          <tr>
                            <td>we</td>
                            <td>we are not</td>
                            <td>we aren't</td>
                            <td>we're not</td>
                          </tr>
                          <tr>
                            <td>they</td>
                            <td>they are not</td>
                            <td>they aren't</td>
                            <td>they're not</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    <div class="table-scroll">
                      <table class="contractions mt-8">
                        <thead>
                          <tr>
                            <th>Pergunta</th>
                            <th>Resposta curta (+)</th>
                            <th>Resposta curta (–)</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td>Are you Peruvian?</td>
                            <td>Yes, I am.</td>
                            <td>No, I'm not.</td>
                          </tr>
                          <tr>
                            <td>Is he Japanese?</td>
                            <td>Yes, he is.</td>
                            <td>No, he isn't.</td>
                          </tr>
                          <tr>
                            <td>Is it in Asia?</td>
                            <td>Yes, it is.</td>
                            <td>No, it isn't.</td>
                          </tr>
                          <tr>
                            <td>Are they Canadian?</td>
                            <td>Yes, they are.</td>
                            <td>No, they aren't.</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    <div class="teacher-note"><strong>Dicas:</strong> na conversa, as contrações são mais comuns que as formas plenas, e há duas maneiras de contrair (<em>you aren't</em> ou <em>you're not</em>). Responder só <em>Yes</em> ou <em>No</em> está certo, mas pode soar seco: prefira <em>Yes, I am.</em> Na pergunta <em>Where are you FROM?</em>, o <em>from</em> é forte; na resposta, a força vai para o lugar: <em>I'm from PERU.</em> Números de 21 a 99 têm hífen (<em>twenty-one</em>), e <em>13/30, 14/40, 15/50</em> mudam de acentuação.</div>
                  </div>
                </div>

                <details class="dict">
                  <summary>Ver lista de países e nacionalidades</summary>
                  <div class="table-scroll">
                    <table class="contractions">
                      <thead>
                        <tr>
                          <th>País</th>
                          <th>Nacionalidade</th>
                          <th>País</th>
                          <th>Nacionalidade</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>England</td>
                          <td>English</td>
                          <td>Canada</td>
                          <td>Canadian</td>
                        </tr>
                        <tr>
                          <td>Ireland</td>
                          <td>Irish</td>
                          <td>Iran</td>
                          <td>Iranian</td>
                        </tr>
                        <tr>
                          <td>Spain</td>
                          <td>Spanish</td>
                          <td>Italy</td>
                          <td>Italian</td>
                        </tr>
                        <tr>
                          <td>Turkey</td>
                          <td>Turkish</td>
                          <td>Peru</td>
                          <td>Peruvian</td>
                        </tr>
                        <tr>
                          <td>Chile</td>
                          <td>Chilean</td>
                          <td>Russia</td>
                          <td>Russian</td>
                        </tr>
                        <tr>
                          <td>Germany</td>
                          <td>German</td>
                          <td>China</td>
                          <td>Chinese</td>
                        </tr>
                        <tr>
                          <td>Mexico</td>
                          <td>Mexican</td>
                          <td>Japan</td>
                          <td>Japanese</td>
                        </tr>
                        <tr>
                          <td>South Korea</td>
                          <td>South Korean</td>
                          <td>Vietnam</td>
                          <td>Vietnamese</td>
                        </tr>
                        <tr>
                          <td>The United States</td>
                          <td>American</td>
                          <td>France</td>
                          <td>French</td>
                        </tr>
                        <tr>
                          <td>Brazil</td>
                          <td>Brazilian</td>
                          <td>Thailand</td>
                          <td>Thai</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <div class="teacher-note">A nacionalidade costuma ser igual ao idioma do país (<em>Spain → Spanish</em>). Países, nacionalidades e idiomas começam com <strong>letra maiúscula</strong>.</div>
                </details>
              </div>
            </details>
          </section>

          <!-- Bloco D — Atividades deste capítulo -->
          <section class="lesson-section-card lesson-activities-section" aria-labelledby="atividades-1B">
            <div class="lesson-activities-head">
              <h2 id="atividades-1B" class="section-title">Atividades deste capítulo</h2>
              <div class="skills-overview">
              <div class="skill-overview-item"><strong>Reading</strong> Quadro de membros, mapa do clube e continentes.</div>
              <div class="skill-overview-item"><strong>Writing</strong> Negativas, perguntas, números por extenso e mini-apresentação.</div>
              <div class="skill-overview-item"><strong>Speaking</strong> Entrevista, quiz do mundo e números 21–100 em voz alta.</div>
              <div class="skill-overview-item"><strong>Listening</strong> Conversas, 13 × 30 e pronúncia (schwa, /tʃ/ /ʃ/ /dʒ/).</div>
            </div>
            </div>
            <!-- Barra fixa: progresso + filtro por habilidade -->
          <div class="lesson-sticky-bar">
            <div class="lesson-progress" aria-live="polite">
              <div class="lesson-progress-top">
                <span class="lesson-progress-label">Progresso da lição</span>
                <span class="lesson-progress-text">— de — atividades concluídas</span>
              </div>
              <div class="lesson-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="Progresso da lição 1B">
                <div class="lesson-progress-fill"></div>
              </div>
            </div>
            <div class="filters-container">
              <div class="filter-row" role="toolbar" aria-label="Filtrar por habilidade">
                <span class="filter-title">Habilidade:</span>
                <button type="button" class="filter-btn active" aria-pressed="true" data-filter-skill="all">Todas</button>
                <button type="button" class="filter-btn" aria-pressed="false" data-filter-skill="reading">Reading</button>
                <button type="button" class="filter-btn" aria-pressed="false" data-filter-skill="writing">Writing</button>
                <button type="button" class="filter-btn" aria-pressed="false" data-filter-skill="speaking">Speaking</button>
                <button type="button" class="filter-btn" aria-pressed="false" data-filter-skill="listening">Listening</button>
              </div>
              <div class="filter-info" aria-live="polite"></div>
            </div>
          </div>

          <!-- Lista de atividades do 1B -->
          <div class="activity-list">

            <!-- READING -->
            <article class="activity-card" data-skill="reading" id="card-1B-1">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1B</span>
                    <span class="tag tag-skill">Reading</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1B.1 — Quadro da Semana Internacional</h3>
                  <p class="activity-desc">Leia os perfis de Kenji, Priya e Luna e responda sobre países, nacionalidades, cidades e idades.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1B-1">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1B-1" data-activity="1B-1" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Parte A — Quadro de boas-vindas</div>
                  <p class="ex-instr">Durante a Semana Internacional, o Sunrise Club colocou na recepção um quadro com três pessoas. Leia os perfis.</p>
                  <div class="paper" lang="en">
                    <div class="paper-title">INTERNATIONAL WEEK — Meet our members</div>
                    <p><strong>Kenji</strong> is thirty-four and he's a swimming instructor. He's Japanese. He's from Osaka, a big city in the west of Japan.</p>
                    <p><strong>Priya</strong> is twenty-nine and she's the chess organizer. She's Canadian. She's from Halifax, a city in the east of Canada.</p>
                    <p><strong>Luna</strong> is twenty-two and she's a new member. She's Peruvian. She's from Lima, a city in the west of Peru.</p>
                  </div>
                  <button type="button" class="listen-btn" data-say="Kenji is thirty-four and he's a swimming instructor. He's Japanese. He's from Osaka, a big city in the west of Japan. Priya is twenty-nine and she's the chess organizer. She's Canadian. She's from Halifax, a city in the east of Canada. Luna is twenty-two and she's a new member. She's Peruvian. She's from Lima, a city in the west of Peru.">▶ Ouvir</button>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                </div>
                <div class="ex">
                  <div class="ex-title">Parte B — True or False?</div>
                  <p class="ex-instr">Marque T (verdadeiro) ou F (falso) de acordo com o quadro.</p>
                  <ol class="ex-list">
                    <li lang="en">Kenji is Japanese. <span class="q rg" lang="en" data-type="radio" data-ans="T" data-show="True"><label class="opt"><input type="radio" name="1B-rg1" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1B-rg1" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">Priya is from the west of Canada. <span class="q rg" lang="en" data-type="radio" data-ans="F" data-show="False"><label class="opt"><input type="radio" name="1B-rg2" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1B-rg2" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">Luna is a teacher. <span class="q rg" lang="en" data-type="radio" data-ans="F" data-show="False"><label class="opt"><input type="radio" name="1B-rg3" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1B-rg3" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">Kenji is forty-three. <span class="q rg" lang="en" data-type="radio" data-ans="F" data-show="False"><label class="opt"><input type="radio" name="1B-rg4" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1B-rg4" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">Priya is twenty-nine. <span class="q rg" lang="en" data-type="radio" data-ans="T" data-show="True"><label class="opt"><input type="radio" name="1B-rg5" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1B-rg5" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">Luna is from Brazil. <span class="q rg" lang="en" data-type="radio" data-ans="F" data-show="False"><label class="opt"><input type="radio" name="1B-rg6" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1B-rg6" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">Osaka is a city in Japan. <span class="q rg" lang="en" data-type="radio" data-ans="T" data-show="True"><label class="opt"><input type="radio" name="1B-rg7" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1B-rg7" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">Luna is twenty-two. <span class="q rg" lang="en" data-type="radio" data-ans="T" data-show="True"><label class="opt"><input type="radio" name="1B-rg8" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1B-rg8" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                  </ol>
                </div>
                <div class="ex">
                  <div class="ex-title">Parte C — País ou nacionalidade?</div>
                  <p class="ex-instr">Escolha a palavra certa para completar cada frase.</p>
                  <ol class="ex-list">
                    <li lang="en">Kenji is from <select class="q" data-type="select" data-ans="Japan" data-opts="countries-1b" aria-label="resposta"></select>.</li>
                    <li lang="en">Priya is <select class="q" data-type="select" data-ans="Canadian" data-opts="countries-1b" aria-label="resposta"></select>.</li>
                    <li lang="en">Luna is <select class="q" data-type="select" data-ans="Peruvian" data-opts="countries-1b" aria-label="resposta"></select>.</li>
                    <li lang="en">Priya is from <select class="q" data-type="select" data-ans="Canada" data-opts="countries-1b" aria-label="resposta"></select>.</li>
                    <li lang="en">Luna is from <select class="q" data-type="select" data-ans="Peru" data-opts="countries-1b" aria-label="resposta"></select>.</li>
                    <li lang="en">Kenji is <select class="q" data-type="select" data-ans="Japanese" data-opts="countries-1b" aria-label="resposta"></select>.</li>
                  </ol>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <article class="activity-card" data-skill="reading" id="card-1B-2">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1B</span>
                    <span class="tag tag-skill">Reading</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1B.2 — Mapa do Clube e Continentes</h3>
                  <p class="activity-desc">Complete a rosa dos ventos, use o mapa do clube e descubra em que continente fica cada lugar.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1B-2">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1B-2" data-activity="1B-2" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Parte A — A rosa dos ventos</div>
                  <p class="ex-instr">Escreva os quatro pontos cardeais em inglês: <em>north, east, south, west</em>.</p>
                  <table class="compass" lang="en">
                    <tbody>
                      <tr>
                        <td></td>
                        <td><span class="cp-letter">N</span><input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="north" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                        <td></td>
                      </tr>
                      <tr>
                        <td><span class="cp-letter">W</span><input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="west" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                        <td class="cp-center">✦</td>
                        <td><span class="cp-letter">E</span><input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="east" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                      </tr>
                      <tr>
                        <td></td>
                        <td><span class="cp-letter">S</span><input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="south" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                        <td></td>
                      </tr>
                    </tbody>
                  </table>
                  <button type="button" class="listen-btn" data-say="north, east, south, west">▶ Ouvir os pontos cardeais</button>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                </div>
                <div class="ex">
                  <div class="ex-title">Parte B — Mapa do clube</div>
                  <p class="ex-instr">Olhe o mapa do Sunrise Club e complete as frases. A <strong>Reception</strong> fica no centro.</p>
                  <figure class="visual" data-src="img/1B/sunrise-club-map.webp" data-alt="Mapa do Sunrise Club com Garden ao norte, Chess room a leste, Pool ao sul, Pottery room a oeste e Reception no centro" data-icon="🗺️">
                    <figcaption>Planta ilustrada do Sunrise Club com a recepção ao centro.</figcaption>
                  </figure>
                  <table class="club-map" lang="en">
                    <tbody>
                      <tr>
                        <td></td>
                        <td>Garden</td>
                        <td></td>
                      </tr>
                      <tr>
                        <td>Pottery room</td>
                        <td>Reception</td>
                        <td>Chess room</td>
                      </tr>
                      <tr>
                        <td></td>
                        <td>Pool</td>
                        <td></td>
                      </tr>
                    </tbody>
                  </table>
                  <ol class="ex-list">
                    <li lang="en">The garden is in the <select class="q" data-type="select" data-ans="north" data-opts="cardinals" aria-label="resposta"></select> of the club.</li>
                    <li lang="en">The pool is in the <select class="q" data-type="select" data-ans="south" data-opts="cardinals" aria-label="resposta"></select> of the club.</li>
                    <li lang="en">The chess room is in the <select class="q" data-type="select" data-ans="east" data-opts="cardinals" aria-label="resposta"></select> of the club.</li>
                    <li lang="en">The pottery room is in the <select class="q" data-type="select" data-ans="west" data-opts="cardinals" aria-label="resposta"></select> of the club.</li>
                  </ol>
                </div>
                <div class="ex">
                  <div class="ex-title">Parte C — Em que continente?</div>
                  <p class="ex-instr">Complete os diálogos com um continente.</p>
                  <ol class="ex-list">
                    <li lang="en"><em>Where's Chile?</em> It's in <select class="q" data-type="select" data-ans="South America" data-opts="continents" aria-label="resposta"></select>.</li>
                    <li lang="en"><em>Where's Germany?</em> It's in <select class="q" data-type="select" data-ans="Europe" data-opts="continents" aria-label="resposta"></select>.</li>
                    <li lang="en"><em>Where's Canada?</em> It's in <select class="q" data-type="select" data-ans="North America" data-opts="continents" aria-label="resposta"></select>.</li>
                    <li lang="en"><em>Where's Japan?</em> It's in <select class="q" data-type="select" data-ans="Asia" data-opts="continents" aria-label="resposta"></select>.</li>
                    <li lang="en"><em>Where's the Sahara Desert?</em> It's in <select class="q" data-type="select" data-ans="Africa" data-opts="continents" aria-label="resposta"></select>.</li>
                    <li lang="en"><em>Where's Sydney?</em> It's in <select class="q" data-type="select" data-ans="Australia" data-opts="continents" aria-label="resposta"></select>.</li>
                  </ol>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <!-- WRITING -->
            <article class="activity-card" data-skill="writing" id="card-1B-3">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1B</span>
                    <span class="tag tag-skill">Writing</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1B.3 — Is, isn't, are, aren't: perguntas e negativas</h3>
                  <p class="activity-desc">Corrija a fofoca do clube, ordene perguntas e escolha respostas curtas com o verbo be.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1B-3">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1B-3" data-activity="1B-3" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Parte A — Corrija a fofoca do clube</div>
                  <p class="ex-instr">Na recepção, alguém errou. Complete a correção com a forma negativa (<em>he isn't</em> ou <em>he's not</em>) e depois a afirmativa.</p>
                  <ol class="ex-list">
                    <li lang="en"><em>A:</em> Tomás is Mexican.<br><em>B:</em> No, <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="he isn't|he's not|he is not" data-hint="Tomás → he + negativa (he isn't / he's not)" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> Mexican. <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="he's|he is" data-hint="Tomás → he + is (he's)" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> Chilean.</li>
                    <li lang="en"><em>A:</em> Dora and Nina are Spanish.<br><em>B:</em> No, <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="they aren't|they're not|they are not" data-hint="Dora and Nina → they + negativa (they aren't / they're not)" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> Spanish. <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="they're|they are" data-hint="Dora and Nina → they + are (they're)" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> Brazilian and Russian.</li>
                    <li lang="en"><em>A:</em> Luna, you're from Chile.<br><em>B:</em> No, <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="i'm not|i am not" data-hint="Luna responde em 1ª pessoa → I'm not" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> from Chile. <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="i'm|i am" data-hint="1ª pessoa afirmativa → I'm" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> from Peru.</li>
                    <li lang="en"><em>A:</em> Halifax is in the US.<br><em>B:</em> No, <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="it isn't|it's not|it is not" data-hint="Halifax (cidade) → it + negativa (it isn't / it's not)" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> in the US. <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="it's|it is" data-hint="Halifax → it + is (it's)" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> in Canada.</li>
                    <li lang="en"><em>A:</em> We're in the pool room.<br><em>B:</em> No, <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="we aren't|we're not|we are not" data-hint="nós na negativa → we aren't / we're not" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> in the pool room. <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="we're|we are" data-hint="nós na afirmativa → we're" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> in the garden.</li>
                  </ol>
                </div>
                <div class="ex">
                  <div class="ex-title">Parte B — Ordene as perguntas</div>
                  <p class="ex-instr">Coloque as palavras em ordem e escreva a pergunta completa, com letra maiúscula e <strong>?</strong> no final.</p>
                  <ol class="ex-list">
                    <li lang="en">from / Kenji / Is / Japan<br><input type="text" maxlength="500" class="q w-330" data-type="text" data-ans="Is Kenji from Japan?" data-cs="1" data-punct="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">Where / from / Luna / is<br><input type="text" maxlength="500" class="q w-330" data-type="text" data-ans="Where's Luna from?|Where is Luna from?" data-cs="1" data-punct="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">Tomás / Are / Dora / friends / and<br><input type="text" maxlength="500" class="q w-330" data-type="text" data-ans="Are Dora and Tomás friends?|Are Tomás and Dora friends?" data-cs="1" data-punct="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">friends / Where / your / from / are<br><input type="text" maxlength="500" class="q w-330" data-type="text" data-ans="Where are your friends from?" data-cs="1" data-punct="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">in / Is / Canada / Halifax<br><input type="text" maxlength="500" class="q w-330" data-type="text" data-ans="Is Halifax in Canada?" data-cs="1" data-punct="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                  </ol>
                </div>
                <div class="ex">
                  <div class="ex-title">Parte C — Respostas curtas</div>
                  <p class="ex-instr">Use os fatos do clube para escolher a resposta curta correta.</p>
                  <div class="paper" lang="en">
                    <div class="paper-title" lang="pt-BR">Fatos do clube</div>
                    <p>Kenji is Japanese. He's from Osaka.</p>
                    <p>Priya is Canadian. She's from Halifax.</p>
                    <p>Luna is Peruvian. She's from Lima.</p>
                    <p>Kenji, Priya and Luna are members of the Sunrise Club.</p>
                  </div>
                  <ol class="ex-list">
                    <li lang="en">Is Kenji Japanese? <select class="q" data-type="select" data-ans="Yes, he is." data-opts="short-answers" aria-label="resposta"></select></li>
                    <li lang="en">Is Luna Brazilian? <select class="q" data-type="select" data-ans="No, she isn't." data-opts="short-answers" aria-label="resposta"></select></li>
                    <li lang="en">Are Kenji and Priya Canadian? <select class="q" data-type="select" data-ans="No, they aren't." data-opts="short-answers" aria-label="resposta"></select></li>
                    <li lang="en">Is Halifax in Canada? <select class="q" data-type="select" data-ans="Yes, it is." data-opts="short-answers" aria-label="resposta"></select></li>
                    <li lang="en">Are Kenji, Priya and Luna members of the club? <select class="q" data-type="select" data-ans="Yes, they are." data-opts="short-answers" aria-label="resposta"></select></li>
                  </ol>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <article class="activity-card" data-skill="writing" id="card-1B-4">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1B</span>
                    <span class="tag tag-skill">Writing</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1B.4 — Feira de Comidas, Números e Maiúsculas</h3>
                  <p class="activity-desc">Complete com países e nacionalidades, escreva os números de 21 a 100 e corrija as letras maiúsculas.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1B-4">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1B-4" data-activity="1B-4" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Parte A — Feira de comidas do mundo</div>
                  <p class="ex-instr">Complete as frases com um <strong>país</strong> ou uma <strong>nacionalidade</strong>.</p>
                  <ol class="ex-list">
                    <li lang="en">Tacos are Mexican. They're from <input type="text" maxlength="500" class="q w-130" data-type="text" data-ans="Mexico" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">.</li>
                    <li lang="en">Croissants are from France. They're <input type="text" maxlength="500" class="q w-130" data-type="text" data-ans="French" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">.</li>
                    <li lang="en">Pad thai is Thai. It's from <input type="text" maxlength="500" class="q w-130" data-type="text" data-ans="Thailand" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">.</li>
                    <li lang="en">Kimchi is from South Korea. It's <input type="text" maxlength="500" class="q w-130" data-type="text" data-ans="South Korean" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">.</li>
                    <li lang="en">Pizza is Italian. It's from <input type="text" maxlength="500" class="q w-130" data-type="text" data-ans="Italy" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">.</li>
                    <li lang="en">Pho is Vietnamese. It's from <input type="text" maxlength="500" class="q w-130" data-type="text" data-ans="Vietnam" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">.</li>
                    <li lang="en">Baklava is from Turkey. It's <input type="text" maxlength="500" class="q w-130" data-type="text" data-ans="Turkish" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">.</li>
                    <li lang="en">Feijoada is Brazilian. It's from <input type="text" maxlength="500" class="q w-130" data-type="text" data-ans="Brazil" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">.</li>
                  </ol>
                </div>
                <div class="ex">
                  <div class="ex-title">Parte B — Números por extenso (21–100)</div>
                  <p class="ex-instr">Escreva os números em inglês. Use hífen entre dezenas e unidades (<em>twenty-one</em>).</p>
                  <ol class="ex-list">
                    <li lang="en">24 &rarr; <input type="text" maxlength="500" class="q w-160" data-type="text" data-ans="twenty-four|twenty four" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">36 &rarr; <input type="text" maxlength="500" class="q w-160" data-type="text" data-ans="thirty-six|thirty six" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">45 &rarr; <input type="text" maxlength="500" class="q w-160" data-type="text" data-ans="forty-five|forty five" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">53 &rarr; <input type="text" maxlength="500" class="q w-160" data-type="text" data-ans="fifty-three|fifty three" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">69 &rarr; <input type="text" maxlength="500" class="q w-160" data-type="text" data-ans="sixty-nine|sixty nine" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">78 &rarr; <input type="text" maxlength="500" class="q w-160" data-type="text" data-ans="seventy-eight|seventy eight" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">91 &rarr; <input type="text" maxlength="500" class="q w-160" data-type="text" data-ans="ninety-one|ninety one" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">100 &rarr; <input type="text" maxlength="500" class="q w-160" data-type="text" data-ans="a hundred|one hundred" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                  </ol>
                </div>
                <div class="ex">
                  <div class="ex-title">Parte C — Letras maiúsculas</div>
                  <p class="ex-instr">Países, nacionalidades, idiomas e nomes de pessoas começam com <strong>letra maiúscula</strong>. Reescreva corrigindo.</p>
                  <ol class="ex-list">
                    <li lang="en">tomás is chilean. his language is spanish.<br><input type="text" maxlength="500" class="q w-430" data-type="text" data-ans="Tomás is Chilean. His language is Spanish." data-cs="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">kenji is from japan. he is japanese.<br><input type="text" maxlength="500" class="q w-430" data-type="text" data-ans="Kenji is from Japan. He is Japanese." data-cs="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">priya and luna are friends. priya is canadian and luna is peruvian.<br><input type="text" maxlength="500" class="q w-430" data-type="text" data-ans="Priya and Luna are friends. Priya is Canadian and Luna is Peruvian." data-cs="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                  </ol>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <article class="activity-card" data-skill="writing" id="card-1B-5">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1B</span>
                    <span class="tag tag-skill">Writing</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1B.5 — Mini-apresentação: Convidado Internacional</h3>
                  <p class="activity-desc">Escreva de 4 a 5 frases em inglês apresentando um convidado da Semana Internacional (correção do professor).</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1B-5">Abrir atividade</button>
                  <span class="single-attempt-note">Envio único • Correção do professor</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1B-5" data-activity="1B-5" data-mode="open">
                <div class="ex">
                  <div class="ex-title">Produção escrita — Apresente um convidado da Semana Internacional</div>
                  <p class="ex-instr">Imagine uma pessoa (real ou inventada) que visita o Sunrise Club. Escreva de <strong>4 a 5 frases em inglês</strong>. Inclua: o nome, o país, a nacionalidade, a cidade e a idade (21–100), além de <strong>uma pergunta</strong> com <em>Is...?</em> ou <em>Are...?</em> e a resposta curta.</p>
                  <div class="paper" lang="en">
                    <div class="paper-title" lang="pt-BR">Modelo de apoio</div>
                    <p>This is Sofia. She's from Argentina, so she's Argentinian. She's from Mendoza, a city in the west of Argentina. She's forty-one. Is she a swimmer? No, she isn't. She's a chess player.</p>
                  </div>
                  <textarea maxlength="10000" class="q open-text" data-type="textarea" rows="6" placeholder="Escreva suas 4 a 5 frases em inglês aqui..." aria-label="Apresentação de um convidado em inglês"></textarea>
                  <div class="teacher-note"><strong>Antes de enviar, confira:</strong> usou <em>is / isn't / are / aren't</em> corretamente? Colocou letra maiúscula em países, nacionalidades e nomes? Escreveu a idade com um número de 21 a 100? Fez uma pergunta com <em>?</em>?</div>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar para correção</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, seu professor fará a correção e os comentários.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <!-- SPEAKING -->
            <article class="activity-card" data-skill="speaking" id="card-1B-6">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1B</span>
                    <span class="tag tag-skill">Speaking</span>
                    <span class="tag tag-mode">Em aula</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1B.6 — Entrevistas e Quiz do Mundo</h3>
                  <p class="activity-desc">Role-play de entrevista, quiz de 10 perguntas com respostas curtas e cartões de convidados com o professor.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1B-6">Abrir atividade</button>
                  <span class="single-attempt-note">Prática mediada</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1B-6" data-activity="1B-6" data-mode="practice">
                <div class="ex">
                  <div class="ex-title">1. Entrevista na recepção</div>
                  <p class="ex-instr">Leia e depois pratique com o professor. Troquem os papéis. Lembre: na pergunta, <em>from</em> é forte (<em>Where are you FROM?</em>); na resposta, a força vai para o lugar (<em>I'm from CHINA</em>).</p>
                  <div class="paper" lang="en">
                    <div class="paper-title" lang="pt-BR">Entrevista na recepção</div>
                    <p><strong>Reporter:</strong> Excuse me! Where are you from?</p>
                    <p><strong>Guest:</strong> I'm from Chengdu, in China. I'm Chinese.</p>
                    <p><strong>Reporter:</strong> Are you on vacation?</p>
                    <p><strong>Guest:</strong> No, I'm not. I'm a new member of the club.</p>
                    <p><strong>Reporter:</strong> Is Chengdu in the east of China?</p>
                    <p><strong>Guest:</strong> No, it isn't. It's in the west.</p>
                    <p><strong>Reporter:</strong> Thank you!</p>
                  </div>
                  <button type="button" class="listen-btn" data-say="Reporter: Excuse me! Where are you from? Guest: I'm from Chengdu, in China. I'm Chinese. Reporter: Are you on vacation? Guest: No, I'm not. I'm a new member of the club. Reporter: Is Chengdu in the east of China? Guest: No, it isn't. It's in the west. Reporter: Thank you!">▶ Ouvir um exemplo</button>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                </div>
                <div class="ex">
                  <div class="ex-title">2. Quiz de 10 perguntas</div>
                  <p class="ex-instr">O professor (ou você) faz as perguntas. Responda com <strong>resposta curta completa</strong>: <em>Yes, it is.</em> / <em>No, they aren't.</em></p>
                  <div class="table-scroll">
                    <table class="contractions">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Pergunta</th>
                          <th>Resposta</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>1</td>
                          <td>Is Tokyo in Japan? <button type="button" class="listen-btn" data-say="Is Tokyo in Japan?">▶ Ouvir</button></td>
                          <td><details class="mini"><summary>ver resposta</summary>Yes, it is.</details></td>
                        </tr>
                        <tr>
                          <td>2</td>
                          <td>Are tacos Italian? <button type="button" class="listen-btn" data-say="Are tacos Italian?">▶ Ouvir</button></td>
                          <td><details class="mini"><summary>ver resposta</summary>No, they aren't.</details></td>
                        </tr>
                        <tr>
                          <td>3</td>
                          <td>Is Lima in Chile? <button type="button" class="listen-btn" data-say="Is Lima in Chile?">▶ Ouvir</button></td>
                          <td><details class="mini"><summary>ver resposta</summary>No, it isn't.</details></td>
                        </tr>
                        <tr>
                          <td>4</td>
                          <td>Is the Amazon River in Asia? <button type="button" class="listen-btn" data-say="Is the Amazon River in Asia?">▶ Ouvir</button></td>
                          <td><details class="mini"><summary>ver resposta</summary>No, it isn't.</details></td>
                        </tr>
                        <tr>
                          <td>5</td>
                          <td>Are croissants French? <button type="button" class="listen-btn" data-say="Are croissants French?">▶ Ouvir</button></td>
                          <td><details class="mini"><summary>ver resposta</summary>Yes, they are.</details></td>
                        </tr>
                        <tr>
                          <td>6</td>
                          <td>Is Seville in Spain? <button type="button" class="listen-btn" data-say="Is Seville in Spain?">▶ Ouvir</button></td>
                          <td><details class="mini"><summary>ver resposta</summary>Yes, it is.</details></td>
                        </tr>
                        <tr>
                          <td>7</td>
                          <td>Is Canada in South America? <button type="button" class="listen-btn" data-say="Is Canada in South America?">▶ Ouvir</button></td>
                          <td><details class="mini"><summary>ver resposta</summary>No, it isn't.</details></td>
                        </tr>
                        <tr>
                          <td>8</td>
                          <td>Are pandas from China? <button type="button" class="listen-btn" data-say="Are pandas from China?">▶ Ouvir</button></td>
                          <td><details class="mini"><summary>ver resposta</summary>Yes, they are.</details></td>
                        </tr>
                        <tr>
                          <td>9</td>
                          <td>Is kimchi Japanese? <button type="button" class="listen-btn" data-say="Is kimchi Japanese?">▶ Ouvir</button></td>
                          <td><details class="mini"><summary>ver resposta</summary>No, it isn't.</details></td>
                        </tr>
                        <tr>
                          <td>10</td>
                          <td>Is Machu Picchu in Peru? <button type="button" class="listen-btn" data-say="Is Machu Picchu in Peru?">▶ Ouvir</button></td>
                          <td><details class="mini"><summary>ver resposta</summary>Yes, it is.</details></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
                <div class="ex">
                  <div class="ex-title">3. Cartões dos convidados</div>
                  <p class="ex-instr">Você tem o <strong>Cartão A</strong>. Seu professor tem o Cartão B. Pergunte: <em>Where's Hana from? Where in South Korea?</em> e anote as respostas no Cartão B. Depois ele pergunta sobre Mei e Sara.</p>
                  <p class="ex-instr"><strong>Seu Cartão A</strong></p>
                  <div class="table-scroll">
                    <table class="contractions">
                      <thead>
                        <tr>
                          <th>Convidado</th>
                          <th>País</th>
                          <th>Cidade</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>Mei</td>
                          <td>China</td>
                          <td>Chengdu</td>
                        </tr>
                        <tr>
                          <td>Sara</td>
                          <td>Iran</td>
                          <td>Tehran</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <p class="ex-instr mt-8"><strong>Para preencher (Cartão B)</strong></p>
                  <div class="table-scroll">
                    <table class="contractions">
                      <thead>
                        <tr>
                          <th>Convidado</th>
                          <th>País</th>
                          <th>Cidade</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>Hana</td>
                          <td><input type="text" maxlength="500" class="q w-130" data-type="text" autocomplete="off" aria-label="País da Hana"></td>
                          <td><input type="text" maxlength="500" class="q w-130" data-type="text" autocomplete="off" aria-label="Cidade da Hana"></td>
                        </tr>
                        <tr>
                          <td>Pedro</td>
                          <td><input type="text" maxlength="500" class="q w-130" data-type="text" autocomplete="off" aria-label="País do Pedro"></td>
                          <td><input type="text" maxlength="500" class="q w-130" data-type="text" autocomplete="off" aria-label="Cidade do Pedro"></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
                <div class="ex">
                  <div class="ex-title">4. Autoavaliação</div>
                  <p class="ex-instr">Marque o que você conseguiu fazer.</p>
                  <div class="chk-list">
                    <label class="chk"><input type="checkbox"> Perguntei <em>Where are you from?</em> com <em>from</em> forte.</label>
                    <label class="chk"><input type="checkbox"> Respondi com <em>I'm from...</em> e com <em>I'm + nacionalidade</em>.</label>
                    <label class="chk"><input type="checkbox"> Usei respostas curtas completas, sem dizer só <em>Yes</em> ou <em>No</em>.</label>
                    <label class="chk"><input type="checkbox"> Usei <em>isn't</em> e <em>aren't</em> em pelo menos duas respostas.</label>
                  </div>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Marcar como praticado</button>
                  <span class="single-attempt-note">Autoavaliação: o professor confirma na próxima aula.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <article class="activity-card" data-skill="speaking" id="card-1B-7">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1B</span>
                    <span class="tag tag-skill">Speaking</span>
                    <span class="tag tag-mode">Em aula</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1B.7 — Números de 21 a 100 em Voz Alta</h3>
                  <p class="activity-desc">Treine os números de 21 a 100, os pares 13/30 e a rifa do clube em voz alta.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1B-7">Abrir atividade</button>
                  <span class="single-attempt-note">Prática mediada</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1B-7" data-activity="1B-7" data-mode="practice">
                <div class="ex">
                  <div class="ex-title">1. Números de 21 a 100</div>
                  <p class="ex-instr">Clique em ▶, repita e leia o número em voz alta. Atenção: dezenas e unidades se ligam com hífen (<em>thirty-two</em>).</p>
                  <div class="num-grid">
                    <div class="num-card">
                      <div class="num-big">21</div>
                      <button type="button" class="listen-btn" data-say="twenty-one">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">32</div>
                      <button type="button" class="listen-btn" data-say="thirty-two">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">43</div>
                      <button type="button" class="listen-btn" data-say="forty-three">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">54</div>
                      <button type="button" class="listen-btn" data-say="fifty-four">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">65</div>
                      <button type="button" class="listen-btn" data-say="sixty-five">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">76</div>
                      <button type="button" class="listen-btn" data-say="seventy-six">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">87</div>
                      <button type="button" class="listen-btn" data-say="eighty-seven">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">98</div>
                      <button type="button" class="listen-btn" data-say="ninety-eight">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">30</div>
                      <button type="button" class="listen-btn" data-say="thirty">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">40</div>
                      <button type="button" class="listen-btn" data-say="forty">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">50</div>
                      <button type="button" class="listen-btn" data-say="fifty">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">100</div>
                      <button type="button" class="listen-btn" data-say="a hundred">▶</button>
                    </div>
                  </div>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                </div>
                <div class="ex">
                  <div class="ex-title">2. Pares que confundem</div>
                  <p class="ex-instr">Repita e perceba a força: <em>thir<strong>TEEN</strong></em> (13) × <em><strong>THIR</strong>ty</em> (30).</p>
                  <div class="num-grid">
                    <div class="num-card">
                      <div class="num-big">13</div>
                      <button type="button" class="listen-btn" data-say="thirteen">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">30</div>
                      <button type="button" class="listen-btn" data-say="thirty">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">14</div>
                      <button type="button" class="listen-btn" data-say="fourteen">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">40</div>
                      <button type="button" class="listen-btn" data-say="forty">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">15</div>
                      <button type="button" class="listen-btn" data-say="fifteen">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">50</div>
                      <button type="button" class="listen-btn" data-say="fifty">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">16</div>
                      <button type="button" class="listen-btn" data-say="sixteen">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">60</div>
                      <button type="button" class="listen-btn" data-say="sixty">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">17</div>
                      <button type="button" class="listen-btn" data-say="seventeen">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">70</div>
                      <button type="button" class="listen-btn" data-say="seventy">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">18</div>
                      <button type="button" class="listen-btn" data-say="eighteen">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">80</div>
                      <button type="button" class="listen-btn" data-say="eighty">▶</button>
                    </div>
                  </div>
                </div>
                <div class="ex">
                  <div class="ex-title">3. Rifa do clube</div>
                  <p class="ex-instr">Leia em voz alta os números dos bilhetes da rifa do Sunrise Club.</p>
                  <div class="table-scroll">
                    <table class="contractions">
                      <thead>
                        <tr>
                          <th>Bilhete da rifa</th>
                          <th>Número</th>
                          <th>Ouvir</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>Raffle ticket</td>
                          <td>36</td>
                          <td><button type="button" class="listen-btn" data-say="thirty-six">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td>Raffle ticket</td>
                          <td>47</td>
                          <td><button type="button" class="listen-btn" data-say="forty-seven">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td>Raffle ticket</td>
                          <td>58</td>
                          <td><button type="button" class="listen-btn" data-say="fifty-eight">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td>Raffle ticket</td>
                          <td>69</td>
                          <td><button type="button" class="listen-btn" data-say="sixty-nine">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td>Raffle ticket</td>
                          <td>71</td>
                          <td><button type="button" class="listen-btn" data-say="seventy-one">▶ Ouvir</button></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
                <div class="ex">
                  <div class="ex-title">4. Ditado em pares</div>
                  <p class="ex-instr">Escolha 10 números entre 21 e 100, diga-os ao professor e peça que ele escreva. Depois troquem de papel e confiram juntos.</p>
                </div>
                <div class="ex">
                  <div class="ex-title">5. Autoavaliação</div>
                  <p class="ex-instr">Marque o que você conseguiu fazer.</p>
                  <div class="chk-list">
                    <label class="chk"><input type="checkbox"> Li os números de 21 a 100 sem olhar a tradução.</label>
                    <label class="chk"><input type="checkbox"> Diferenciei 13 de 30, 14 de 40 e 15 de 50.</label>
                    <label class="chk"><input type="checkbox"> Usei o hífen na escrita dos números (<em>sixty-nine</em>).</label>
                    <label class="chk"><input type="checkbox"> Li os cinco números da rifa sem errar.</label>
                  </div>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Marcar como praticado</button>
                  <span class="single-attempt-note">Autoavaliação: o professor confirma na próxima aula.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <!-- LISTENING -->
            <article class="activity-card" data-skill="listening" id="card-1B-8">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1B</span>
                    <span class="tag tag-skill">Listening</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1B.8 — Conversas na Semana Internacional</h3>
                  <p class="activity-desc">Ouça 4 diálogos curtos e complete cada lacuna com um país, uma nacionalidade ou uma palavra.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1B-8">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1B-8" data-activity="1B-8" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Conversas na Semana Internacional</div>
                  <p class="ex-instr">Ouça cada diálogo (quantas vezes quiser) e escreva a palavra que falta. A transcrição aparece depois do envio.</p>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                  <div class="msg">
                    <div class="msg-title">Diálogo 1 &nbsp; <button type="button" class="listen-btn" data-say="Excuse me, are you Thai? No, I'm not. I'm Vietnamese. I'm from Hanoi.">▶ Ouvir diálogo</button></div>
                    <ol class="ex-list">
                      <li lang="en"><em>A:</em> Excuse me, are you <input type="text" maxlength="500" class="q w-90" data-type="text" data-ans="Thai" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">?</li>
                      <li lang="en"><em>B:</em> No, I'm not. I'm <input type="text" maxlength="500" class="q w-130" data-type="text" data-ans="Vietnamese" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">. I'm from Hanoi.</li>
                    </ol>
                  </div>
                  <div class="msg">
                    <div class="msg-title">Diálogo 2 &nbsp; <button type="button" class="listen-btn" data-say="Hello! Where are you from? We're from Sydney, in Australia. Are you members of the club? No, we aren't. We're tourists.">▶ Ouvir diálogo</button></div>
                    <ol class="ex-list">
                      <li lang="en"><em>A:</em> Hello! Where are you from?</li>
                      <li lang="en"><em>B:</em> We're from Sydney, in <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="Australia" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">.</li>
                      <li lang="en"><em>A:</em> Are you members of the club?</li>
                      <li lang="en"><em>B:</em> No, we aren't. We're <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="tourists" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">.</li>
                    </ol>
                  </div>
                  <div class="msg">
                    <div class="msg-title">Diálogo 3 &nbsp; <button type="button" class="listen-btn" data-say="Where's Mei from? Is she Japanese? No, she isn't. She's Chinese. She's from Chengdu.">▶ Ouvir diálogo</button></div>
                    <ol class="ex-list">
                      <li lang="en"><em>A:</em> Where's Mei from? Is she Japanese?</li>
                      <li lang="en"><em>B:</em> No, she isn't. She's <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="Chinese" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">. She's from Chengdu.</li>
                    </ol>
                  </div>
                  <div class="msg">
                    <div class="msg-title">Diálogo 4 &nbsp; <button type="button" class="listen-btn" data-say="Mmm, delicious! Is it Mexican? No, it isn't. It's Peruvian. It's ceviche.">▶ Ouvir diálogo</button></div>
                    <ol class="ex-list">
                      <li lang="en"><em>A:</em> Mmm, delicious! Is it Mexican?</li>
                      <li lang="en"><em>B:</em> No, it isn't. It's <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="Peruvian" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta">. It's ceviche.</li>
                    </ol>
                  </div>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
                <div class="after-submit" hidden>
                  <div class="ex">
                    <div class="ex-title">Transcrições</div>
                    <div class="paper" lang="en">
                      <p><strong>A:</strong> Excuse me, are you Thai? <strong>B:</strong> No, I'm not. I'm Vietnamese. I'm from Hanoi.</p>
                      <p><strong>A:</strong> Hello! Where are you from? <strong>B:</strong> We're from Sydney, in Australia. <strong>A:</strong> Are you members of the club? <strong>B:</strong> No, we aren't. We're tourists.</p>
                      <p><strong>A:</strong> Where's Mei from? Is she Japanese? <strong>B:</strong> No, she isn't. She's Chinese. She's from Chengdu.</p>
                      <p><strong>A:</strong> Mmm, delicious! Is it Mexican? <strong>B:</strong> No, it isn't. It's Peruvian. It's ceviche.</p>
                    </div>
                  </div>
                </div>
              </div>
            </article>

            <article class="activity-card" data-skill="listening" id="card-1B-9">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1B</span>
                    <span class="tag tag-skill">Listening</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1B.9 — Treze ou Trinta? Rifa e Números</h3>
                  <p class="activity-desc">Escolha o número certo em 7 clipes e anote 8 números de 21 a 100.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1B-9">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1B-9" data-activity="1B-9" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Parte A — Treze ou trinta?</div>
                  <p class="ex-instr">Ouça cada clipe e escolha o número que você ouviu. Lembre: <em>thir<strong>TEEN</strong></em> (13) × <em><strong>THIR</strong>ty</em> (30).</p>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                  <ol class="ex-list">
                    <li>Clipe 1 <button type="button" class="listen-btn" data-say="And the winner is ticket number sixty!">▶ Ouvir</button> &nbsp; <span class="q rg" lang="en" data-type="radio" data-ans="b" data-show="60"><label class="opt"><input type="radio" name="1B-rg9" value="a"> 16</label><label class="opt"><input type="radio" name="1B-rg9" value="b"> 60</label></span></li>
                    <li>Clipe 2 <button type="button" class="listen-btn" data-say="The bus to the airport is number fifteen.">▶ Ouvir</button> &nbsp; <span class="q rg" lang="en" data-type="radio" data-ans="a" data-show="15"><label class="opt"><input type="radio" name="1B-rg10" value="a"> 15</label><label class="opt"><input type="radio" name="1B-rg10" value="b"> 50</label></span></li>
                    <li>Clipe 3 <button type="button" class="listen-btn" data-say="Otto's raffle ticket is number forty.">▶ Ouvir</button> &nbsp; <span class="q rg" lang="en" data-type="radio" data-ans="b" data-show="40"><label class="opt"><input type="radio" name="1B-rg11" value="a"> 14</label><label class="opt"><input type="radio" name="1B-rg11" value="b"> 40</label></span></li>
                    <li>Clipe 4 <button type="button" class="listen-btn" data-say="The chess class is in room seventeen.">▶ Ouvir</button> &nbsp; <span class="q rg" lang="en" data-type="radio" data-ans="a" data-show="17"><label class="opt"><input type="radio" name="1B-rg12" value="a"> 17</label><label class="opt"><input type="radio" name="1B-rg12" value="b"> 70</label></span></li>
                    <li>Clipe 5 <button type="button" class="listen-btn" data-say="That's eighty dollars, please.">▶ Ouvir</button> &nbsp; <span class="q rg" lang="en" data-type="radio" data-ans="b" data-show="80"><label class="opt"><input type="radio" name="1B-rg13" value="a"> 18</label><label class="opt"><input type="radio" name="1B-rg13" value="b"> 80</label></span></li>
                    <li>Clipe 6 <button type="button" class="listen-btn" data-say="My locker is number nineteen.">▶ Ouvir</button> &nbsp; <span class="q rg" lang="en" data-type="radio" data-ans="a" data-show="19"><label class="opt"><input type="radio" name="1B-rg14" value="a"> 19</label><label class="opt"><input type="radio" name="1B-rg14" value="b"> 90</label></span></li>
                    <li>Clipe 7 <button type="button" class="listen-btn" data-say="The pizza is thirteen dollars.">▶ Ouvir</button> &nbsp; <span class="q rg" lang="en" data-type="radio" data-ans="a" data-show="13"><label class="opt"><input type="radio" name="1B-rg15" value="a"> 13</label><label class="opt"><input type="radio" name="1B-rg15" value="b"> 30</label></span></li>
                  </ol>
                </div>
                <div class="ex">
                  <div class="ex-title">Parte B — Anote os números</div>
                  <p class="ex-instr">Ouça e escreva os números <strong>em algarismos</strong> (por exemplo, 22).</p>
                  <ol class="ex-list">
                    <li lang="en"><button type="button" class="listen-btn" data-say="twenty-two"><span lang="pt-BR">▶ Número 1</span></button> <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="22" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en"><button type="button" class="listen-btn" data-say="thirty-seven"><span lang="pt-BR">▶ Número 2</span></button> <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="37" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en"><button type="button" class="listen-btn" data-say="forty-four"><span lang="pt-BR">▶ Número 3</span></button> <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="44" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en"><button type="button" class="listen-btn" data-say="fifty-eight"><span lang="pt-BR">▶ Número 4</span></button> <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="58" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en"><button type="button" class="listen-btn" data-say="sixty-three"><span lang="pt-BR">▶ Número 5</span></button> <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="63" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en"><button type="button" class="listen-btn" data-say="seventy-nine"><span lang="pt-BR">▶ Número 6</span></button> <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="79" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en"><button type="button" class="listen-btn" data-say="eighty-five"><span lang="pt-BR">▶ Número 7</span></button> <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="85" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en"><button type="button" class="listen-btn" data-say="ninety-seven"><span lang="pt-BR">▶ Número 8</span></button> <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="97" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                  </ol>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
                <div class="after-submit" hidden>
                  <div class="ex">
                    <div class="ex-title">Transcrições</div>
                    <div class="paper" lang="en">
                      <p><strong><span lang="pt-BR">Clipe 1:</span></strong> And the winner is ticket number sixty!</p>
                      <p><strong><span lang="pt-BR">Clipe 2:</span></strong> The bus to the airport is number fifteen.</p>
                      <p><strong><span lang="pt-BR">Clipe 3:</span></strong> Otto's raffle ticket is number forty.</p>
                      <p><strong><span lang="pt-BR">Clipe 4:</span></strong> The chess class is in room seventeen.</p>
                      <p><strong><span lang="pt-BR">Clipe 5:</span></strong> That's eighty dollars, please.</p>
                      <p><strong><span lang="pt-BR">Clipe 6:</span></strong> My locker is number nineteen.</p>
                      <p><strong><span lang="pt-BR">Clipe 7:</span></strong> The pizza is thirteen dollars.</p>
                      <p><strong><span lang="pt-BR">Parte B:</span></strong> twenty-two, thirty-seven, forty-four, fifty-eight, sixty-three, seventy-nine, eighty-five, ninety-seven.</p>
                    </div>
                  </div>
                </div>
              </div>
            </article>

            <article class="activity-card" data-skill="listening" id="card-1B-10">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1B</span>
                    <span class="tag tag-skill">Listening</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1B.10 — Pronúncia: Schwa, /tʃ/ /ʃ/ /dʒ/ e Ritmo da Frase</h3>
                  <p class="activity-desc">Identifique o schwa, os sons /tʃ/, /ʃ/ e /dʒ/ e as palavras fortes nas frases.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1B-10">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1B-10" data-activity="1B-10" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Parte A — O som schwa</div>
                  <p class="ex-instr">Ouça a palavra e clique na sílaba que tem o som <strong>schwa /ə/</strong> (o som fraco e curto, muito comum em inglês).</p>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                  <div class="word-grid">
                    <div class="word-row"><button type="button" class="listen-btn" data-say="Peru">▶ Ouvir</button> <span class="word" lang="en">Peru</span> <span class="q stress" data-type="stress" data-ans="1" data-show="pe"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">pe</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">ru</button></span></div>
                    <div class="word-row"><button type="button" class="listen-btn" data-say="Brazil">▶ Ouvir</button> <span class="word" lang="en">Brazil</span> <span class="q stress" data-type="stress" data-ans="1" data-show="bra"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">bra</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">zil</button></span></div>
                    <div class="word-row"><button type="button" class="listen-btn" data-say="Russian">▶ Ouvir</button> <span class="word" lang="en">Russian</span> <span class="q stress" data-type="stress" data-ans="2" data-show="sian"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">rus</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">sian</button></span></div>
                    <div class="word-row"><button type="button" class="listen-btn" data-say="Asian">▶ Ouvir</button> <span class="word" lang="en">Asian</span> <span class="q stress" data-type="stress" data-ans="2" data-show="sian"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">a</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">sian</button></span></div>
                    <div class="word-row"><button type="button" class="listen-btn" data-say="Japan">▶ Ouvir</button> <span class="word" lang="en">Japan</span> <span class="q stress" data-type="stress" data-ans="1" data-show="ja"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">ja</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">pan</button></span></div>
                    <div class="word-row"><button type="button" class="listen-btn" data-say="German">▶ Ouvir</button> <span class="word" lang="en">German</span> <span class="q stress" data-type="stress" data-ans="2" data-show="man"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">ger</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">man</button></span></div>
                  </div>
                </div>
                <div class="ex">
                  <div class="ex-title">Parte B — Sons ch, sh e j</div>
                  <p class="ex-instr">Ouça e escolha o som que aparece em cada palavra: /tʃ/ (ch), /ʃ/ (sh) ou /dʒ/ (j).</p>
                  <div class="word-grid">
                    <div class="word-row"><span class="word" lang="en">cheese</span> <button type="button" class="listen-btn" data-say="cheese">▶</button> <select class="q" data-type="select" data-ans="ch" data-show="/tʃ/ (chair)" data-opts="sounds-1b" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">Russian</span> <button type="button" class="listen-btn" data-say="Russian">▶</button> <select class="q" data-type="select" data-ans="sh" data-show="/ʃ/ (ship)" data-opts="sounds-1b" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">Japan</span> <button type="button" class="listen-btn" data-say="Japan">▶</button> <select class="q" data-type="select" data-ans="j" data-show="/dʒ/ (jam)" data-opts="sounds-1b" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">lunch</span> <button type="button" class="listen-btn" data-say="lunch">▶</button> <select class="q" data-type="select" data-ans="ch" data-show="/tʃ/ (chair)" data-opts="sounds-1b" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">Spanish</span> <button type="button" class="listen-btn" data-say="Spanish">▶</button> <select class="q" data-type="select" data-ans="sh" data-show="/ʃ/ (ship)" data-opts="sounds-1b" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">German</span> <button type="button" class="listen-btn" data-say="German">▶</button> <select class="q" data-type="select" data-ans="j" data-show="/dʒ/ (jam)" data-opts="sounds-1b" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">Chilean</span> <button type="button" class="listen-btn" data-say="Chilean">▶</button> <select class="q" data-type="select" data-ans="ch" data-show="/tʃ/ (chair)" data-opts="sounds-1b" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">English</span> <button type="button" class="listen-btn" data-say="English">▶</button> <select class="q" data-type="select" data-ans="sh" data-show="/ʃ/ (ship)" data-opts="sounds-1b" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">juice</span> <button type="button" class="listen-btn" data-say="juice">▶</button> <select class="q" data-type="select" data-ans="j" data-show="/dʒ/ (jam)" data-opts="sounds-1b" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">watch</span> <button type="button" class="listen-btn" data-say="watch">▶</button> <select class="q" data-type="select" data-ans="ch" data-show="/tʃ/ (chair)" data-opts="sounds-1b" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">shop</span> <button type="button" class="listen-btn" data-say="shop">▶</button> <select class="q" data-type="select" data-ans="sh" data-show="/ʃ/ (ship)" data-opts="sounds-1b" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">orange</span> <button type="button" class="listen-btn" data-say="orange">▶</button> <select class="q" data-type="select" data-ans="j" data-show="/dʒ/ (jam)" data-opts="sounds-1b" aria-label="resposta"></select></div>
                  </div>
                </div>
                <div class="ex">
                  <div class="ex-title">Parte C — Ritmo da frase</div>
                  <p class="ex-instr">Ouça cada frase e clique nas palavras <strong>fortes</strong> (substantivos, adjetivos e verbos). Palavras curtas como <em>is, are, and</em> ficam fracas. Repare: no fim de uma pergunta, <em>from</em> é forte.</p>
                  <div class="sent-row" lang="en"><button type="button" class="listen-btn" data-say="Is Kenji from Japan?">▶</button> <span class="q multi" data-type="multi" data-ans="2,4" data-show="KENJI + JAPAN"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">Is</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">Kenji</button><button type="button" class="chip" data-idx="3" aria-pressed="false" lang="en">from</button><button type="button" class="chip" data-idx="4" aria-pressed="false" lang="en">Japan</button></span></div>
                  <div class="sent-row" lang="en"><button type="button" class="listen-btn" data-say="Where are they from?">▶</button> <span class="q multi" data-type="multi" data-ans="1,4" data-show="WHERE + FROM"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">Where</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">are</button><button type="button" class="chip" data-idx="3" aria-pressed="false" lang="en">they</button><button type="button" class="chip" data-idx="4" aria-pressed="false" lang="en">from</button></span></div>
                  <div class="sent-row" lang="en"><button type="button" class="listen-btn" data-say="Luna is from Peru.">▶</button> <span class="q multi" data-type="multi" data-ans="1,4" data-show="LUNA + PERU"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">Luna</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">is</button><button type="button" class="chip" data-idx="3" aria-pressed="false" lang="en">from</button><button type="button" class="chip" data-idx="4" aria-pressed="false" lang="en">Peru</button></span></div>
                  <div class="sent-row" lang="en"><button type="button" class="listen-btn" data-say="Mei is Chinese and Otto is German.">▶</button> <span class="q multi" data-type="multi" data-ans="1,3,5,7" data-show="MEI + CHINESE + OTTO + GERMAN"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">Mei</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">is</button><button type="button" class="chip" data-idx="3" aria-pressed="false" lang="en">Chinese</button><button type="button" class="chip" data-idx="4" aria-pressed="false" lang="en">and</button><button type="button" class="chip" data-idx="5" aria-pressed="false" lang="en">Otto</button><button type="button" class="chip" data-idx="6" aria-pressed="false" lang="en">is</button><button type="button" class="chip" data-idx="7" aria-pressed="false" lang="en">German</button></span></div>
                </div>
                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <div class="empty-filter-msg">Nenhuma atividade encontrada para a habilidade selecionada.</div>
          </div>
          </section>
        </main>

        <nav class="lesson-pager" aria-label="Navegação entre lições">
          <a href="#/licao/1A" class="btn-action btn-secondary pager-btn">← Lição anterior (1A)</a>
          <a href="#/licao/1C" class="btn-action btn-primary pager-btn">Próxima lição (1C →)</a>
        </nav>

        <footer class="page-footer">Diffusion — Área do Aluno</footer>
      </div>
    </section>

    <!-- ==================== LIÇÃO 1C ==================== -->
    <section class="view view-licao page-capitulo" data-view="licao/1C" data-lesson="1C" hidden>
      <div class="page-wrapper">
        <main class="unit-panel">
          <!-- Bloco A — Cabeçalho do capítulo -->
          <div class="unit-panel-header">
            <div class="eyebrow">Unidade 1 • Assunto 1C</div>
            <h1 tabindex="-1">Sign-up Day at the Sunrise Club</h1>
            <p>Em Sala de Aula &amp; Identificação — Adjetivos possessivos (my, your...), perguntas pessoais, alfabeto e linguagem de sala de aula.</p>
            <div class="lesson-audio-bar" role="group" aria-label="Controles globais de áudio">
              <button type="button" class="audio-ctrl-btn audio-slow-btn" aria-pressed="false">🐢 Lento</button>
              <button type="button" class="audio-ctrl-btn audio-stop-btn">■ Parar</button>
              <button type="button" class="audio-ctrl-btn jump-activities-btn">Ir para atividades ↓</button>
            </div>
          </div>

          <!-- Bloco B — Introdução ao capítulo -->
          <section class="lesson-section-card" aria-labelledby="intro-1C">
            <h2 id="intro-1C" class="section-title">Introdução ao capítulo</h2>

            <div class="intro-text">
              <p>Hoje é dia de novidades no <strong>Sunrise Club</strong>: o clube acaba de abrir o <strong>English Corner</strong> na <strong>Sala 12</strong>! Na recepção, o Tomás recebe os membros para preencher a ficha de inscrição (<em>registration form</em>) com nome, sobrenome, idade, endereço, CEP (<em>zip code</em>), e-mail e telefone. É nesse cenário que você vai aprender a usar os <strong>adjetivos possessivos</strong> (<em>my, your, his, her, its, our, their</em>) e a fazer e responder <strong>perguntas pessoais</strong>.</p>
              <p>Depois da inscrição, todos seguem para a primeira aula com a Priya na Sala 12. Você vai estudar os <strong>objetos da sala</strong> (<em>board, desk, chair, computer, window...</em>) e as expressões mais úteis do professor e do aluno (<em>Open your books</em>, <em>How do you spell it?</em>, <em>Can you repeat that, please?</em>). Na pronúncia, o foco está nos sons <strong>/oʊ/</strong>, <strong>/u/</strong> e <strong>/ɑr/</strong>, no alfabeto agrupado por som, nas siglas e no ritmo das perguntas pessoais.</p>
            </div>

            <div class="topics-grid">
              <div class="topic-box">
                <h3>O que você vai estudar</h3>
                <div class="topic-body">
                  <ul>
                    <li><strong>Gramática:</strong> adjetivos possessivos (<em>my, your, his, her, its, our, their</em>) e perguntas pessoais (nome, idade com <em>be</em>, endereço, CEP, e-mail e telefone).</li>
                    <li><strong>Vocabulário:</strong> objetos da sala e linguagem de sala de aula (professor e aluno).</li>
                    <li><strong>Pronúncia:</strong> /oʊ/ (<em>phone</em>), /u/ (<em>boot</em>), /ɑr/ (<em>car</em>), alfabeto por som, siglas e ritmo.</li>
                    <li><strong>Escrita:</strong> letras maiúsculas e preenchimento de ficha/formulário.</li>
                  </ul>
                </div>
              </div>

              <div class="topic-box">
                <h3>Ao final, você será capaz de</h3>
                <div class="topic-body">
                  <ul>
                    <li>Usar <em>my, your, his, her, its, our, their</em> sem confundir com <em>he, she, it's</em>.</li>
                    <li>Perguntar e informar dados pessoais e dizer a idade com o verbo <em>be</em> (<em>I'm 22</em>).</li>
                    <li>Soletrar nomes, e-mails e siglas usando o alfabeto em inglês americano (<em>Z = zee</em>).</li>
                    <li>Compreender instruções do professor e pedir ajuda ou repetição em aula.</li>
                  </ul>
                </div>
              </div>
            </div>
          </section>

          <!-- Bloco C — Material de apoio -->
          <section class="lesson-section-card" aria-labelledby="apoio-1C">
            <h2 id="apoio-1C" class="section-title">Material de apoio</h2>
            <details class="support-material" open>
              <summary>Material de apoio (personagens, tabelas-resumo, vocabulário e dicas)</summary>
              <div class="support-material-body">
                <div class="topic-box mb-14">
                  <h3>Quem participa do Sign-up Day no English Corner?</h3>
                  <div class="topic-body">
                    <div class="table-scroll">
                      <table class="contractions">
                        <thead>
                          <tr>
                            <th>Pessoa</th>
                            <th>Papel no English Corner</th>
                            <th>Detalhe no clube</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td>Tomás</td>
                            <td>Recepcionista</td>
                            <td>Faz as inscrições na recepção e confere os dados.</td>
                          </tr>
                          <tr>
                            <td>Priya</td>
                            <td>Professora convidada</td>
                            <td>Coordena a turma de quinta na Sala 12.</td>
                          </tr>
                          <tr>
                            <td>Otto &amp; Mei</td>
                            <td>Alunos da turma de quinta</td>
                            <td>Dividem a Mesa 2 durante as atividades em dupla.</td>
                          </tr>
                          <tr>
                            <td>Sofia</td>
                            <td>Nova inscrita (de Mendoza, 41)</td>
                            <td>Conheceu o clube na Semana Internacional e se inscreve hoje.</td>
                          </tr>
                          <tr>
                            <td>Luna, Nina &amp; Rafa</td>
                            <td>Colegas de turma</td>
                            <td>Praticam soletração e conversação na Sala 12.</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    <div class="teacher-note"><strong>Cena de abertura:</strong><br> Tomás: Welcome to Sign-up Day! What's your first name?<br> You: It's ____.<br> Tomás: And what's your last name? How do you spell it?<br> You: ____. (Spell your last name in English.)<br> Tomás: Thank you! Room 12 is your classroom, and Priya is your teacher.</div>
                  </div>
                </div>

                <div class="topic-box mb-14">
                  <h3>Resumo rápido: adjetivos possessivos e perguntas pessoais</h3>
                  <div class="topic-body">
                    <div class="table-scroll">
                      <table class="contractions">
                        <thead>
                          <tr>
                            <th>Pronome sujeito</th>
                            <th>Adjetivo possessivo</th>
                            <th>Exemplo no clube</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td>I</td>
                            <td>my</td>
                            <td><strong>My</strong> first name is Sofia.</td>
                          </tr>
                          <tr>
                            <td>you (singular / plural)</td>
                            <td>your</td>
                            <td>What's <strong>your</strong> last name? / Open <strong>your</strong> books.</td>
                          </tr>
                          <tr>
                            <td>he</td>
                            <td>his</td>
                            <td>Kenji is Japanese. <strong>His</strong> class is at the pool.</td>
                          </tr>
                          <tr>
                            <td>she</td>
                            <td>her</td>
                            <td>Dora is Brazilian. <strong>Her</strong> room is near the garden.</td>
                          </tr>
                          <tr>
                            <td>it</td>
                            <td>its</td>
                            <td>The club is big. <strong>Its</strong> zip code is 02115.</td>
                          </tr>
                          <tr>
                            <td>we</td>
                            <td>our</td>
                            <td>We're in Room 12. Priya is <strong>our</strong> teacher.</td>
                          </tr>
                          <tr>
                            <td>they</td>
                            <td>their</td>
                            <td>Otto and Mei are here. <strong>Their</strong> table is number 2.</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <div class="table-scroll">
                      <table class="contractions mt-8">
                        <thead>
                          <tr>
                            <th>Pergunta na recepção</th>
                            <th>Exemplo de resposta</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td>What's your first name? / last name?</td>
                            <td>Sofia. / Morales.</td>
                          </tr>
                          <tr>
                            <td>How do you spell it?</td>
                            <td>M-O-R-A-L-E-S.</td>
                          </tr>
                          <tr>
                            <td>Where are you from?</td>
                            <td>I'm from Mendoza, in Argentina.</td>
                          </tr>
                          <tr>
                            <td>How old are you?</td>
                            <td>I'm forty-one. <em>(com verbo be — nunca "I have 41")</em></td>
                          </tr>
                          <tr>
                            <td>What's your address? / zip code?</td>
                            <td>28 Oak Street. / 02139.</td>
                          </tr>
                          <tr>
                            <td>What's your email address?</td>
                            <td>sofia41@sunrise.org <em>(@ = at • . = dot)</em></td>
                          </tr>
                          <tr>
                            <td>What's your phone number?</td>
                            <td>617-555-0194.</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <div class="teacher-note"><strong>Dicas:</strong> em inglês, os adjetivos possessivos <strong>não variam</strong> em gênero nem em plural (<em>our book / our books</em>), e concordam com o <strong>possuidor</strong>: se falamos da Luna, dizemos <em>her brother</em> (porque o irmão é <em>dela</em>). Cuidado com <em>its</em> (possessivo: <em>its name</em>) × <em>it's</em> (<em>it is</em>: <em>it's on Park Avenue</em>). Em inglês, usamos letra maiúscula em nomes próprios, ruas, cidades, países, nacionalidades, idiomas, dias da semana e sempre no pronome <em>I</em>.</div>
                  </div>
                </div>

                <details class="dict">
                  <summary>Ver vocabulário da sala de aula e grupos de som do alfabeto</summary>
                  <div class="table-scroll">
                    <table class="contractions">
                      <thead>
                        <tr>
                          <th>Objetos da sala</th>
                          <th>O professor diz</th>
                          <th>O aluno diz</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>board <em>(quadro/lousa)</em></td>
                          <td>Open your books, please.</td>
                          <td>I don't understand.</td>
                        </tr>
                        <tr>
                          <td>desk <em>(carteira/mesa)</em></td>
                          <td>Go to page 14.</td>
                          <td>I don't know.</td>
                        </tr>
                        <tr>
                          <td>table <em>(mesa coletiva)</em></td>
                          <td>Look at the board.</td>
                          <td>Can you repeat that, please?</td>
                        </tr>
                        <tr>
                          <td>chair <em>(cadeira)</em></td>
                          <td>Listen and repeat.</td>
                          <td>How do you spell it?</td>
                        </tr>
                        <tr>
                          <td>door <em>(porta)</em></td>
                          <td>Work in pairs.</td>
                          <td>What's "..." in English?</td>
                        </tr>
                        <tr>
                          <td>wall <em>(parede)</em></td>
                          <td>Answer the question.</td>
                          <td>What page is it?</td>
                        </tr>
                        <tr>
                          <td>computer <em>(computador)</em></td>
                          <td>Turn off your cell phone.</td>
                          <td>Sorry I'm late.</td>
                        </tr>
                        <tr>
                          <td>picture <em>(quadro/imagem)</em></td>
                          <td>Close the door.</td>
                          <td>Can you help me, please?</td>
                        </tr>
                        <tr>
                          <td>window <em>(janela)</em></td>
                          <td>Stand up. / Sit down.</td>
                          <td>—</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <div class="table-scroll">
                    <table class="contractions">
                      <thead>
                        <tr>
                          <th>Som vocálico</th>
                          <th>Palavra-modelo</th>
                          <th>Letras do alfabeto</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>/eɪ/</td>
                          <td>train / cake</td>
                          <td>A • H • J • K</td>
                        </tr>
                        <tr>
                          <td>/i/</td>
                          <td>tree / me</td>
                          <td>B • C • D • E • G • P • T • V • Z</td>
                        </tr>
                        <tr>
                          <td>/ɛ/</td>
                          <td>egg / bed</td>
                          <td>F • L • M • N • S • X</td>
                        </tr>
                        <tr>
                          <td>/aɪ/</td>
                          <td>bike / like</td>
                          <td>I • Y</td>
                        </tr>
                        <tr>
                          <td>/oʊ/</td>
                          <td>phone</td>
                          <td>O</td>
                        </tr>
                        <tr>
                          <td>/u/</td>
                          <td>boot</td>
                          <td>Q • U • W</td>
                        </tr>
                        <tr>
                          <td>/ɑr/</td>
                          <td>car</td>
                          <td>R</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <div class="teacher-note">Em inglês americano, a letra <strong>Z</strong> é pronunciada <em>zee</em> (/zi/). Siglas como <em>OK, ATM, USB, DVD, BBC</em> e <em>CNN</em> são lidas dizendo o nome de cada letra.</div>
                </details>
              </div>
            </details>
          </section>

          <!-- Bloco D — Atividades deste capítulo -->
          <section class="lesson-section-card lesson-activities-section" aria-labelledby="atividades-1C">
            <div class="lesson-activities-head">
              <h2 id="atividades-1C" class="section-title">Atividades deste capítulo</h2>
              <div class="skills-overview">
              <div class="skill-overview-item"><strong>Reading</strong> Ficha de inscrição do Otto e mural de regras e objetos da Sala 12.</div>
              <div class="skill-overview-item"><strong>Writing</strong> Possessivos, perguntas pessoais, maiúsculas e sua ficha de membro.</div>
              <div class="skill-overview-item"><strong>Speaking</strong> Role-play de inscrição na recepção, alfabeto por sons e siglas.</div>
              <div class="skill-overview-item"><strong>Listening</strong> Inscrição da Sofia, letras parecidas, soletração e sons /oʊ/ /u/ /ɑr/.</div>
            </div>
            </div>
            <!-- Barra fixa: progresso + filtro por habilidade -->
          <div class="lesson-sticky-bar">
            <div class="lesson-progress" aria-live="polite">
              <div class="lesson-progress-top">
                <span class="lesson-progress-label">Progresso da lição</span>
                <span class="lesson-progress-text">— de — atividades concluídas</span>
              </div>
              <div class="lesson-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="Progresso da lição 1C">
                <div class="lesson-progress-fill"></div>
              </div>
            </div>
            <div class="filters-container">
              <div class="filter-row" role="toolbar" aria-label="Filtrar por habilidade">
                <span class="filter-title">Habilidade:</span>
                <button type="button" class="filter-btn active" aria-pressed="true" data-filter-skill="all">Todas</button>
                <button type="button" class="filter-btn" aria-pressed="false" data-filter-skill="reading">Reading</button>
                <button type="button" class="filter-btn" aria-pressed="false" data-filter-skill="writing">Writing</button>
                <button type="button" class="filter-btn" aria-pressed="false" data-filter-skill="speaking">Speaking</button>
                <button type="button" class="filter-btn" aria-pressed="false" data-filter-skill="listening">Listening</button>
              </div>
              <div class="filter-info" aria-live="polite"></div>
            </div>
          </div>

          <!-- Lista de atividades do 1C -->
          <div class="activity-list">

            <!-- READING 1C.1 -->
            <article class="activity-card" data-skill="reading" id="card-1C-1">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1C</span>
                    <span class="tag tag-skill">Reading</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1C.1 — Ficha de Inscrição no English Corner</h3>
                  <p class="activity-desc">Leia a ficha de inscrição do Otto e a nota da recepção e responda com True/False e adjetivos possessivos.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1C-1">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1C-1" data-activity="1C-1" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Parte A — Ficha de inscrição e nota da recepção</div>
                  <p class="ex-instr">Leia a ficha preenchida pelo Otto na recepção do Sunrise Club e o recado de confirmação.</p>
                  <div class="paper" lang="en">
                    <div class="paper-title">SUNRISE CLUB — ENGLISH CORNER REGISTRATION FORM</div>
                    <p><strong>First name:</strong> Otto &nbsp;|&nbsp; <strong>Last name:</strong> Weber</p>
                    <p><strong>Country / Nationality:</strong> Germany / German &nbsp;|&nbsp; <strong>Home city:</strong> Munich</p>
                    <p><strong>Age:</strong> 27</p>
                    <p><strong>Address:</strong> 84 Pine Street, Boston &nbsp;|&nbsp; <strong>Zip code:</strong> 02116</p>
                    <p><strong>Email address:</strong> otto.weber@sunrise.org &nbsp;|&nbsp; <strong>Cell phone:</strong> 617-555-0164</p>
                    <p><strong>Welcome note:</strong> Otto Weber is in our new English Corner class on Thursday. His teacher is Priya, and his partner at Table 2 is Mei. Mei is from Chengdu, in China, and her cell phone number is 617-555-0182. Their classroom is Room 12. The Sunrise Club is at 45 Park Avenue, and its zip code is 02115.</p>
                  </div>
                  <button type="button" class="listen-btn" data-say="Otto Weber is twenty-seven. He's from Munich, in Germany. His address in Boston is eighty-four Pine Street, and his zip code is oh, two, one, one, six. His email address is otto dot weber at sunrise dot org, and his cell phone number is six, one, seven, five, five, five, oh, one, six, four. Otto is in our new English Corner class on Thursday. His teacher is Priya, and his partner at Table two is Mei. Mei is from Chengdu, in China, and her cell phone number is six, one, seven, five, five, five, oh, one, eight, two. Their classroom is Room twelve. The Sunrise Club is at forty-five Park Avenue, and its zip code is oh, two, one, one, five.">▶ Ouvir</button>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                </div>

                <div class="ex">
                  <div class="ex-title">Parte B — True or False?</div>
                  <p class="ex-instr">Marque T (verdadeiro) ou F (falso) de acordo com a ficha e a nota.</p>
                  <ol class="ex-list">
                    <li lang="en">Otto's last name is Weber. <span class="q rg" lang="en" data-type="radio" data-ans="T" data-show="True"><label class="opt"><input type="radio" name="1C-rg1" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1C-rg1" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">Otto is thirty-seven years old. <span class="q rg" lang="en" data-type="radio" data-ans="F" data-show="False"><label class="opt"><input type="radio" name="1C-rg2" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1C-rg2" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">His address in Boston is 84 Pine Street. <span class="q rg" lang="en" data-type="radio" data-ans="T" data-show="True"><label class="opt"><input type="radio" name="1C-rg3" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1C-rg3" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">His zip code is 02115. <span class="q rg" lang="en" data-type="radio" data-ans="F" data-show="False"><label class="opt"><input type="radio" name="1C-rg4" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1C-rg4" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">Priya is his teacher in Room 12. <span class="q rg" lang="en" data-type="radio" data-ans="T" data-show="True"><label class="opt"><input type="radio" name="1C-rg5" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1C-rg5" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">Mei is from Munich, in Germany. <span class="q rg" lang="en" data-type="radio" data-ans="F" data-show="False"><label class="opt"><input type="radio" name="1C-rg6" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1C-rg6" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                    <li lang="en">Otto and Mei are in the Thursday class. <span class="q rg" lang="en" data-type="radio" data-ans="T" data-show="True"><label class="opt"><input type="radio" name="1C-rg7" value="T"> <span lang="pt-BR">T (verdadeiro)</span></label><label class="opt"><input type="radio" name="1C-rg7" value="F"> <span lang="pt-BR">F (falso)</span></label></span></li>
                  </ol>
                </div>

                <div class="ex">
                  <div class="ex-title">Parte C — Qual é o adjetivo possessivo?</div>
                  <p class="ex-instr">Escolha o adjetivo possessivo que completa cada frase de acordo com o texto.</p>
                  <ol class="ex-list">
                    <li lang="en">Otto is German, and <select class="q" data-type="select" data-ans="his" data-hint="Otto → he → his" data-opts="possessives" aria-label="resposta"></select> home city is Munich.</li>
                    <li lang="en">Mei is at Table 2, and <select class="q" data-type="select" data-ans="her" data-hint="Mei → she → her" data-opts="possessives" aria-label="resposta"></select> cell phone is 617-555-0182.</li>
                    <li lang="en">Otto and Mei are partners. Priya is <select class="q" data-type="select" data-ans="their" data-hint="Otto and Mei → they → their" data-opts="possessives" aria-label="resposta"></select> teacher.</li>
                    <li lang="en">The Sunrise Club is on Park Avenue, and <select class="q" data-type="select" data-ans="its" data-hint="The Sunrise Club → it → its" data-opts="possessives" aria-label="resposta"></select> zip code is 02115.</li>
                    <li lang="en">Tomás says to Otto: "Welcome! Room 12 is <select class="q" data-type="select" data-ans="your" data-hint="falando diretamente com Otto → you → your" data-opts="possessives" aria-label="resposta"></select> classroom."</li>
                    <li lang="en">Tomás and Priya say: "Welcome to <select class="q" data-type="select" data-ans="our" data-hint="Tomás and Priya falam por eles → we → our" data-opts="possessives" aria-label="resposta"></select> new English Corner!"</li>
                  </ol>
                </div>

                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <!-- READING 1C.2 -->
            <article class="activity-card" data-skill="reading" id="card-1C-2">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1C</span>
                    <span class="tag tag-skill">Reading</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1C.2 — Quadro da Sala 12: Objetos e Linguagem de Aula</h3>
                  <p class="activity-desc">Leia o mural da Sala 12, identifique os objetos da sala e associe cada situação à fala do professor ou do aluno.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1C-2">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1C-2" data-activity="1C-2" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Parte A — O mural da Sala 12</div>
                  <p class="ex-instr">Leia o cartaz fixado ao lado da porta da Sala 12 para os novos alunos do English Corner.</p>
                  <div class="paper" lang="en">
                    <div class="paper-title">ROOM 12 — CLASSROOM GUIDE &amp; RULES</div>
                    <p>Welcome to Room 12! The white board is on the front wall, and the teacher's desk is near the window. There is a computer on the desk for audio practice. Each table in the room has four chairs, and there is a big picture of the Sunrise Club garden on the back wall. When class starts at six o'clock, please close the door.</p>
                    <p><strong>Classroom rules:</strong> Turn off your cell phone before class. Open your books, look at the board, and work in pairs with your partner. Questions are welcome! Ask: "What's ... in English?", "How do you spell it?", or "Can you repeat that, please?"</p>
                  </div>
                  <button type="button" class="listen-btn" data-say="Welcome to Room twelve! The white board is on the front wall, and the teacher's desk is near the window. There is a computer on the desk for audio practice. Each table in the room has four chairs, and there is a big picture of the Sunrise Club garden on the back wall. When class starts at six o'clock, please close the door. Classroom rules: Turn off your cell phone before class. Open your books, look at the board, and work in pairs with your partner. Questions are welcome! Ask: What's this in English? How do you spell it? Or: Can you repeat that, please?">▶ Ouvir</button>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                </div>

                <div class="ex">
                  <div class="ex-title">Parte B — Objetos da Sala 12</div>
                  <figure class="visual" data-src="img/1C/room-12-objects.webp" data-alt="Sala 12 com board, desk, computer, table, chair, picture, wall, door e window" data-icon="🏫">
                    <figcaption>Objetos da Sala 12: board, desk, computer, table, chair, picture, wall, door e window.</figcaption>
                  </figure>
                  <p class="ex-instr">Escolha o objeto da sala que completa cada frase.</p>
                  <ol class="ex-list">
                    <li lang="en">Priya writes examples on the white <select class="q" data-type="select" data-ans="board" data-opts="classroom-objects" aria-label="resposta"></select> on the front wall.</li>
                    <li lang="en">The teacher's <select class="q" data-type="select" data-ans="desk" data-opts="classroom-objects" aria-label="resposta"></select> is near the window.</li>
                    <li lang="en">There is a <select class="q" data-type="select" data-ans="computer" data-opts="classroom-objects" aria-label="resposta"></select> on the desk for the audio clips.</li>
                    <li lang="en">Each <select class="q" data-type="select" data-ans="table" data-opts="classroom-objects" aria-label="resposta"></select> in Room 12 has four chairs for group work.</li>
                    <li lang="en">Sit down on your <select class="q" data-type="select" data-ans="chair" data-opts="classroom-objects" aria-label="resposta"></select> and listen to your partner.</li>
                    <li lang="en">There is a big <select class="q" data-type="select" data-ans="picture" data-opts="classroom-objects" aria-label="resposta"></select> of the club garden in the classroom.</li>
                    <li lang="en">The board is on the front <select class="q" data-type="select" data-ans="wall" data-opts="classroom-objects" aria-label="resposta"></select> of Room 12.</li>
                    <li lang="en">When class starts at six o'clock, please close the <select class="q" data-type="select" data-ans="door" data-opts="classroom-objects" aria-label="resposta"></select>.</li>
                    <li lang="en">It's warm in the room — please open the <select class="q" data-type="select" data-ans="window" data-opts="classroom-objects" aria-label="resposta"></select>.</li>
                  </ol>
                </div>

                <div class="ex">
                  <div class="ex-title">Parte C — Que frase usar em cada situação?</div>
                  <p class="ex-instr">Associe cada situação na Sala 12 à instrução da professora (1–5) ou à pergunta/fala do aluno (6–10).</p>
                  <ol class="ex-list">
                    <li>A aula vai começar e o celular do Rafa está tocando. A professora diz: <select class="q" lang="en" data-type="select" data-ans="Turn off your cell phone." data-opts="teacher-phrases" aria-label="resposta"></select></li>
                    <li>Priya escreveu três frases na lousa e quer que a turma observe. Ela diz: <select class="q" lang="en" data-type="select" data-ans="Look at the board." data-opts="teacher-phrases" aria-label="resposta"></select></li>
                    <li>Os alunos ainda estão com os livros fechados sobre a mesa. Ela pede: <select class="q" lang="en" data-type="select" data-ans="Open your books, please." data-opts="teacher-phrases" aria-label="resposta"></select></li>
                    <li>O próximo diálogo está na página 14 da apostila. Ela orienta: <select class="q" lang="en" data-type="select" data-ans="Go to page 14." data-opts="teacher-phrases" aria-label="resposta"></select></li>
                    <li>Luna e Otto vão praticar as perguntas juntos, em dupla. Ela diz: <select class="q" lang="en" data-type="select" data-ans="Work in pairs." data-opts="teacher-phrases" aria-label="resposta"></select></li>
                    <li>Nina chega à Sala 12 dez minutos depois do início da aula. Ao entrar, ela diz: <select class="q" lang="en" data-type="select" data-ans="Sorry I'm late." data-opts="student-phrases" aria-label="resposta"></select></li>
                    <li>Kenji não entendeu o que a professora acabou de falar rapidamente e pede: <select class="q" lang="en" data-type="select" data-ans="Can you repeat that, please?" data-opts="student-phrases" aria-label="resposta"></select></li>
                    <li>Dora abriu o livro, mas não ouviu o número da página. Ela pergunta: <select class="q" lang="en" data-type="select" data-ans="What page is it?" data-opts="student-phrases" aria-label="resposta"></select></li>
                    <li>Rafa ouviu uma palavra nova, mas não sabe escrevê-la letra por letra. Ele pergunta: <select class="q" lang="en" data-type="select" data-ans="How do you spell it?" data-opts="student-phrases" aria-label="resposta"></select></li>
                    <li>Luna quer descobrir como dizer a palavra "armário" em inglês. Ela pergunta: <select class="q" lang="en" data-type="select" data-ans="What's &quot;armário&quot; in English?" data-opts="student-phrases" aria-label="resposta"></select></li>
                  </ol>
                </div>

                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <!-- WRITING 1C.3 -->
            <article class="activity-card" data-skill="writing" id="card-1C-3">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1C</span>
                    <span class="tag tag-skill">Writing</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1C.3 — Adjetivos Possessivos: my, your, his, her, its, our, their</h3>
                  <p class="activity-desc">Complete a tabela de possessivos, escreva o possessivo correto sobre os membros do clube e diferencie its de it's.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1C-3">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1C-3" data-activity="1C-3" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Parte A — Do pronome sujeito ao adjetivo possessivo</div>
                  <p class="ex-instr">Escreva o adjetivo possessivo correspondente a cada pronome sujeito.</p>
                  <div class="table-scroll">
                    <table class="contractions">
                      <thead>
                        <tr>
                          <th>Pronome sujeito</th>
                          <th>Adjetivo possessivo</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>I</td>
                          <td><input type="text" maxlength="500" class="q w-90" data-type="text" data-ans="my" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                        </tr>
                        <tr>
                          <td>you (singular / plural)</td>
                          <td><input type="text" maxlength="500" class="q w-90" data-type="text" data-ans="your" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                        </tr>
                        <tr>
                          <td>he</td>
                          <td><input type="text" maxlength="500" class="q w-90" data-type="text" data-ans="his" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                        </tr>
                        <tr>
                          <td>she</td>
                          <td><input type="text" maxlength="500" class="q w-90" data-type="text" data-ans="her" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                        </tr>
                        <tr>
                          <td>it</td>
                          <td><input type="text" maxlength="500" class="q w-90" data-type="text" data-ans="its" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                        </tr>
                        <tr>
                          <td>we</td>
                          <td><input type="text" maxlength="500" class="q w-90" data-type="text" data-ans="our" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                        </tr>
                        <tr>
                          <td>they</td>
                          <td><input type="text" maxlength="500" class="q w-90" data-type="text" data-ans="their" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div class="ex">
                  <div class="ex-title">Parte B — Quem é o dono?</div>
                  <p class="ex-instr">Complete cada frase com <em>my, your, his, her, its, our</em> ou <em>their</em>. Lembre: o possessivo concorda com o possuidor.</p>
                  <ol class="ex-list">
                    <li lang="en">I'm Sofia. <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="My" data-show="My" data-hint="I → my" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> last name is Morales.</li>
                    <li lang="en">Tomás is Chilean, and <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="his" data-hint="Tomás → he → his" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> family is in Santiago.</li>
                    <li lang="en">Dora is the ceramics teacher. <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="Her" data-show="Her" data-hint="Dora → she → her" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> classes are on Tuesday and Thursday.</li>
                    <li lang="en">Kenji and Priya are instructors, and <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="their" data-hint="Kenji and Priya → they → their" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> rooms are near the garden.</li>
                    <li lang="en">Rafa and I are in Room 12. <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="Our" data-show="Our" data-hint="Rafa and I → we → our" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> English class is great!</li>
                    <li lang="en">The Sunrise Club is famous for <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="its" data-hint="The Sunrise Club → it → its" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> big garden.</li>
                    <li lang="en">Excuse me, Luna, what's <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="your" data-hint="pergunta direta para Luna → you → your" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> email address?</li>
                    <li lang="en">Luna is Peruvian, and <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="her" data-hint="o possuidor é Luna (she) → her" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> brother is a student in Lima.</li>
                  </ol>
                </div>

                <div class="ex">
                  <div class="ex-title">Parte C — Its ou it's?</div>
                  <p class="ex-instr">Escolha <em>its</em> (possessivo) ou <em>it's</em> (contração de <em>it is</em>).</p>
                  <ol class="ex-list">
                    <li lang="en">Room 12 is bright, and <select class="q" data-type="select" data-ans="its" data-hint="posse (janelas da sala) → its sem apóstrofo" data-opts="its-choice" aria-label="resposta"></select> windows are open.</li>
                    <li lang="en">Look at the clock on the wall — <select class="q" data-type="select" data-ans="it's" data-hint="verbo be (it is six o'clock) → it's" data-opts="its-choice" aria-label="resposta"></select> six o'clock!</li>
                    <li lang="en">Mendoza is a nice city, and <select class="q" data-type="select" data-ans="it's" data-hint="verbo be (it is in the west) → it's" data-opts="its-choice" aria-label="resposta"></select> in the west of Argentina.</li>
                    <li lang="en">I like my new English book, and <select class="q" data-type="select" data-ans="its" data-hint="posse (capa do livro) → its sem apóstrofo" data-opts="its-choice" aria-label="resposta"></select> cover is black and white.</li>
                  </ol>
                </div>

                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <!-- WRITING 1C.4 -->
            <article class="activity-card" data-skill="writing" id="card-1C-4">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1C</span>
                    <span class="tag tag-skill">Writing</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1C.4 — Perguntas Pessoais, Sala de Aula e Letras Maiúsculas</h3>
                  <p class="activity-desc">Ordene perguntas pessoais e frases da aula, responda sobre idades com o verbo be e reescreva usando letras maiúsculas.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1C-4">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1C-4" data-activity="1C-4" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Parte A — Ordene as perguntas e instruções</div>
                  <p class="ex-instr">Coloque as palavras na ordem certa. Comece com letra maiúscula e termine com <strong>?</strong> ou <strong>.</strong></p>
                  <ol class="ex-list">
                    <li lang="en">last / What's / name / your<br><input type="text" maxlength="500" class="q w-330" data-type="text" data-ans="What's your last name?|What is your last name?" data-show="What's your last name?" data-cs="1" data-punct="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">spell / do / How / it / you<br><input type="text" maxlength="500" class="q w-330" data-type="text" data-ans="How do you spell it?" data-cs="1" data-punct="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">old / you / How / are<br><input type="text" maxlength="500" class="q w-330" data-type="text" data-ans="How old are you?" data-cs="1" data-punct="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">email / What's / address / your<br><input type="text" maxlength="500" class="q w-330" data-type="text" data-ans="What's your email address?|What is your email address?" data-show="What's your email address?" data-cs="1" data-punct="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">books / Open / please / your<br><input type="text" maxlength="500" class="q w-330" data-type="text" data-ans="Open your books, please.|Open your books please.|Please open your books.|Please, open your books." data-show="Open your books, please." data-cs="1" data-punct="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">help / Can / please / me / you<br><input type="text" maxlength="500" class="q w-330" data-type="text" data-ans="Can you help me, please?|Can you help me please?" data-show="Can you help me, please?" data-cs="1" data-punct="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                  </ol>
                </div>

                <div class="ex">
                  <div class="ex-title">Parte B — Idade e dados com o verbo be</div>
                  <p class="ex-instr">Complete as respostas com pronome + verbo <em>be</em> (contraído ou pleno). Lembre: em inglês usamos <em>be</em> para idade.</p>
                  <ol class="ex-list">
                    <li lang="en"><em>A:</em> How old is Sofia? &nbsp; <em>B:</em> <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="She's|She is" data-show="She's" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> forty-one.</li>
                    <li lang="en"><em>A:</em> How old are you? &nbsp; <em>B:</em> <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="I'm|I am" data-show="I'm" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> twenty-five years old.</li>
                    <li lang="en"><em>A:</em> What's her zip code? &nbsp; <em>B:</em> <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="It's|It is" data-show="It's" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> 02139.</li>
                    <li lang="en"><em>A:</em> How old are Otto and Luna? &nbsp; <em>B:</em> <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="They're|They are" data-show="They're" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"> twenty-seven and twenty-two.</li>
                  </ol>
                </div>

                <div class="ex">
                  <div class="ex-title">Parte C — Letras maiúsculas</div>
                  <p class="ex-instr">Reescreva corrigindo as letras maiúsculas (início de frase, nomes próprios, ruas como <em>Oak Street</em>, cidades, países, idiomas, dias da semana e o pronome <em>I</em>).</p>
                  <ol class="ex-list">
                    <li lang="en">sofia morales is from mendoza, in argentina.<br><input type="text" maxlength="500" class="q w-430" data-type="text" data-ans="Sofia Morales is from Mendoza, in Argentina." data-cs="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">our english class is on thursday, and i am with priya.<br><input type="text" maxlength="500" class="q w-430" data-type="text" data-ans="Our English class is on Thursday, and I am with Priya.|Our English class is on Thursday, and I'm with Priya." data-cs="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en">her address is 28 oak street, boston.<br><input type="text" maxlength="500" class="q w-430" data-type="text" data-ans="Her address is 28 Oak Street, Boston." data-cs="1" autocomplete="off" autocapitalize="sentences" spellcheck="false" aria-label="resposta"></li>
                  </ol>
                </div>

                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <!-- WRITING 1C.5 (OPEN) -->
            <article class="activity-card" data-skill="writing" id="card-1C-5">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1C</span>
                    <span class="tag tag-skill">Writing</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1C.5 — Sua Ficha de Inscrição e Apresentação</h3>
                  <p class="activity-desc">Preencha a sua ficha para o English Corner e escreva de 4 a 5 frases se apresentando com adjetivos possessivos (correção do professor).</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1C-5">Abrir atividade</button>
                  <span class="single-attempt-note">Envio único • Correção do professor</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1C-5" data-activity="1C-5" data-mode="open">
                <div class="ex">
                  <div class="ex-title">Parte A — Sua ficha no English Corner</div>
                  <p class="ex-instr">Preencha os campos em inglês (você pode usar endereço, CEP, e-mail e telefone fictícios).</p>
                  <div class="table-scroll">
                    <table class="contractions">
                      <tbody>
                        <tr>
                          <td><strong>First name</strong></td>
                          <td><input type="text" maxlength="100" class="q w-200" data-type="text" placeholder="Ex.: Lucas" autocomplete="off" aria-label="First name"></td>
                        </tr>
                        <tr>
                          <td><strong>Last name</strong></td>
                          <td><input type="text" maxlength="100" class="q w-200" data-type="text" placeholder="Ex.: Almeida" autocomplete="off" aria-label="Last name"></td>
                        </tr>
                        <tr>
                          <td><strong>Country / Nationality</strong></td>
                          <td><input type="text" maxlength="100" class="q w-200" data-type="text" placeholder="Ex.: Brazil / Brazilian" autocomplete="off" aria-label="Country and nationality"></td>
                        </tr>
                        <tr>
                          <td><strong>City</strong></td>
                          <td><input type="text" maxlength="100" class="q w-200" data-type="text" placeholder="Ex.: Curitiba" autocomplete="off" aria-label="City"></td>
                        </tr>
                        <tr>
                          <td><strong>Age</strong></td>
                          <td><input type="text" maxlength="20" class="q w-90" data-type="text" placeholder="Ex.: 26" autocomplete="off" aria-label="Age"></td>
                        </tr>
                        <tr>
                          <td><strong>Address &amp; Zip code</strong></td>
                          <td><input type="text" maxlength="500" class="q w-330" data-type="text" placeholder="Ex.: 15 Garden Street — 02116" autocomplete="off" aria-label="Address and zip code"></td>
                        </tr>
                        <tr>
                          <td><strong>Email address</strong></td>
                          <td><input type="text" maxlength="254" class="q w-330" data-type="text" placeholder="Ex.: lucas.a@sunrise.org" autocomplete="off" aria-label="Email address"></td>
                        </tr>
                        <tr>
                          <td><strong>Phone number</strong></td>
                          <td><input type="text" maxlength="50" class="q w-200" data-type="text" placeholder="Ex.: 617-555-0190" autocomplete="off" aria-label="Phone number"></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div class="ex">
                  <div class="ex-title">Parte B — Apresente-se para a turma da Sala 12</div>
                  <p class="ex-instr">Escreva de <strong>4 a 5 frases em inglês</strong> com os dados da sua ficha. Use pelo menos <strong>três adjetivos possessivos</strong> (<em>my, our, his, her...</em>) e diga a sua idade com o verbo <em>be</em>.</p>
                  <div class="paper" lang="en">
                    <div class="paper-title" lang="pt-BR">Modelo de apoio</div>
                    <p>Hello! My first name is Lucas, and my last name is Almeida. I'm twenty-six years old, and I'm from Curitiba, in Brazil. My email address is lucas.a@sunrise.org, and my phone number is 617-555-0190. Priya is our teacher in Room 12, and her class is on Thursday.</p>
                  </div>
                  <textarea maxlength="10000" class="q open-text" data-type="textarea" rows="6" placeholder="Escreva suas 4 a 5 frases em inglês aqui..." aria-label="Apresentação pessoal em inglês"></textarea>
                  <div class="teacher-note"><strong>Antes de enviar, confira:</strong> preencheu todos os campos da ficha? Usou pelo menos três possessivos (<em>my, our, his, her</em>)? Disse a idade com <em>I'm</em>? Usou letras maiúsculas em nomes próprios, cidades, países e nacionalidades?</div>
                </div>

                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar para correção</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, seu professor fará a correção e os comentários.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <!-- SPEAKING 1C.6 -->
            <article class="activity-card" data-skill="speaking" id="card-1C-6">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1C</span>
                    <span class="tag tag-skill">Speaking</span>
                    <span class="tag tag-mode">Em aula</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1C.6 — Role-play: Inscrição na Recepção</h3>
                  <p class="activity-desc">Simule a entrevista de inscrição no English Corner com o professor: perguntas pessoais, soletração de sobrenome, e-mail e telefone.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1C-6">Abrir atividade</button>
                  <span class="single-attempt-note">Prática mediada</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1C-6" data-activity="1C-6" data-mode="practice">
                <div class="ex">
                  <div class="ex-title">1. Diálogo-modelo na recepção</div>
                  <p class="ex-instr">Ouça e pratique o diálogo com o professor. Depois repita usando os seus próprios dados.</p>
                  <div class="paper" lang="en">
                    <div class="paper-title">Sign-up at the Reception Desk</div>
                    <p><strong>Tomás:</strong> Good evening! Welcome to the English Corner. What's your first name?</p>
                    <p><strong>Rafa:</strong> It's Rafa.</p>
                    <p><strong>Tomás:</strong> And what's your last name?</p>
                    <p><strong>Rafa:</strong> Delgado.</p>
                    <p><strong>Tomás:</strong> How do you spell it?</p>
                    <p><strong>Rafa:</strong> D-E-L-G-A-D-O.</p>
                    <p><strong>Tomás:</strong> Where are you from, Rafa? And how old are you?</p>
                    <p><strong>Rafa:</strong> I'm from Seville, in Spain. I'm twenty-eight.</p>
                    <p><strong>Tomás:</strong> What's your address and zip code?</p>
                    <p><strong>Rafa:</strong> 19 River Street. My zip code is 02114.</p>
                    <p><strong>Tomás:</strong> And what's your email address and cell phone number?</p>
                    <p><strong>Rafa:</strong> It's rafa.d@sunrise.org, and my number is 617-555-0173.</p>
                  </div>
                  <button type="button" class="listen-btn" data-say="Tomás: Good evening! Welcome to the English Corner. What's your first name? Rafa: It's Rafa. Tomás: And what's your last name? Rafa: Delgado. Tomás: How do you spell it? Rafa: D, E, L, G, A, D, O. Tomás: Where are you from, Rafa? And how old are you? Rafa: I'm from Seville, in Spain. I'm twenty-eight. Tomás: What's your address and zip code? Rafa: Nineteen River Street. My zip code is oh, two, one, one, four. Tomás: And what's your email address and cell phone number? Rafa: It's rafa dot d at sunrise dot org, and my number is six, one, seven, five, five, five, oh, one, seven, three.">▶ Ouvir um exemplo</button>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                </div>

                <div class="ex">
                  <div class="ex-title">2. Troquem de papel: você é o recepcionista!</div>
                  <p class="ex-instr">Agora você faz as perguntas abaixo e o professor responde como um novo membro. Anote os dados e peça para soletrar o sobrenome e o e-mail.</p>
                  <div class="table-scroll">
                    <table class="contractions">
                      <thead>
                        <tr>
                          <th>Pergunta pessoal</th>
                          <th>Ouvir</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>What's your first name? / What's your last name?</td>
                          <td><button type="button" class="listen-btn" data-say="What's your first name? What's your last name?">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td>How do you spell it?</td>
                          <td><button type="button" class="listen-btn" data-say="How do you spell it?">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td>Where are you from?</td>
                          <td><button type="button" class="listen-btn" data-say="Where are you from?">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td>How old are you?</td>
                          <td><button type="button" class="listen-btn" data-say="How old are you?">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td>What's your address? / What's your zip code?</td>
                          <td><button type="button" class="listen-btn" data-say="What's your address? What's your zip code?">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td>What's your email address?</td>
                          <td><button type="button" class="listen-btn" data-say="What's your email address?">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td>What's your cell phone number?</td>
                          <td><button type="button" class="listen-btn" data-say="What's your cell phone number?">▶ Ouvir</button></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div class="ex">
                  <div class="ex-title">3. Autoavaliação</div>
                  <p class="ex-instr">Marque o que você conseguiu fazer.</p>
                  <div class="chk-list">
                    <label class="chk"><input type="checkbox"> Perguntei e respondi nome e sobrenome com <em>What's your first/last name?</em>.</label>
                    <label class="chk"><input type="checkbox"> Soletrei meu sobrenome em inglês sem olhar a tabela.</label>
                    <label class="chk"><input type="checkbox"> Disse minha idade com <em>I'm</em> (sem usar <em>have</em>).</label>
                    <label class="chk"><input type="checkbox"> Li um endereço de e-mail dizendo <em>at</em> (@) e <em>dot</em> (.).</label>
                    <label class="chk"><input type="checkbox"> Pedi repetição com <em>Can you repeat that, please?</em> quando necessário.</label>
                  </div>
                </div>

                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Marcar como praticado</button>
                  <span class="single-attempt-note">Autoavaliação: o professor confirma na próxima aula.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <!-- SPEAKING 1C.7 -->
            <article class="activity-card" data-skill="speaking" id="card-1C-7">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1C</span>
                    <span class="tag tag-skill">Speaking</span>
                    <span class="tag tag-mode">Em aula</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1C.7 — O Alfabeto por Sons, Siglas e Ditado</h3>
                  <p class="activity-desc">Pratique os 7 grupos de som do alfabeto em voz alta, leia siglas letra por letra e faça um ditado em pares.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1C-7">Abrir atividade</button>
                  <span class="single-attempt-note">Prática mediada</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1C-7" data-activity="1C-7" data-mode="practice">
                <div class="ex">
                  <div class="ex-title">1. O alfabeto agrupado por som</div>
                  <p class="ex-instr">Clique em ▶ Ouvir, repita cada grupo em voz alta e repare como todas as letras da mesma linha compartilham o mesmo som vocálico.</p>
                  <div class="table-scroll">
                    <table class="contractions">
                      <thead>
                        <tr>
                          <th>Som</th>
                          <th>Modelo</th>
                          <th>Letras</th>
                          <th>Ouvir</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td><strong>/eɪ/</strong></td>
                          <td>train</td>
                          <td>A • H • J • K</td>
                          <td><button type="button" class="listen-btn" data-audio="audio/1C/alpha-group-ei.mp3" data-say="A, H, J, K.">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td><strong>/i/</strong></td>
                          <td>tree</td>
                          <td>B • C • D • E • G • P • T • V • Z</td>
                          <td><button type="button" class="listen-btn" data-audio="audio/1C/alpha-group-i.mp3" data-say="B, C, D, E, G, P, T, V, Z.">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td><strong>/ɛ/</strong></td>
                          <td>egg</td>
                          <td>F • L • M • N • S • X</td>
                          <td><button type="button" class="listen-btn" data-audio="audio/1C/alpha-group-e.mp3" data-say="F, L, M, N, S, X.">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td><strong>/aɪ/</strong></td>
                          <td>bike</td>
                          <td>I • Y</td>
                          <td><button type="button" class="listen-btn" data-audio="audio/1C/alpha-group-ai.mp3" data-say="I, Y.">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td><strong>/oʊ/</strong></td>
                          <td>phone</td>
                          <td>O</td>
                          <td><button type="button" class="listen-btn" data-audio="audio/letters/o.mp3" data-say="O.">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td><strong>/u/</strong></td>
                          <td>boot</td>
                          <td>Q • U • W</td>
                          <td><button type="button" class="listen-btn" data-audio="audio/1C/alpha-group-u.mp3" data-say="Q, U, W.">▶ Ouvir</button></td>
                        </tr>
                        <tr>
                          <td><strong>/ɑr/</strong></td>
                          <td>car</td>
                          <td>R</td>
                          <td><button type="button" class="listen-btn" data-audio="audio/letters/r.mp3" data-say="R.">▶ Ouvir</button></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <div class="teacher-note"><strong>Atenção redobrada:</strong> treine os pares <strong>A</strong> (/eɪ/) × <strong>E</strong> (/i/) × <strong>I</strong> (/aɪ/), <strong>G</strong> (/dʒi/) × <strong>J</strong> (/dʒeɪ/) e <strong>K</strong> (/keɪ/) × <strong>Q</strong> (/kju/). Em inglês americano, <strong>Z</strong> = <em>zee</em>.</div>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                </div>

                <div class="ex">
                  <div class="ex-title">2. Siglas em voz alta</div>
                  <p class="ex-instr">Diga cada sigla letra por letra antes de clicar em ▶ para conferir.</p>
                  <div class="num-grid">
                    <div class="num-card">
                      <div class="num-big">OK</div>
                      <button type="button" class="listen-btn" data-say="O, K.">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">ATM</div>
                      <button type="button" class="listen-btn" data-say="A, T, M.">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">USB</div>
                      <button type="button" class="listen-btn" data-say="U, S, B.">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">DVD</div>
                      <button type="button" class="listen-btn" data-say="D, V, D.">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">BBC</div>
                      <button type="button" class="listen-btn" data-say="B, B, C.">▶</button>
                    </div>
                    <div class="num-card">
                      <div class="num-big">CNN</div>
                      <button type="button" class="listen-btn" data-say="C, N, N.">▶</button>
                    </div>
                  </div>
                </div>

                <div class="ex">
                  <div class="ex-title">3. Ditado de soletração em pares</div>
                  <p class="ex-instr">Escolha 4 objetos da Sala 12 (<em>board, window, picture, computer...</em>) e 2 nomes de cidades ou pessoas. Soletre em inglês para o professor anotar; depois troquem de papel e confiram juntos.</p>
                </div>

                <div class="ex">
                  <div class="ex-title">4. Autoavaliação</div>
                  <p class="ex-instr">Marque o que você conseguiu fazer.</p>
                  <div class="chk-list">
                    <label class="chk"><input type="checkbox"> Li os sete grupos de som do alfabeto sem travar.</label>
                    <label class="chk"><input type="checkbox"> Diferenciei claramente E / I, G / J e A / R.</label>
                    <label class="chk"><input type="checkbox"> Li as seis siglas letra por letra e pronunciei Z como <em>zee</em>.</label>
                    <label class="chk"><input type="checkbox"> Soletrei seis palavras e anotei o ditado do professor.</label>
                  </div>
                </div>

                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Marcar como praticado</button>
                  <span class="single-attempt-note">Autoavaliação: o professor confirma na próxima aula.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <!-- LISTENING 1C.8 -->
            <article class="activity-card" data-skill="listening" id="card-1C-8">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1C</span>
                    <span class="tag tag-skill">Listening</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1C.8 — A Inscrição da Sofia na Recepção</h3>
                  <p class="activity-desc">Ouça a conversa entre Tomás e Sofia e complete os dados da ficha: sobrenome soletrado, cidade, idade, endereço, CEP, e-mail e telefone.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1C-8">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1C-8" data-activity="1C-8" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Ficha da Sofia — Ouça e complete</div>
                  <p class="ex-instr">A Sofia (da Argentina, apresentada no 1B) veio fazer sua inscrição no English Corner. Ouça as 3 partes da conversa quantas vezes quiser e preencha a ficha. A transcrição aparece após o envio.</p>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>

                  <div class="msg">
                    <div class="msg-title">Parte 1 — Nome e origem &nbsp; <button type="button" class="listen-btn" data-say="Hello! Welcome to the English Corner. What's your first name? Hi, Tomás! My first name is Sofia. And what's your last name? It's Morales. How do you spell it? M, O, R, A, L, E, S. Great! Where are you from, Sofia? I'm from Mendoza, in the west of Argentina.">▶ Ouvir Parte 1</button></div>
                    <ol class="ex-list">
                      <li lang="en">First name: <strong>Sofia</strong> &nbsp;|&nbsp; Last name: <input type="text" maxlength="500" class="q w-160" data-type="text" data-ans="Morales" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Last name"></li>
                      <li lang="en">Country: <strong>Argentina</strong> &nbsp;|&nbsp; City: <input type="text" maxlength="500" class="q w-160" data-type="text" data-ans="Mendoza" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="City"></li>
                    </ol>
                  </div>

                  <div class="msg">
                    <div class="msg-title">Parte 2 — Idade, endereço e CEP &nbsp; <button type="button" class="listen-btn" data-say="How old are you, Sofia? I'm forty-one. Thank you. What's your address here in Boston? It's twenty-eight Oak Street. How do you spell Oak? O, A, K. Twenty-eight Oak Street. And what's your zip code? It's oh, two, one, three, nine.">▶ Ouvir Parte 2</button></div>
                    <ol class="ex-list" start="3">
                      <li lang="en">Age <span lang="pt-BR">(em algarismos)</span>: <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="41|forty-one|forty one" data-show="41" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Age"></li>
                      <li lang="en">Address: <input type="text" maxlength="500" class="q w-80" data-type="text" data-ans="28|twenty-eight|twenty eight" data-show="28" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Street number"> <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="Oak" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Street name"> Street, Boston</li>
                      <li lang="en">Zip code: <input type="text" maxlength="500" class="q w-110" data-type="text" data-ans="02139" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Zip code"></li>
                    </ol>
                  </div>

                  <div class="msg">
                    <div class="msg-title">Parte 3 — E-mail, telefone e dia da aula &nbsp; <button type="button" class="listen-btn" data-say="Almost done! What's your email address? It's sofia41 at sunrise dot org. That's S, O, F, I, A, four, one, at sunrise dot org. Got it. And what's your cell phone number? It's six, one, seven, five, five, five, oh, one, nine, four. Perfect! Your class is on Thursday in Room twelve.">▶ Ouvir Parte 3</button></div>
                    <ol class="ex-list" start="6">
                      <li lang="en">Email address: <input type="text" maxlength="500" class="q w-200" data-type="text" data-ans="sofia41@sunrise.org" placeholder="name@sunrise.org" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Email address"></li>
                      <li lang="en">Cell phone: 617-555-<input type="text" maxlength="500" class="q w-100" data-type="text" data-ans="0194|617-555-0194" data-show="0194" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Phone last digits"></li>
                      <li lang="en">Class day in Room 12: <select class="q" data-type="select" data-ans="Thursday" data-opts="days" aria-label="Class day"></select></li>
                    </ol>
                  </div>
                </div>

                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>

                <div class="after-submit" hidden>
                  <div class="ex">
                    <div class="ex-title">Transcrição completa</div>
                    <div class="paper" lang="en">
                      <p><strong><span lang="pt-BR">Parte 1 —</span> Tomás:</strong> Hello! Welcome to the English Corner. What's your first name? <strong>Sofia:</strong> Hi, Tomás! My first name is Sofia. <strong>Tomás:</strong> And what's your last name? <strong>Sofia:</strong> It's Morales. <strong>Tomás:</strong> How do you spell it? <strong>Sofia:</strong> M-O-R-A-L-E-S. <strong>Tomás:</strong> Great! Where are you from, Sofia? <strong>Sofia:</strong> I'm from Mendoza, in the west of Argentina.</p>
                      <p><strong><span lang="pt-BR">Parte 2 —</span> Tomás:</strong> How old are you, Sofia? <strong>Sofia:</strong> I'm forty-one. <strong>Tomás:</strong> Thank you. What's your address here in Boston? <strong>Sofia:</strong> It's 28 Oak Street. <strong>Tomás:</strong> How do you spell Oak? <strong>Sofia:</strong> O-A-K. 28 Oak Street. <strong>Tomás:</strong> And what's your zip code? <strong>Sofia:</strong> It's 02139.</p>
                      <p><strong><span lang="pt-BR">Parte 3 —</span> Tomás:</strong> Almost done! What's your email address? <strong>Sofia:</strong> It's sofia41@sunrise.org. That's S-O-F-I-A-4-1 at sunrise dot org. <strong>Tomás:</strong> Got it. And what's your cell phone number? <strong>Sofia:</strong> It's 617-555-0194. <strong>Tomás:</strong> Perfect! Your class is on Thursday in Room 12.</p>
                    </div>
                  </div>
                </div>
              </div>
            </article>

            <!-- LISTENING 1C.9 -->
            <article class="activity-card" data-skill="listening" id="card-1C-9">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1C</span>
                    <span class="tag tag-skill">Listening</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1C.9 — Letras Parecidas, Siglas e Palavras Soletradas</h3>
                  <p class="activity-desc">Identifique letras que costumam confundir (E/I, G/J, A/R, K/Q), siglas e sobrenomes ou objetos soletrados.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1C-9">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1C-9" data-activity="1C-9" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Parte A — Que letra ou sigla você ouviu?</div>
                  <p class="ex-instr">Ouça cada clipe e marque a opção correspondente.</p>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                  <ol class="ex-list">
                    <li>Clipe 1 <button type="button" class="listen-btn" data-audio="audio/letters/e.mp3" data-say="E.">▶ Ouvir</button> &nbsp; <span class="q rg" lang="en" data-type="radio" data-ans="a" data-show="E"><label class="opt"><input type="radio" name="1C-rg8" value="a"> E</label><label class="opt"><input type="radio" name="1C-rg8" value="b"> I</label></span></li>
                    <li>Clipe 2 <button type="button" class="listen-btn" data-audio="audio/letters/j.mp3" data-say="J.">▶ Ouvir</button> &nbsp; <span class="q rg" lang="en" data-type="radio" data-ans="b" data-show="J"><label class="opt"><input type="radio" name="1C-rg9" value="a"> G</label><label class="opt"><input type="radio" name="1C-rg9" value="b"> J</label></span></li>
                    <li>Clipe 3 <button type="button" class="listen-btn" data-audio="audio/letters/r.mp3" data-say="R.">▶ Ouvir</button> &nbsp; <span class="q rg" lang="en" data-type="radio" data-ans="b" data-show="R"><label class="opt"><input type="radio" name="1C-rg10" value="a"> A</label><label class="opt"><input type="radio" name="1C-rg10" value="b"> R</label></span></li>
                    <li>Clipe 4 <button type="button" class="listen-btn" data-audio="audio/letters/k.mp3" data-say="K.">▶ Ouvir</button> &nbsp; <span class="q rg" lang="en" data-type="radio" data-ans="a" data-show="K"><label class="opt"><input type="radio" name="1C-rg11" value="a"> K</label><label class="opt"><input type="radio" name="1C-rg11" value="b"> Q</label></span></li>
                    <li>Clipe 5 <button type="button" class="listen-btn" data-audio="audio/letters/v.mp3" data-say="V.">▶ Ouvir</button> &nbsp; <span class="q rg" lang="en" data-type="radio" data-ans="b" data-show="V"><label class="opt"><input type="radio" name="1C-rg12" value="a"> B</label><label class="opt"><input type="radio" name="1C-rg12" value="b"> V</label></span></li>
                    <li>Clipe 6 <button type="button" class="listen-btn" data-audio="audio/letters/i.mp3" data-say="I.">▶ Ouvir</button> &nbsp; <span class="q rg" lang="en" data-type="radio" data-ans="a" data-show="I"><label class="opt"><input type="radio" name="1C-rg13" value="a"> I</label><label class="opt"><input type="radio" name="1C-rg13" value="b"> Y</label></span></li>
                    <li>Clipe 7 <button type="button" class="listen-btn" data-say="A, T, M.">▶ Ouvir</button> &nbsp; <span class="q rg" lang="en" data-type="radio" data-ans="a" data-show="ATM"><label class="opt"><input type="radio" name="1C-rg14" value="a"> ATM</label><label class="opt"><input type="radio" name="1C-rg14" value="b"> ETM</label><label class="opt"><input type="radio" name="1C-rg14" value="c"> ITM</label></span></li>
                    <li>Clipe 8 <button type="button" class="listen-btn" data-say="U, S, B.">▶ Ouvir</button> &nbsp; <span class="q rg" lang="en" data-type="radio" data-ans="b" data-show="USB"><label class="opt"><input type="radio" name="1C-rg15" value="a"> OSB</label><label class="opt"><input type="radio" name="1C-rg15" value="b"> USB</label><label class="opt"><input type="radio" name="1C-rg15" value="c"> ESB</label></span></li>
                  </ol>
                </div>

                <div class="ex">
                  <div class="ex-title">Parte B — Sobrenomes e palavras soletradas</div>
                  <p class="ex-instr">Ouça a soletração letra por letra e digite o sobrenome (1–4) ou o objeto da sala (5–6).</p>
                  <ol class="ex-list">
                    <li lang="en"><button type="button" class="listen-btn" data-say="C, L, A, R, K."><span lang="pt-BR">▶ Soletração 1</span></button> <input type="text" maxlength="500" class="q w-160" data-type="text" data-ans="Clark" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en"><button type="button" class="listen-btn" data-say="G, O, M, E, Z."><span lang="pt-BR">▶ Soletração 2</span></button> <input type="text" maxlength="500" class="q w-160" data-type="text" data-ans="Gomez" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en"><button type="button" class="listen-btn" data-say="H, A, Y, E, S."><span lang="pt-BR">▶ Soletração 3</span></button> <input type="text" maxlength="500" class="q w-160" data-type="text" data-ans="Hayes" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en"><button type="button" class="listen-btn" data-say="P, A, R, K, E, R."><span lang="pt-BR">▶ Soletração 4</span></button> <input type="text" maxlength="500" class="q w-160" data-type="text" data-ans="Parker" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en"><button type="button" class="listen-btn" data-say="W, I, N, D, O, W."><span lang="pt-BR">▶ Soletração 5</span></button> <input type="text" maxlength="500" class="q w-160" data-type="text" data-ans="window" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                    <li lang="en"><button type="button" class="listen-btn" data-say="B, O, A, R, D."><span lang="pt-BR">▶ Soletração 6</span></button> <input type="text" maxlength="500" class="q w-160" data-type="text" data-ans="board" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="resposta"></li>
                  </ol>
                </div>

                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>

                <div class="after-submit" hidden>
                  <div class="ex">
                    <div class="ex-title">Transcrições</div>
                    <div class="paper" lang="en">
                      <p><strong><span lang="pt-BR">Parte A:</span></strong> 1. E • 2. J • 3. R • 4. K • 5. V • 6. I • 7. A-T-M • 8. U-S-B.</p>
                      <p><strong><span lang="pt-BR">Parte B:</span></strong> 1. C-L-A-R-K (Clark) • 2. G-O-M-E-Z (Gomez) • 3. H-A-Y-E-S (Hayes) • 4. P-A-R-K-E-R (Parker) • 5. W-I-N-D-O-W (window) • 6. B-O-A-R-D (board).</p>
                    </div>
                  </div>
                </div>
              </div>
            </article>

            <!-- LISTENING 1C.10 -->
            <article class="activity-card" data-skill="listening" id="card-1C-10">
              <div class="card-head">
                <div>
                  <div class="activity-tags">
                    <span class="tag tag-lesson">Assunto 1C</span>
                    <span class="tag tag-skill">Listening</span>
                    <span class="tag tag-mode">Em casa</span>
                    <span class="tag status-tag">Status: Pendente</span>
                  </div>
                  <h3 class="activity-title">1C.10 — Pronúncia: /oʊ/, /u/, /ɑr/, Sons do Alfabeto e Ritmo</h3>
                  <p class="activity-desc">Encontre a palavra com som diferente (odd one out), classifique as letras pelo som e marque as palavras fortes nas perguntas.</p>
                </div>
                <div class="activity-action">
                  <button type="button" class="btn-action btn-primary toggle-btn" aria-expanded="false" aria-controls="panel-1C-10">Abrir atividade</button>
                  <span class="single-attempt-note">Atenção: envio único</span>
                </div>
              </div>
              <div class="activity-panel" id="panel-1C-10" data-activity="1C-10" data-mode="graded">
                <div class="ex">
                  <div class="ex-title">Parte A — Odd one out: /oʊ/ (phone), /u/ (boot) e /ɑr/ (car)</div>
                  <p class="ex-instr">Em cada linha, três palavras compartilham o som indicado e <strong>uma tem som diferente</strong>. Ouça e escolha a palavra intrusa.</p>
                  <p class="tts-note" hidden>Seu navegador não tem leitura de voz. Peça ao professor para ler o áudio em aula.</p>
                  <ol class="ex-list">
                    <li lang="en"><span lang="pt-BR">Grupo</span> /oʊ/: <strong>phone • window • open • two</strong> &nbsp; <button type="button" class="listen-btn" data-say="phone, window, open, two"><span lang="pt-BR">▶ Ouvir</span></button> &nbsp; <select class="q" data-type="select" data-ans="two" aria-label="resposta"><option value="">—</option><option value="phone">phone</option><option value="window">window</option><option value="open">open</option><option value="two">two</option></select></li>
                    <li lang="en"><span lang="pt-BR">Grupo</span> /u/: <strong>boot • room • two • go</strong> &nbsp; <button type="button" class="listen-btn" data-say="boot, room, two, go"><span lang="pt-BR">▶ Ouvir</span></button> &nbsp; <select class="q" data-type="select" data-ans="go" aria-label="resposta"><option value="">—</option><option value="boot">boot</option><option value="room">room</option><option value="two">two</option><option value="go">go</option></select></li>
                    <li lang="en"><span lang="pt-BR">Grupo</span> /ɑr/: <strong>car • park • garden • table</strong> &nbsp; <button type="button" class="listen-btn" data-say="car, park, garden, table"><span lang="pt-BR">▶ Ouvir</span></button> &nbsp; <select class="q" data-type="select" data-ans="table" aria-label="resposta"><option value="">—</option><option value="car">car</option><option value="park">park</option><option value="garden">garden</option><option value="table">table</option></select></li>
                    <li lang="en"><span lang="pt-BR">Grupo</span> /oʊ/: <strong>no • hello • coat • card</strong> &nbsp; <button type="button" class="listen-btn" data-say="no, hello, coat, card"><span lang="pt-BR">▶ Ouvir</span></button> &nbsp; <select class="q" data-type="select" data-ans="card" aria-label="resposta"><option value="">—</option><option value="no">no</option><option value="hello">hello</option><option value="coat">coat</option><option value="card">card</option></select></li>
                    <li lang="en"><span lang="pt-BR">Grupo</span> /u/: <strong>food • blue • afternoon • home</strong> &nbsp; <button type="button" class="listen-btn" data-say="food, blue, afternoon, home"><span lang="pt-BR">▶ Ouvir</span></button> &nbsp; <select class="q" data-type="select" data-ans="home" aria-label="resposta"><option value="">—</option><option value="food">food</option><option value="blue">blue</option><option value="afternoon">afternoon</option><option value="home">home</option></select></li>
                    <li lang="en"><span lang="pt-BR">Grupo</span> /ɑr/: <strong>are • start • Argentina • school</strong> &nbsp; <button type="button" class="listen-btn" data-say="are, start, Argentina, school"><span lang="pt-BR">▶ Ouvir</span></button> &nbsp; <select class="q" data-type="select" data-ans="school" aria-label="resposta"><option value="">—</option><option value="are">are</option><option value="start">start</option><option value="Argentina">Argentina</option><option value="school">school</option></select></li>
                  </ol>
                </div>

                <div class="ex">
                  <div class="ex-title">Parte B — Letra → Grupo de som do alfabeto</div>
                  <p class="ex-instr">Ouça cada letra e escolha o grupo vocálico ao qual ela pertence.</p>
                  <div class="word-grid">
                    <div class="word-row"><span class="word" lang="en">H</span> <button type="button" class="listen-btn" data-audio="audio/letters/h.mp3" data-say="H.">▶</button> <select class="q" data-type="select" data-ans="ei" data-show="/eɪ/ (A, train)" data-opts="alpha-sounds" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">G</span> <button type="button" class="listen-btn" data-audio="audio/letters/g.mp3" data-say="G.">▶</button> <select class="q" data-type="select" data-ans="i" data-show="/i/ (B, tree)" data-opts="alpha-sounds" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">J</span> <button type="button" class="listen-btn" data-audio="audio/letters/j.mp3" data-say="J.">▶</button> <select class="q" data-type="select" data-ans="ei" data-show="/eɪ/ (A, train)" data-opts="alpha-sounds" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">S</span> <button type="button" class="listen-btn" data-audio="audio/letters/s.mp3" data-say="S.">▶</button> <select class="q" data-type="select" data-ans="e" data-show="/ɛ/ (F, egg)" data-opts="alpha-sounds" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">Y</span> <button type="button" class="listen-btn" data-audio="audio/letters/y.mp3" data-say="Y.">▶</button> <select class="q" data-type="select" data-ans="ai" data-show="/aɪ/ (I, bike)" data-opts="alpha-sounds" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">W</span> <button type="button" class="listen-btn" data-audio="audio/letters/w.mp3" data-say="W.">▶</button> <select class="q" data-type="select" data-ans="u" data-show="/u/ (Q, boot)" data-opts="alpha-sounds" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">Z</span> <button type="button" class="listen-btn" data-audio="audio/letters/z.mp3" data-say="Z.">▶</button> <select class="q" data-type="select" data-ans="i" data-show="/i/ (B, tree)" data-opts="alpha-sounds" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">K</span> <button type="button" class="listen-btn" data-audio="audio/letters/k.mp3" data-say="K.">▶</button> <select class="q" data-type="select" data-ans="ei" data-show="/eɪ/ (A, train)" data-opts="alpha-sounds" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">X</span> <button type="button" class="listen-btn" data-audio="audio/letters/x.mp3" data-say="X.">▶</button> <select class="q" data-type="select" data-ans="e" data-show="/ɛ/ (F, egg)" data-opts="alpha-sounds" aria-label="resposta"></select></div>
                    <div class="word-row"><span class="word" lang="en">Q</span> <button type="button" class="listen-btn" data-audio="audio/letters/q.mp3" data-say="Q.">▶</button> <select class="q" data-type="select" data-ans="u" data-show="/u/ (Q, boot)" data-opts="alpha-sounds" aria-label="resposta"></select></div>
                  </div>
                </div>

                <div class="ex">
                  <div class="ex-title">Parte C — Ritmo das perguntas pessoais</div>
                  <p class="ex-instr">Ouça cada pergunta e clique nas palavras <strong>fortes</strong> (pronomes interrogativos, substantivos, adjetivos e verbos principais). Palavras gramaticais como <em>do, are, you, your</em> e <em>it</em> ficam fracas.</p>
                  <div class="sent-row" lang="en"><button type="button" class="listen-btn" data-say="What's your first name?">▶</button> <span class="q multi" data-type="multi" data-ans="1,3,4" data-show="WHAT'S + FIRST + NAME"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">What's</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">your</button><button type="button" class="chip" data-idx="3" aria-pressed="false" lang="en">first</button><button type="button" class="chip" data-idx="4" aria-pressed="false" lang="en">name?</button></span></div>
                  <div class="sent-row" lang="en"><button type="button" class="listen-btn" data-say="How do you spell it?">▶</button> <span class="q multi" data-type="multi" data-ans="1,4" data-show="HOW + SPELL"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">How</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">do</button><button type="button" class="chip" data-idx="3" aria-pressed="false" lang="en">you</button><button type="button" class="chip" data-idx="4" aria-pressed="false" lang="en">spell</button><button type="button" class="chip" data-idx="5" aria-pressed="false" lang="en">it?</button></span></div>
                  <div class="sent-row" lang="en"><button type="button" class="listen-btn" data-say="How old are you?">▶</button> <span class="q multi" data-type="multi" data-ans="1,2" data-show="HOW + OLD"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">How</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">old</button><button type="button" class="chip" data-idx="3" aria-pressed="false" lang="en">are</button><button type="button" class="chip" data-idx="4" aria-pressed="false" lang="en">you?</button></span></div>
                  <div class="sent-row" lang="en"><button type="button" class="listen-btn" data-say="What's your email address?">▶</button> <span class="q multi" data-type="multi" data-ans="1,3,4" data-show="WHAT'S + EMAIL + ADDRESS"><button type="button" class="chip" data-idx="1" aria-pressed="false" lang="en">What's</button><button type="button" class="chip" data-idx="2" aria-pressed="false" lang="en">your</button><button type="button" class="chip" data-idx="3" aria-pressed="false" lang="en">email</button><button type="button" class="chip" data-idx="4" aria-pressed="false" lang="en">address?</button></span></div>
                </div>

                <div class="panel-actions">
                  <button type="button" class="btn-action btn-primary submit-act">Enviar respostas</button>
                  <span class="single-attempt-note">Envio único: depois de enviar, não é possível alterar.</span>
                </div>
                <div class="result-box" role="status" hidden></div>
              </div>
            </article>

            <div class="empty-filter-msg">Nenhuma atividade encontrada para a habilidade selecionada.</div>
          </div>
          </section>
        </main>

        <nav class="lesson-pager" aria-label="Navegação entre lições">
          <a href="#/licao/1B" class="btn-action btn-secondary pager-btn">← Lição anterior (1B)</a>
          <a href="#/unidades" class="btn-action btn-primary pager-btn">Voltar às unidades →</a>
        </nav>

        <footer class="page-footer">Diffusion — Área do Aluno</footer>
      </div>
    </section>

    <!-- ==================== PROFESSOR: PAINEL (BLOCOS) ==================== -->
    <section class="view view-professor" data-view="professor" hidden>
      <div class="page-wrapper">
        <div class="teacher-header-row">
          <h1 class="view-heading" tabindex="-1">Painel do Professor</h1>
          <button type="button" class="btn-action btn-secondary btn-inline teacher-refresh-btn"><span aria-hidden="true">↻ </span>Atualizar</button>
        </div>
        <p class="professor-lead">Escolha uma área para começar.</p>
        <p id="teacher-hub-alert" class="warn-box" role="status" hidden></p>
        <main id="teacher-hub" class="teacher-hub-grid" aria-label="Áreas do professor"></main>
        <footer class="page-footer">Diffusion — Painel do Professor</footer>
      </div>
    </section>

    <!-- ==================== PROFESSOR: CADASTRAR ==================== -->
    <section class="view view-professor-cadastrar" data-view="professor-cadastrar" hidden>
      <div class="page-wrapper">
        <a href="#/professor" class="back-link">← Voltar ao painel</a>
        <div class="teacher-header-row">
          <h1 class="view-heading" tabindex="-1">Cadastrar novo aluno</h1>
          <button type="button" class="btn-action btn-secondary btn-inline teacher-refresh-btn"><span aria-hidden="true">↻ </span>Atualizar</button>
        </div>
        <p class="professor-lead">O sistema gera um código único (ex.: ALU-K7M9P) e um PIN de 6 números. Entregue os dois ao aluno: o PIN só aparece uma vez.</p>
        <main class="teacher-main">
          <section class="topic-box mb-14" aria-labelledby="new-student-h2">
            <h2 id="new-student-h2" class="teacher-box-h2">Dados do aluno</h2>
            <div class="topic-body">
              <form id="new-student-form" class="teacher-form" novalidate>
                <div class="field-group">
                  <label for="new-student-name">Nome completo</label>
                  <input type="text" id="new-student-name" minlength="2" maxlength="100" autocomplete="off" required>
                </div>
                <div class="field-group">
                  <label for="new-student-email">E-mail (opcional)</label>
                  <input type="email" id="new-student-email" maxlength="254" autocomplete="off">
                </div>
                <button type="submit" class="btn-action btn-primary">Cadastrar aluno</button>
                <p id="new-student-status" class="form-msg" role="status"></p>
              </form>
              <div id="new-student-credentials" class="credential-wrap" hidden></div>
            </div>
          </section>
        </main>
      </div>
    </section>

    <!-- ==================== PROFESSOR: MEUS ALUNOS ==================== -->
    <section class="view view-professor-alunos" data-view="professor-alunos" hidden>
      <div class="page-wrapper">
        <a href="#/professor" class="back-link">← Voltar ao painel</a>
        <div class="teacher-header-row">
          <h1 class="view-heading" tabindex="-1">Meus alunos</h1>
          <button type="button" class="btn-action btn-secondary btn-inline teacher-refresh-btn"><span aria-hidden="true">↻ </span>Atualizar</button>
        </div>
        <main class="teacher-main">
          <section class="topic-box mb-14" aria-labelledby="my-students-h2">
            <h2 id="my-students-h2" class="teacher-box-h2">Alunos cadastrados <span id="student-count"></span></h2>
            <div class="topic-body">
              <label for="student-search" class="sr-only">Pesquisar aluno</label>
              <input type="search" id="student-search" class="teacher-search" maxlength="100" placeholder="Pesquisar por nome ou código..." autocomplete="off">
              <p id="student-search-info" class="filter-info" aria-live="polite"></p>
              <ul id="teacher-student-list" class="teacher-student-list"></ul>
            </div>
          </section>
        </main>
      </div>
    </section>

    <!-- ==================== PROFESSOR: CORREÇÕES PENDENTES ==================== -->
    <section class="view view-professor-pendentes" data-view="professor-pendentes" hidden>
      <div class="page-wrapper">
        <a href="#/professor" class="back-link">← Voltar ao painel</a>
        <div class="teacher-header-row">
          <h1 class="view-heading" tabindex="-1">Correções pendentes</h1>
          <button type="button" class="btn-action btn-secondary btn-inline teacher-refresh-btn"><span aria-hidden="true">↻ </span>Atualizar</button>
        </div>
        <p id="pending-info" class="professor-lead" aria-live="polite"></p>
        <ul id="pending-list" class="teacher-student-list"></ul>
      </div>
    </section>

    <!-- ==================== PROFESSOR: GABARITOS ==================== -->
    <section class="view view-professor-gabaritos" data-view="professor-gabaritos" hidden>
      <div class="page-wrapper">
        <a href="#/professor" class="back-link">← Voltar ao painel</a>
        <div class="teacher-header-row">
          <h1 class="view-heading" tabindex="-1">Gabarito do Professor</h1>
          <button type="button" class="btn-action btn-secondary btn-inline teacher-refresh-btn"><span aria-hidden="true">↻ </span>Atualizar</button>
        </div>
        <p class="professor-lead">Respostas de apoio para as atividades feitas em aula.</p>
        <main class="teacher-main">
          <section class="topic-box mb-14" aria-labelledby="ref-1b6-heading">
            <h2 id="ref-1b6-heading" class="teacher-box-h2">Gabarito do Professor — 1B.6 (Cartão B: Convidados)</h2>
            <div class="topic-body">
              <p class="ex-instr">Use estes dados quando o aluno fizer as perguntas da atividade 1B.6 em aula (<em>Where's Hana from? Where in South Korea?</em>):</p>
              <div class="table-scroll">
                <table class="contractions" lang="en">
                  <thead>
                    <tr>
                      <th lang="pt-BR">Convidado</th>
                      <th lang="pt-BR">País (Country)</th>
                      <th lang="pt-BR">Cidade (City)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td><strong>Hana</strong></td>
                      <td>South Korea</td>
                      <td>Busan</td>
                    </tr>
                    <tr>
                      <td><strong>Pedro</strong></td>
                      <td>Mexico</td>
                      <td>Guadalajara</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </main>
      </div>
    </section>

    <!-- ==================== PROFESSOR: MINHA CONTA ==================== -->
    <section class="view view-professor-conta" data-view="professor-conta" hidden>
      <div class="page-wrapper">
        <a href="#/professor" class="back-link">← Voltar ao painel</a>
        <div class="teacher-header-row">
          <h1 class="view-heading" tabindex="-1">Minha conta</h1>
          <button type="button" class="btn-action btn-secondary btn-inline teacher-refresh-btn"><span aria-hidden="true">↻ </span>Atualizar</button>
        </div>
        <p id="account-info" class="professor-lead"></p>
        <main class="teacher-main">
          <section class="topic-box mb-14" aria-labelledby="pwd-h2">
            <h2 id="pwd-h2" class="teacher-box-h2">Trocar senha</h2>
            <div class="topic-body">
              <form id="change-password-form" class="teacher-form" novalidate>
                <div class="field-group">
                  <label for="cp-current">Senha atual</label>
                  <div class="pwd-field-wrap">
                    <input type="password" id="cp-current" autocomplete="current-password" required>
                    <button type="button" class="pwd-toggle-btn" aria-label="Mostrar senha atual" aria-pressed="false">Mostrar</button>
                  </div>
                </div>
                <div class="field-group">
                  <label for="cp-new">Nova senha (6 a 72 caracteres)</label>
                  <div class="pwd-field-wrap">
                    <input type="password" id="cp-new" minlength="6" autocomplete="new-password" required>
                    <button type="button" class="pwd-toggle-btn" aria-label="Mostrar nova senha" aria-pressed="false">Mostrar</button>
                  </div>
                </div>
                <div class="field-group">
                  <label for="cp-new2">Repita a nova senha</label>
                  <div class="pwd-field-wrap">
                    <input type="password" id="cp-new2" minlength="6" autocomplete="new-password" required>
                    <button type="button" class="pwd-toggle-btn" aria-label="Mostrar confirmação da nova senha" aria-pressed="false">Mostrar</button>
                  </div>
                </div>
                <button type="submit" class="btn-action btn-primary">Salvar nova senha</button>
                <p id="cp-status" class="form-msg" role="status"></p>
              </form>
            </div>
          </section>
          <section class="topic-box mb-14" aria-labelledby="rec-h2">
            <h2 id="rec-h2" class="teacher-box-h2">Chave de recuperação</h2>
            <div class="topic-body">
              <p id="recovery-state" class="ex-instr"></p>
              <p class="ex-instr">A chave permite redefinir a senha em "Esqueci minha senha". Ao gerar uma nova, a anterior deixa de funcionar.</p>
              <form id="recovery-key-form" class="teacher-form" novalidate>
                <div class="field-group">
                  <label for="rk-password">Confirme sua senha</label>
                  <div class="pwd-field-wrap">
                    <input type="password" id="rk-password" autocomplete="current-password" required>
                    <button type="button" class="pwd-toggle-btn" aria-label="Mostrar senha de confirmação" aria-pressed="false">Mostrar</button>
                  </div>
                </div>
                <button type="submit" class="btn-action btn-primary">Gerar nova chave</button>
                <p id="rk-status" class="form-msg" role="status"></p>
              </form>
              <div id="recovery-key-output" class="credential-wrap" hidden></div>
            </div>
          </section>
        </main>
      </div>
    </section>

    <!-- ==================== PROFESSOR: ALUNO (UNIDADES) ==================== -->
    <section class="view view-professor-aluno" data-view="professor-aluno" hidden>
      <div class="page-wrapper">
        <a href="#/professor/alunos" class="back-link">← Voltar para meus alunos</a>
        <div class="teacher-header-row">
          <h1 id="student-home-title" class="view-heading" tabindex="-1">Aluno</h1>
          <button type="button" class="btn-action btn-secondary btn-inline teacher-refresh-btn"><span aria-hidden="true">↻ </span>Atualizar</button>
        </div>
        <div id="student-home"></div>
      </div>
    </section>

    <!-- ==================== PROFESSOR: ALUNO (ASSUNTOS DA UNIDADE) ==================== -->
    <section class="view view-professor-aluno-unidade" data-view="professor-aluno-unidade" hidden>
      <div class="page-wrapper">
        <a id="student-unit-back" href="#/professor/alunos" class="back-link">← Voltar às unidades do aluno</a>
        <div class="teacher-header-row">
          <h1 id="student-unit-title" class="view-heading" tabindex="-1">Unidade</h1>
          <button type="button" class="btn-action btn-secondary btn-inline teacher-refresh-btn"><span aria-hidden="true">↻ </span>Atualizar</button>
        </div>
        <div id="student-unit"></div>
      </div>
    </section>

    <!-- ==================== PROFESSOR: ALUNO (ATIVIDADES DO ASSUNTO) ==================== -->
    <section class="view view-professor-aluno-licao" data-view="professor-aluno-licao" hidden>
      <div class="page-wrapper">
        <a id="student-lesson-back" href="#/professor/alunos" class="back-link">← Voltar aos assuntos</a>
        <div class="teacher-header-row">
          <h1 id="student-lesson-title" class="view-heading" tabindex="-1">Assunto</h1>
          <button type="button" class="btn-action btn-secondary btn-inline teacher-refresh-btn"><span aria-hidden="true">↻ </span>Atualizar</button>
        </div>
        <div id="student-lesson"></div>
      </div>
    </section>

    <!-- ==================== DIÁLOGO GLOBAL ACESSÍVEL ==================== -->
    <dialog id="app-dialog" class="app-dialog" aria-labelledby="app-dialog-title" aria-describedby="app-dialog-msg">
      <div class="app-dialog-box">
        <div id="app-dialog-title" class="app-dialog-title">Confirmação</div>
        <p id="app-dialog-msg" class="app-dialog-msg"></p>
        <div class="app-dialog-actions">
          <button type="button" id="app-dialog-cancel" class="btn-action btn-secondary">Cancelar</button>
          <button type="button" id="app-dialog-ok" class="btn-action btn-primary">Confirmar</button>
        </div>
      </div>
    </dialog>

    <!-- Banco de dados: cliente Supabase local fixado (@supabase/supabase-js@2.119.2) + configuração do projeto -->
    <script src="vendor/supabase.js" integrity="sha384-A97u3Qnt9GZHURO9YJZRe7VQgGUeFzcv6I1oIGnUTxQrCxnpQMwR0/G8F2zt9abZ" crossorigin="anonymous" defer></script>
    <script src="config.js" defer></script>
    <script src="script.js" defer></script>
  </body>
</html>
````
