import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  accessName, api, ApiError, events as eventsApi, LOGOUT_URL, signatures as signaturesApi, type BriefingItem, type CalendarEvent,
  type ContractVersion, type Project, type Signature,
} from './api';
import NewProject from './NewProject';
import { SessionContext, type Session } from './session';
import { Icon } from './icons';
import { timeAgo } from './format';
import { isUnread } from './status';
import logo from '../../src/assets/logo_9arq_vert_rgb_azul_pos_final_pc-removebg-preview.png';

type Loaded = Pick<Session, 'email' | 'name' | 'briefings' | 'projects' | 'events' | 'team'>;
type Signing = Pick<Session, 'signatures' | 'signing' | 'versions'>;

/** How often contracts waiting for signatures are asked about */
const POLL_MS = 20_000;

export default function Layout() {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    Promise.all([api.me(), api.briefings(), api.projects(), eventsApi.list(), accessName()])
      .then(([me, briefings, projects, events, name]) => {
        const mine = name ?? me.name;
        const team = (me.team ?? []).map((t) => (t.email === me.email && mine ? { ...t, name: mine } : t));
        setData({ email: me.email, name: mine ?? me.email.split('@')[0], briefings, projects, events, team });
        // The name Google gave goes to the others' legend, when it changed
        const stored = me.team?.find((t) => t.email === me.email)?.name;
        if (mine && mine !== stored) api.saveName(mine).catch(() => {});
        // Contracts out for signature come after: asking Assinafy may take a moment
        signaturesApi.list().then(
          (r) => setSigning({ signatures: r.signatures, signing: r.configured, versions: r.versions ?? [] }),
          () => setSigning({ signatures: [], signing: false, versions: [] }),
        );
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) window.location.assign('/login');
        else setError(true);
      });
  }, []);

  const patchBriefing = useCallback((id: string, item: Partial<BriefingItem> | null) => {
    setData((d) =>
      d && {
        ...d,
        briefings: item
          ? d.briefings.map((b) => (b.id === id ? { ...b, ...item } : b))
          : d.briefings.filter((b) => b.id !== id),
      },
    );
  }, []);

  const refresh = useCallback(async () => {
    const briefings = await api.briefings();
    setData((d) => d && { ...d, briefings });
  }, []);

  const patchProject = useCallback((id: string, project: Project | null) => {
    setData((d) => {
      if (!d) return d;
      const others = d.projects.filter((p) => p.id !== id);
      return { ...d, projects: project ? [...others, project].sort((a, b) => a.posicao - b.posicao) : others };
    });
  }, []);

  const [signing, setSigning] = useState<Signing>({ signatures: null, signing: false, versions: [] });
  const setVersions = useCallback((projectId: string, versions: ContractVersion[]) => {
    setSigning((s) => ({ ...s, versions: [...versions, ...s.versions.filter((v) => v.project_id !== projectId)] }));
  }, []);
  const patchSignature = useCallback((signature: Signature) => {
    setSigning((s) => ({
      ...s,
      signatures: [...(s.signatures ?? []).filter((x) => x.project_id !== signature.project_id), signature],
    }));
  }, []);

  // While a contract waits for signatures, asks every little while what changed (Assinafy tells the
  // server as soon as someone signs), so the bell, the card and the stage update by themselves.
  // Only with the tab in view; coming back to it asks at once.
  const waiting = !!signing.signatures?.some((s) => s.status === 'pending');
  const known = useRef(signing.signatures);
  known.current = signing.signatures;
  useEffect(() => {
    if (!waiting) return;
    let stale = false;
    const poll = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const r = await signaturesApi.list();
        if (stale) return;
        const changed = r.signatures.filter((s) => {
          const before = known.current?.find((k) => k.project_id === s.project_id);
          return !before || before.updated_at !== s.updated_at;
        });
        if (!changed.length) return;
        // The signed date and copy live in the project: fetched first, then all shown together
        // (once nothing is pending this effect ends, so nothing may come after)
        const fresh = await Promise.all(changed.map((s) => api.project(s.project_id).catch(() => null)));
        if (stale) return;
        for (const project of fresh) if (project) patchProject(project.id, project);
        setSigning((st) => ({ ...st, signatures: r.signatures, versions: r.versions ?? st.versions }));
      } catch {
        // next time
      }
    };
    const timer = setInterval(poll, POLL_MS);
    const onVisible = () => document.visibilityState === 'visible' && poll();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stale = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [waiting, patchProject]);

  const patchEvent = useCallback((id: string, event: CalendarEvent | null) => {
    setData((d) => {
      if (!d) return d;
      const others = d.events.filter((e) => e.id !== id);
      return { ...d, events: event ? [...others, event].sort((a, b) => a.quando.localeCompare(b.quando)) : others };
    });
  }, []);

  const [creatingProject, setCreatingProject] = useState(false);
  const newProject = useCallback(() => setCreatingProject(true), []);

  const session = useMemo(
    () =>
      data && {
        ...data, ...signing, patchBriefing, refresh, patchProject, newProject, patchEvent, patchSignature, setVersions,
      },
    [data, signing, patchBriefing, refresh, patchProject, newProject, patchEvent, patchSignature, setVersions],
  );

  if (error) {
    return (
      <div className="center-message">
        <p>Não foi possível carregar a área do escritório.</p>
        <button type="button" className="btn btn-outline" onClick={() => window.location.reload()}>
          Tentar de novo
        </button>
      </div>
    );
  }
  if (!session) return <div className="center-message" aria-busy="true">Carregando…</div>;

  return (
    <SessionContext.Provider value={session}>
      <div className="shell">
        <Sidebar session={session} />
        <main className="main">
          <Outlet />
        </main>
      </div>
      {creatingProject && <NewProject onClose={() => setCreatingProject(false)} />}
    </SessionContext.Provider>
  );
}

