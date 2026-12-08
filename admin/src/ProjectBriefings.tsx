import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, pdfUrl, type Briefing, type BriefingItem, type Project } from './api';
import { useSession } from './session';
import { Icon } from './icons';
import StatusChip from './StatusChip';
import QuestionPicker from './QuestionPicker';
import BriefingSearch from './BriefingSearch';
import { backState } from './backTo';
import { minutesOf, questionsSummary } from './questions';
import { dateShort, maskPhone } from './format';
import { inviteMessage, statusOf, whatsappInvite } from './status';
import { callName, whatsappLink } from '../../src/briefing/contact';
import { formatAnswer, peopleOf } from '../../src/briefing/answers';
import { ALL_QUESTIONS } from '../../src/briefing/visibility';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The answers shown on a briefing's card: id, and the label above it */
const HIGHLIGHTS: { id: string; label: string }[] = [
  { id: 'orcamento', label: 'Orçamento' },
  { id: 'inicio', label: 'Início da obra' },
  { id: 'pronta', label: 'Obra pronta' },
  { id: 'moradores', label: 'Moradores' },
  { id: 'estilo', label: 'Estilo' },
  { id: 'animais', label: 'Animais' },
];

const answerOf = (b: Briefing, id: string) => {
  const q = ALL_QUESTIONS.find((x) => x.id === id);
  if (!q || !b.answers) return '';
  if (q.type === 'people') {
    const n = peopleOf(b.answers, q.id).length;
    return n ? (n === 1 ? '1 pessoa' : `${n} pessoas`) : '';
  }
  return formatAnswer(q, b.answers);
};

/**
 * Levantamento's first part: the project's briefings, one per family member if they like. Each one
 * says where it stands; an answered one, a summary. More are sent from here, already the project's.
 */
export default function ProjectBriefings({ project }: { project: Project }) {
  const { briefings } = useSession();
  const mine = briefings
    .filter((b) => b.project_id === project.id)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const answered = mine.filter((b) => b.answered_at);
  // The latest answer opens with its summary
  const [open, setOpen] = useState<string | null>(() =>
    answered.length ? [...answered].sort((a, b) => b.answered_at!.localeCompare(a.answered_at!))[0].id : null,
  );
  const [adding, setAdding] = useState(false);

  return (
    <div className="briefings-of">
      <p className="muted small">
        O briefing guia o levantamento. Dá para enviar a mais de uma pessoa da família: cada uma responde pelo próprio
        link, e as respostas ficam aqui.
      </p>
      {mine.map((b) => (
        <BriefingCard
          key={b.id}
          project={project}
          briefing={b}
          open={open === b.id}
          onToggle={() => setOpen((o) => (o === b.id ? null : b.id))}
        />
      ))}
      {answered.length > 1 && (
        <div className="briefings-compare">
          <Icon name="menu" size={16} />
          <span>Mais de uma resposta: veja lado a lado onde a família concorda e onde diverge.</span>
          <Link to={`/briefings/comparar?ids=${answered.map((b) => b.id).join(',')}`} state={backTo(project)}>
            Comparar respostas
          </Link>
        </div>
      )}
      {mine.length === 0 || adding ? (
        <SendBriefing
          project={project}
          first={mine.length === 0}
          onDone={() => setAdding(false)}
          onCancel={mine.length ? () => setAdding(false) : undefined}
        />
      ) : (
        <button type="button" className="briefings-add" onClick={() => setAdding(true)}>
          <Icon name="plus" size={15} />
          Enviar briefing para outra pessoa
        </button>
      )}
    </div>
  );
}

/** Back from the briefing (or the comparison) to this project's Levantamento */
const backTo = (project: Project) => backState(`/projetos?projeto=${project.id}&etapa=levantamento`, project.nome);

