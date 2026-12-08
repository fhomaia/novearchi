import { useState } from 'react';
import { Icon } from './icons';

type Answer = 'aceita' | 'recusada';

/** Where each answer takes the project */
const NEXT: Record<Answer, { stage: string; title: string }> = {
  aceita: { stage: 'contrato', title: 'Contrato' },
  recusada: { stage: 'conclusao', title: 'Conclusão' },
};

/** "08/12" */
const dayMonth = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * The proposal's answer: "aceita" moves the project to Contrato, "recusada" to Conclusão, each one
 * tagging it. Once answered, it says so, and can be undone (back to Proposta).
 */
export default function ProposalAnswer({
  answer,
  answeredOn,
  onAnswer,
}: {
  answer: string;
  answeredOn: string;
  /** Saves the answer (empty to undo) and moves the project to `stage`; false when it couldn't */
  onAnswer: (answer: Answer | '', stage: string) => Promise<boolean>;
}) {
  const [asking, setAsking] = useState<Answer | 'undo' | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const run = async (value: Answer | '') => {
    setBusy(true);
    setFailed(false);
    const ok = await onAnswer(value, value ? NEXT[value].stage : 'proposta');
    setBusy(false);
    if (ok) setAsking(null);
    else setFailed(true);
  };

  if (answer === 'aceita' || answer === 'recusada') {
    return (
      <div className={`proposal-answer is-${answer}`}>
        <span className="proposal-answer-result">
          <Icon name={answer === 'aceita' ? 'check' : 'close'} size={16} />
          <span>
            <strong>Proposta {answer}</strong>
            {answeredOn && ` em ${dayMonth(answeredOn)}`} · projeto levado para {NEXT[answer].title}
          </span>
        </span>
        {asking === 'undo' ? (
          <span className="proposal-answer-confirm">
            <span className="small">Desfazer e voltar o projeto para Proposta?</span>
            <button type="button" className="btn btn-outline btn-compact" onClick={() => setAsking(null)}>
              Não
            </button>
            <button type="button" className="btn btn-blue btn-compact" disabled={busy} onClick={() => run('')}>
              {busy ? 'Desfazendo…' : 'Desfazer'}
            </button>
          </span>
        ) : (
          <button type="button" className="link-btn" onClick={() => setAsking('undo')}>
            Desfazer
          </button>
        )}
        {failed && <span className="error small">Não foi possível. Tente de novo.</span>}
      </div>
    );
  }

  return (
    <div className="proposal-answer">
      <span className="file-field-label">Resposta do cliente</span>
      {asking && asking !== 'undo' ? (
        <span className="proposal-answer-confirm">
          <span className="small">
            {asking === 'aceita'
              ? 'Marcar a proposta como aceita e levar o projeto para Contrato?'
              : 'Marcar a proposta como recusada e levar o projeto para Conclusão?'}
          </span>
          <button type="button" className="btn btn-outline btn-compact" onClick={() => setAsking(null)}>
            Não
          </button>
          <button
            type="button"
            className={`btn btn-compact ${asking === 'aceita' ? 'btn-green' : 'btn-danger'}`}
            disabled={busy}
            onClick={() => run(asking)}
          >
            {busy ? 'Salvando…' : asking === 'aceita' ? 'Sim, aceita' : 'Sim, recusada'}
          </button>
        </span>
      ) : (
        <span className="proposal-answer-buttons">
          <button type="button" className="btn btn-green btn-compact" onClick={() => setAsking('aceita')}>
            <Icon name="check" size={14} />
            Proposta aceita
          </button>
          <button type="button" className="btn btn-outline-danger btn-compact" onClick={() => setAsking('recusada')}>
            <Icon name="close" size={14} />
            Proposta recusada
          </button>
        </span>
      )}
      {failed && <span className="error small">Não foi possível. Tente de novo.</span>}
    </div>
  );
}