function Sidebar({ session }: { session: Session }) {
  const location = useLocation();
  const [projectsOpen, setProjectsOpen] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const fresh = session.briefings.filter(isUnread);
  const inProjects = ['/projetos', '/calendario', '/briefings', '/perfil'].some((p) => location.pathname.startsWith(p));

  // Close the mobile menu after navigating
  useEffect(() => setMenuOpen(false), [location.pathname]);

  return (
    <nav className={`sidebar${menuOpen ? ' is-open' : ''}`} aria-label="Menu principal">
      <div className="sidebar-top">
        <Link to="/" className="sidebar-logo">
          <img src={logo} alt="Nove Arquitetura" />
        </Link>
        <button
          type="button"
          className="sidebar-toggle"
          aria-expanded={menuOpen}
          aria-label="Abrir menu"
          onClick={() => setMenuOpen((o) => !o)}
        >
          <Icon name="menu" />
        </button>
      </div>

      <div className="sidebar-body">
        <div className="user-card">
          <div className="avatar" aria-hidden="true">
            {session.name.charAt(0).toUpperCase()}
          </div>
          <div className="user-text">
            <div className="user-name">{session.name}</div>
            <div className="user-email">{session.email}</div>
          </div>
          <Notifications fresh={fresh} signatures={session.signatures ?? []} projects={session.projects} />
        </div>

        <button type="button" className="btn btn-orange new-project" onClick={session.newProject}>
          <Icon name="plus" size={18} />
          Novo projeto
        </button>

        <div className="nav-links">
          <NavLink to="/" end className="nav-item">
            <Icon name="home" />
            Início
          </NavLink>
          <button
            type="button"
            className={`nav-item nav-group${inProjects ? ' is-current' : ''}`}
            aria-expanded={projectsOpen}
            onClick={() => setProjectsOpen((o) => !o)}
          >
            <Icon name="folder" />
            <span className="grow">Projetos</span>
            <Icon name="chevron" size={14} className={projectsOpen ? 'flip' : undefined} />
          </button>
          {projectsOpen && (
            <>
              <NavLink to="/projetos" className="nav-sub">
                Quadro de projetos
              </NavLink>
              <NavLink to="/calendario" className="nav-sub">
                Calendário
              </NavLink>
              <NavLink to="/briefings" className="nav-sub">
                Briefings
                {fresh.length > 0 && <span className="count-badge">{fresh.length}</span>}
              </NavLink>
              <NavLink to="/perfil" className="nav-sub">
                Perfil dos clientes
              </NavLink>
            </>
          )}
        </div>

        <div className="grow" />
        <a href={LOGOUT_URL} className="nav-item logout">
          <Icon name="logout" />
          Sair
        </a>
      </div>
      <div className="sidebar-art" aria-hidden="true">
        <span className="art-blue" />
        <span className="art-orange" />
      </div>
    </nav>
  );
}

/** What a contract's news says in the bell: everyone signed, someone signed, someone refused… */
function signatureNews(s: Signature): string {
  const done = s.signers.filter((x) => x.signed_at).length;
  if (s.status === 'signed') return 'Contrato assinado por todos';
  if (s.status === 'rejected') return 'Assinatura do contrato recusada';
  if (s.status === 'expired') return 'Prazo de assinatura do contrato venceu';
  if (s.status === 'cancelled') return 'Assinatura do contrato cancelada';
  const last = [...s.signers].filter((x) => x.signed_at).sort((a, b) => b.signed_at!.localeCompare(a.signed_at!))[0];
  return `${last?.name.split(' ')[0] ?? 'Alguém'} assinou o contrato · ${done} de ${s.signers.length}`;
}

function Notifications({ fresh, signatures, projects }: {
  fresh: BriefingItem[];
  signatures: Signature[];
  projects: Project[];
}) {
  const news = signatures
    .filter((s) => s.unseen && projects.some((p) => p.id === s.project_id))
    .sort((a, b) => (b.event_at ?? '').localeCompare(a.event_at ?? ''));
  const count = fresh.length + news.length;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const label = count === 1 ? '1 novidade' : `${count} novidades`;
  return (
    <div className="notif" ref={ref}>
      <button
        type="button"
        className="bell"
        aria-label={`Notificações: ${label}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="bell" size={19} />
        {count > 0 && <span className="bell-badge">{count > 9 ? '9+' : count}</span>}
      </button>
      {open && (
        <div className="notif-panel" role="dialog" aria-label="Notificações">
          <p className="notif-title">{count ? label : 'Nenhuma novidade'}</p>
          {news.map((s) => (
            <Link
              key={s.id}
              to={`/projetos?projeto=${s.project_id}&etapa=contrato`}
              className="notif-item"
              onClick={() => setOpen(false)}
            >
              <span className="dot" aria-hidden="true" />
              <span className="grow">
                <strong>{projects.find((p) => p.id === s.project_id)?.nome}</strong>
                <span className="muted">
                  {signatureNews(s)}
                  {s.event_at ? ` · ${timeAgo(s.event_at)}` : ''}
                </span>
              </span>
            </Link>
          ))}
          {fresh.slice(0, 6).map((b) => (
            <Link key={b.id} to={`/briefings/${b.id}`} className="notif-item" onClick={() => setOpen(false)}>
              <span className="dot" aria-hidden="true" />
              <span className="grow">
                <strong>{b.nome}</strong>
                <span className="muted">Respondeu o briefing · {timeAgo(b.answered_at!)}</span>
              </span>
            </Link>
          ))}
          {fresh.length > 6 && (
            <Link to="/briefings?situacao=respondido" className="notif-more" onClick={() => setOpen(false)}>
              Ver todos →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
