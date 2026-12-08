import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import ProjectPanel from '../ProjectPanel';
import { api, type Project } from '../api';
import { useSession } from '../session';
import { Icon } from '../icons';
import { searchable } from '../format';
import { STAGES, daysInStage, daysLabel, stageStatus, stageTitle } from '../projects';

type View = 'quadro' | 'lista';
const VIEW_KEY = 'nove.projetos.ver';

/** Where a dragged card would land: a stage column and the index among its cards */
interface Drop {
  etapa: string;
  index: number;
}

/** How long a closed card takes to slide out (matches the CSS) */
const PANEL_OUT_MS = 200;

export default function Projects() {
  const { projects, patchProject, newProject } = useSession();
  const [params, setParams] = useSearchParams();
  const view: View = (params.get('ver') ?? localStorage.getItem(VIEW_KEY)) === 'lista' ? 'lista' : 'quadro';
  const [query, setQuery] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  // The open card lives in the URL (?projeto=<id>), so the back button closes it
  const openId = params.get('projeto');
  const open = projects.find((p) => p.id === openId) ?? null;
  // A closed card stays a moment, sliding out, before it goes
  const [closing, setClosing] = useState<Project | null>(null);
  const lastOpen = useRef<Project | null>(open);
  useEffect(() => {
    if (open) {
      lastOpen.current = open;
      setClosing(null);
      return;
    }
    if (!lastOpen.current) return;
    setClosing(lastOpen.current);
    lastOpen.current = null;
    const timer = setTimeout(() => setClosing(null), PANEL_OUT_MS);
    return () => clearTimeout(timer);
  }, [open]);

  const setParam = useCallback(
    (key: string, value: string | null, replace = true) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value === null) next.delete(key);
          else next.set(key, value);
          return next;
        },
        { replace },
      );
    },
    [setParams],
  );
  const select = (id: string) => setParam('projeto', id === openId ? null : id, false);
  const close = useCallback(() => setParam('projeto', null), [setParam]);

  const setView = (next: View) => {
    localStorage.setItem(VIEW_KEY, next);
    setParam('ver', next === 'quadro' ? null : next);
  };

  const shown = useMemo(() => {
    const words = searchable(query).split(/\s+/).filter(Boolean);
    return projects.filter((p) => {
      const text = searchable(`${p.nome} ${p.cliente} ${p.endereco}`);
      return words.every((w) => text.includes(w));
    });
  }, [projects, query]);

  /** Moves a project to a stage and position; the board updates at once and rolls back on failure */
  const move = async (project: Project, etapa: string, posicao: number) => {
    const stage = STAGES.find((s) => s.id === etapa)!;
    // Dropping into an optional stage means the project goes through it
    const flag = stage.optional && !project[stage.optional] ? { [stage.optional]: true } : {};
    const changed = etapa !== project.etapa;
    patchProject(project.id, {
      ...project,
      ...flag,
      etapa,
      posicao,
      etapa_desde: changed ? new Date().toISOString() : project.etapa_desde,
    });
    setProblem(null);
    try {
      patchProject(project.id, await api.updateProject(project.id, { etapa, posicao, ...flag }));
    } catch {
      patchProject(project.id, project);
      setProblem(`Não foi possível mover "${project.nome}". Tente de novo.`);
    }
  };

  return (
    <div className="page projects-page">
      <div className="projects-bar">
        <h1 className="display">Quadro de projetos</h1>
        <label className="search">
          <Icon name="search" size={16} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Buscar por projeto, cliente ou endereço"
            placeholder="Buscar por projeto, cliente ou endereço"
          />
        </label>
        <div className="segmented" role="group" aria-label="Ver como">
          <button type="button" aria-pressed={view === 'quadro'} onClick={() => setView('quadro')}>
            <Icon name="board" size={16} />
            Quadro
          </button>
          <button type="button" aria-pressed={view === 'lista'} onClick={() => setView('lista')}>
            <Icon name="list" size={16} />
            Lista
          </button>
        </div>
        <button type="button" className="btn btn-orange btn-compact" onClick={newProject}>
          <Icon name="plus" size={16} />
          Novo projeto
        </button>
      </div>
      {problem && <p className="error">{problem}</p>}

      <div className={`projects-body${open ? ' has-panel' : ''}${closing && !open ? ' is-closing' : ''}`}>
        {projects.length === 0 ? (
          <section className="panel projects-empty">
            <p className="empty">Nenhum projeto ainda. Clique em "Novo projeto" para cadastrar o primeiro.</p>
          </section>
        ) : view === 'quadro' ? (
          <Board projects={shown} openId={openId} onOpen={select} onClose={close} onMove={move} />
        ) : (
          <List projects={shown} openId={openId} onOpen={select} />
        )}
        {open ? (
          <ProjectPanel project={open} onClose={close} />
        ) : (
          closing && <ProjectPanel key={`leaving-${closing.id}`} project={closing} onClose={close} leaving />
        )}
      </div>
    </div>
  );
}

