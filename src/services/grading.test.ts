import { describe, expect, it } from 'vitest';
import type { ServerGrading } from '@/types';
import {
  computeActivityScore,
  isQuestionCorrect,
  norm,
  summarizeServerGrading,
} from './grading';

/*
 * Os casos de `norm` espelham a função SQL public._normalizar_resposta
 * (migração 008). Se um teste daqui mudar, a função SQL precisa mudar junto.
 */

describe('norm', () => {
  it('trata entrada vazia, nula ou indefinida como string vazia', () => {
    expect(norm('')).toBe('');
    expect(norm(undefined as unknown as string)).toBe('');
    expect(norm(null as unknown as string)).toBe('');
  });

  it('converte para minúsculas por padrão', () => {
    expect(norm('Hello World')).toBe('hello world');
  });

  it('preserva maiúsculas quando caseSensitive = true', () => {
    expect(norm('Hello World', true)).toBe('Hello World');
  });

  it('remove espaços nas pontas e colapsa espaços internos (inclui tab e quebra de linha)', () => {
    expect(norm('  I   am\t\na  student  ')).toBe('i am a student');
  });

  it.each([
    ['It\u2019s', "it's"], // ’ apóstrofo tipográfico
    ['It\u2018s', "it's"], // ‘
    ['It`s', "it's"], // crase
    ['It\u00B4s', "it's"], // acento agudo isolado
  ])('unifica apóstrofos: %s → %s', (input, expected) => {
    expect(norm(input)).toBe(expected);
  });

  it('remove acentos (NFD)', () => {
    expect(norm('Café São Tomé')).toBe('cafe sao tome');
    expect(norm('Ação', true)).toBe('Acao');
  });

  it.each(['.', '?', '!'])('remove UM "%s" final quando checkPunct = false', (p) => {
    expect(norm(`Hello${p}`)).toBe('hello');
  });

  it('remove só o último sinal de pontuação, não vários', () => {
    expect(norm('Why??')).toBe('why?');
    expect(norm('Wait...')).toBe('wait..');
  });

  it('não remove pontuação do meio nem vírgula final', () => {
    expect(norm('Mr. Smith')).toBe('mr. smith');
    expect(norm('Hello,')).toBe('hello,');
  });

  it('remove a pontuação final mesmo com espaço antes dela (trim acontece primeiro)', () => {
    expect(norm('Hello .  ')).toBe('hello ');
  });

  it('mantém a pontuação quando checkPunct = true', () => {
    expect(norm('Hello.', false, true)).toBe('hello.');
    expect(norm('Hello', false, true)).toBe('hello');
  });

  it('combina todas as regras', () => {
    expect(norm('  It\u2019s   Café! ')).toBe("it's cafe");
  });
});

describe('isQuestionCorrect', () => {
  it('aceita resposta igual após normalização', () => {
    expect(isQuestionCorrect({ answers: ["I'm fine"] }, '  i\u2019m FINE. ')).toBe(true);
  });

  it('aceita qualquer uma das respostas cadastradas', () => {
    const q = { answers: ["I'm", 'I am'] };
    expect(isQuestionCorrect(q, 'I am')).toBe(true);
    expect(isQuestionCorrect(q, "I'm")).toBe(true);
    expect(isQuestionCorrect(q, 'Im')).toBe(false);
  });

  it('rejeita resposta diferente', () => {
    expect(isQuestionCorrect({ answers: ['T'] }, 'F')).toBe(false);
  });

  it('sem respostas cadastradas, nunca é correta (nem com valor vazio)', () => {
    expect(isQuestionCorrect({}, '')).toBe(false);
    expect(isQuestionCorrect({ answers: [] }, 'qualquer')).toBe(false);
  });

  it('resposta em branco do aluno é errada', () => {
    expect(isQuestionCorrect({ answers: ['Monday'] }, '')).toBe(false);
    expect(isQuestionCorrect({ answers: ['Monday'] }, '   ')).toBe(false);
  });

  it('respeita caseSensitive', () => {
    const q = { answers: ['London'], caseSensitive: true };
    expect(isQuestionCorrect(q, 'London')).toBe(true);
    expect(isQuestionCorrect(q, 'london')).toBe(false);
  });

  it('respeita checkPunct', () => {
    const q = { answers: ['Hello.'], checkPunct: true };
    expect(isQuestionCorrect(q, 'Hello.')).toBe(true);
    expect(isQuestionCorrect(q, 'Hello')).toBe(false);
  });

  it('normaliza a resposta cadastrada também (não só a do aluno)', () => {
    expect(isQuestionCorrect({ answers: ['  Café! '] }, 'cafe')).toBe(true);
  });
});

