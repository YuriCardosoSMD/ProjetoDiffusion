-- =====================================================================
--  DIFFUSION — Migração 008: Correção automática no servidor
--
--  Objetivo: o gabarito deixa de ser enviado ao navegador do aluno.
--   - As respostas passam a ficar em `gabarito_atividades` (sem acesso
--     direto por anon/authenticated; só via RPC security definer).
--   - `aluno_salvar` corrige a atividade no envio final e grava o resultado
--     em `estado.correcao` = { score, total, itens: [{ ok, esperado?, dica? }] }.
--     O "esperado"/"dica" só aparece para as questões erradas e só DEPOIS
--     do envio (done = true), como já acontecia na interface.
--   - `aluno_verificar` substitui o "Verificar (prática)" feito no navegador:
--     devolve só { score, total } e marca `checked` (uso único, no servidor).
--   - O professor recebe o índice de correção e o gabarito consolidado por
--     RPC (`professor_indice_correcao`, `professor_gabaritos`).
--
--  Pré-requisito: schema.sql atualizado (ou migrações até a 007 aplicadas).
--  Segura e idempotente: não apaga dados de alunos nem de professores.
--
--  ORDEM DE EXECUÇÃO
--   1. Esta migração (008).
--   2. supabase/gabaritos_dados.sql  (gerado por `npm run gabaritos`):
--      carrega os gabaritos e recalcula a correção das atividades já
--      entregues.
--   3. Só então publique o front-end novo.
--  Instalação nova: schema.sql → 008 → gabaritos_dados.sql → seed.sql.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 1. TABELAS (acesso somente via RPC)
-- ---------------------------------------------------------------------
create table if not exists public.gabarito_atividades (
  atividade_id  text primary key,
  codigo_licao  text not null,
  habilidade    text not null,
  modo          text not null,
  titulo        text not null default '',
  questoes      jsonb not null default '[]'::jsonb,
  atualizado_em timestamptz not null default now(),
  constraint gabarito_atividades_id_chk    check (atividade_id ~ '^[0-9][A-Z]-[0-9]+$'),
  constraint gabarito_atividades_licao_chk check (codigo_licao ~ '^[0-9][A-Z]$'),
  constraint gabarito_atividades_modo_chk  check (modo in ('graded', 'open', 'practice')),
  constraint gabarito_atividades_q_chk     check (jsonb_typeof(questoes) = 'array')
);

alter table public.gabarito_atividades enable row level security;
revoke all on public.gabarito_atividades from anon, authenticated;

-- Material de apoio exclusivo do professor (ex.: chave 'gabaritos').
create table if not exists public.material_professor (
  chave         text primary key,
  dados         jsonb not null,
  atualizado_em timestamptz not null default now()
);

