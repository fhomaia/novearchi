import { useId, useState } from 'react';
import { useAutosave } from './autosave';

type Saving = 'idle' | 'saving' | 'saved' | 'error';

/** Free notes of a briefing or project, saved by themselves */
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
    const text = notes;
    setState('saving');
    try {
      await onSave(text);
      setSaved(text);
      setState('saved');
    } catch {
      setState('error');
    }
  };
  useAutosave(notes, changed, save);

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
          {state === 'saved' && !changed && 'Salvo'}
          {state === 'error' && <span className="error">Não foi possível salvar. Tente de novo.</span>}
        </span>
      </div>
    </section>
  );
}
