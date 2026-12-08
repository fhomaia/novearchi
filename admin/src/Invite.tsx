import { useEffect, useState } from 'react';
import { ApiError, google } from './api';
import { publishInvites, useInvites } from './invites';
import { googleStatus } from './busy';
import { Icon } from './icons';

/** "08/12" */
const dayMonth = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

const people = (n: number) => (n === 1 ? '1 pessoa' : `${n} pessoas`);

/**
 * Google's invitation for one appointment, sent by hand: saving never emails anyone. Says whether it
 * went, and offers to send it (or its update, when the time or the guests changed after it)
 */
export default function InviteBox({
  owner,
  slot,
  evento = false,
  guests,
  ready = true,
  before,
}: {
  /** Project id, or the calendar event's id */
  owner: string;
  /** "stage.field", or "evento" */
  slot: string;
  evento?: boolean;
  /** The guests as they are now */
  guests: string[];
  /** False while the appointment isn't complete (no date yet) */
  ready?: boolean;
  /** Saves what is pending first; false when it couldn't */
  before?: () => Promise<boolean>;
}) {
  const list = useInvites();
  const [linked, setLinked] = useState<boolean | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    void googleStatus().then((s) => setLinked(!!s?.connected));
  }, []);

  const sent = list.find((i) => i.owner === owner && i.slot === slot);
  if (!sent && !guests.length) return null;
  if (linked === null) return null;
  if (!linked) {
    return (
      <p className="invite-box small muted">
        Conecte o Google Agenda (em Calendário) para enviar o convite aos convidados.
      </p>
    );
  }

  const send = async () => {
    setSending(true);
    setProblem(null);
    try {
      if (before && !(await before())) {
        setProblem('Complete o compromisso antes de enviar o convite.');
        return;
      }
      publishInvites(await google.sendInvite(owner, slot, evento));
    } catch (e) {
      setProblem(
        e instanceof ApiError && e.code === 'no_guests'
          ? 'Adicione ao menos um convidado.'
          : 'Não foi possível enviar o convite. Tente de novo.',
      );
    } finally {
      setSending(false);
    }
  };

  const button = (label: string) => (
    <button type="button" className="btn btn-blue btn-compact" disabled={sending || !ready} onClick={send}>
      <Icon name="send" size={14} />
      {sending ? 'Enviando…' : label}
    </button>
  );

  return (
    <div className={`invite-box${sent && !sent.outdated ? ' is-sent' : sent ? ' is-outdated' : ''}`}>
      <span className="invite-box-text small">
        {!sent && `Os convidados só recebem o convite do Google por e-mail quando você clicar em "Enviar convite".`}
        {sent && !sent.outdated && (
          <>
            <Icon name="check" size={14} /> Convite enviado a {people(sent.guests.length)} em {dayMonth(sent.sent_at)}
          </>
        )}
        {sent?.outdated &&
          `Mudou depois do convite de ${dayMonth(sent.sent_at)}: os convidados ainda têm a versão anterior até você enviar a atualização.`}
      </span>
      {!sent && button('Enviar convite')}
      {sent?.outdated && button('Enviar atualização')}
      {problem && <span className="error small">{problem}</span>}
    </div>
  );
}
