// Answer rules shared by the /briefing page and the worker: what counts as answered, what is
// still missing, and how each answer reads in the review and in the PDF.
import { SELF, type AnswerValue, type Answers, type Person, type Question } from './questions';
import { visibleQuestions } from './visibility';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isEmpty = (v: AnswerValue | undefined) =>
  v == null || (Array.isArray(v) ? v.length === 0 : String(v).trim() === '');

export const emptyPerson = (relacao: string): Person => ({ relacao, nome: '', idade: '', ocupacao: '' });

/** Residents list; the first entry is the person filling the form, named by the `nome` answer */
export const peopleOf = (answers: Answers, id: string): Person[] => {
  const list = answers[id];
  return Array.isArray(list) && list.length > 0 && typeof list[0] === 'object'
    ? (list as Person[])
    : [emptyPerson(SELF)];
};

/** Occupation can stay blank for children (a baby has none) */
export const missingFields = (person: Person, index: number): (keyof Person)[] =>
  (['nome', 'idade', 'ocupacao'] as const).filter(
    (field) =>
      !(index === 0 && field === 'nome') && // the first person's name is the `nome` answer
      !(field === 'ocupacao' && person.relacao === 'Filho(a)') &&
      !person[field].trim(),
  );

export const validate = (q: Question, answers: Answers): string | null => {
  const v = answers[q.id];
  if (q.type === 'people') {
    return peopleOf(answers, q.id).some((p, i) => missingFields(p, i).length > 0)
      ? 'Faltam alguns dados. Confira os campos marcados.'
      : null;
  }
  if (!q.optional && isEmpty(v)) return 'Essa a gente precisa saber para continuar.';
  const picked = Array.isArray(v) ? (v as string[]).includes(q.extraOn ?? '') : v === q.extraOn;
  if (q.extraOn && picked && isEmpty(answers[`${q.id}_extra`]))
    return 'Conta pra gente qual, no campo abaixo.';
  if (q.type === 'email' && !isEmpty(v) && !EMAIL_RE.test(String(v).trim()))
    return 'Confere o e-mail? Parece que falta alguma coisa.';
  return null;
};

/** Question text with the client's first name, or without the name slot when there is none yet */
export const labelFor = (q: Question, firstName: string) =>
  firstName ? q.label.replace('{nome}', firstName) : q.label.replace(/,? \{nome\}/, '');

export const months = (m: number) => (m === 0 ? 'Já' : m === 1 ? '1 mês' : `${m} meses`);

/** One-line answer for the review; empty string when unanswered */
export const formatAnswer = (q: Question, answers: Answers): string => {
  if (q.type === 'people') {
    return peopleOf(answers, q.id)
      .map((p, i) => {
        const name = i === 0 ? String(answers.nome ?? '').trim() || SELF : p.nome.trim() || p.relacao;
        const who = i === 0 ? name : `${name} (${p.relacao.toLowerCase()})`;
        return p.idade.trim() ? `${who}, ${p.idade.trim()} anos` : who;
      })
      .join(' · ');
  }
  const v = answers[q.id];
  if (isEmpty(v)) return '';
  const text = typeof v === 'number' && q.type === 'stepper' ? months(v)
    : Array.isArray(v) ? (v as string[]).join(', ')
      : String(v).trim();
  const extra = String(answers[`${q.id}_extra`] ?? '').trim();
  return extra ? `${text}: ${extra}` : text;
};

/** Every question this briefing asks whose answer is missing or invalid, in form order */
export const pendingQuestions = (answers: Answers, hidden: readonly string[] = []): Question[] =>
  visibleQuestions(hidden).filter((q) => validate(q, answers) !== null);
