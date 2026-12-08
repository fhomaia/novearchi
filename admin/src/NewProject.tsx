import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from './api';
import { useSession } from './session';
import { Icon } from './icons';
import { maskPhone } from './format';
import OriginPicker from './OriginPicker';

/** Registers a project; it starts in the first stage and opens its page */
export default function NewProject({ onClose }: { onClose: () => void }) {
  const { patchProject } = useSession();
  const navigate = useNavigate();
  const [nome, setNome] = useState('');
  const [cliente, setCliente] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [endereco, setEndereco] = useState('');
  const [origem, setOrigem] = useState('');
  const [origemDetalhe, setOrigemDetalhe] = useState('');
  const [aprovacao, setAprovacao] = useState(false);
  const [obra, setObra] = useState(false);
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
      setError('Dê um nome ao projeto.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const project = await api.createProject({
        nome, cliente, telefone, email, endereco, aprovacao, obra, origem, origem_detalhe: origemDetalhe,
      });
      patchProject(project.id, project);
      onClose();
      navigate(`/projetos?projeto=${project.id}`);
    } catch {
      setError('Não foi possível criar. Confira o e-mail e tente de novo.');
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="new-project-title" onSubmit={submit}>
        <div className="modal-head">
          <h2 id="new-project-title">Novo projeto</h2>
          <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
            <Icon name="close" size={18} />
          </button>
        </div>
        <p className="muted small">O projeto começa na etapa Proposta. Dá para mudar tudo depois.</p>
        <label className="field">
          <span>Nome do projeto</span>
          <input
            ref={first}
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex.: Apartamento Lourdes"
            maxLength={200}
            required
          />
        </label>
        <label className="field">
          <span>Cliente</span>
          <input value={cliente} onChange={(e) => setCliente(e.target.value)} maxLength={200} />
        </label>
        <div className="field-row">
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
        </div>
        <label className="field">
          <span>Endereço da obra</span>
          <input value={endereco} onChange={(e) => setEndereco(e.target.value)} maxLength={200} />
        </label>
        <OriginPicker
          origem={origem}
          detalhe={origemDetalhe}
          onChange={(o, d) => {
            setOrigem(o);
            setOrigemDetalhe(d);
          }}
        />
        <fieldset className="checks">
          <legend className="muted small">Etapas opcionais</legend>
          <label>
            <input type="checkbox" checked={aprovacao} onChange={(e) => setAprovacao(e.target.checked)} />
            Precisa de aprovação na prefeitura
          </label>
          <label>
            <input type="checkbox" checked={obra} onChange={(e) => setObra(e.target.checked)} />
            Terá acompanhamento de obra
          </label>
        </fieldset>
        {error && <p className="error small">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline btn-compact" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-orange btn-compact" disabled={saving}>
            {saving ? 'Criando…' : 'Criar projeto'}
          </button>
        </div>
      </form>
    </div>
  );
}