describe('computeActivityScore', () => {
  const questions = [{ answers: ['T'] }, { answers: ['F'] }, { answers: ['Monday'] }];

  it('conta acertos e total', () => {
    expect(computeActivityScore(questions, ['T', 'T', 'monday'])).toEqual({
      score: 2,
      total: 3,
      autoScore: 2,
      adjusted: false,
    });
  });

  it('trata respostas ausentes como erradas', () => {
    expect(computeActivityScore(questions, ['T'])).toMatchObject({ score: 1, total: 3 });
    expect(computeActivityScore(questions, [])).toMatchObject({ score: 0, total: 3 });
  });

  it('ignora respostas extras além do número de questões', () => {
    expect(computeActivityScore(questions, ['T', 'F', 'Monday', 'extra'])).toMatchObject({
      score: 3,
      total: 3,
    });
  });

  it('atividade sem questões dá 0/0', () => {
    expect(computeActivityScore([], ['x'])).toEqual({
      score: 0,
      total: 0,
      autoScore: 0,
      adjusted: false,
    });
  });

  it('nota do professor substitui a automática e marca adjusted', () => {
    expect(computeActivityScore(questions, ['T', 'T', 'T'], 3)).toEqual({
      score: 3,
      total: 3,
      autoScore: 1,
      adjusted: true,
    });
  });

  it('nota do professor igual à automática não marca adjusted', () => {
    expect(computeActivityScore(questions, ['T', 'F', 'x'], 2)).toMatchObject({
      score: 2,
      adjusted: false,
    });
  });

  it('nota do professor 0 é válida (não é tratada como ausente)', () => {
    expect(computeActivityScore(questions, ['T', 'F', 'Monday'], 0)).toMatchObject({
      score: 0,
      autoScore: 3,
      adjusted: true,
    });
  });

  it.each([
    [10, 3],
    [-2, 0],
  ])('limita a nota do professor ao intervalo 0..total (%d → %d)', (teacher, expected) => {
    expect(computeActivityScore(questions, [], teacher).score).toBe(expected);
  });

  it.each([null, undefined, Number.NaN, Number.POSITIVE_INFINITY])(
    'ignora nota do professor inválida (%s)',
    (teacher) => {
      expect(computeActivityScore(questions, ['T', 'F'], teacher)).toMatchObject({
        score: 2,
        adjusted: false,
      });
    },
  );
});

describe('summarizeServerGrading', () => {
  const correcao: ServerGrading = {
    score: 7,
    total: 10,
    itens: [],
  };

  it('usa score e total vindos do servidor', () => {
    expect(summarizeServerGrading(correcao, 99)).toEqual({
      score: 7,
      total: 10,
      autoScore: 7,
      adjusted: false,
      pending: false,
    });
  });

  it.each([null, undefined])(
    'sem correção (%s): pending, nota 0 e total de fallback',
    (c) => {
      expect(summarizeServerGrading(c, 5)).toEqual({
        score: 0,
        total: 5,
        autoScore: 0,
        adjusted: false,
        pending: true,
      });
    },
  );

  it('nota do professor substitui a do servidor e marca adjusted', () => {
    expect(summarizeServerGrading(correcao, 10, 9)).toMatchObject({
      score: 9,
      autoScore: 7,
      adjusted: true,
      pending: false,
    });
  });

  it('nota do professor igual à do servidor não marca adjusted', () => {
    expect(summarizeServerGrading(correcao, 10, 7)).toMatchObject({ score: 7, adjusted: false });
  });

  it('nota do professor sem correção do servidor: usa a nota, mas não marca adjusted', () => {
    expect(summarizeServerGrading(null, 5, 4)).toEqual({
      score: 4,
      total: 5,
      autoScore: 0,
      adjusted: false,
      pending: true,
    });
  });

  it('limita a nota do professor ao total do servidor', () => {
    expect(summarizeServerGrading(correcao, 99, 50).score).toBe(10);
    expect(summarizeServerGrading(correcao, 99, -1).score).toBe(0);
  });

  it('ignora nota do professor inválida', () => {
    expect(summarizeServerGrading(correcao, 10, Number.NaN)).toMatchObject({
      score: 7,
      adjusted: false,
    });
  });

  it('usa fallback quando o servidor manda total/score em formato inesperado', () => {
    const quebrada = { score: '7', total: null, itens: [] } as unknown as ServerGrading;
    expect(summarizeServerGrading(quebrada, 4)).toMatchObject({
      score: 0,
      total: 4,
      pending: false,
    });
  });
});