alter table public.material_professor enable row level security;
revoke all on public.material_professor from anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. NORMALIZAÇÃO — espelho exato de `norm()` em src/services/grading.ts
--    1) ‘ ’ ` ´  →  '
--    2) espaços repetidos → 1 espaço; trim
--    3) sem checkPunct: remove UM . ? ! no final
--    4) remove acentos (NFD + marcas combinantes U+0300–U+036F)
--    5) sem caseSensitive: minúsculas
-- ---------------------------------------------------------------------
create or replace function public._normalizar_resposta(p_texto text, p_cs boolean, p_pontuacao boolean)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  s text;
begin
  s := coalesce(p_texto, '');
  s := regexp_replace(s, '[\u2018\u2019`\u00b4]', '''', 'g');
  s := regexp_replace(s, '[\s\u00a0]+', ' ', 'g');
  s := btrim(s);
  if not coalesce(p_pontuacao, false) then
    s := regexp_replace(s, '[.?!]$', '');
  end if;
  s := regexp_replace(normalize(s, NFD), '[\u0300-\u036f]', '', 'g');
  if not coalesce(p_cs, false) then
    s := lower(s);
  end if;
  return s;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. CORREÇÃO DE UMA ATIVIDADE
--    Retorna null quando a atividade não é 'graded' ou não tem gabarito.
-- ---------------------------------------------------------------------
create or replace function public._corrigir_atividade(p_atividade text, p_vals jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_questoes jsonb;
  v_modo     text;
  v_q        jsonb;
  v_total    int;
  v_score    int := 0;
  v_val      text;
  v_cs       boolean;
  v_pont     boolean;
  v_ok       boolean;
  v_itens    jsonb := '[]'::jsonb;
begin
  select questoes, modo into v_questoes, v_modo
    from public.gabarito_atividades
   where atividade_id = p_atividade;

  if not found or v_modo <> 'graded' then
    return null;
  end if;

  v_total := jsonb_array_length(v_questoes);

  for i in 0 .. v_total - 1 loop
    v_q := v_questoes -> i;

    v_val := case
               when jsonb_typeof(p_vals) = 'array' and jsonb_typeof(p_vals -> i) = 'string'
               then p_vals ->> i
               else ''
             end;

    v_cs   := coalesce((v_q ->> 'caseSensitive')::boolean, false);
    v_pont := coalesce((v_q ->> 'checkPunct')::boolean, false);

    select exists (
      select 1
        from jsonb_array_elements_text(
               case when jsonb_typeof(v_q -> 'answers') = 'array' then v_q -> 'answers' else '[]'::jsonb end
             ) as a(resp)
       where public._normalizar_resposta(a.resp, v_cs, v_pont)
             = public._normalizar_resposta(v_val, v_cs, v_pont)
    ) into v_ok;

    if v_ok then
      v_score := v_score + 1;
      v_itens := v_itens || jsonb_build_array(jsonb_build_object('ok', true));
    else
      v_itens := v_itens || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
                   'ok',       false,
                   'esperado', coalesce(nullif(v_q ->> 'show', ''), v_q -> 'answers' ->> 0, ''),
                   'dica',     nullif(v_q ->> 'hint', ''))));
    end if;
  end loop;

  return jsonb_build_object('score', v_score, 'total', v_total, 'itens', v_itens);
end;
$$;

-- ---------------------------------------------------------------------
-- 4. ALUNO: SALVAR (agora corrige no envio final)
--    Igual à versão da 007, com duas mudanças:
--     - descarta `correcao` vinda do navegador;
--     - quando done = true, calcula e grava `correcao` no servidor.
-- ---------------------------------------------------------------------
create or replace function public.aluno_salvar(p_token text, p_licao text, p_atividade text, p_estado jsonb)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  v          public.sessoes;
  v_antigo   jsonb;
  v_novo     jsonb;
  v_done     boolean;
  v_correcao jsonb;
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
                      'teacherConfirmed', 'reviewedAt', 'submittedAt', 'correcao'])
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
    v_correcao := public._corrigir_atividade(p_atividade, v_novo->'vals');
    if v_correcao is not null then
      v_novo := v_novo || jsonb_build_object('correcao', v_correcao);
    end if;
  end if;

  insert into public.estados_atividades (aluno_id, codigo_licao, atividade_id, estado, atualizado_em)
  values (v.aluno_id, p_licao, p_atividade, v_novo, now())
  on conflict (aluno_id, codigo_licao, atividade_id)
  do update set estado = excluded.estado, atualizado_em = now();
end;
$$;

-- ---------------------------------------------------------------------
-- 5. ALUNO: VERIFICAR (prática) — uso único por atividade, controlado aqui
--    Devolve apenas a contagem de acertos; nunca as respostas.
-- ---------------------------------------------------------------------
create or replace function public.aluno_verificar(p_token text, p_licao text, p_atividade text, p_vals jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v         public.sessoes;
  v_licao   text;
  v_antigo  jsonb;
  v_res     jsonb;
begin
  v := public._exigir_sessao(p_token, 'student');
  if p_licao is null or p_atividade is null
     or p_licao !~ '^[0-9][A-Z]$' or p_atividade !~ '^[0-9][A-Z]-[0-9]+$' then
    raise exception 'ATIVIDADE_INVALIDA';
  end if;
  if p_vals is null or jsonb_typeof(p_vals) <> 'array' then
    raise exception 'ESTADO_INVALIDO';
  end if;
  if pg_column_size(p_vals) > 65536 then
    raise exception 'ESTADO_GRANDE';
  end if;
  if public._tam_max_str_jsonb(p_vals) > 10000 then
    raise exception 'TEXTO_LONGO';
  end if;

  select codigo_licao into v_licao
    from public.gabarito_atividades
   where atividade_id = p_atividade and modo = 'graded';
  if not found or v_licao <> p_licao then
    raise exception 'GABARITO_NAO_ENCONTRADO';
  end if;

  -- Serializa verificações simultâneas do mesmo aluno/atividade.
  perform pg_advisory_xact_lock(hashtext(v.aluno_id::text || ':' || p_atividade));

  select estado into v_antigo from public.estados_atividades
   where aluno_id = v.aluno_id and codigo_licao = p_licao and atividade_id = p_atividade
   for update;

  if v_antigo is not null and coalesce(v_antigo->'done' = 'true'::jsonb, false) then
    raise exception 'ATIVIDADE_JA_ENVIADA';
  end if;
  if v_antigo is not null and coalesce(v_antigo->'checked' = 'true'::jsonb, false) then
    raise exception 'VERIFICACAO_JA_USADA';
  end if;

  v_res := public._corrigir_atividade(p_atividade, p_vals);

  insert into public.estados_atividades (aluno_id, codigo_licao, atividade_id, estado, atualizado_em)
  values (v.aluno_id, p_licao, p_atividade, jsonb_build_object('done', false, 'checked', true), now())
  on conflict (aluno_id, codigo_licao, atividade_id)
  do update set estado = public.estados_atividades.estado || jsonb_build_object('checked', true),
                atualizado_em = now();

  return jsonb_build_object('score', v_res->'score', 'total', v_res->'total');
end;
$$;

-- ---------------------------------------------------------------------
-- 6. PROFESSOR: índice de correção e gabarito consolidado
-- ---------------------------------------------------------------------
create or replace function public.professor_indice_correcao(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v public.sessoes;
begin
  v := public._exigir_sessao(p_token, 'teacher');
  return coalesce(
    (select jsonb_object_agg(
              atividade_id,
              jsonb_build_object(
                'lesson',    codigo_licao,
                'skill',     habilidade,
                'mode',      modo,
                'title',     titulo,
                'questions', questoes))
       from public.gabarito_atividades),
    '{}'::jsonb);
end;
$$;

create or replace function public.professor_gabaritos(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v public.sessoes;
begin
  v := public._exigir_sessao(p_token, 'teacher');
  return (select dados from public.material_professor where chave = 'gabaritos');
end;
$$;

-- ---------------------------------------------------------------------
-- 7. ADMIN: recalcula `correcao` de todas as atividades entregues
--    (rodado por gabaritos_dados.sql; útil também após corrigir um gabarito)
-- ---------------------------------------------------------------------
create or replace function public._recalcular_correcoes()
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare
  v_qtd integer;
begin
  update public.estados_atividades e
     set estado = e.estado || jsonb_build_object('correcao', c.correcao)
    from (
      select aluno_id, codigo_licao, atividade_id,
             public._corrigir_atividade(atividade_id, estado->'vals') as correcao
        from public.estados_atividades
       where coalesce(estado->'done' = 'true'::jsonb, false)
    ) c
   where e.aluno_id = c.aluno_id
     and e.codigo_licao = c.codigo_licao
     and e.atividade_id = c.atividade_id
     and c.correcao is not null;
  get diagnostics v_qtd = row_count;
  return v_qtd;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. PERMISSÕES
-- ---------------------------------------------------------------------
revoke all on function
  public._normalizar_resposta(text, boolean, boolean),
  public._corrigir_atividade(text, jsonb),
  public._recalcular_correcoes()
from public, anon, authenticated;

revoke all on function
  public.aluno_verificar(text, text, text, jsonb),
  public.professor_indice_correcao(text),
  public.professor_gabaritos(text)
from public;

grant execute on function
  public.aluno_salvar(text, text, text, jsonb),
  public.aluno_verificar(text, text, text, jsonb),
  public.professor_indice_correcao(text),
  public.professor_gabaritos(text)
to anon, authenticated;

COMMIT;

-- =====================================================================
--  CONSULTAS DE VERIFICAÇÃO (somente SELECT)
-- =====================================================================

-- 1. A normalização deve bater com o front (todas as colunas = true):
SELECT public._normalizar_resposta('  It’s   Café! ', false, false) = 'it''s cafe' AS apostrofo_acento_pontuacao,
       public._normalizar_resposta('Hello.', false, true)          = 'hello.'    AS mantem_pontuacao,
       public._normalizar_resposta('Hello', true, false)           = 'Hello'     AS respeita_maiusculas,
       public._normalizar_resposta('Why??', false, false)          = 'why?'      AS remove_so_um_sinal;

-- 2. Anon NÃO pode ler as tabelas nem chamar as funções internas (tudo false):
SELECT has_table_privilege('anon', 'public.gabarito_atividades', 'select')                       AS anon_le_gabarito,
       has_table_privilege('anon', 'public.material_professor', 'select')                        AS anon_le_material,
       has_function_privilege('anon', 'public._corrigir_atividade(text, jsonb)', 'execute')      AS anon_corrige_direto,
       has_function_privilege('anon', 'public._recalcular_correcoes()', 'execute')               AS anon_recalcula;

-- 3. Depois de rodar gabaritos_dados.sql: quantidade de atividades por modo
--    (esperado no conteúdo atual: graded 110, open 18, practice 36):
SELECT modo, count(*) FROM public.gabarito_atividades GROUP BY modo ORDER BY modo;
