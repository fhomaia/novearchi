import { useId, useState } from 'react';
import { Icon } from './icons';
import { MAX_GUESTS, parseGuests } from '../../src/projects/stages';

/**
 * Emails invited to an appointment's Google event, kept as comma-separated text. A suggestion (the
 * client's email) can be added with one click.
 */
export default function GuestsInput({ value, onChange, suggest }: {
  value: string;
  onChange: (value: string) => void;
  /** The client, offered as a guest when there is an email and they are not in yet */
  suggest?: { name: string; email: string };
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  const list = parseGuests(value);

  const add = (raw: string) => {
    const found = parseGuests(raw.replace(/[;\s]+/g, ','));
    if (!found.length) {
      setBad(raw.trim() !== '');
      return;
    }
    onChange(parseGuests([...list, ...found].join(',')).join(','));
    setText('');
    setBad(false);
  };

  const offered = suggest && suggest.email && !list.includes(suggest.email.toLowerCase()) ? suggest : null;

  return (
    <div className="guests">
      <label className="small muted" htmlFor={id}>
        Convidados (recebem o convite do Google Agenda)
      </label>
      {list.length > 0 && (
        <ul className="guest-list">
          {list.map((email) => (
            <li key={email} className="guest">
              {email}
              <button
                type="button"
                aria-label={`Tirar ${email}`}
                onClick={() => onChange(list.filter((e) => e !== email).join(','))}
              >
                <Icon name="close" size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.length < MAX_GUESTS && (
        <div className="guest-add">
          <input
            id={id}
            type="email"
            inputMode="email"
            placeholder="email@exemplo.com"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setBad(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',') {
                e.preventDefault();
                add(text);
              }
            }}
            onBlur={() => text && add(text)}
          />
          <button type="button" className="btn btn-outline btn-compact" onClick={() => add(text)}>
            Adicionar
          </button>
        </div>
      )}
      {bad && <span className="error small">Esse e-mail não parece válido.</span>}
      {offered && (
        <button type="button" className="chip chip-small guest-suggest" onClick={() => add(offered.email)}>
          <Icon name="plus" size={12} />
          Convidar {offered.name || 'o cliente'} ({offered.email})
        </button>
      )}
    </div>
  );
}