function BriefingCard({
  project,
  briefing: b,
  open,
  onToggle,
}: {
  project: Project;
  briefing: BriefingItem;
  open: boolean;
  onToggle: () => void;
}) {
  const status = statusOf(b);
  const info = b.answered_at
    ? `${b.sent_at ? `Enviado em ${dateShort(b.sent_at)} · ` : ''}respondido em ${dateShort(b.answered_at)}`
    : b.sent_at
      ? `Enviado em ${dateShort(b.sent_at)}`
      : `Link criado em ${dateShort(b.created_at)}, ainda não enviado`;
  return (
    <section className={`briefing-card is-${status}`}>
      <div className="briefing-card-head">
        <span className="briefing-avatar" aria-hidden="true">
          {b.nome.trim().charAt(0).toUpperCase()}
        </span>
        <span className="briefing-card-who">
          <strong>{b.nome}</strong>
          <span className="muted small">{info}</span>
        </span>
        <StatusChip status={status} />
      </div>
      {b.answered_at ? (
        <>
          {open && <Summary id={b.id} />}
          <div className="briefing-card-actions">
            <Link className="btn btn-blue btn-compact" to={`/briefings/${b.id}`} state={backTo(project)}>
              Ver briefing completo
            </Link>
            <a className="btn btn-outline btn-compact" href={pdfUrl(b.id)} target="_blank" rel="noreferrer">
              Baixar PDF
            </a>
            <button type="button" className="link-btn briefing-card-toggle" onClick={onToggle} aria-expanded={open}>
              {open ? 'Ocultar resumo' : 'Ver resumo'}
            </button>
          </div>
        </>
      ) : (
        b.token && <Remind project={project} briefing={b} />
      )}
    </section>
  );
}

/** The highlights of an answered briefing (loaded when shown) */
function Summary({ id }: { id: string }) {
  const [briefing, setBriefing] = useState<Briefing | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stale = false;
    api.briefing(id).then(
      (b) => !stale && setBriefing(b),
      () => !stale && setFailed(true),
    );
    return () => {
      stale = true;
    };
  }, [id]);
  if (failed) return <p className="error small">Não foi possível carregar as respostas.</p>;
  if (!briefing) return <p className="muted small">Carregando as respostas…</p>;
  const shown = HIGHLIGHTS.map((h) => ({ ...h, value: answerOf(briefing, h.id) })).filter((h) => h.value);
  const wish = answerOf(briefing, 'desejos');
  return (
    <div className="briefing-summary">
      {shown.length > 0 && (
        <div className="briefing-highlights">
          {shown.map((h) => (
            <div key={h.id} className="briefing-highlight">
              <span>{h.label}</span>
              <strong title={h.value}>{h.value}</strong>
            </div>
          ))}
        </div>
      )}
      {wish && (
        <div className="briefing-highlight is-wide">
          <span>Desejos e sonhos</span>
          <p>“{wish}”</p>
        </div>
      )}
    </div>
  );
}

/** Sends (again) the link of a briefing not answered yet */
function Remind({ project, briefing: b }: { project: Project; briefing: BriefingItem }) {
  const { refresh } = useSession();
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'copied' | 'error'>('idle');
  const message = inviteMessage(callName(b.nome), b.token!, minutesOf(b.hidden));
  const wa = whatsappInvite(b.telefone, message);
  const markSent = () => {
    if (!b.sent_at) void api.update(b.id, { sent: true }).then(refresh, () => {});
  };
  const email = async () => {
    setState('sending');
    try {
      await api.emailInvite(b.id);
      await refresh();
      setState('sent');
    } catch {
      setState('error');
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setState('copied');
      markSent();
    } catch {
      setState('error');
    }
  };
  const again = !!b.sent_at;
  return (
    <div className="briefing-card-actions">
      {wa && (
        <a className="btn btn-outline btn-compact" href={wa} target="_blank" rel="noreferrer" onClick={markSent}>
          <Icon name="phone" size={14} />
          {again ? 'Lembrar por WhatsApp' : 'Enviar por WhatsApp'}
        </a>
      )}
      {b.email && (
        <button type="button" className="btn btn-outline btn-compact" disabled={state === 'sending'} onClick={email}>
          <Icon name="mail" size={14} />
          {state === 'sending'
            ? 'Enviando…'
            : state === 'sent'
              ? 'E-mail enviado!'
              : again
                ? 'Reenviar por e-mail'
                : 'Enviar por e-mail'}
        </button>
      )}
      <button type="button" className="btn btn-outline btn-compact" onClick={copy}>
        <Icon name="link" size={14} />
        {state === 'copied' ? 'Copiado!' : 'Copiar link'}
      </button>
      <Link className="link-btn briefing-card-toggle" to={`/briefings/${b.id}`} state={backTo(project)}>
        Abrir
      </Link>
      {state === 'error' && <span className="error small">Não foi possível. Tente de novo.</span>}
    </div>
  );
}

