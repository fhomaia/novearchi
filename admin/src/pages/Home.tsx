import { Link } from 'react-router-dom';
import photo from '../../../src/assets/outside.jpg';
import { useSession } from '../session';
import { Icon, type IconName } from '../icons';
import { budgetLabel, greetingName, timeAgo } from '../format';
import { isUnread, statusOf } from '../status';
import StatusChip from '../StatusChip';
import { projectFigures } from '../projects';

export default function Home() {
  const { name, briefings, projects } = useSession();
  const waiting = briefings.filter((b) => statusOf(b) === 'enviado');
  const fresh = briefings.filter(isUnread);

  const figures = projectFigures(projects);
  const kpis: { label: string; value: number | null; note: string; icon: IconName; to?: string }[] = [
    { label: 'Propostas em andamento', value: figures.proposals, note: 'na etapa Proposta', icon: 'inbox', to: '/projetos' },
    {
      label: 'Briefings aguardando',
      value: waiting.length,
      note: 'link enviado, sem resposta',
      icon: 'send',
      to: '/briefings?situacao=enviado',
    },
    { label: 'Projetos em andamento', value: figures.ongoing, note: 'do contrato até a obra', icon: 'folder', to: '/projetos' },
    { label: 'Projetos concluídos', value: figures.done, note: 'na etapa Conclusão', icon: 'check', to: '/projetos' },
  ];

  // Latest happenings with briefings, newest first
  const activity = briefings
    .flatMap((b) => [
      ...(b.answered_at
        ? [{ id: b.id, at: b.answered_at, title: 'Briefing respondido', detail: `${b.nome} · ${budgetLabel(b.orcamento, b.orcamento_extra)}` }]
        : []),
      ...(b.sent_at ? [{ id: b.id, at: b.sent_at, title: 'Link enviado', detail: b.nome }] : []),
      ...(b.token ? [{ id: b.id, at: b.created_at, title: 'Link criado', detail: b.nome }] : []),
    ])
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6);

  return (
    <div className="page home">
      <div className="home-art" aria-hidden="true">
        <span className="home-arch" />
        <img src={photo} alt="" className="home-photo" />
      </div>

      <header className="home-head">
        <h1 className="display">Olá, {greetingName(name)}!</h1>
        <p>Aqui está um resumo do escritório hoje.</p>
      </header>

      <section className="kpis" aria-label="Indicadores">
        {kpis.map((k) => {
          const body = (
            <>
              <span className="kpi-icon" aria-hidden="true">
                <Icon name={k.icon} size={26} />
              </span>
              <span className="kpi-text">
                <span className="kpi-value">{k.value ?? '—'}</span>
                <span className="kpi-label">{k.label}</span>
                <span className="kpi-note">{k.note}</span>
              </span>
            </>
          );
          return k.to ? (
            <Link key={k.label} to={k.to} className="kpi">
              {body}
            </Link>
          ) : (
            <div key={k.label} className="kpi kpi-soon">
              {body}
            </div>
          );
        })}
      </section>

      <section className="panels">
        <div className="panel panel-wide">
          <div className="panel-head">
            <h2>Respondidos para ler</h2>
            <Link to="/briefings?situacao=respondido">Ver briefings →</Link>
          </div>
          {fresh.length === 0 ? (
            <p className="empty">
              Nenhum briefing novo para ler. Quando um cliente responder pelo link, ele aparece aqui.
            </p>
          ) : (
            <ul className="lead-list">
              {fresh.slice(0, 5).map((b) => (
                <li key={b.id}>
                  <Link to={`/briefings/${b.id}`} className="lead">
                    <span className="avatar avatar-soft" aria-hidden="true">
                      {b.nome.trim().charAt(0).toUpperCase()}
                    </span>
                    <span className="grow">
                      <strong>{b.nome}</strong>
                      <span className="muted">
                        {budgetLabel(b.orcamento, b.orcamento_extra)} · {b.telefone}
                      </span>
                    </span>
                    <span className="muted small">{timeAgo(b.answered_at!)}</span>
                    <StatusChip status="respondido" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>Atividades recentes</h2>
          </div>
          {activity.length === 0 ? (
            <p className="empty">Nada por aqui ainda.</p>
          ) : (
            <ul className="activity">
              {activity.map((a) => (
                <li key={`${a.id}-${a.at}`}>
                  <Link to={`/briefings/${a.id}`}>
                    <span className="dot" aria-hidden="true" />
                    <span className="grow">
                      <strong>{a.title}</strong>
                      <span className="muted">{a.detail}</span>
                    </span>
                    <span className="muted small nowrap">{timeAgo(a.at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="panel soon">
        <Icon name="folder" size={28} />
        <div>
          <h2>Projetos</h2>
          <p className="muted">
            Projetos em destaque, próximas entregas e a lista de projetos chegam na próxima etapa da área do escritório.
          </p>
        </div>
      </section>
    </div>
  );
}
