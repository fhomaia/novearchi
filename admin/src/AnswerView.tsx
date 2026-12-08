import type { CSSProperties } from 'react';
import type { Answers, Option, Question } from '../../src/briefing/questions';
import { formatAnswer, isEmpty, peopleOf } from '../../src/briefing/answers';
import { briefingImages } from '../../src/briefing/images';

const picked = (q: Question, answers: Answers): string[] => {
  const v = answers[q.id];
  if (isEmpty(v)) return [];
  return Array.isArray(v) ? (v as string[]) : [String(v)];
};

/** The chosen options, in the form's order, plus answers no longer among the options (kept as text) */
const chosen = (q: Question, answers: Answers) => {
  const values = picked(q, answers);
  const known = (q.options ?? []).filter((o) => values.includes(o.label));
  const other = values.filter((v) => !(q.options ?? []).some((o) => o.label === v));
  return { known, other };
};

const Extra = ({ q, answers }: { q: Question; answers: Answers }) => {
  const extra = String(answers[`${q.id}_extra`] ?? '').trim();
  return extra ? <p className="av-extra">{extra}</p> : null;
};

const Pills = ({ labels }: { labels: string[] }) => (
  <div className="av-pills">
    {labels.map((l) => (
      <span key={l} className="av-pill">
        {l}
      </span>
    ))}
  </div>
);

/**
 * One answer as the client saw it: photos for styles and materials, the colours themselves, the budget
 * on its scale, the residents one by one. Anything else stays as text.
 */
export default function AnswerView({ q, answers }: { q: Question; answers: Answers }) {
  if (q.type === 'people') {
    const people = peopleOf(answers, q.id);
    return (
      <div className="av-people">
        {people.map((p, i) => {
          const name = i === 0 ? String(answers.nome ?? '').trim() || p.relacao : p.nome.trim() || p.relacao;
          return (
            <div key={i} className="av-person">
              <span className="av-person-initial" aria-hidden="true">
                {name.charAt(0).toUpperCase()}
              </span>
              <span>
                <strong>{name}</strong>
                <span className="muted small">
                  {[i === 0 ? null : p.relacao, p.idade.trim() && `${p.idade.trim()} anos`, p.ocupacao.trim()]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  const { known, other } = chosen(q, answers);
  const none = q.none && picked(q, answers).includes(q.none);

  // Photos: styles, materials, fabrics
  if (q.type === 'tiles' && q.options?.some((o) => o.image)) {
    return (
      <>
        <div className={`av-photos${q.id === 'estilo' ? ' is-big' : ''}`}>
          {known.map((o) => (
            <figure key={o.label} className="av-photo">
              {o.image && briefingImages[o.image] && <img src={briefingImages[o.image]} alt="" loading="lazy" />}
              <figcaption>
                <strong>{o.label}</strong>
                {o.desc && <span>{o.desc}</span>}
              </figcaption>
            </figure>
          ))}
        </div>
        {other.length > 0 && <Pills labels={other} />}
        <Extra q={q} answers={answers} />
      </>
    );
  }

  // Palettes (tones) and icon tiles (sectors of the house)
  if (q.type === 'tiles') {
    return (
      <>
        <div className="av-tiles">
          {known.map((o) => (
            <div key={o.label} className="av-tile">
              {o.tex && <span className="av-tile-tex" style={{ background: o.tex }} />}
              {o.icon && (
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <path
                    d={o.icon}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
              <span>
                <strong>{o.label}</strong>
                {o.desc && <span className="muted small">{o.desc}</span>}
              </span>
            </div>
          ))}
        </div>
        {other.length > 0 && <Pills labels={other} />}
        <Extra q={q} answers={answers} />
      </>
    );
  }

  // The colours, as colours
  if (q.type === 'swatch') {
    if (none) return <p className="av-none">{q.none}</p>;
    return (
      <div className="av-swatches">
        {known.map((o) => (
          <span key={o.label} className="av-swatch">
            <span className="av-swatch-dot" style={{ '--c': o.hex } as CSSProperties} />
            {o.label}
          </span>
        ))}
        {other.length > 0 && <Pills labels={other} />}
      </div>
    );
  }

  // The budget on its scale, the chosen bar filled
  if (q.type === 'bars') {
    const options = (q.options ?? []).filter((o) => o.label !== q.extraOn);
    const at = options.findIndex((o: Option) => known.some((k) => k.label === o.label));
    return (
      <>
        {at >= 0 ? (
          <div className="av-bars" role="img" aria-label={known[0].label}>
            {options.map((o, i) => (
              <span key={o.label} className={`av-bar${i === at ? ' is-on' : ''}`}>
                <span
                  className="av-bar-fill"
                  style={{ height: `${28 + (i * 72) / Math.max(1, options.length - 1)}%` }}
                />
                <span className="av-bar-label">{o.short ?? o.label}</span>
              </span>
            ))}
          </div>
        ) : null}
        <p className="av-text">{formatAnswer(q, answers)}</p>
      </>
    );
  }

  // Multiple choices as chips
  if ((q.type === 'pills' || q.type === 'yesno') && known.length) {
    return (
      <>
        <Pills labels={[...known.map((o) => o.label), ...other]} />
        <Extra q={q} answers={answers} />
      </>
    );
  }

  return <p className="av-text">{formatAnswer(q, answers)}</p>;
}
