import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';

const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];
const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

/** Today in Brasília, YYYY-MM-DD */
const todayHere = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

/** YYYY-MM-DD → DD/MM/YYYY */
const toText = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

/** DD/MM/YYYY → YYYY-MM-DD, when it is a real day */
function toIso(text: string): string | null {
  const m = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

/** Digits typed become DD/MM/YYYY */
const mask = (raw: string) => {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
};

/**
 * A day: typed as DD/MM/AAAA or picked on a small month calendar in the admin's look. The value is
 * YYYY-MM-DD, or empty.
 */
export default function DateInput({ value, onChange, label }: {
  value: string;
  onChange: (value: string) => void;
  /** Read by screen readers on the calendar button */
  label?: string;
}) {
  const [text, setText] = useState(toText(value));
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => (value || todayHere()).slice(0, 7));
  const box = useRef<HTMLSpanElement>(null);

  // A value set from outside (or cleared) shows as typed text
  useEffect(() => {
    setText((t) => (toIso(t) === value ? t : toText(value)));
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    // Esc closes only this (caught first, so the panel around stays open)
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', esc, true);
    };
  }, [open]);

  const type = (raw: string) => {
    const next = mask(raw);
    setText(next);
    if (!next) onChange('');
    const iso = toIso(next);
    if (iso) {
      onChange(iso);
      setMonth(iso.slice(0, 7));
    }
  };

  const pick = (iso: string) => {
    onChange(iso);
    setText(toText(iso));
    setOpen(false);
  };

  const toggle = () => {
    if (!open) setMonth((value || todayHere()).slice(0, 7));
    setOpen((o) => !o);
  };

  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const blanks = first.getUTCDay();
  const shift = (by: number) => {
    const d = new Date(Date.UTC(y, m - 1 + by, 1));
    setMonth(d.toISOString().slice(0, 7));
  };
  const today = todayHere();

  return (
    <span className="date-input" ref={box}>
      <input
        value={text}
        onChange={(e) => type(e.target.value)}
        onBlur={() => {
          // Half typed: back to the day it holds
          if (text && !toIso(text)) setText(toText(value));
        }}
        placeholder="dd/mm/aaaa"
        inputMode="numeric"
        autoComplete="off"
      />
      <button
        type="button"
        className="date-input-btn"
        aria-label={label ? `${label}: escolher no calendário` : 'Escolher no calendário'}
        aria-expanded={open}
        onClick={toggle}
      >
        <Icon name="calendar" size={16} />
      </button>
      {open && (
        <span className="date-pop" role="dialog" aria-label="Calendário">
          <span className="date-pop-head">
            <button type="button" className="date-pop-nav" aria-label="Mês anterior" onClick={() => shift(-1)}>
              <Icon name="back" size={14} />
            </button>
            <strong>
              {MONTHS[m - 1]} {y}
            </strong>
            <button type="button" className="date-pop-nav" aria-label="Próximo mês" onClick={() => shift(1)}>
              <Icon name="arrow" size={14} />
            </button>
          </span>
          <span className="date-pop-grid">
            {WEEKDAYS.map((w, i) => (
              <span key={i} className="date-pop-weekday">
                {w}
              </span>
            ))}
            {Array.from({ length: blanks }, (_, i) => (
              <span key={`b${i}`} />
            ))}
            {Array.from({ length: days }, (_, i) => {
              const iso = `${month}-${String(i + 1).padStart(2, '0')}`;
              return (
                <button
                  key={iso}
                  type="button"
                  className={`date-pop-day${iso === value ? ' is-on' : ''}${iso === today ? ' is-today' : ''}`}
                  aria-pressed={iso === value}
                  onClick={() => pick(iso)}
                >
                  {i + 1}
                </button>
              );
            })}
          </span>
          <span className="date-pop-foot">
            <button type="button" className="link-btn" onClick={() => pick(today)}>
              Hoje
            </button>
            {value && (
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  onChange('');
                  setText('');
                  setOpen(false);
                }}
              >
                Limpar
              </button>
            )}
          </span>
        </span>
      )}
    </span>
  );
}
