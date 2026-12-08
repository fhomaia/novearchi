import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type BriefingItem } from './api';
import { useSession } from './session';
import { Icon } from './icons';
import QuestionPicker from './QuestionPicker';
import { minutesOf, questionsSummary } from './questions';
import BriefingSearch from './BriefingSearch';
import { maskPhone } from './format';
import { inviteMessage, whatsappInvite } from './status';
import { callName, whatsappLink } from '../../src/briefing/contact';

type Channel = 'whatsapp' | 'email';
const CHANNELS: { id: Channel; label: string; icon: 'phone' | 'mail'; needs: string }[] = [
  { id: 'whatsapp', label: 'WhatsApp', icon: 'phone', needs: 'Coloque um telefone com DDD' },
  { id: 'email', label: 'E-mail', icon: 'mail', needs: 'Coloque um e-mail' },
];

/** Registers a client and opens the new briefing, where the personal link is ready to send */
export default function NewBriefing({ onClose }: { onClose: () => void }) {
  const { refresh, briefings } = useSession();
  const navigate = useNavigate();
  const [nome, setNome] = useState('');
  const [saudacao, setSaudacao] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [hidden, setHidden] = useState<string[]>([]);
  // Briefing whose questions were copied; cleared once the questions are changed by hand
  const [source, setSource] = useState<BriefingItem | null>(null);
  // Only briefings made here can have a custom set of questions (imported ones asked them all)
  const sources = briefings.filter((b) => b.token);
  const copyFrom = (b: BriefingItem | null) => {
    setSource(b);
    setHidden(b?.hidden ?? []);
  };
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  // "Criar e enviar" goes by the channel picked, as long as the contact for it was typed
  const [channel, setChannel] = useState<Channel>('whatsapp');
  const available: Record<Channel, boolean> = {
    whatsapp: !!whatsappLink(telefone),
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()),
  };
  const sendBy: Channel | null = available[channel] ? channel : CHANNELS.find((c) => available[c.id])?.id ?? null;

  const submit = async (e: FormEvent, send = false) => {
    e.preventDefault();
    if (!nome.trim()) {
      setError('Coloque o nome do cliente.');
      return;
    }
    if (!telefone.trim() && !email.trim()) {
      setError('Coloque o telefone ou o e-mail: o formulário não pede mais o contato.');
      return;
    }
    setSaving(true);
    setError(null);
    // Opened during the click, or the browser blocks it as a pop-up; filled in once the link exists
    const chat = send && sendBy === 'whatsapp' ? window.open('', '_blank') : null;
    try {
      const { id, token } = await api.create({ nome, saudacao, telefone, email, hidden });
      if (send && sendBy === 'whatsapp') {
        const target = whatsappInvite(telefone, inviteMessage(callName(nome, saudacao), token, minutesOf(hidden)))!;
        if (chat) chat.location.href = target;
        else window.location.href = target;
        await api.update(id, { sent: true });
      } else if (send && sendBy === 'email') {
        // Sent by the server from the office's address; if it fails, the briefing page says so and offers to retry
        const emailed = await api.emailInvite(id).then(() => true, () => false);
        await refresh();
        navigate(`/briefings/${id}`, { state: emailed ? undefined : { emailFailed: true } });
        return;
      }
      await refresh();
      navigate(`/briefings/${id}`);
    } catch {
      chat?.close();
      setError('Não foi possível criar. Confira o e-mail e tente de novo.');
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="new-briefing-title" onSubmit={submit}>
        <div className="modal-head">
          <h2 id="new-briefing-title">Novo briefing</h2>
          <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
            <Icon name="close" size={18} />
          </button>
        </div>
        <p className="muted small">
          O cliente recebe um link só dele. O formulário não pede nome nem contato: o briefing usa os dados daqui.
        </p>
        <label className="field">
          <span>Nome do cliente</span>
          <input ref={first} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={200} required />
        </label>
        <label className="field">
          <span>Como chamar no formulário</span>
          <input
            value={saudacao}
            onChange={(e) => setSaudacao(e.target.value)}
            placeholder={callName(nome) || 'Ex.: Ana e Pedro'}
            maxLength={200}
          />
          <small className="field-hint">Opcional. Vazio, o formulário usa o primeiro nome.</small>
        </label>
        <label className="field">
          <span>Telefone / WhatsApp</span>
          <input
            type="tel"
            value={telefone}
            onChange={(e) => setTelefone(maskPhone(e.target.value))}
            placeholder="(31) 99999-0000"
            maxLength={40}
          />
        </label>
        <label className="field">
          <span>E-mail</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} />
        </label>
        <div className="picker-box">
          <div className="picker-summary">
            <strong>Perguntas</strong>
            <span className="muted small">{questionsSummary(hidden)}</span>
          </div>
          {sources.length > 0 && (
            <div className="picker-copy">
              <span className="muted small">Copiar as perguntas de outro briefing</span>
              <BriefingSearch
                briefings={sources}
                chosen={source}
                onChoose={copyFrom}
                label="Copiar as perguntas de outro briefing"
              />
            </div>
          )}
          <QuestionPicker
            hidden={hidden}
            onChange={(next) => {
              setHidden(next);
              setSource(null);
            }}
          />
        </div>
        {error && <p className="error small">{error}</p>}
        <div className="send-by" role="radiogroup" aria-label="Enviar o link por">
          <span className="muted small">Enviar o link por</span>
          {CHANNELS.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={sendBy === c.id}
              className={`chip${sendBy === c.id ? ' is-on' : ''}`}
              disabled={!available[c.id]}
              title={available[c.id] ? undefined : c.needs}
              onClick={() => setChannel(c.id)}
            >
              <Icon name={c.icon} size={14} />
              {c.label}
            </button>
          ))}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-outline btn-compact" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-outline btn-compact" disabled={saving}>
            Só criar o link
          </button>
          <button
            type="button"
            className="btn btn-orange btn-compact"
            disabled={saving || !sendBy}
            title={sendBy ? undefined : 'Coloque um telefone ou e-mail para enviar'}
            onClick={(e) => submit(e, true)}
          >
            {saving ? 'Criando…' : 'Criar e enviar'}
          </button>
        </div>
      </form>
    </div>
  );
}
