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
