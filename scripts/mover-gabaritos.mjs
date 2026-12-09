#!/usr/bin/env node
/**
 * Diffusion — move os gabaritos para o servidor.
 *
 * Uso:  npm run gabaritos      (ou: node scripts/mover-gabaritos.mjs)
 *
 * O que faz (idempotente — pode rodar quantas vezes quiser):
 *  1. Monta a FONTE DA VERDADE das respostas em
 *       conteudo-professor/gabarito-atividades.json
 *     a partir de src/data/gradingIndex.json (1ª execução) e de qualquer
 *     resposta que ainda esteja dentro de src/data/lessons/*.json
 *     (answers, show, hint, caseSensitive, checkPunct).
 *  2. Move src/data/gabaritos.json → conteudo-professor/gabaritos.json.
 *  3. Remove esses campos das lições em src/data/lessons/*.json
 *     (o que vai para o navegador deixa de ter qualquer resposta).
 *  4. Apaga src/data/gradingIndex.json.
 *  5. Gera supabase/gabaritos_dados.sql para rodar no SQL Editor
 *     (depois da migração 008).
 *
 * Para alterar uma resposta no futuro: edite
 * conteudo-professor/gabarito-atividades.json, rode o script de novo e
 * execute o novo gabaritos_dados.sql no Supabase.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const p = (...parts) => path.join(ROOT, ...parts);

const SRC_INDEX = p('src', 'data', 'gradingIndex.json');
const SRC_GAB = p('src', 'data', 'gabaritos.json');
const LESSONS_DIR = p('src', 'data', 'lessons');
const PRIV_DIR = p('conteudo-professor');
const PRIV_INDEX = p('conteudo-professor', 'gabarito-atividades.json');
const PRIV_GAB = p('conteudo-professor', 'gabaritos.json');
const OUT_SQL = p('supabase', 'gabaritos_dados.sql');

const ANSWER_FIELDS = ['answers', 'show', 'hint', 'caseSensitive', 'checkPunct'];

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const writeJson = (f, data, pretty = true) =>
  fs.writeFileSync(f, pretty ? `${JSON.stringify(data, null, 2)}\n` : JSON.stringify(data), 'utf8');

const avisos = [];
const aviso = (msg) => avisos.push(msg);

// ---------------------------------------------------------------- 1. índice
fs.mkdirSync(PRIV_DIR, { recursive: true });

let index;
if (fs.existsSync(PRIV_INDEX)) {
  index = readJson(PRIV_INDEX);
} else if (fs.existsSync(SRC_INDEX)) {
  index = readJson(SRC_INDEX);
} else {
  console.error(
    '✘ Não encontrei nem conteudo-professor/gabarito-atividades.json nem src/data/gradingIndex.json.',
  );
  process.exit(1);
}

const lessonFiles = fs
  .readdirSync(LESSONS_DIR)
  .filter((f) => /^[1-6][A-C]\.json$/.test(f))
  .sort();

let questoesComResposta = 0;
let licoesAlteradas = 0;

for (const file of lessonFiles) {
  const full = path.join(LESSONS_DIR, file);
  const lesson = readJson(full);
  let changed = false;

  for (const act of lesson.activities ?? []) {
    let entry = index[act.id];
    if (!entry) {
      entry = index[act.id] = {
        lesson: act.lesson,
        skill: act.skill,
        mode: act.mode,
        title: act.title,
        questions: [],
      };
      aviso(`Atividade ${act.id} não existia no índice; criada a partir da lição.`);
    }
    entry.lesson = act.lesson;
    entry.skill = act.skill;
    entry.mode = act.mode;

    (act.questions ?? []).forEach((q, i) => {
      const iq = (entry.questions[i] ??= { label: q.label, type: q.type });
      for (const f of ANSWER_FIELDS) {
        if (q[f] !== undefined) {
          iq[f] = q[f];
          delete q[f];
          changed = true;
        }
      }
    });

    if (entry.questions.length !== (act.questions ?? []).length) {
      aviso(
        `${act.id}: a lição tem ${(act.questions ?? []).length} questões e o gabarito tem ${entry.questions.length}.`,
      );
    }
    if (act.mode === 'graded') {
      entry.questions.forEach((q, i) => {
        if (!Array.isArray(q.answers) || q.answers.length === 0) {
          aviso(`${act.id} questão ${i}: atividade corrigida sem resposta cadastrada.`);
        } else {
          questoesComResposta++;
        }
      });
    }
  }

  if (changed) {
    writeJson(full, lesson, false); // as lições são minificadas no projeto
    licoesAlteradas++;
  }
}

writeJson(PRIV_INDEX, index);
if (fs.existsSync(SRC_INDEX)) fs.unlinkSync(SRC_INDEX);

// --------------------------------------------------------------- 2. gabaritos
if (fs.existsSync(SRC_GAB)) {
  if (!fs.existsSync(PRIV_GAB)) fs.renameSync(SRC_GAB, PRIV_GAB);
  else fs.unlinkSync(SRC_GAB);
}
const gabaritos = fs.existsSync(PRIV_GAB) ? readJson(PRIV_GAB) : null;
if (!gabaritos) aviso('conteudo-professor/gabaritos.json não encontrado; a página de gabaritos ficará vazia.');

// ------------------------------------------------- 3. checagem final de vazamento
for (const file of lessonFiles) {
  const txt = fs.readFileSync(path.join(LESSONS_DIR, file), 'utf8');
  if (/"(answers|show|hint|caseSensitive|checkPunct)"\s*:/.test(txt)) {
    console.error(`✘ ${file} ainda contém campos de resposta.`);
    process.exit(1);
  }
}

// ------------------------------------------------------------------- 4. SQL
const TAG = '$gab$';
const indexJson = JSON.stringify(index);
const gabJson = gabaritos ? JSON.stringify(gabaritos) : null;
if (indexJson.includes(TAG) || (gabJson && gabJson.includes(TAG))) {
  console.error(`✘ O conteúdo contém o delimitador ${TAG}; ajuste TAG no script.`);
  process.exit(1);
}

const sql = `-- =====================================================================
--  DIFFUSION — Carga dos gabaritos (GERADO por scripts/mover-gabaritos.mjs)
--  Não edite à mão: altere conteudo-professor/*.json e gere de novo.
--  Rode no SQL Editor DEPOIS da migração 008.
--  ⚠️ Contém todas as respostas: não coloque este arquivo em public/.
-- =====================================================================

BEGIN;

create temp table _gab_import on commit drop as
select ${TAG}${indexJson}${TAG}::jsonb as j;

insert into public.gabarito_atividades
       (atividade_id, codigo_licao, habilidade, modo, titulo, questoes, atualizado_em)
select t.k,
       t.v->>'lesson',
       t.v->>'skill',
       t.v->>'mode',
       coalesce(t.v->>'title', ''),
       coalesce(t.v->'questions', '[]'::jsonb),
       now()
  from _gab_import, jsonb_each(_gab_import.j) as t(k, v)
on conflict (atividade_id) do update
   set codigo_licao  = excluded.codigo_licao,
       habilidade    = excluded.habilidade,
       modo          = excluded.modo,
       titulo        = excluded.titulo,
       questoes      = excluded.questoes,
       atualizado_em = now();

delete from public.gabarito_atividades
 where atividade_id not in (select jsonb_object_keys(j) from _gab_import);
${
  gabJson
    ? `
insert into public.material_professor (chave, dados, atualizado_em)
values ('gabaritos', ${TAG}${gabJson}${TAG}::jsonb, now())
on conflict (chave) do update set dados = excluded.dados, atualizado_em = now();
`
    : ''
}
-- Recalcula a correção das atividades já entregues com o gabarito atual.
select public._recalcular_correcoes() as atividades_recorrigidas;

COMMIT;

-- Conferência: ${Object.keys(index).length} atividades, ${questoesComResposta} questões corrigidas automaticamente.
SELECT modo, count(*) AS atividades FROM public.gabarito_atividades GROUP BY modo ORDER BY modo;
`;

fs.writeFileSync(OUT_SQL, sql, 'utf8');

// ---------------------------------------------------------------- resumo
console.log('✔ Gabaritos movidos para o servidor.');
console.log(`  • Atividades no gabarito: ${Object.keys(index).length}`);
console.log(`  • Questões com correção automática: ${questoesComResposta}`);
console.log(`  • Lições limpas nesta execução: ${licoesAlteradas}`);
console.log(`  • SQL gerado: ${path.relative(ROOT, OUT_SQL)} (${(sql.length / 1024).toFixed(0)} KB)`);
if (avisos.length) {
  console.log(`\n⚠ ${avisos.length} aviso(s):`);
  avisos.slice(0, 30).forEach((a) => console.log(`  - ${a}`));
  if (avisos.length > 30) console.log(`  … e mais ${avisos.length - 30}.`);
}
