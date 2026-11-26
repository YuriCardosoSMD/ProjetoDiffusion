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
