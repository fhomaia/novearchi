import React, { useEffect, useRef, useState } from 'react';
import logo from '../assets/logo_9arq_vert_rgb_azul_pos_final_pc-removebg-preview.png';
import {
  chapters,
  RELATIONS,
  SELF,
  type AnswerValue,
  type Answers,
  type Chapter,
  type Option,
  type Person,
  type Question,
} from '../briefing/questions';
import { briefingImages } from '../briefing/images';
import { submitBriefing } from '../briefing/submit';
import '../styles/briefing.css';

type Screen =
  | { kind: 'welcome' }
  | { kind: 'chapter'; ci: number; chapter: Chapter }
  | { kind: 'question'; ci: number; qi: number; chapter: Chapter; question: Question }
  | { kind: 'review' }
  | { kind: 'done' };

const screens: Screen[] = [
  { kind: 'welcome' },
  ...chapters.flatMap((chapter, ci): Screen[] => [
    { kind: 'chapter', ci, chapter },
    ...chapter.questions.map((question, qi): Screen => ({ kind: 'question', ci, qi, chapter, question })),
  ]),
  { kind: 'review' },
  { kind: 'done' },
];
const DONE = screens.length - 1;
const REVIEW = DONE - 1;

/** Where each question lives in `screens`, for jumping to it from the review */
const questionScreens = screens.flatMap((screen, index) =>
  screen.kind === 'question' ? [{ ...screen, index }] : []);

const DRAFT_KEY = 'nove-briefing-draft';
const AUTO_ADVANCE_MS = 420;
// A swipe: mostly sideways, long enough and quick enough not to be a scroll or a slow drag
const SWIPE_MIN_PX = 60;
const SWIPE_MAX_MS = 800;
const MAX_MONTHS = 60;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TEXT_TYPES = ['text', 'tel', 'email', 'number'];
// Same as --b-cream in briefing.css
const CREAM = '#efe8e5';
const AUTO_TYPES = ['tiles', 'yesno', 'bars'];

const isEmpty = (v: AnswerValue | undefined) =>
  v == null || (Array.isArray(v) ? v.length === 0 : String(v).trim() === '');

const emptyPerson = (relacao: string): Person => ({ relacao, nome: '', idade: '', ocupacao: '' });

/** Residents list; the first entry is the person filling the form, named by the `nome` answer */
const peopleOf = (answers: Answers, id: string): Person[] => {
  const list = answers[id];
  return Array.isArray(list) && list.length > 0 && typeof list[0] === 'object'
    ? (list as Person[])
    : [emptyPerson(SELF)];
};

/** Occupation can stay blank for children (a baby has none) */
const missingFields = (person: Person, index: number): (keyof Person)[] =>
  (['nome', 'idade', 'ocupacao'] as const).filter(
    (field) =>
      !(index === 0 && field === 'nome') && // the first person's name is the `nome` answer
      !(field === 'ocupacao' && person.relacao === 'Filho(a)') &&
      !person[field].trim(),
  );

