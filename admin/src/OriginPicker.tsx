import { ORIGINS, originOf } from '../../src/projects/stages';

/** Where the client came from: one choice, and a detail for the choices that ask for it */
export default function OriginPicker({ origem, detalhe, onChange }: {
  origem: string;
  detalhe: string;
  onChange: (origem: string, detalhe: string) => void;
}) {
  const asks = originOf(origem)?.detail;
  return (
    <div className="origin">
      <span className="origin-label">De onde veio o cliente?</span>
      <div className="chips" role="radiogroup" aria-label="De onde veio o cliente">
        {ORIGINS.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={origem === o.id}
            className={`chip${origem === o.id ? ' is-on' : ''}`}
            // A second click clears the choice
            onClick={() => onChange(origem === o.id ? '' : o.id, origem === o.id ? '' : detalhe)}
          >
            {o.label}
          </button>
        ))}
      </div>
      {asks && (
        <label className="field">
          <span>{asks}</span>
          <input value={detalhe} onChange={(e) => onChange(origem, e.target.value)} maxLength={200} />
        </label>
      )}
    </div>
  );
}
