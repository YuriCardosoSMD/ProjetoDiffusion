import type { CourseManifest, GradingIndex, LessonCode, LessonData } from '@/types';
import manifestJson from '../courseManifest.json';

export const LESSON_ORDER: readonly LessonCode[] = [
  '1A', '1B', '1C',
  '2A', '2B', '2C',
  '3A', '3B', '3C',
  '4A', '4B', '4C',
  '5A', '5B', '5C',
  '6A', '6B', '6C',
] as const;

export const courseManifest: CourseManifest = manifestJson as CourseManifest;

const LESSON_LOADERS: Record<LessonCode, () => Promise<{ default: unknown }>> = {
  '1A': () => import('./1A.json'),
  '1B': () => import('./1B.json'),
  '1C': () => import('./1C.json'),
  '2A': () => import('./2A.json'),
  '2B': () => import('./2B.json'),
  '2C': () => import('./2C.json'),
  '3A': () => import('./3A.json'),
  '3B': () => import('./3B.json'),
  '3C': () => import('./3C.json'),
  '4A': () => import('./4A.json'),
  '4B': () => import('./4B.json'),
  '4C': () => import('./4C.json'),
  '5A': () => import('./5A.json'),
  '5B': () => import('./5B.json'),
  '5C': () => import('./5C.json'),
  '6A': () => import('./6A.json'),
  '6B': () => import('./6B.json'),
  '6C': () => import('./6C.json'),
};

export async function loadLesson(code: LessonCode): Promise<LessonData> {
  const mod = await LESSON_LOADERS[code]();
  return mod.default as LessonData;
}

export async function loadGradingIndex(): Promise<GradingIndex> {
  const mod = await import('../gradingIndex.json');
  return mod.default as GradingIndex;
}