const validate = (q: Question, answers: Answers): string | null => {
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
const labelFor = (q: Question, firstName: string) =>
  firstName ? q.label.replace('{nome}', firstName) : q.label.replace(/,? \{nome\}/, '');

const months = (m: number) => (m === 0 ? 'Já' : m === 1 ? '1 mês' : `${m} meses`);

/** One-line answer for the review; empty string when unanswered */
const formatAnswer = (q: Question, answers: Answers): string => {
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

const loadDraft = (): { index: number; answers: Answers } => {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null');
    if (draft && typeof draft.index === 'number' && draft.index > 0 && draft.index < DONE && draft.answers) {
      return { index: draft.index, answers: draft.answers };
    }
  } catch {
    // A corrupt draft just starts over
  }
  return { index: 0, answers: {} };
};

/** Text-heavy wide tiles (furniture, prices) keep one column on phones; picture tiles never do */
const isWideTiles = (q: Question) =>
  parseInt(q.tileMin ?? '160', 10) >= 200 && !q.options?.some((o) => o.image);

/** Splits tile options into the rows a question asks for (one row when it asks for none) */
const tileRows = (q: Question): Option[][] => {
  const options = q.options ?? [];
  if (!q.rows) return [options];
  let start = 0;
  return q.rows.map((size) => options.slice(start, (start += size)));
};

const Icon: React.FC<{ d: string; size?: number; width?: number }> = ({ d, size = 22, width = 2.4 }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);
const ARROW_RIGHT = 'M5 12h14M13 6l6 6-6 6';
const ARROW_LEFT = 'M19 12H5M11 6l-6 6 6 6';
const LIST = 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01';
const CHECK = 'M5 12l5 5 9-10';
// A drawn, puffy cloud, used for the sky behind the welcome screen
const CLOUD = 'M62 196 C26 196 6 168 18 140 C-2 118 10 78 46 74 C44 38 86 18 116 34 C132 8 176 2 196 28 '
  + 'C216 2 266 2 282 32 C312 16 358 32 356 70 C392 76 402 116 382 138 C402 164 380 200 344 198 '
  + 'C330 226 288 228 272 206 C252 232 204 232 188 208 C168 232 118 230 104 204 C92 214 72 210 62 196 Z';

/**
 * Small clouds drifting behind the welcome screen: position and width in % of the page, drift
 * delay in s. There are more than needed: the ones that would land behind text get hidden.
 */
const SKY: { top: number; left: number; width: number; delay: number; opacity: number }[] = [
  { top: 14, left: 4, width: 9, delay: 0, opacity: 0.9 },
  { top: 58, left: 2, width: 13, delay: -6, opacity: 0.75 },
  { top: 82, left: 22, width: 8, delay: -11, opacity: 0.85 },
  { top: 10, left: 70, width: 11, delay: -3, opacity: 0.8 },
  { top: 40, left: 84, width: 9, delay: -9, opacity: 0.9 },
  { top: 72, left: 76, width: 14, delay: -14, opacity: 0.7 },
  { top: 30, left: 50, width: 6, delay: -17, opacity: 0.65 },
  { top: 88, left: 55, width: 7, delay: -4, opacity: 0.8 },
  { top: 18, left: 40, width: 7, delay: -8, opacity: 0.7 },
  { top: 92, left: 4, width: 10, delay: -13, opacity: 0.8 },
  { top: 78, left: 44, width: 9, delay: -2, opacity: 0.75 },
  { top: 22, left: 88, width: 8, delay: -15, opacity: 0.85 },
  { top: 11, left: 28, width: 8, delay: -10, opacity: 0.8 },
  { top: 94, left: 74, width: 9, delay: -7, opacity: 0.8 },
];
/** Room around text kept free of clouds; covers their side-to-side drift */
const SKY_CLEARANCE = 28;

const DARK_SWATCHES = ['#1c1a1b', '#6b4a32', '#2e3f8f', '#7a2a6e', '#6c3fa0', '#c8312b', '#2c5fb3', '#3f8a4a'];
const QUICK_MONTHS: [number, string][] = [[0, 'Já'], [3, '3 meses'], [6, '6 meses'], [12, '1 ano'], [24, '2 anos']];

/** Hides the clouds that would sit behind any text of the welcome screen, on every screen size */
const useClearSky = (active: boolean, sky: React.RefObject<HTMLDivElement>) => {
  useEffect(() => {
    if (!active) return;
    const check = () => {
      const root = sky.current?.parentElement;
      if (!root) return;
      // Measure the text itself: a heading box spans the full width even where its lines are short
      const range = document.createRange();
      const blocks = [...root.querySelectorAll('.briefing-logo, .briefing-chapter-label, .briefing-stack > *')].map(
        (el) => {
          if (el.tagName === 'IMG' || el.tagName === 'BUTTON') return el.getBoundingClientRect();
          range.selectNodeContents(el);
          return range.getBoundingClientRect();
        });
      sky.current!.querySelectorAll<SVGElement>('.briefing-sky-cloud').forEach((cloud) => {
        const c = cloud.getBoundingClientRect();
        const hit = blocks.some((b) =>
          c.left < b.right + SKY_CLEARANCE && c.right > b.left - SKY_CLEARANCE
          && c.top < b.bottom + SKY_CLEARANCE && c.bottom > b.top - SKY_CLEARANCE);
        cloud.style.visibility = hit ? 'hidden' : '';
      });
    };
    check();
    // Again once the entrance animation and the fonts have settled
    const late = window.setTimeout(check, 700);
    void document.fonts?.ready.then(check);
    const observer = new ResizeObserver(check);
    observer.observe(document.documentElement);
    return () => {
      window.clearTimeout(late);
      observer.disconnect();
    };
  }, [active, sky]);
};

const Briefing: React.FC = () => {
  const [initial] = useState(loadDraft);
  const [index, setIndex] = useState(initial.index);
  const [answers, setAnswers] = useState<Answers>(initial.answers);
  const [dir, setDir] = useState<1 | -1>(1);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [sending, setSending] = useState(false);
  // Set when a question was opened from the review: OK then goes straight back to it
  const [fromReview, setFromReview] = useState(false);
  const timer = useRef<number>();
  const touch = useRef<{ x: number; y: number; t: number } | null>(null);
  const sky = useRef<HTMLDivElement>(null);

  const screen = screens[index];
  useClearSky(screen.kind === 'welcome', sky);

  useEffect(() => {
    const previous = document.title;
    document.title = 'Briefing | Nove Arquitetura';
    // The site's global CSS hides body overflow (breaks the sticky Back/OK bar) and makes body a
    // centring flex box 100vh tall. On phones 100vh is taller than the visible area, so the form
    // was centred in it: the site background showed above and below, and the buttons sat off-screen.
    const { body } = document;
    const previousBody = body.getAttribute('style');
    // place-items is reset too: browsers now honour it in block layout, which shrank the form
    // to its content width and centred it on desktop.
    Object.assign(body.style, {
      overflow: 'visible', display: 'block', placeItems: 'normal', minHeight: '0', minWidth: '0',
    });
    return () => {
      document.title = previous;
      if (previousBody === null) body.removeAttribute('style');
      else body.setAttribute('style', previousBody);
      document.documentElement.style.removeProperty('background');
      window.clearTimeout(timer.current);
    };
  }, []);

  // Paint the page behind the form in the current colour, so the rubber-band scroll on phones
  // shows the same colour instead of the site's light background.
  const pageBg = screen.kind === 'chapter' ? screen.chapter.bg : CREAM;
  useEffect(() => {
    document.documentElement.style.background = pageBg;
    document.body.style.background = pageBg;
  }, [pageBg]);

  useEffect(() => {
    if (index === DONE) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ index, answers }));
    } catch {
      // Private mode or full storage: the form still works, just without a draft
    }
  }, [index, answers]);

  const goTo = (delta: 1 | -1) => {
    window.clearTimeout(timer.current);
    setDir(delta);
    setError(null);
    setIndex((i) => Math.max(0, Math.min(REVIEW, i + delta)));
    window.scrollTo(0, 0);
  };

  const jump = (target: number) => {
    window.clearTimeout(timer.current);
    setDir(1);
    setError(null);
    setIndex(target);
    if (target === REVIEW) setFromReview(false);
    window.scrollTo(0, 0);
  };

  const openFromReview = (target: number) => {
    jump(target);
    setFromReview(true);
  };

  const advance = () => (fromReview ? jump(REVIEW) : goTo(1));

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      // The first resident is whoever filled the form
      const people = peopleOf(answers, 'moradores');
      await submitBriefing({
        ...answers,
        moradores: [{ ...people[0], nome: String(answers.nome ?? '') }, ...people.slice(1)],
      });
      localStorage.removeItem(DRAFT_KEY);
      setDir(1);
      setIndex(DONE);
    } catch (e) {
      console.error(e);
      setError('Não conseguimos enviar agora. Confira sua conexão e tente de novo; suas respostas estão salvas.');
    } finally {
      setSending(false);
    }
  };

  const next = () => {
    if (screen.kind === 'question') {
      const problem = validate(screen.question, answers);
      if (problem) {
        setError(problem);
        setShakeKey((k) => k + 1);
        return;
      }
      advance();
      return;
    }
    goTo(1);
  };

  const setAnswer = (id: string, value: AnswerValue) => {
    setAnswers((a) => ({ ...a, [id]: value }));
    setError(null);
  };

  // Phones: finger to the left goes forward (like turning a page), to the right goes back.
  // Forward runs the same checks as OK, so a required question still asks for its answer.
  const onTouchStart = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement;
    touch.current = e.touches.length === 1 && !target.closest('input, textarea')
      ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() }
      : null;
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touch.current;
    touch.current = null;
    if (!start || screen.kind === 'done' || sending) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * 1.5 || Date.now() - start.t > SWIPE_MAX_MS) {
      return;
    }
    if (dx < 0 && screen.kind !== 'review') next();
    else if (dx > 0 && screen.kind !== 'welcome') goTo(-1);
  };

  const restart = () => {
    setAnswers({});
    setFromReview(false);
    setDir(1);
    setIndex(0);
  };

  const onColor = screen.kind === 'chapter';
  const firstName = String(answers.nome ?? '').trim().split(/\s+/)[0];
  const showSummaryButton = screen.kind === 'chapter' || screen.kind === 'question';

  const chapterLabel =
    screen.kind === 'welcome' ? 'Briefing de projeto'
      : screen.kind === 'done' ? 'Concluído'
        : screen.kind === 'review' ? 'Resumo'
          : `${screen.ci + 1}. ${screen.chapter.title}`;

  const segmentFill = (ci: number) => {
    if (screen.kind === 'done' || screen.kind === 'review') return 100;
    if (screen.kind === 'welcome') return 0;
    if (ci < screen.ci) return 100;
    if (ci > screen.ci) return 0;
    return screen.kind === 'question' ? ((screen.qi + 1) / screen.chapter.questions.length) * 100 : 4;
  };

  return (
    <div
      className={`briefing${onColor ? ' briefing--on-color' : ''}`}
      style={onColor ? { background: screen.chapter.bg, color: screen.chapter.fg } : undefined}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {screen.kind === 'welcome' && (
        <div ref={sky} className="briefing-sky" aria-hidden="true">
          {SKY.map((c, k) => (
            <svg key={k} className="briefing-sky-cloud" viewBox="0 0 400 240"
              style={{
                top: `${c.top}%`, left: `${c.left}%`, width: `${c.width}%`,
                opacity: c.opacity, animationDelay: `${c.delay}s`,
              }}>
              <path d={CLOUD} />
            </svg>
          ))}
        </div>
      )}

      <header className="briefing-header">
        <img src={logo} alt="Nove Arquitetura" className="briefing-logo" />
        <div className="briefing-progress">
          <div className="briefing-segments" aria-hidden="true">
            {chapters.map((chapter, ci) => (
              <div key={chapter.title} className="briefing-segment">
                <div style={{ width: `${segmentFill(ci)}%` }} />
              </div>
            ))}
          </div>
          <div className="briefing-progress-row">
            <div className="briefing-chapter-label">{chapterLabel}</div>
            {showSummaryButton && (
              <button type="button" className="briefing-summary-btn" onClick={() => jump(REVIEW)}>
                <Icon d={LIST} size={18} /> Resumo
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="briefing-main">
        <div key={index} className={`briefing-screen ${dir < 0 ? 'briefing-screen--back' : ''}`}>
          {screen.kind === 'welcome' && (
            <div className="briefing-stack">
              <h1 className="briefing-display">Conta pra gente como é a casa dos seus sonhos.</h1>
              <p className="briefing-lead">
                São {chapters.length} etapas curtinhas sobre como você vive, do que gosta e o que sonha. Leva uns 15
                minutos, e suas respostas ficam salvas se precisar parar no meio.
              </p>
              <button type="button" className="briefing-cta lift" onClick={next}>
                Começar <Icon d={ARROW_RIGHT} />
              </button>
            </div>
          )}

          {screen.kind === 'chapter' && (
            <div className="briefing-stack">
              <div className="briefing-chapter-num">{String(screen.ci + 1).padStart(2, '0')}</div>
              <h2 className="briefing-heading">{screen.chapter.title}</h2>
              <p className="briefing-lead">{screen.chapter.intro}</p>
              <div className="briefing-row">
                <button type="button" className="briefing-round" onClick={() => goTo(-1)} aria-label="Voltar">
                  <Icon d={ARROW_LEFT} size={24} />
                </button>
                <button
                  type="button"
                  className="briefing-cta lift"
                  style={{ background: screen.chapter.fg, color: screen.chapter.bg }}
                  onClick={next}
                >
                  Vamos lá <Icon d={ARROW_RIGHT} />
                </button>
                <span className="briefing-meta">{screen.chapter.questions.length} perguntas</span>
              </div>
            </div>
          )}

          {screen.kind === 'question' && (
            <QuestionScreen
              question={screen.question}
              counter={`${screen.qi + 1} de ${screen.chapter.questions.length}`}
              firstName={firstName}
              answers={answers}
              error={error}
              shakeKey={shakeKey}
              onAnswer={setAnswer}
              onAutoAdvance={() => {
                window.clearTimeout(timer.current);
                timer.current = window.setTimeout(advance, AUTO_ADVANCE_MS);
              }}
              onNext={next}
              onBack={() => goTo(-1)}
            />
          )}

          {screen.kind === 'review' && (
            <ReviewScreen
              answers={answers}
              firstName={firstName}
              error={error}
              sending={sending}
              onOpen={openFromReview}
              onBack={() => goTo(-1)}
              onSend={() => void send()}
            />
          )}

          {screen.kind === 'done' && (
            <div className="briefing-stack">
              <span className="briefing-done-mark">
                <Icon d={CHECK} size={44} width={2.6} />
              </span>
              <h2 className="briefing-heading">{firstName ? `Pronto, ${firstName}!` : 'Pronto!'}</h2>
              <p className="briefing-lead">
                Recebemos o seu briefing. Agora é com a gente: vamos ler tudo com carinho e entrar em contato do jeito
                e no horário que você escolheu.
              </p>
              <button type="button" className="briefing-link" onClick={restart}>
                Preencher outro briefing
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

interface QuestionScreenProps {
  question: Question;
  counter: string;
  firstName: string;
  answers: Answers;
  error: string | null;
  shakeKey: number;
  onAnswer: (id: string, value: AnswerValue) => void;
  onAutoAdvance: () => void;
  onNext: () => void;
  onBack: () => void;
}

const QuestionScreen: React.FC<QuestionScreenProps> = ({
  question: q, counter, firstName, answers, error, shakeKey, onAnswer, onAutoAdvance, onNext, onBack,
}) => {
  const value = answers[q.id];
  const selected: string[] = q.multi ? ((value as string[] | undefined) ?? []) : [];
  const isOn = (label: string) => (q.multi ? selected.includes(label) : value === label);

  const extraOpen = !!q.extra && (!q.extraOn || isOn(q.extraOn));
  const autoAdvance = !q.multi && AUTO_TYPES.includes(q.type) && !extraOpen;
  const filled = !isEmpty(value);

  const pick = (label: string) => {
    if (q.multi) {
      if (isOn(label)) onAnswer(q.id, selected.filter((x) => x !== label));
      // "None of these" excludes every other choice, and the other way around
      else if (label === q.none) onAnswer(q.id, [label]);
      else onAnswer(q.id, [...selected.filter((x) => x !== q.none), label]);
      return;
    }
    onAnswer(q.id, label);
    if (AUTO_TYPES.includes(q.type) && label !== q.extraOn) onAutoAdvance();
  };

  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      onNext();
    }
  };

  const label = labelFor(q, firstName);
  const labelId = `q-${q.id}`;
  const monthCount = typeof value === 'number' ? value : null;
  const setMonths = (m: number) => onAnswer(q.id, Math.max(0, Math.min(MAX_MONTHS, m)));
  const textValue = value == null || Array.isArray(value) ? '' : String(value);

  return (
    <div className="briefing-question">
      <div className="briefing-question-head">
        <div className="briefing-counter">
          <span>{counter}</span>
          {q.tag && <span className="briefing-tag">{q.tag}</span>}
        </div>
        <h2 id={labelId} className="briefing-label">
          {label}
        </h2>
        {q.optional && <span className="briefing-optional">Opcional</span>}
        {q.hint && <p className="briefing-hint">{q.hint}</p>}
      </div>

      {TEXT_TYPES.includes(q.type) && (
        <input
          className="briefing-input"
          aria-labelledby={labelId}
          type={q.type}
          inputMode={q.type === 'number' ? 'numeric' : undefined}
          autoComplete={{ nome: 'name', telefone: 'tel', email: 'email' }[q.id]}
          value={textValue}
          placeholder={q.placeholder}
          onChange={(e) => onAnswer(q.id, e.target.value)}
          onKeyDown={onEnter}
          autoFocus
        />
      )}

      {q.type === 'area' && (
        <textarea
          className="briefing-input briefing-textarea"
          aria-labelledby={labelId}
          rows={3}
          value={textValue}
          placeholder={q.placeholder}
          onChange={(e) => onAnswer(q.id, e.target.value)}
          autoFocus
        />
      )}

      {q.type === 'tiles' && (
        <div role="group" aria-labelledby={labelId} className="briefing-tile-rows">
          {tileRows(q).map((row, r) => (
            <div key={r}
              className={`briefing-tiles${isWideTiles(q) ? ' briefing-tiles--wide' : ''}`}
              style={{
                gridTemplateColumns: q.rows
                  ? `repeat(${Math.max(...q.rows)}, minmax(0, 1fr))`
                  : `repeat(auto-fill, minmax(${q.tileMin ?? '160px'}, 1fr))`,
              }}>
              {row.map((o) => (
                <button key={o.label} type="button" className="briefing-tile lift" aria-pressed={isOn(o.label)}
                  onClick={() => pick(o.label)}>
                  {o.tex && <span className="briefing-tile-tex" style={{ background: o.tex }} />}
                  {o.image && (
                    <img className="briefing-tile-photo" src={briefingImages[o.image]} alt="" loading="lazy" />
                  )}
                  <span className="briefing-tile-body">
                    {o.icon && <span className="briefing-tile-icon"><Icon d={o.icon} size={34} width={1.6} /></span>}
                    {o.kicker && <span className="briefing-tile-kicker">{o.kicker}</span>}
                    <span className="briefing-tile-label">{o.label}</span>
                    {o.desc && <span className="briefing-tile-desc">{o.desc}</span>}
                  </span>
                  {isOn(o.label) && <span className="briefing-check"><Icon d={CHECK} size={16} width={3.2} /></span>}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}

      {q.type === 'swatch' && (
        <div role="group" aria-labelledby={labelId} className="briefing-swatches">
          {q.options?.map((o: Option) => (
            <button key={o.label} type="button" className="briefing-swatch" aria-pressed={isOn(o.label)}
              onClick={() => pick(o.label)}>
              <span className="briefing-swatch-dot lift" style={{ background: o.hex }}>
                {isOn(o.label) && (
                  <span style={{ color: DARK_SWATCHES.includes(o.hex ?? '') ? '#fff' : '#1c1a1b' }}>
                    <Icon d={CHECK} size={30} width={3} />
                  </span>
                )}
              </span>
              <span className="briefing-swatch-label">{o.label}</span>
            </button>
          ))}
        </div>
      )}

      {q.none && (
        <div className="briefing-pills">
          <button type="button" className="briefing-choice briefing-choice--small lift" aria-pressed={isOn(q.none)}
            onClick={() => pick(q.none!)}>
            {q.none}
          </button>
        </div>
      )}

      {q.type === 'bars' && (
        <div role="group" aria-labelledby={labelId} className="briefing-bars">
          {q.options?.map((o, k, all) => {
            const other = o.label === q.extraOn;
            // 0 for the smallest range, 1 for the largest; CSS turns it into height or width
            const size = other ? 0 : k / Math.max(1, all.length - 2);
            return (
              <button key={o.label} type="button" className={`briefing-bar${other ? ' briefing-bar--other' : ''}`}
                aria-pressed={isOn(o.label)} aria-label={o.label} onClick={() => pick(o.label)}>
                <span className="briefing-bar-fill lift" style={{ '--size': size } as React.CSSProperties} />
                <span className="briefing-bar-caption">{o.short ?? o.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {q.type === 'yesno' && (
        <div role="group" aria-labelledby={labelId} className="briefing-yesno"
          style={{ '--count': q.options?.length ?? 2 } as React.CSSProperties}>
          {q.options?.map((o) => (
            <button key={o.label} type="button" className="briefing-choice briefing-choice--big lift"
              aria-pressed={isOn(o.label)} onClick={() => pick(o.label)}>
              {o.label}
            </button>
          ))}
        </div>
      )}

      {q.type === 'pills' && (
        <div role="group" aria-labelledby={labelId} className="briefing-pills">
          {q.options?.map((o) => (
            <button key={o.label} type="button" className="briefing-choice briefing-choice--pill lift"
              aria-pressed={isOn(o.label)} onClick={() => pick(o.label)}>
              {o.label}
            </button>
          ))}
        </div>
      )}

      {q.type === 'stepper' && (
        <div className="briefing-stepper">
          <div className="briefing-stepper-row">
            <button type="button" className="briefing-stepper-btn lift" aria-label="Menos um mês"
              onClick={() => setMonths((monthCount ?? 1) - 1)}>
              <Icon d="M5 12h14" size={26} width={2.6} />
            </button>
            <div className="briefing-stepper-value" aria-live="polite">
              <span>{monthCount ?? '–'}</span>
              <small>{monthCount === 0 ? 'imediatamente' : monthCount === 1 ? 'mês' : 'meses'}</small>
            </div>
            <button type="button" className="briefing-stepper-btn briefing-stepper-btn--plus lift"
              aria-label="Mais um mês" onClick={() => setMonths((monthCount ?? 0) + 1)}>
              <Icon d="M5 12h14M12 5v14" size={26} width={2.6} />
            </button>
          </div>
          <div className="briefing-pills">
            {QUICK_MONTHS.map(([m, text]) => (
              <button key={m} type="button" className="briefing-choice briefing-choice--small lift"
                aria-pressed={monthCount === m} onClick={() => setMonths(m)}>
                {text}
              </button>
            ))}
          </div>
        </div>
      )}

      {q.type === 'people' && (
        <PeopleEditor
          people={peopleOf(answers, q.id)}
          selfName={String(answers.nome ?? '')}
          showErrors={!!error}
          onChange={(people) => onAnswer(q.id, people)}
        />
      )}

      {extraOpen && (
        <input
          className="briefing-input briefing-input--extra"
          aria-label={q.extra}
          placeholder={q.extra}
          value={String(answers[`${q.id}_extra`] ?? '')}
          onChange={(e) => onAnswer(`${q.id}_extra`, e.target.value)}
          onKeyDown={onEnter}
        />
      )}

      {error && (
        <p key={shakeKey} role="alert" className="briefing-error">{error}</p>
      )}

      <div className="briefing-row briefing-actions">
        <button type="button" className="briefing-round" onClick={onBack} aria-label="Voltar">
          <Icon d={ARROW_LEFT} />
        </button>
        {(!autoAdvance || filled) && (
          <button type="button" className="briefing-ok lift" onClick={onNext}>
            OK <Icon d={CHECK} size={20} width={2.6} />
          </button>
        )}
        {q.optional && !filled && (
          <button type="button" className="briefing-link" onClick={onNext}>Pular</button>
        )}
        {TEXT_TYPES.includes(q.type) && (
          <span className="briefing-enter-hint">ou aperte <b>Enter ↵</b></span>
        )}
      </div>
    </div>
  );
};

const ReviewScreen: React.FC<{
  answers: Answers;
  firstName: string;
  error: string | null;
  sending: boolean;
  onOpen: (screenIndex: number) => void;
  onBack: () => void;
  onSend: () => void;
}> = ({ answers, firstName, error, sending, onOpen, onBack, onSend }) => {
  const pending = questionScreens.filter((s) => validate(s.question, answers) !== null);
  const pendingIds = new Set(pending.map((s) => s.question.id));
  const ready = pending.length === 0;

  return (
    <div className="briefing-question briefing-review">
      <div className="briefing-question-head">
        <h2 className="briefing-label">{firstName ? `Quase lá, ${firstName}!` : 'Quase lá!'}</h2>
        <p className="briefing-hint">
          {ready
            ? 'Confira suas respostas. Toque em qualquer pergunta para mudar a resposta.'
            : `Falta${pending.length > 1 ? 'm' : ''} ${pending.length} resposta${pending.length > 1 ? 's' : ''} `
              + 'obrigatória' + (pending.length > 1 ? 's' : '') + ', marcada' + (pending.length > 1 ? 's' : '')
              + ' em vermelho. Toque numa pergunta para ir até ela.'}
        </p>
      </div>

      {chapters.map((chapter, ci) => (
        <section key={chapter.title} className="briefing-review-chapter">
          <h3 className="briefing-review-title">{ci + 1}. {chapter.title}</h3>
          <ul className="briefing-review-list">
            {questionScreens.filter((s) => s.ci === ci).map(({ question: q, index }) => {
              const answer = formatAnswer(q, answers);
              const missing = pendingIds.has(q.id);
              return (
                <li key={q.id}>
                  <button type="button" className={`briefing-review-item${missing ? ' briefing-review-item--missing' : ''}`}
                    onClick={() => onOpen(index)}>
                    <span className="briefing-review-question">{labelFor(q, firstName)}</span>
                    <span className="briefing-review-answer">
                      {missing ? (answer ? `${answer} (confira)` : 'Falta responder')
                        : answer || 'Não respondida'}
                    </span>
                    <Icon d={missing ? 'M12 8v5M12 16.5h.01' : 'M9 6l6 6-6 6'} size={20} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {error && <p role="alert" className="briefing-error">{error}</p>}

      <div className="briefing-row briefing-actions">
        <button type="button" className="briefing-round" onClick={onBack} aria-label="Voltar">
          <Icon d={ARROW_LEFT} />
        </button>
        <button type="button" className="briefing-ok lift" onClick={onSend} disabled={!ready || sending}
          aria-describedby={ready ? undefined : 'briefing-pending'}>
          {sending ? 'Enviando…' : 'Enviar briefing'} <Icon d={CHECK} size={20} width={2.6} />
        </button>
        {!ready && (
          <button type="button" id="briefing-pending" className="briefing-link" onClick={() => onOpen(pending[0].index)}>
            Responder pendentes ({pending.length})
          </button>
        )}
      </div>
    </div>
  );
};

const PeopleEditor: React.FC<{
  people: Person[];
  selfName: string;
  showErrors: boolean;
  onChange: (people: Person[]) => void;
}> = ({ people, selfName, showErrors, onChange }) => {
  const update = (index: number, field: keyof Person, value: string) =>
    onChange(people.map((p, i) => (i === index ? { ...p, [field]: value } : p)));

  return (
    <div className="briefing-people">
      {people.map((person, i) => {
        const self = i === 0;
        const who = self ? 'sua' : 'da pessoa';
        const missing = showErrors ? missingFields(person, i) : [];
        const fieldClass = (field: keyof Person, extra = '') =>
          `briefing-field${extra}${missing.includes(field) ? ' briefing-field--invalid' : ''}`;
        return (
          // Index keys are fine: cards are only appended or removed, and inputs are controlled
          <div key={i} className="briefing-person">
            <div className="briefing-person-head">
              <span className="briefing-tag">{person.relacao}</span>
              {!self && (
                <button type="button" className="briefing-person-remove"
                  aria-label={`Remover ${person.nome || person.relacao}`}
                  onClick={() => onChange(people.filter((_, k) => k !== i))}>
                  <Icon d="M6 6l12 12M18 6L6 18" size={18} />
                </button>
              )}
            </div>
            <div className="briefing-person-fields">
              {self ? (
                <div className="briefing-person-name">{selfName || 'Você'}</div>
              ) : (
                <input className={fieldClass('nome', ' briefing-field--name')} aria-invalid={missing.includes('nome')}
                  aria-label={`Nome ${who}`} placeholder="Nome"
                  value={person.nome} onChange={(e) => update(i, 'nome', e.target.value)} autoFocus />
              )}
              <input className={fieldClass('idade', ' briefing-field--age')} aria-invalid={missing.includes('idade')}
                aria-label={`Idade ${who}`} placeholder="Idade"
                inputMode="numeric" value={person.idade} onChange={(e) => update(i, 'idade', e.target.value)} />
              <input className={fieldClass('ocupacao')} aria-invalid={missing.includes('ocupacao')}
                aria-label={`Ocupação ${who}`}
                placeholder={person.relacao === 'Filho(a)' ? 'Ocupação ou escola (opcional)' : 'Ocupação'}
                value={person.ocupacao} onChange={(e) => update(i, 'ocupacao', e.target.value)} />
            </div>
          </div>
        );
      })}
      <div className="briefing-pills">
        {RELATIONS.map((relacao) => (
          <button key={relacao} type="button" className="briefing-choice briefing-choice--small briefing-add lift"
            onClick={() => onChange([...people, emptyPerson(relacao)])}>
            <Icon d="M12 5v14M5 12h14" size={18} /> {relacao}
          </button>
        ))}
      </div>
    </div>
  );
};

export default Briefing;
