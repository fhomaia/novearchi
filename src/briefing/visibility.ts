// Which questions a briefing asks. The office can hide chapters or single questions when it
// creates the personal link; the form, the worker checks and the PDF all go through here.
import { chapters, type Chapter, type Question } from './questions';

export const ALL_QUESTIONS: Question[] = chapters.flatMap((chapter) => chapter.questions);
const KNOWN_IDS = new Set(ALL_QUESTIONS.map((q) => q.id));

/** Chapters with only the questions this briefing asks; a chapter left empty is dropped */
export const visibleChapters = (hidden: readonly string[] = []): Chapter[] => {
  if (hidden.length === 0) return chapters;
  const skip = new Set(hidden);
  return chapters
    .map((chapter) => ({ ...chapter, questions: chapter.questions.filter((q) => !skip.has(q.id)) }))
    .filter((chapter) => chapter.questions.length > 0);
};

export const visibleQuestions = (hidden: readonly string[] = []): Question[] =>
  visibleChapters(hidden).flatMap((chapter) => chapter.questions);

/** A stored or sent list, kept to known question ids; null when it isn't a list of strings */
export const parseHidden = (value: unknown): string[] | null => {
  let list = value;
  if (typeof value === 'string') {
    try {
      list = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(list) || !list.every((id) => typeof id === 'string')) return null;
  return [...new Set(list.filter((id) => KNOWN_IDS.has(id)))];
};

/** Rough filling time shown on the welcome screen: the full form (about 60 questions) takes ~15 min */
export const minutesFor = (count: number) => Math.max(3, Math.round(count / 4));
