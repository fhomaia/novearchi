import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, pdfUrl, type Briefing, type BriefingChanges } from '../api';
import { useSession } from '../session';
import { Icon } from '../icons';
import { dateLong, firstName, maskPhone } from '../format';
import { inviteLink, inviteMessage, statusOf, whatsappInvite } from '../status';
import StatusChip from '../StatusChip';
import { visibleChapters } from '../../../src/briefing/visibility';
import QuestionPicker from '../QuestionPicker';
import { minutesOf, questionsSummary } from '../questions';
import { formatAnswer, labelFor } from '../../../src/briefing/answers';
import { callName, whatsappLink } from '../../../src/briefing/contact';

type Saving = 'idle' | 'saving' | 'saved' | 'error';

export default function BriefingDetail() {
  const { id = '' } = useParams();
  const { patchBriefing } = useSession();
  const navigate = useNavigate();
  const [briefing, setBriefing] = useState<Briefing | null>(null);
  const [missing, setMissing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const location = useLocation();
  const [problem, setProblem] = useState<string | null>(
    (location.state as { emailFailed?: boolean } | null)?.emailFailed
      ? 'O briefing foi criado, mas o e-mail não saiu. Tente "Enviar por e-mail" de novo.'
      : null,
  );

  useEffect(() => {
    let live = true;
    setBriefing(null);
    setMissing(false);
    api
      .briefing(id)
      .then(async (b) => {
        if (!live) return;
        setBriefing(b);
        // Opening an answered briefing clears its "new" badge
        if (b.answered_at && !b.seen_at) {
          const saved = await api.update(id, { seen: true });
          patchBriefing(id, { seen_at: saved.seen_at });
        }
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) window.location.assign('/login');
        else if (live) setMissing(true);
      });
    return () => {
      live = false;
    };
  }, [id, patchBriefing]);

  if (missing) {
    return (
      <div className="page">
        <BackLink />
        <p className="empty">Este briefing não foi encontrado. Ele pode ter sido apagado.</p>
      </div>
    );
  }
  if (!briefing) return <div className="page muted" aria-busy="true">Carregando…</div>;

  /** Saves a change and mirrors it in this page and in the shared list */
  const save = async (changes: BriefingChanges) => {
    const saved = await api.update(id, changes);
    // The answers carry the contact too (names in the questions, the PDF)
    setBriefing(
      (b) =>
        b && {
          ...b,
          ...saved,
          answers: b.answers && { ...b.answers, nome: saved.nome, telefone: saved.telefone, email: saved.email },
        },
    );
    patchBriefing(id, saved);
    return saved;
  };

  const remove = async () => {
    setDeleting(true);
    try {
      await api.remove(id);
      patchBriefing(id, null);
      navigate('/briefings', { replace: true });
    } catch {
      setDeleting(false);
      setConfirmDelete(false);
      setProblem('Não foi possível apagar. Tente de novo.');
    }
  };

  const status = statusOf(briefing);
  const answers = briefing.answers;
  const contactLink = whatsappLink(briefing.telefone);

  return (
    <div className="page detail">
      <BackLink />
      <header className="detail-head">
        <div>
          <p className="eyebrow eyebrow-orange">Briefing</p>
          <h1 className="display">{briefing.nome}</h1>
          <div className="detail-sub">
            <StatusChip status={status} />
            <span className="muted">
              {briefing.answered_at
                ? `Respondido em ${dateLong(briefing.answered_at)}`
                : briefing.sent_at
                  ? `Link enviado em ${dateLong(briefing.sent_at)}`
                  : `Criado em ${dateLong(briefing.created_at)}`}
            </span>
          </div>
        </div>
        {answers && (
          <div className="detail-actions">
            {contactLink && (
              <a href={contactLink} target="_blank" rel="noreferrer" className="btn btn-blue">
                <Icon name="phone" size={18} />
                WhatsApp
              </a>
            )}
            {briefing.email && (
              <a href={`mailto:${briefing.email}`} className="btn btn-outline">
                <Icon name="mail" size={18} />
                E-mail
              </a>
            )}
            <a href={pdfUrl(briefing.id)} target="_blank" rel="noreferrer" className="btn btn-outline">
              <Icon name="file" size={18} />
              PDF
            </a>
          </div>
        )}
      </header>
      {problem && <p className="error">{problem}</p>}

      <div className="detail-grid">
        <div className="detail-answers">
          {answers ? (
            <>
              {briefing.hidden.length > 0 && (
                <p className="muted small asked-note">Perguntas deste briefing: {questionsSummary(briefing.hidden)}.</p>
              )}
              <Answers answers={answers} hidden={briefing.hidden} />
            </>
          ) : briefing.token ? (
            <>
              <InvitePanel
              briefing={briefing}
              onSave={save}
              onEmailed={(sent) => {
                setBriefing((b) => b && { ...b, ...sent });
                patchBriefing(id, sent);
              }}
            />
              <QuestionsPanel key={briefing.id} hidden={briefing.hidden} onSave={(hidden) => save({ hidden })} />
            </>
          ) : null}
        </div>

        <aside className="detail-side">
          <Timeline briefing={briefing} />
          <Notes key={briefing.id} initial={briefing.notes} onSave={(notes) => save({ notes })} />
          <ContactForm key={briefing.id} briefing={briefing} onSave={save} />
          {briefing.email_status === 'failed' && (
            <p className="warning">O e-mail de aviso deste briefing não foi enviado ao escritório.</p>
          )}

          <section className="danger">
            {confirmDelete ? (
              <div className="confirm" role="alertdialog" aria-label="Confirmar exclusão">
                <p>
                  Apagar o briefing de <strong>{briefing.nome}</strong>?{' '}
                  {answers ? 'As respostas serão perdidas.' : 'O link enviado deixa de funcionar.'} Não dá para desfazer.
                </p>
                <div className="confirm-actions">
                  <button type="button" className="btn btn-outline btn-compact" onClick={() => setConfirmDelete(false)}>
                    Cancelar
                  </button>
                  <button type="button" className="btn btn-danger btn-compact" disabled={deleting} onClick={remove}>
                    {deleting ? 'Apagando…' : 'Apagar'}
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="link-danger" onClick={() => setConfirmDelete(true)}>
                <Icon name="trash" size={16} />
                Apagar briefing
              </button>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

function Answers({ answers, hidden }: { answers: NonNullable<Briefing['answers']>; hidden: string[] }) {
  const name = firstName(String(answers.nome ?? ''));
  return (
    <>
      {visibleChapters(hidden).map((chapter) => {
        const rows = chapter.questions.map((q) => ({ q, text: formatAnswer(q, answers) })).filter((r) => r.text);
        if (!rows.length) return null;
        return (
          <section key={chapter.title} className="panel chapter">
            <h2>{chapter.title}</h2>
            <dl>
              {rows.map(({ q, text }) => (
                <div key={q.id} className="qa">
                  <dt>{labelFor(q, name)}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
          </section>
        );
      })}
    </>
  );
}

/** Which questions the client will see; they can change until the briefing is answered */
function QuestionsPanel({ hidden, onSave }: { hidden: string[]; onSave: (hidden: string[]) => Promise<unknown> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(hidden);
  const [state, setState] = useState<Saving>('idle');

  const submit = async () => {
    setState('saving');
    try {
      await onSave(draft);
      setState('idle');
      setEditing(false);
    } catch {
      setState('error');
    }
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Perguntas</h2>
        {!editing && (
          <button type="button" className="btn-small" onClick={() => setEditing(true)}>
            Alterar
          </button>
        )}
      </div>
      <p className="muted small">{questionsSummary(editing ? draft : hidden)}</p>
      {editing && (
        <>
          <p className="muted small">
            O cliente vê a mudança ao abrir o link. Se ele já começou a responder, as respostas dadas ficam salvas.
          </p>
          <QuestionPicker hidden={draft} onChange={setDraft} />
          {state === 'error' && <p className="error small">Não foi possível salvar. Tente de novo.</p>}
          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-outline btn-compact"
              onClick={() => {
                setDraft(hidden);
                setEditing(false);
                setState('idle');
              }}
            >
              Cancelar
            </button>
            <button type="button" className="btn btn-orange btn-compact" disabled={state === 'saving'} onClick={submit}>
              {state === 'saving' ? 'Salvando…' : 'Salvar perguntas'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** The personal link and the ways to send it; any of them marks the briefing as sent */
function InvitePanel({ briefing, onSave, onEmailed }: {
  briefing: Briefing;
  onSave: (c: BriefingChanges) => Promise<unknown>;
  onEmailed: (sent: Pick<Briefing, 'sent_at' | 'updated_at'>) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(false);
  const [mail, setMail] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  // Goes out from the office's address, straight from the server: no email app or login needed
  const sendEmail = async () => {
    setMail('sending');
    try {
      const { sent_at, updated_at } = await api.emailInvite(briefing.id);
      onEmailed({ sent_at, updated_at });
      setMail('sent');
    } catch {
      setMail('error');
    }
  };
  const token = briefing.token!;
  const link = inviteLink(token);
  const message = inviteMessage(callName(briefing.nome, briefing.saudacao), token, minutesOf(briefing.hidden));
  const wa = whatsappInvite(briefing.telefone, message);

  const markSent = () => {
    if (briefing.sent_at) return;
    onSave({ sent: true }).catch(() => setError(true));
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
      markSent();
    } catch {
      setError(true);
    }
  };

  return (
    <section className="panel invite">
      <h2>Link do briefing</h2>
      <p className="muted">
        Envie este link para {callName(briefing.nome, briefing.saudacao) || 'o cliente'}. Ele abre o formulário com o nome, o telefone e o
        e-mail já preenchidos, e só pode ser respondido uma vez.
      </p>
      <div className="invite-link">
        <Icon name="link" size={18} />
        <input readOnly value={link} aria-label="Link do briefing" onFocus={(e) => e.target.select()} />
      </div>
      <div className="invite-actions">
        {wa ? (
          <a
            className="btn btn-blue"
            href={wa}
            target="_blank"
            rel="noreferrer"
            onClick={markSent}
          >
            <Icon name="phone" size={18} />
            Enviar no WhatsApp
          </a>
        ) : (
          <span className="muted small">Coloque um telefone válido para enviar pelo WhatsApp.</span>
        )}
        {briefing.email && (
          <button type="button" className="btn btn-outline" onClick={sendEmail} disabled={mail === 'sending'}>
            <Icon name="mail" size={18} />
            {mail === 'sending' ? 'Enviando…' : mail === 'sent' ? 'E-mail enviado!' : 'Enviar por e-mail'}
          </button>
        )}
        <button type="button" className="btn btn-outline" onClick={copy}>
          <Icon name="copy" size={18} />
          {copied ? 'Mensagem copiada!' : 'Copiar mensagem'}
        </button>
      </div>
      <details className="invite-preview">
        <summary>Ver a mensagem</summary>
        <p>{message}</p>
      </details>
      <p className="status-line">
        {mail === 'error' && <span className="error">Não foi possível enviar o e-mail. Tente de novo.</span>}
        {mail !== 'error' && error && <span className="error">Não foi possível registrar o envio. Tente de novo.</span>}
        {!error && mail !== 'error' &&
          (briefing.sent_at ? (
            <>
              Marcado como enviado.{' '}
              <button type="button" className="link-btn" onClick={() => onSave({ sent: false }).catch(() => setError(true))}>
                Desfazer
              </button>
            </>
          ) : (
            <>
              Enviou por outro meio?{' '}
              <button type="button" className="link-btn" onClick={markSent}>
                Marcar como enviado
              </button>
            </>
          ))}
      </p>
    </section>
  );
}

function Timeline({ briefing }: { briefing: Briefing }) {
  const steps = [
    { label: 'Link criado', at: briefing.token ? briefing.created_at : null },
    { label: 'Link enviado', at: briefing.sent_at },
    { label: 'Respondido', at: briefing.answered_at },
  ].filter((_, i) => briefing.token || i === 2);
  return (
    <section className="panel">
      <h2 className="side-title">Situação</h2>
      <ol className="timeline">
        {steps.map((s) => (
          <li key={s.label} className={s.at ? 'is-done' : undefined}>
            <span className="timeline-mark" aria-hidden="true" />
            <span>
              <strong>{s.label}</strong>
              <span className="muted small">{s.at ? dateLong(s.at) : 'ainda não'}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Notes({ initial, onSave }: { initial: string; onSave: (notes: string) => Promise<unknown> }) {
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
        <label htmlFor="notes">Anotações</label>
      </h2>
      <textarea
        id="notes"
        className="notes"
        rows={6}
        value={notes}
        placeholder="Conversas, combinados, próximos passos…"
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

/** Contact the office keeps for the client; the form doesn't ask for it, so it is edited only here */
function ContactForm({ briefing, onSave }: { briefing: Briefing; onSave: (c: BriefingChanges) => Promise<unknown> }) {
  const [nome, setNome] = useState(briefing.nome);
  const [saudacao, setSaudacao] = useState(briefing.saudacao);
  const [telefone, setTelefone] = useState(briefing.telefone);
  const [email, setEmail] = useState(briefing.email);
  const [state, setState] = useState<Saving>('idle');
  const changed =
    nome !== briefing.nome || saudacao !== briefing.saudacao || telefone !== briefing.telefone || email !== briefing.email;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setState('saving');
    try {
      await onSave({ nome, saudacao, telefone, email });
      setState('saved');
    } catch {
      setState('error');
    }
  };

  return (
    <form className="panel contact-form" onSubmit={submit}>
      <h2 className="side-title">Contato</h2>
      <label className="field">
        <span>Nome</span>
        <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={200} required />
      </label>
      <label className="field">
        <span>Como chamar no formulário</span>
        <input
          value={saudacao}
          onChange={(e) => setSaudacao(e.target.value)}
          placeholder={callName(nome) || 'Ex.: Ana e Pedro'}
          maxLength={200}
        />
      </label>
      <label className="field">
        <span>Telefone / WhatsApp</span>
        <input type="tel" value={telefone} onChange={(e) => setTelefone(maskPhone(e.target.value))} maxLength={40} />
      </label>
      <label className="field">
        <span>E-mail</span>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} />
      </label>
      <div className="notes-foot">
        <span className="status-line" role="status">
          {state === 'saving' && 'Salvando…'}
          {state === 'saved' && !changed && 'Contato salvo.'}
          {state === 'error' && <span className="error">Confira o e-mail e deixe telefone ou e-mail.</span>}
        </span>
        <button type="submit" className="btn btn-orange btn-compact" disabled={!changed || state === 'saving'}>
          Salvar
        </button>
      </div>
    </form>
  );
}

function BackLink() {
  return (
    <Link to="/briefings" className="back">
      <Icon name="back" size={16} />
      Briefings
    </Link>
  );
}
