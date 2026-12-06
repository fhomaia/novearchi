import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from './api';
import { useSession } from './session';
import { Icon } from './icons';

/** Registers a client and opens the new briefing, where the personal link is ready to send */
export default function NewBriefing({ onClose }: { onClose: () => void }) {
  const { refresh } = useSession();
  const navigate = useNavigate();
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = async (e: FormEvent) => {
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
    try {
      const { id } = await api.create({ nome, telefone, email });
      await refresh();
      navigate(`/briefings/${id}`);
    } catch {
      setError('Não foi possível criar. Confira o e-mail e tente de novo.');
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" role="dialog" aria-modal="true" aria-labelledby="new-briefing-title" onSubmit={submit}>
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
          <span>Telefone / WhatsApp</span>
          <input
            type="tel"
            value={telefone}
            onChange={(e) => setTelefone(e.target.value)}
            placeholder="(31) 99999-0000"
            maxLength={40}
          />
        </label>
        <label className="field">
          <span>E-mail</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} />
        </label>
        {error && <p className="error small">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline btn-compact" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-orange btn-compact" disabled={saving}>
            {saving ? 'Criando…' : 'Criar link'}
          </button>
        </div>
      </form>
    </div>
  );
}