function Board({ projects, openId, onOpen, onClose, onMove }: {
  projects: Project[];
  openId: string | null;
  onOpen: (id: string) => void;
  onClose: () => void;
  onMove: (p: Project, etapa: string, posicao: number) => void;
}) {
  const [dragging, setDragging] = useState<Project | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);

  const columns = STAGES.map((stage) => ({
    stage,
    cards: projects.filter((p) => p.etapa === stage.id).sort((a, b) => a.posicao - b.posicao),
  }));

  const finish = () => {
    setDragging(null);
    setDrop(null);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    if (!dragging || !drop) return finish();
    const cards = columns.find((c) => c.stage.id === drop.etapa)!.cards;
    // Neighbours where the card lands, the dragged card itself left out
    const others = cards.filter((c) => c.id !== dragging.id);
    const before = cards.slice(0, drop.index).filter((c) => c.id !== dragging.id).length;
    const prev = others[before - 1];
    const next = others[before];
    const posicao = prev && next ? (prev.posicao + next.posicao) / 2 : prev ? prev.posicao + 1 : next ? next.posicao - 1 : 0;
    const unchanged = drop.etapa === dragging.etapa && prev?.id === cardBefore(cards, dragging)?.id;
    if (!unchanged) onMove(dragging, drop.etapa, posicao);
    finish();
  };

  return (
    <div
      className="board"
      onDragEnd={finish}
      // A click on the board outside the cards closes the open one
      onClick={(e) => {
        if (openId && !(e.target as HTMLElement).closest('.project-card')) onClose();
      }}
    >
      {columns.map(({ stage, cards }) => (
        <section
          key={stage.id}
          className={`board-col${drop?.etapa === stage.id ? ' is-over' : ''}`}
          aria-label={stage.title}
          onDragOver={(e) => {
            if (!dragging) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            // Anywhere in the column but over a card (cards set their own spot): the end of the list
            if (!(e.target as HTMLElement).closest('.project-card, .drop-mark')) {
              setDrop({ etapa: stage.id, index: cards.length });
            }
          }}
          onDrop={onDrop}
        >
          <header className="board-col-head">
            <h2>{stage.title}</h2>
            <span className="board-count">{cards.length}</span>
          </header>
          <div className="board-cards">
            {cards.map((p, i) => (
              <div key={p.id}>
                {drop?.etapa === stage.id && drop.index === i && <div className="drop-mark" />}
                <Card
                  project={p}
                  open={openId === p.id}
                  onOpen={() => onOpen(p.id)}
                  dragging={dragging?.id === p.id}
                  onDragStart={() => setDragging(p)}
                  onDragOver={(after) => setDrop({ etapa: stage.id, index: after ? i + 1 : i })}
                />
              </div>
            ))}
            {drop?.etapa === stage.id && drop.index === cards.length && <div className="drop-mark" />}
            {cards.length === 0 && !drop && <p className="board-empty">Nenhum projeto</p>}
          </div>
        </section>
      ))}
    </div>
  );
}

/** "07/12/2026", in Brasília */
const createdOn = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

const cardBefore = (cards: Project[], card: Project) => cards[cards.findIndex((c) => c.id === card.id) - 1];

function Card({ project, open, onOpen, dragging, onDragStart, onDragOver }: {
  project: Project;
  open: boolean;
  onOpen: () => void;
  dragging: boolean;
  onDragStart: () => void;
  onDragOver: (after: boolean) => void;
}) {
  const { signatures, briefings } = useSession();
  const status = stageStatus(
    project,
    signatures?.find((s) => s.project_id === project.id),
    briefings.filter((b) => b.project_id === project.id),
  );
  const ref = useRef<HTMLButtonElement>(null);
  // An open card (from a link, or after moving it) is scrolled into view
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [open, project.etapa]);
  return (
    <button
      ref={ref}
      type="button"
      className={`project-card${dragging ? ' is-dragging' : ''}${open ? ' is-open' : ''}`}
      aria-pressed={open}
      onClick={onOpen}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', project.id);
        onDragStart();
      }}
      onDragOver={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        onDragOver(e.clientY > box.top + box.height / 2);
      }}
    >
      <strong className="project-card-name">{project.nome}</strong>
      <AnswerTag project={project} />
      {project.cliente && (
        <span className="project-card-line">
          <Icon name="user" size={14} />
          {project.cliente}
        </span>
      )}
      <span className={`project-status tone-${status.tone}`}>{status.text}</span>
      <span className="project-card-line">
        <Icon name="clock" size={14} />
        Criado em {createdOn(project.created_at)}
      </span>
    </button>
  );
}

