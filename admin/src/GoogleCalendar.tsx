import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { google, type GoogleCalendarInfo, type GoogleStatus } from './api';
import { Icon } from './icons';

/** What came back from Google's permission page (?google=…) */
const RESULTS: Record<string, { ok: boolean; text: string }> = {
  conectado: { ok: true, text: 'Google Agenda conectado. Os agendamentos já foram enviados.' },
  cancelado: { ok: false, text: 'A conexão com o Google foi cancelada.' },
  expirado: { ok: false, text: 'A conexão demorou demais. Tente de novo.' },
  permissao: { ok: false, text: 'O Google não deu a permissão da agenda. Tente de novo e marque a opção da agenda.' },
  erro: { ok: false, text: 'Não foi possível conectar ao Google. Tente de novo.' },
};

/**
 * The link between the admin's calendar and Google Calendar: connect, its state, sync again, which of
 * the account's calendars show in the month, disconnect
 */
export default function GoogleCalendar({ status, onStatus, onShown }: {
  status: GoogleStatus;
  onStatus: (status: GoogleStatus) => void;
  /** The calendars shown changed: the month asks for their events again */
  onShown: () => void;
}) {
  const [busy, setBusy] = useState<'sync' | 'disconnect' | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [params, setParams] = useSearchParams();

  // The result Google's round trip came back with: shown once, then out of the address
  useEffect(() => {
    const result = params.get('google');
    if (!result) return;
    setMessage(RESULTS[result] ?? RESULTS.erro);
    const next = new URLSearchParams(params);
    next.delete('google');
    setParams(next, { replace: true });
  }, [params, setParams]);

  const refresh = async () => onStatus(await google.status().catch(() => status));

  const sync = async () => {
    setBusy('sync');
    setMessage(null);
    try {
      await google.sync();
      setMessage({ ok: true, text: 'Tudo enviado para o Google Agenda.' });
    } catch {
      setMessage({ ok: false, text: 'O Google não respondeu. Tente de novo daqui a pouco.' });
    } finally {
      await refresh();
      setBusy(null);
    }
  };

  const disconnect = async () => {
    setBusy('disconnect');
    try {
      await google.disconnect();
      await refresh();
      setConfirm(false);
      setMessage({ ok: true, text: `Desconectado. A agenda "${status.calendar}" continua no Google, sem novas mudanças.` });
      onShown();
    } catch {
      setMessage({ ok: false, text: 'Não foi possível desconectar. Tente de novo.' });
    } finally {
      setBusy(null);
    }
  };

  const linked = status.connected;
  return (
    <section className={`google-box${linked?.last_error ? ' has-error' : ''}`} aria-label="Google Agenda">
      <Icon name="calendar" size={18} />
      <div className="google-text">
        {!status.configured ? (
          <span className="muted small">Google Agenda ainda não configurado no servidor.</span>
        ) : linked ? (
          <>
            <strong>Google Agenda</strong>
            <span className="muted small">
              Agendamentos vão para "{status.calendar}" em {linked.email || 'sua conta'}
            </span>
            {linked.last_error && (
              <span className="error small">A última mudança não chegou ao Google. Clique em "Sincronizar agora".</span>
            )}
          </>
        ) : (
          <>
            <strong>Google Agenda</strong>
            <span className="muted small">
              Conecte para mandar reuniões, visitas e entregas ao Google Agenda e ver aqui as suas outras agendas.
            </span>
          </>
        )}
        {message && <span className={`small ${message.ok ? 'google-ok' : 'error'}`}>{message.text}</span>}
      </div>
      {status.configured && !linked && (
        <a className="btn btn-blue btn-compact" href={google.connectUrl}>
          Conectar
        </a>
      )}
      {linked && linked.can_read && <ShownCalendars onShown={onShown} />}
      {linked && !linked.can_read && (
        <div className="google-actions">
          <span className="small muted">Para ver aqui as suas outras agendas, conecte de novo e permita a leitura.</span>
          <a className="btn btn-outline btn-compact" href={google.connectUrl}>
            Conectar de novo
          </a>
        </div>
      )}
      {linked &&
        (confirm ? (
          <div className="google-actions">
            <span className="small">Desconectar?</span>
            <button type="button" className="btn btn-outline btn-compact" onClick={() => setConfirm(false)}>
              Cancelar
            </button>
            <button type="button" className="btn btn-orange btn-compact" disabled={!!busy} onClick={disconnect}>
              {busy === 'disconnect' ? 'Desconectando…' : 'Desconectar'}
            </button>
          </div>
        ) : (
          <div className="google-actions">
            <button type="button" className="btn btn-outline btn-compact" disabled={!!busy} onClick={sync}>
              <Icon name="sync" size={14} />
              {busy === 'sync' ? 'Sincronizando…' : 'Sincronizar agora'}
            </button>
            <button type="button" className="link-plain small" onClick={() => setConfirm(true)}>
              Desconectar
            </button>
          </div>
        ))}
    </section>
  );
}

/** Which of the account's calendars show in the month, read-only */
function ShownCalendars({ onShown }: { onShown: () => void }) {
  const [calendars, setCalendars] = useState<GoogleCalendarInfo[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    google.calendars().then(setCalendars, () => setFailed(true));
  }, []);

  const toggle = async (id: string) => {
    if (!calendars) return;
    const before = calendars;
    const next = calendars.map((c) => (c.id === id ? { ...c, shown: !c.shown } : c));
    setCalendars(next);
    try {
      setCalendars(await google.setShown(next.filter((c) => c.shown).map((c) => c.id)));
      onShown();
    } catch {
      setCalendars(before);
    }
  };

  if (failed) return <span className="error small google-actions">Não foi possível ler as suas agendas do Google.</span>;
  if (!calendars) return null;
  return (
    <fieldset className="google-calendars">
      <legend className="small muted">Suas agendas exibidas aqui (só leitura)</legend>
      {calendars.length === 0 && <span className="small muted">Nenhuma outra agenda na conta.</span>}
      {calendars.map((c) => (
        <label key={c.id} className="google-calendar">
          <input type="checkbox" checked={c.shown} onChange={() => toggle(c.id)} />
          <span className="kind-dot" style={{ background: c.color }} aria-hidden="true" />
          <span>{c.name}</span>
        </label>
      ))}
    </fieldset>
  );
}
