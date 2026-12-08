import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import type { BriefingItem } from './api';
import { questionsCount } from './questions';
import { searchable } from './format';
import { Icon } from './icons';

/**
 * Field to find a briefing by typing part of the client's name (accents ignored) and pick it from
 * the suggestions, by click or with the arrow keys and Enter.
 */
export default function BriefingSearch({ briefings, chosen, onChoose, label }: {
  briefings: BriefingItem[];
  /** The picked briefing, shown in the field; null when none */
  chosen: BriefingItem | null;
  onChoose: (briefing: BriefingItem | null) => void;
  label: string;
}) {
  const listId = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const matches = useMemo(() => {
    const words = searchable(query).split(/\s+/).filter(Boolean);
    return briefings.filter((b) => {
      const name = searchable(b.nome);
      return words.every((w) => name.includes(w));
    });
  }, [briefings, query]);

  const choose = (b: BriefingItem) => {
    onChoose(b);
    setQuery('');
    setOpen(false);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return setOpen(true);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (matches.length ? (i + step + matches.length) % matches.length : 0));
    } else if (e.key === 'Enter' && open) {
      e.preventDefault(); // pick, don't submit the form
      if (matches[active]) choose(matches[active]);
    } else if (e.key === 'Escape' && open) {
      e.stopPropagation(); // close the suggestions, not the modal
      setOpen(false);
    }
  };

  const showing = open || !chosen;
  return (
    <div className="search-pick">
      <div className="search-pick-field">
        <Icon name="search" size={16} />
        <input
          role="combobox"
          aria-label={label}
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && matches[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          placeholder="Digite o nome do cliente"
          value={showing ? query : `${chosen.nome} · ${questionsCount(chosen.hidden)}`}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
        {chosen && !open && (
          <button type="button" className="icon-btn" aria-label="Não copiar" onClick={() => onChoose(null)}>
            <Icon name="close" size={14} />
          </button>
        )}
      </div>
      {open && (
        <ul className="search-pick-list" id={listId} role="listbox">
          {matches.length === 0 && <li className="muted small search-pick-empty">Nenhum briefing com esse nome</li>}
          {matches.map((b, i) => (
            <li
              key={b.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'is-active' : undefined}
              // mousedown, so the choice happens before the field loses focus and closes the list
              onMouseDown={(e) => {
                e.preventDefault();
                choose(b);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <span>{b.nome}</span>
              <span className="muted small">{questionsCount(b.hidden)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
