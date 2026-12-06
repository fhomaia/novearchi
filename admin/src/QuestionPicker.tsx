import { useEffect, useRef, useState } from 'react';
import { chapters, type Question } from '../../src/briefing/questions';
import { labelFor } from '../../src/briefing/answers';
import { ALL_QUESTIONS } from '../../src/briefing/visibility';
import { Icon } from './icons';

const TOTAL = ALL_QUESTIONS.length;

/** Checkbox that also shows "some" (a chapter with part of its questions ticked) */
function Check({ checked, mixed, onChange, label }: {
  checked: boolean;
  mixed?: boolean;
  onChange: (on: boolean) => void;
  label: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!mixed;
  }, [mixed]);
  return (
    <input ref={ref} type="checkbox" checked={checked} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
  );
}

/**
 * Picks which questions a briefing asks: any chapter or single question ticked or unticked. At least one question always stays.
 */
export default function QuestionPicker({ hidden, onChange }: {
  hidden: string[];
  onChange: (hidden: string[]) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const skip = new Set(hidden);

  const set = (ids: string[], ask: boolean) => {
    const next = new Set(hidden);
    for (const id of ids) {
      if (ask) next.delete(id);
      else next.add(id);
    }
    if (next.size >= TOTAL) return; // a briefing with no questions would be empty
    // Keep form order, so the stored list reads like the form
    onChange(ALL_QUESTIONS.map((q) => q.id).filter((id) => next.has(id)));
  };

  const label = (q: Question) => labelFor(q, '');

  return (
    <div className="picker">
      <p className="muted small picker-hint">
        Desmarque o que não quiser perguntar a este cliente.
        {hidden.length > 0 && (
          <button type="button" className="link-button" onClick={() => onChange([])}>
            Marcar todas
          </button>
        )}
      </p>

      <ul className="picker-list">
        {chapters.map((chapter) => {
          const ids = chapter.questions.map((q) => q.id);
          const asked = ids.filter((id) => !skip.has(id)).length;
          const expanded = open === chapter.title;
          return (
            <li key={chapter.title} className="picker-chapter">
              <div className="picker-row">
                <Check
                  checked={asked === ids.length}
                  mixed={asked > 0 && asked < ids.length}
                  label={`Perguntar o capítulo ${chapter.title}`}
                  onChange={(on) => set(ids, on)}
                />
                <button
                  type="button"
                  className="picker-toggle"
                  aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? null : chapter.title)}
                >
                  <span className={asked === 0 ? 'muted' : undefined}>{chapter.title}</span>
                  <span className="muted small">
                    {asked}/{ids.length}
                  </span>
                  <span className={`picker-chevron${expanded ? ' is-open' : ''}`}>
                    <Icon name="chevron" size={16} />
                  </span>
                </button>
              </div>
              {expanded && (
                <ul className="picker-questions">
                  {chapter.questions.map((q) => (
                    <li key={q.id}>
                      <label className={skip.has(q.id) ? 'muted' : undefined}>
                        <input type="checkbox" checked={!skip.has(q.id)} onChange={(e) => set([q.id], e.target.checked)} />
                        {label(q)}
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
