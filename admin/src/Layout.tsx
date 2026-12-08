import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { accessName, api, ApiError, events as eventsApi, LOGOUT_URL, type BriefingItem, type CalendarEvent, type Project } from './api';
import NewProject from './NewProject';
import { SessionContext, type Session } from './session';
import { Icon } from './icons';
import { timeAgo } from './format';
import { isUnread } from './status';
import logo from '../../src/assets/logo_9arq_vert_rgb_azul_pos_final_pc-removebg-preview.png';

type Loaded = Pick<Session, 'email' | 'name' | 'briefings' | 'projects' | 'events' | 'team'>;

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
    () => data && { ...data, patchBriefing, refresh, patchProject, newProject, patchEvent },
    [data, patchBriefing, refresh, patchProject, newProject, patchEvent],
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
          <Notifications fresh={fresh} />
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

function Notifications({ fresh }: { fresh: BriefingItem[] }) {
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

  const label = fresh.length === 1 ? '1 briefing respondido' : `${fresh.length} briefings respondidos`;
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
        {fresh.length > 0 && <span className="bell-badge">{fresh.length > 9 ? '9+' : fresh.length}</span>}
      </button>
      {open && (
        <div className="notif-panel" role="dialog" aria-label="Notificações">
          <p className="notif-title">{fresh.length ? label : 'Nenhuma novidade'}</p>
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