const GROUP_KEY = 'nove.projetos.agrupar';

function List({ projects, openId, onOpen }: { projects: Project[]; openId: string | null; onOpen: (id: string) => void }) {
  const order = new Map(STAGES.map((s, i) => [s.id, i]));
  const rows = [...projects].sort(
    (a, b) => (order.get(a.etapa) ?? 0) - (order.get(b.etapa) ?? 0) || a.posicao - b.posicao,
  );
  // Grouped by stage (remembered on this computer), each group folding on its heading
  const [grouped, setGrouped] = useState(() => localStorage.getItem(GROUP_KEY) === '1');
  const [folded, setFolded] = useState<string[]>([]);
  const group = (on: boolean) => {
    setGrouped(on);
    localStorage.setItem(GROUP_KEY, on ? '1' : '0');
  };
  const groups = STAGES.map((s) => ({ stage: s, rows: rows.filter((p) => p.etapa === s.id) })).filter((g) => g.rows.length);
  const columns = grouped ? 5 : 6;

  const row = (p: Project) => (
    <tr key={p.id} className={`row${openId === p.id ? ' is-open' : ''}`} onClick={() => onOpen(p.id)}>
      <td>
        <button
          type="button"
          className="row-name link-plain"
          onClick={(e) => {
            e.stopPropagation();
            onOpen(p.id);
          }}
        >
          {p.nome}
        </button>
        <div className="muted small">{p.cliente || '—'}</div>
      </td>
      {!grouped && (
        <td>
          <span className="stage-chip">{stageTitle(p.etapa)}</span>
        </td>
      )}
      <td className="nowrap">{daysLabel(daysInStage(p))}</td>
      <td>
        <StatusPill project={p} /> <AnswerTag project={p} />
      </td>
      <td className="nowrap">{p.telefone || '—'}</td>
      <td className="muted">{p.endereco || '—'}</td>
    </tr>
  );

  return (
    <section className="panel table-panel">
      <div className="table-tools">
        <label className="check-field">
          <input type="checkbox" checked={grouped} onChange={(e) => group(e.target.checked)} />
          Agrupar por etapa
        </label>
      </div>
      {rows.length === 0 ? (
        <p className="empty">Nenhum projeto com essa busca.</p>
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Projeto</th>
                {!grouped && <th>Etapa</th>}
                <th>Na etapa</th>
                <th>Situação</th>
                <th>Telefone</th>
                <th>Endereço</th>
              </tr>
            </thead>
            {grouped ? (
              groups.map(({ stage, rows: inStage }) => {
                const open = !folded.includes(stage.id);
                return (
                  <tbody key={stage.id} className="table-group">
                    <tr className="table-group-head">
                      <th colSpan={columns}>
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() =>
                            setFolded((f) => (open ? [...f, stage.id] : f.filter((id) => id !== stage.id)))
                          }
                        >
                          <Icon name="chevron" size={14} />
                          {stage.title}
                          <span className="board-count">{inStage.length}</span>
                        </button>
                      </th>
                    </tr>
                    {open && inStage.map(row)}
                  </tbody>
                );
              })
            ) : (
              <tbody>{rows.map(row)}</tbody>
            )}
          </table>
        </div>
      )}
      <div className="table-foot">
        <span>
          {rows.length} {rows.length === 1 ? 'projeto' : 'projetos'}
        </span>
      </div>
    </section>
  );
}

/** The proposal's answer, as a tag on the card */
function AnswerTag({ project }: { project: Project }) {
  const answer = project.dados.proposta?.resultado;
  if (answer !== 'aceita' && answer !== 'recusada') return null;
  return (
    <span className={`answer-tag is-${answer}`}>
      <Icon name={answer === 'aceita' ? 'check' : 'close'} size={12} />
      Proposta {answer}
    </span>
  );
}

function StatusPill({ project }: { project: Project }) {
  const { signatures, briefings } = useSession();
  const status = stageStatus(
    project,
    signatures?.find((s) => s.project_id === project.id),
    briefings.filter((b) => b.project_id === project.id),
  );
  return <span className={`project-status tone-${status.tone}`}>{status.text}</span>;
}
