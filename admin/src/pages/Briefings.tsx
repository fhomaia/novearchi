import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useSession } from '../session';
import { pdfUrl } from '../api';
import { Icon } from '../icons';
import { BUDGETS, budgetLabel, dateShort, listLabel, startLabel } from '../format';
import { isUnread, statusOf, STATUSES, type Status } from '../status';
import StatusChip from '../StatusChip';
import NewBriefing from '../NewBriefing';

const PAGE_SIZE = 20;
/** At most this many answered briefings side by side */
const COMPARE_MAX = 4;
const PERIODS = [
  { id: 'tudo', label: 'Todo o período', months: 0 },
  { id: '12m', label: 'Últimos 12 meses', months: 12 },
  { id: '3m', label: 'Últimos 3 meses', months: 3 },
];

/** Letters only, without accents or case, so "joao" finds "João" */
const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** The date that matters for each situation, with what it means */
const when = (b: { created_at: string; sent_at: string | null; answered_at: string | null }) =>
  b.answered_at
    ? { label: 'Respondido', at: b.answered_at }
    : b.sent_at
      ? { label: 'Enviado', at: b.sent_at }
      : { label: 'Criado', at: b.created_at };

export default function Briefings() {
  const { briefings } = useSession();
  const navigate = useNavigate();
  // Filters live in the URL, so the back button and the Home links keep them
  const [params, setParams] = useSearchParams();
  const status = (params.get('situacao') ?? 'todos') as Status | 'todos';
  const budget = params.get('investimento') ?? '';
  const period = params.get('periodo') ?? 'tudo';
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [creating, setCreating] = useState(false);
  // Compare mode: clicking an answered row picks it instead of opening it; picks are kept across pages and filters
  const [comparing, setComparing] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const stopComparing = () => {
    setComparing(false);
    setPicked([]);
  };
  const togglePick = (id: string) =>
    setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(-COMPARE_MAX)));
  const pickedNames = picked.map((id) => briefings.find((b) => b.id === id)?.nome).filter(Boolean) as string[];

  const setParam = (key: string, value: string, fallback: string) => {
    const next = new URLSearchParams(params);
    if (value === fallback) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
    setPage(0);
  };

  // Everything but the situation, so each chip can show how many it would list
  const base = useMemo(() => {
    const months = PERIODS.find((p) => p.id === period)?.months ?? 0;
    const since = new Date();
    since.setMonth(since.getMonth() - months);
    const q = fold(query.trim());
    const digits = query.replace(/\D/g, '');
    return briefings.filter(
      (b) =>
        (!months || new Date(when(b).at) >= since) &&
        (!budget || b.orcamento === budget) &&
        (!q ||
          fold(b.nome).includes(q) ||
          fold(b.email).includes(q) ||
          (digits.length >= 3 && b.telefone.replace(/\D/g, '').includes(digits))),
    );
  }, [briefings, period, budget, query]);

  const rows = status === 'todos' ? base : base.filter((b) => statusOf(b) === status);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const chips = [{ id: 'todos', label: 'Todos' }, ...STATUSES];

  return (
    <div className="page">
      <header className="page-head page-head-row">
        <div>
          <p className="eyebrow">Projetos</p>
          <h1 className="display">Briefings</h1>
          <p className="muted">Crie o link pessoal de cada cliente e acompanhe quem já respondeu.</p>
        </div>
        <div className="page-head-actions">
          <button
            type="button"
            className={`btn btn-outline${comparing ? ' is-on' : ''}`}
            aria-pressed={comparing}
            onClick={() => (comparing ? stopComparing() : setComparing(true))}
          >
            <Icon name="menu" size={18} />
            Comparar
          </button>
          <button type="button" className="btn btn-orange" onClick={() => setCreating(true)}>
            <Icon name="plus" size={18} />
            Novo briefing
          </button>
        </div>
      </header>

      <div className="filters">
        <label className="search">
          <Icon name="search" size={16} />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            aria-label="Buscar por nome, e-mail ou telefone"
            placeholder="Buscar por nome, e-mail ou telefone"
          />
        </label>
        <select
          className="select"
          aria-label="Faixa de investimento"
          value={budget}
          onChange={(e) => setParam('investimento', e.target.value, '')}
        >
          <option value="">Qualquer investimento</option>
          {BUDGETS.map((b) => (
            <option key={b.label} value={b.label}>
              {b.short}
            </option>
          ))}
        </select>
        <select
          className="select"
          aria-label="Período"
          value={period}
          onChange={(e) => setParam('periodo', e.target.value, 'tudo')}
        >
          {PERIODS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

      <div className="chips" role="group" aria-label="Filtrar por situação">
        {chips.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`chip${status === c.id ? ' is-on' : ''}`}
            aria-pressed={status === c.id}
            onClick={() => setParam('situacao', c.id, 'todos')}
          >
            {c.label}{' '}
            <span className="chip-count">
              {c.id === 'todos' ? base.length : base.filter((b) => statusOf(b) === c.id).length}
            </span>
          </button>
        ))}
      </div>

      <section className="panel table-panel">
        {rows.length === 0 ? (
          <p className="empty">
            {briefings.length === 0
              ? 'Nenhum briefing ainda. Clique em "Novo briefing" para criar o link do primeiro cliente.'
              : 'Nenhum briefing com esses filtros.'}
          </p>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Situação</th>
                  <th>Data</th>
                  <th>Telefone</th>
                  <th>Investimento</th>
                  <th>Início desejado</th>
                  <th>Estilos</th>
                  <th>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((b) => {
                  const date = when(b);
                  const answered = !!b.answered_at;
                  return (
                    <tr
                      key={b.id}
                      className={`row${isUnread(b) ? ' is-unread' : ''}${
                        comparing ? (answered ? ' is-pickable' : ' is-unpickable') : ''
                      }${picked.includes(b.id) ? ' is-picked' : ''}`}
                      aria-selected={comparing && answered ? picked.includes(b.id) : undefined}
                      onClick={() => {
                        if (!comparing) navigate(`/briefings/${b.id}`);
                        else if (answered) togglePick(b.id);
                      }}
                    >
                      <td>
                        {comparing ? (
                          <span className="row-name">
                            {answered && (
                              <span className="pick-mark" aria-hidden="true">
                                {picked.includes(b.id) && <Icon name="check" size={12} />}
                              </span>
                            )}
                            {b.nome}
                          </span>
                        ) : (
                          <Link to={`/briefings/${b.id}`} className="row-name" onClick={(e) => e.stopPropagation()}>
                            {isUnread(b) && <span className="unread-dot" aria-label="Não lido" />}
                            {b.nome}
                          </Link>
                        )}
                        <div className="muted small">{b.email || '—'}</div>
                      </td>
                      <td>
                        <StatusChip status={statusOf(b)} />
                      </td>
                      <td className="nowrap">
                        {dateShort(date.at)}
                        <div className="muted small">{date.label}</div>
                      </td>
                      <td className="nowrap">{b.telefone || '—'}</td>
                      <td>{answered ? budgetLabel(b.orcamento, b.orcamento_extra) : '—'}</td>
                      <td>{answered ? startLabel(b.inicio) : '—'}</td>
                      <td className="muted">{answered ? listLabel(b.estilo) : '—'}</td>
                      <td className="actions">
                        {comparing ? null : answered ? (
                          <a href={pdfUrl(b.id)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                            PDF
                          </a>
                        ) : (
                          <Link to={`/briefings/${b.id}`} onClick={(e) => e.stopPropagation()}>
                            {b.sent_at ? 'Reenviar' : 'Enviar link'}
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="table-foot">
          <span>
            Mostrando {visible.length} de {rows.length} {rows.length === 1 ? 'briefing' : 'briefings'}
          </span>
          {pages > 1 && (
            <div className="pager">
              <button type="button" className="btn-small" disabled={current === 0} onClick={() => setPage(current - 1)}>
                Anterior
              </button>
              <span>
                {current + 1} de {pages}
              </span>
              <button
                type="button"
                className="btn-small"
                disabled={current >= pages - 1}
                onClick={() => setPage(current + 1)}
              >
                Próxima
              </button>
            </div>
          )}
        </div>
      </section>

      {comparing && (
        <div className="compare-bar" role="region" aria-label="Comparar briefings">
          <span>
            <strong>
              {picked.length === 0
                ? 'Clique nos briefings respondidos'
                : `${picked.length} ${picked.length === 1 ? 'selecionado' : 'selecionados'}`}
            </strong>
            <span className="muted small">
              {picked.length < 2
                ? `Escolha ${picked.length ? 'mais um' : 'de 2 a 4'} para comparar lado a lado`
                : pickedNames.join(' · ')}
            </span>
          </span>
          <button type="button" className="link-btn" onClick={stopComparing}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-blue btn-compact"
            disabled={picked.length < 2}
            onClick={() => navigate(`/briefings/comparar?ids=${picked.join(',')}`)}
          >
            Comparar lado a lado
          </button>
        </div>
      )}

      {creating && <NewBriefing onClose={() => setCreating(false)} />}
    </div>
  );
}