/** A new briefing for someone of the family, sent at once by email or WhatsApp (or just its link) */
function SendBriefing({
  project,
  first,
  onDone,
  onCancel,
}: {
  project: Project;
  /** The project's first: starts with the project's client */
  first: boolean;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const { refresh, briefings } = useSession();
  // Questions copied from another briefing (only ones made here can have a custom set); by default the
  // project's latest, as the family usually gets the same questions
  const sources = briefings.filter((b) => b.token);
  const [source, setSource] = useState<BriefingItem | null>(
    () =>
      sources.filter((b) => b.project_id === project.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ??
      null,
  );
  const [nome, setNome] = useState(first ? project.cliente : '');
  const [saudacao, setSaudacao] = useState('');
  const [email, setEmail] = useState(first ? project.email : '');
  const [telefone, setTelefone] = useState(first ? project.telefone : '');
  const [hidden, setHidden] = useState<string[]>(() => source?.hidden ?? []);
  const [picking, setPicking] = useState(false);
  const copyFrom = (b: BriefingItem | null) => {
    setSource(b);
    setHidden(b?.hidden ?? []);
  };
  const [busy, setBusy] = useState<'email' | 'whatsapp' | 'link' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canEmail = EMAIL_RE.test(email.trim());
  const canWhatsapp = !!whatsappLink(telefone);

  const create = async (by: 'email' | 'whatsapp' | 'link') => {
    if (!nome.trim()) {
      setError('Coloque o nome da pessoa.');
      return;
    }
    if (!telefone.trim() && !email.trim()) {
      setError('Coloque o telefone ou o e-mail.');
      return;
    }
    setBusy(by);
    setError(null);
    // Opened during the click, or the browser blocks it as a pop-up; pointed at the chat once the link exists
    const chat = by === 'whatsapp' ? window.open('', '_blank') : null;
    try {
      const { id, token } = await api.create({ nome, saudacao, telefone, email, hidden, project_id: project.id });
      if (by === 'whatsapp') {
        const target = whatsappInvite(telefone, inviteMessage(callName(nome, saudacao), token, minutesOf(hidden)))!;
        if (chat) chat.location.href = target;
        else window.open(target, '_blank');
        await api.update(id, { sent: true });
      } else if (by === 'email') {
        await api
          .emailInvite(id)
          .catch(() => setError('O briefing foi criado, mas o e-mail não foi. Tente de novo no cartão.'));
      } else {
        await navigator.clipboard
          .writeText(inviteMessage(callName(nome, saudacao), token, minutesOf(hidden)))
          .then(() => api.update(id, { sent: true }))
          .catch(() => {});
      }
      await refresh();
      onDone();
    } catch {
      chat?.close();
      setError('Não foi possível criar. Confira o e-mail e tente de novo.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="briefing-send">
      <h3>{first ? 'Enviar o briefing' : 'Enviar briefing para outra pessoa'}</h3>
      <div className="briefing-send-grid">
        <label className="field">
          <span>Nome</span>
          <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={200} />
        </label>
        <label className="field">
          <span>Como chamar no formulário</span>
          <input
            value={saudacao}
            onChange={(e) => setSaudacao(e.target.value)}
            placeholder={callName(nome) || 'Ex.: Ana'}
            maxLength={200}
          />
        </label>
        <label className="field">
          <span>E-mail</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} />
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
      </div>
      <div className="picker-box">
        <div className="briefing-send-questions">
          <span>
            <strong>Perguntas</strong> · {questionsSummary(hidden)}
          </span>
          <button type="button" className="link-btn" onClick={() => setPicking((p) => !p)} aria-expanded={picking}>
            {picking ? 'Pronto' : 'Escolher perguntas'}
          </button>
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
        {picking && (
          <QuestionPicker
            hidden={hidden}
            onChange={(next) => {
              setHidden(next);
              setSource(null);
            }}
          />
        )}
      </div>
      {error && <p className="error small">{error}</p>}
      <div className="briefing-card-actions">
        <button
          type="button"
          className="btn btn-blue btn-compact"
          disabled={!!busy || !canEmail}
          title={canEmail ? undefined : 'Coloque um e-mail'}
          onClick={() => create('email')}
        >
          <Icon name="mail" size={14} />
          {busy === 'email' ? 'Enviando…' : 'Enviar por e-mail'}
        </button>
        <button
          type="button"
          className="btn btn-outline btn-compact"
          disabled={!!busy || !canWhatsapp}
          title={canWhatsapp ? undefined : 'Coloque um telefone com DDD'}
          onClick={() => create('whatsapp')}
        >
          <Icon name="phone" size={14} />
          WhatsApp
        </button>
        <button type="button" className="btn btn-outline btn-compact" disabled={!!busy} onClick={() => create('link')}>
          <Icon name="link" size={14} />
          {busy === 'link' ? 'Criando…' : 'Copiar link'}
        </button>
        {onCancel && (
          <button type="button" className="link-btn briefing-card-toggle" onClick={onCancel}>
            Cancelar
          </button>
        )}
      </div>
    </section>
  );
}
