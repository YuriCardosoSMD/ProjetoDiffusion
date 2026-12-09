-- =====================================================================
--  DIFFUSION — Migração 009: Sessão do aluno mais curta (com renovação)
--
--  Antes: toda sessão (aluno e professor) valia 30 dias fixos.
--  Agora:
--   - ALUNO: expira após 7 DIAS SEM USO. Cada uso renova o prazo
--     (no máximo 1 gravação por hora), até o limite absoluto de
--     30 DIAS desde o login — depois disso, precisa entrar de novo.
--   - PROFESSOR: sem mudança (30 dias desde o login).
--
--  Os prazos ficam em UM lugar: public._prazos_sessao(). Para mudar,
--  edite só essa função e rode-a de novo no SQL Editor.
--
--  Nenhuma mudança no front-end é necessária: quando a sessão vence, o
--  servidor responde SESSAO_INVALIDA e o app já pausa a fila offline,
--  pede novo login e retoma o envio sem perder dados.
--
--  Pré-requisito: migrações até a 008 aplicadas.
--  Segura e idempotente: não apaga dados; só encurta sessões de aluno
--  que estejam abertas há mais tempo que o novo limite.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 1. PRAZOS (ajuste aqui)
-- ---------------------------------------------------------------------
create or replace function public._prazos_sessao(p_papel text,
                                                 out ociosidade interval,
                                                 out maximo     interval)
language sql
immutable
set search_path = public
as $$
  select case p_papel when 'student' then interval '7 days'  else interval '30 days' end,
         case p_papel when 'student' then interval '30 days' else interval '30 days' end;
$$;

-- Novo vencimento: o menor entre (agora + ociosidade) e (login + máximo).
create or replace function public._vencimento_sessao(p_papel text, p_criado_em timestamptz)
returns timestamptz
language sql
stable
set search_path = public
as $$
  select least(now() + p.ociosidade, p_criado_em + p.maximo)
    from public._prazos_sessao(p_papel) p;
$$;

-- ---------------------------------------------------------------------
-- 2. VENCIMENTO DEFINIDO NA CRIAÇÃO (vale para todos os logins:
--    aluno_login, professor_login, cadastro e redefinição de senha)
-- ---------------------------------------------------------------------
create or replace function public._sessoes_definir_vencimento()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.criado_em := coalesce(new.criado_em, now());
  new.expira_em := public._vencimento_sessao(new.papel, new.criado_em);
  return new;
end;
$$;

drop trigger if exists sessoes_definir_vencimento on public.sessoes;
create trigger sessoes_definir_vencimento
  before insert on public.sessoes
  for each row execute function public._sessoes_definir_vencimento();

-- ---------------------------------------------------------------------
-- 3. VALIDAÇÃO + RENOVAÇÃO POR USO
--    Passa a ser VOLATILE porque pode gravar o novo vencimento.
--    Só grava quando o prazo avançaria mais de 1 hora (evita uma
--    escrita a cada salvamento de rascunho/atividade).
-- ---------------------------------------------------------------------
create or replace function public._exigir_sessao(p_token text, p_papel text)
returns public.sessoes
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v       public.sessoes;
  v_novo  timestamptz;
begin
  if p_token is null or p_token = '' then
    raise exception 'SESSAO_INVALIDA';
  end if;

  select * into v from public.sessoes
   where token_hash = public._hash_token(p_token) and expira_em > now();
  if not found or (p_papel is not null and v.papel <> p_papel) then
    raise exception 'SESSAO_INVALIDA';
  end if;

  v_novo := public._vencimento_sessao(v.papel, v.criado_em);
  if v_novo > v.expira_em + interval '1 hour' then
    update public.sessoes
       set expira_em = v_novo
     where token_hash = v.token_hash;
    v.expira_em := v_novo;
  end if;

  return v;
end;
$$;

-- RPCs que chamam _exigir_sessao e estavam marcadas como STABLE precisam
-- ser VOLATILE para que a renovação seja gravada de forma confiável.
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as assinatura
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.provolatile <> 'v'
       and p.proname <> '_exigir_sessao'
       and p.prosrc like '%\_exigir\_sessao%'
  loop
    execute format('alter function %s volatile', r.assinatura);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. AJUSTA SESSÕES JÁ ABERTAS
--    Aluno: passa a valer no máximo 7 dias a partir de agora (sem
--    ultrapassar 30 dias desde o login). Sessões além do limite absoluto
--    vencem já; o aluno só precisa entrar de novo.
-- ---------------------------------------------------------------------
update public.sessoes
   set expira_em = least(expira_em, public._vencimento_sessao(papel, criado_em))
 where papel = 'student';

delete from public.sessoes where expira_em <= now();

-- ---------------------------------------------------------------------
-- 5. PERMISSÕES (funções internas: só via outras RPCs)
-- ---------------------------------------------------------------------
revoke all on function
  public._prazos_sessao(text),
  public._vencimento_sessao(text, timestamptz),
  public._sessoes_definir_vencimento(),
  public._exigir_sessao(text, text)
from public, anon, authenticated;

COMMIT;

-- =====================================================================
--  CONSULTAS DE VERIFICAÇÃO (somente SELECT)
-- =====================================================================

-- 1. Prazos configurados (aluno: 7 dias / 30 dias; professor: 30 / 30):
SELECT 'student' AS papel, * FROM public._prazos_sessao('student')
UNION ALL
SELECT 'teacher', * FROM public._prazos_sessao('teacher');

-- 2. Nenhuma sessão de aluno deve vencer daqui a mais de 7 dias (esperado: 0):
SELECT count(*) AS sessoes_aluno_acima_do_limite
  FROM public.sessoes
 WHERE papel = 'student' AND expira_em > now() + interval '7 days' + interval '1 minute';

-- 3. Nenhuma RPC que valida sessão pode continuar STABLE (esperado: 0 linhas):
SELECT p.oid::regprocedure AS funcao_ainda_stable
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.provolatile <> 'v' AND p.prosrc LIKE '%\_exigir\_sessao%';

-- 4. Anon não pode chamar as funções internas (tudo false):
SELECT has_function_privilege('anon', 'public._exigir_sessao(text, text)', 'execute')                 AS anon_exigir_sessao,
       has_function_privilege('anon', 'public._vencimento_sessao(text, timestamptz)', 'execute')    AS anon_vencimento;
