import { useId, useState } from 'react';

type Saving = 'idle' | 'saving' | 'saved' | 'error';

/** Free notes of a briefing or project, saved with a button */
export default function Notes({ initial, onSave, placeholder = 'Conversas, combinados, próximos passos…' }: {
  initial: string;
  onSave: (notes: string) => Promise<unknown>;
  placeholder?: string;
}) {
  const id = useId();
  const [notes, setNotes] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [state, setState] = useState<Saving>('idle');
  const changed = notes !== saved;

  const save = async () => {
    setState('saving');
    try {
      await onSave(notes);
      setSaved(notes);
      setState('saved');
    } catch {
      setState('error');
    }
  };

  return (
    <section className="panel">
      <h2 className="side-title">
        <label htmlFor={id}>Anotações</label>
      </h2>
      <textarea
        id={id}
        className="notes"
        rows={6}
        value={notes}
        placeholder={placeholder}
        onChange={(e) => {
          setNotes(e.target.value);
          setState('idle');
        }}
      />
      <div className="notes-foot">
        <span className="status-line" role="status">
          {state === 'saving' && 'Salvando…'}
          {state === 'saved' && !changed && 'Anotações salvas.'}
          {state === 'error' && <span className="error">Não foi possível salvar.</span>}
        </span>
        <button
          type="button"
          className="btn btn-orange btn-compact"
          disabled={!changed || state === 'saving'}
          onClick={save}
        >
          Salvar
        </button>
      </div>
    </section>
  );
}
