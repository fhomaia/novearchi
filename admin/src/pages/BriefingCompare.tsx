import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { backState, useBack } from '../backTo';
import { api, type Briefing } from '../api';
import { Icon } from '../icons';
import { firstName } from '../format';
import { visibleChapters } from '../../../src/briefing/visibility';
import { formatAnswer, labelFor } from '../../../src/briefing/answers';

const MAX = 4;

/**
 * Two or more answered briefings side by side (a family's, from a project's Levantamento): each
 * question with everyone's answer, the ones where they differ marked, or shown alone
 */
export default function BriefingCompare() {
  const [params] = useSearchParams();
  const ids = (params.get('ids') ?? '')
    .split(',')
    .filter((id) => /^[0-9a-f-]{36}$/.test(id))
    .slice(0, MAX);
  const [briefings, setBriefings] = useState<Briefing[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [onlyDiff, setOnlyDiff] = useState(true);
  const key = ids.join(',');

  useEffect(() => {
    let stale = false;
    Promise.all(
      key
        .split(',')
        .filter(Boolean)
        .map((id) => api.briefing(id)),
    ).then(
      (list) => !stale && setBriefings(list.filter((b) => b.answers)),
      () => !stale && setFailed(true),
    );
    return () => {
      stale = true;
    };
  }, [key]);

  const back = useBack({ to: '/briefings', label: 'Briefings' });
  const here = useLocation();
  // A briefing opened from here comes back here, still knowing where the comparison came from
  const fromHere = backState(here.pathname + here.search, 'Comparação', here.state);

  if (failed) return <div className="page error">Não foi possível carregar os briefings.</div>;
  if (!briefings)
    return (
      <div className="page muted" aria-busy="true">
        Carregando…
      </div>
    );
  if (briefings.length < 2) {
    return (
      <div className="page">
        <Link className="back" to={back.to} state={back.state}>
          <Icon name="back" size={16} />
          {back.label}
        </Link>
        <p className="muted">É preciso ao menos dois briefings respondidos para comparar.</p>
      </div>
    );
  }

  // Every question any of them was asked, in the form's order
  const asked = (q: string) => briefings.some((b) => !b.hidden.includes(q));
  const chapters = visibleChapters([])
    .map((chapter) => {
      const rows = chapter.questions
        .filter((q) => asked(q.id))
        .map((q) => {
          const answers = briefings.map((b) => formatAnswer(q, b.answers!));
          const given = answers.filter(Boolean);
          const differ = new Set(answers.map((a) => a.trim().toLowerCase())).size > 1;
          return { q, answers, differ, empty: !given.length };
        })
        .filter((r) => !r.empty && (!onlyDiff || r.differ));
      return { title: chapter.title, rows };
    })
    .filter((c) => c.rows.length);
  const differences = visibleChapters([])
    .flatMap((c) => c.questions)
    .filter((q) => asked(q.id))
    .filter((q) => new Set(briefings.map((b) => formatAnswer(q, b.answers!).trim().toLowerCase())).size > 1).length;

  return (
    <div className="page compare">
      <Link className="back" to={back.to} state={back.state}>
        <Icon name="back" size={16} />
        {back.label}
      </Link>
      <header className="compare-head">
        <p className="eyebrow eyebrow-orange">Briefings</p>
        <h1 className="display">Comparar respostas</h1>
        <p className="muted">
          {briefings.map((b) => b.nome).join(' · ')} — {differences}{' '}
          {differences === 1 ? 'pergunta com respostas diferentes' : 'perguntas com respostas diferentes'}
        </p>
        <label className="check-field">
          <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />
          Mostrar só onde as respostas diferem
        </label>
      </header>
      {chapters.length === 0 && <p className="muted">Todas as respostas são iguais.</p>}
      {chapters.map((chapter) => (
        <section key={chapter.title} className="panel compare-chapter">
          <h2>{chapter.title}</h2>
          <div className="table-scroll">
            <table className={`compare-table${onlyDiff ? '' : ' is-all'}`}>
              <thead>
                <tr>
                  <th>Pergunta</th>
                  {briefings.map((b) => (
                    <th key={b.id}>
                      <Link to={`/briefings/${b.id}`} state={fromHere}>
                        {firstName(b.nome)}
                      </Link>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {chapter.rows.map(({ q, answers, differ }) => (
                  <tr key={q.id} className={differ ? 'is-different' : undefined}>
                    <th scope="row">{labelFor(q, '')}</th>
                    {answers.map((a, i) => (
                      <td key={briefings[i].id}>{a || <span className="muted">—</span>}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
