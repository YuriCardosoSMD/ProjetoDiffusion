import type { ActivityMode, Skill } from './index';

export type LessonCode =
  | '1A' | '1B' | '1C'
  | '2A' | '2B' | '2C'
  | '3A' | '3B' | '3C'
  | '4A' | '4B' | '4C'
  | '5A' | '5B' | '5C'
  | '6A' | '6B' | '6C';

/* ---------- Árvore de conteúdo (renderização pura em React, sem HTML cru) ---------- */
export interface TextNode {
  type: 'text';
  text: string;
}

export type ElementTag =
  | 'p' | 'div' | 'span' | 'strong' | 'em' | 'br' | 'ol' | 'ul' | 'li'
  | 'table' | 'thead' | 'tbody' | 'tr' | 'th' | 'td'
  | 'h3' | 'code';

export interface ElementNode {
  type: 'element';
  tag: ElementTag;
  /** Classes semânticas de layout (separadas por espaço). */
  variant?: string;
  lang?: string;
  colSpan?: number;
  rowSpan?: number;
  /** Atributo `start` de listas ordenadas. */
  start?: number;
  children?: ContentNode[];
}

export interface VisualNode {
  type: 'visual';
  src: string;
  alt: string;
  icon?: string;
  caption?: ContentNode[];
}

export interface DetailsNode {
  type: 'details';
  variant: 'dict' | 'mini' | 'support';
  summary: string;
  children: ContentNode[];
}

export interface AudioNode {
  type: 'audio';
  label: string;
  say: string;
  audioSrc?: string;
}

export interface QuestionSlotNode {
  type: 'question';
  /** Aponta para `activity.questions[index]`. */
  index: number;
}

export interface ChecklistNode {
  type: 'checklist';
  items: Array<{ index: number; label: string }>;
}

export interface AfterSubmitNode {
  type: 'afterSubmit';
  children: ContentNode[];
}

export type ContentNode =
  | TextNode
  | ElementNode
  | VisualNode
  | DetailsNode
  | AudioNode
  | QuestionSlotNode
  | ChecklistNode
  | AfterSubmitNode;

/* ---------- Questões ---------- */
export type QuestionType = 'text' | 'select' | 'radio' | 'stress' | 'multi' | 'textarea';

export interface QuestionOption {
  value: string;
  label: string;
  lang?: string;
}

export interface QuestionChip {
  idx: string;
  label: string;
}

export interface QuestionDef {
  /** Posição exata 0..N-1 no `.activity-panel` (compatível com `vals[]` salvo no Supabase). */
  index: number;
  type: QuestionType;
  label: string;
  /*
   * Respostas, `show`, `hint`, `caseSensitive` e `checkPunct` NÃO existem mais
   * nas lições: ficam no Supabase (gabarito_atividades). Ver GradingQuestion.
   */
  optsKey?: string;
  options?: QuestionOption[];
  chips?: QuestionChip[];
  placeholder?: string;
  maxLength?: number;
  rows?: number;
  widthClass?: string;
  lang?: string;
}

/* ---------- Atividades e lições ---------- */
export interface ActivityPart {
  title: string;
  instruction?: ContentNode[];
  content: ContentNode[];
}

export interface ActivityData {
  id: string;
  lesson: LessonCode;
  skill: Skill;
  mode: ActivityMode;
  modeBadge: 'Em casa' | 'Em aula' | string;
  title: string;
  description: string;
  attemptNote: string;
  parts: ActivityPart[];
  questions: QuestionDef[];
  /** Rótulos dos checkboxes de autoavaliação (índice = posição em `checks[]`). */
  checks: string[];
  submitLabel: string;
  submitNote?: string;
}

export interface LessonData {
  code: LessonCode;
  unit: number;
  eyebrow: string;
  title: string;
  subtitle: string;
  intro: {
    paragraphs: ContentNode[][];
    topics: Array<{ title: string; body: ContentNode[] }>;
  };
  support: { summary: string; content: ContentNode[] };
  skillsOverview: Array<{ skill: string; description: string }>;
  activities: ActivityData[];
}

/* ---------- Manifesto, índice de correção e gabaritos ---------- */
export interface ManifestActivity {
  id: string;
  lesson: LessonCode;
  skill: Skill;
  mode: ActivityMode;
  title: string;
  questionCount: number;
  checkCount: number;
}

export interface ManifestLesson {
  code: LessonCode;
  unit: number;
  eyebrow: string;
  title: string;
  subtitle: string;
  activityIds: string[];
}

export interface CourseManifest {
  totalLessons: number;
  totalActivities: number;
  lessons: ManifestLesson[];
  activities: ManifestActivity[];
}

export interface GradingQuestion {
  label: string;
  type: QuestionType;
  answers?: string[];
  show?: string;
  hint?: string;
  caseSensitive?: boolean;
  checkPunct?: boolean;
  optsKey?: string;
  options?: QuestionOption[];
  chips?: QuestionChip[];
}

export type GradingIndex = Record<
  string,
  {
    lesson: LessonCode;
    skill: Skill;
    mode: ActivityMode;
    title: string;
    questions: GradingQuestion[];
  }
>;

export interface GabaritoSection {
  id: string;
  title: string;
  content: ContentNode[];
}

export interface GabaritoData {
  title: string;
  intro: ContentNode[];
  sections: GabaritoSection[];
}
