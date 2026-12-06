import { ALL_QUESTIONS, minutesFor } from '../../src/briefing/visibility';

const TOTAL = ALL_QUESTIONS.length;

/** Filling time, in minutes, of a briefing with these questions hidden */
export const minutesOf = (hidden: readonly string[]) => minutesFor(TOTAL - hidden.length);

/** "40 de 56 perguntas · ~10 min", for the new-briefing modal and the briefing page */
export function questionsSummary(hidden: readonly string[]): string {
  const asked = TOTAL - hidden.length;
  const count = asked === TOTAL ? `Todas as ${TOTAL} perguntas` : `${asked} de ${TOTAL} perguntas`;
  return `${count} · ~${minutesFor(asked)} min`;
}
