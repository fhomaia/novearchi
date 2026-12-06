import { useEffect, useMemo, useState } from 'react';
import { api, ApiError, type ProfileRow } from '../api';
import { BUDGETS } from '../format';
import { chapters, type AnswerValue } from '../../../src/briefing/questions';

const PERIODS = [
  { id: 'tudo', label: 'Todo o período', months: 0 },
  { id: '12m', label: 'Últimos 12 meses', months: 12 },
  { id: '3m', label: 'Últimos 3 meses', months: 3 },
];
const ZONE = 'America/Sao_Paulo';
const DAY = 86_400_000;

interface Bar {
  label: string;
  n: number;
}

const optionsOf = (id: string) =>
  chapters.flatMap((c) => c.questions).find((q) => q.id === id)?.options?.map((o) => o.label) ?? [];

const list = (v: AnswerValue | undefined): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : typeof v === 'string' && v ? [v] : [];

/** How many times each label shows up; answers outside the form's options count as "Outro" */
function tally(values: string[][], known: string[], order: 'count' | 'form' = 'count'): Bar[] {
  const counts = new Map<string, number>();
  for (const answer of values) {
    // One person picking a "none"/other twice still counts once
    for (const label of new Set(answer.map((v) => (known.includes(v) ? v : 'Outro')))) {
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }
  const bars = [...counts].map(([label, n]) => ({ label, n }));
  if (order === 'form') return bars.sort((a, b) => known.indexOf(a.label) - known.indexOf(b.label));
  // "Outro" at the bottom: it is a bucket, not a preference
  return bars.sort((a, b) => (a.label === 'Outro' ? 1 : b.label === 'Outro' ? -1 : b.n - a.n));
}

const AGE_BANDS = [
  { label: 'Até 29 anos', max: 29 },
  { label: '30 a 39 anos', max: 39 },
  { label: '40 a 49 anos', max: 49 },
  { label: '50 a 59 anos', max: 59 },
  { label: '60 anos ou mais', max: Infinity },
];

const START_BANDS = [
  { label: 'Já', max: 0 },
  { label: '1 a 3 meses', max: 3 },
  { label: '4 a 6 meses', max: 6 },
  { label: '7 a 12 meses', max: 12 },
  { label: 'Mais de 1 ano', max: Infinity },
];

const banded = (values: number[], bands: { label: string; max: number }[]): Bar[] =>
  bands.map((band, i) => ({
    label: band.label,
    n: values.filter((v) => v <= band.max && (i === 0 || v > bands[i - 1].max)).length,
  }));

/** "De R$20.000,00 a R$50.000,00" -> "R$20 a 50 mil"; amounts of the old form's ranges */
function oldRange(text: string): { label: string; from: number } | null {
  if (!/^(de|até|acima de) r\$/i.test(text.trim())) return null;
  const amounts = [...text.matchAll(/R\$\s?([\d.]+)/gi)].map((m) => Number(m[1].replace(/\./g, '')) / 1000);
  if (!amounts.length) return null;
  const k = (n: number) => `${n.toLocaleString('pt-BR')}`;
  const label = /^até/i.test(text.trim())
    ? `Até R$${k(amounts[0])} mil`
    : /^acima/i.test(text.trim())
      ? `Acima de R$${k(amounts[0])} mil`
      : `R$${k(amounts[0])} a ${k(amounts[1] ?? amounts[0])} mil`;
  return { label, from: /^até/i.test(text.trim()) ? 0 : amounts[0] };
}

/** Today's ranges in form order, then the old form's ranges (they don't line up, so they stay apart) */
function budgets(rows: ProfileRow[]): { current: Bar[]; old: Bar[] } {
  const current = new Map<string, number>(BUDGETS.filter((b) => b.label !== 'Outro').map((b) => [b.short, 0]));
  const old = new Map<string, { n: number; from: number }>();
  for (const row of rows) {
    const value = row.answers?.orcamento;
    if (typeof value !== 'string' || !value) continue;
    if (value !== 'Outro') {
      const short = BUDGETS.find((b) => b.label === value)?.short ?? value;
      current.set(short, (current.get(short) ?? 0) + 1);
      continue;
    }
    const range = oldRange(String(row.answers?.orcamento_extra ?? ''));
    if (range) {
      const entry = old.get(range.label) ?? { n: 0, from: range.from };
      old.set(range.label, { ...entry, n: entry.n + 1 });
    } else {
      current.set('Outro valor', (current.get('Outro valor') ?? 0) + 1);
    }
  }
  return {
    current: [...current].map(([label, n]) => ({ label, n })),
    old: [...old].sort((a, b) => a[1].from - b[1].from).map(([label, { n }]) => ({ label, n })),
  };
}

const age = (row: ProfileRow) => {
  const n = parseInt(String(row.idade ?? ''), 10);
  return Number.isFinite(n) && n >= 14 && n <= 110 ? n : null;
};

const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);

/** Yes/no habit: share of "Sim" among those who answered; free-text answers (animals) read by their start */
function habit(rows: ProfileRow[], key: string): { yes: number; total: number } {
  let yes = 0;
  let total = 0;
  for (const row of rows) {
    const value = row.answers?.[key];
    if (typeof value !== 'string' || !value.trim()) continue;
    const text = value.trim().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    total++;
    if (key === 'animais' ? !/^(nao|n\b|nenhum|-)/.test(text) : text.startsWith('sim')) yes++;
  }
  return { yes, total };
}

const HABITS = [
  { key: 'almoca', label: 'Almoçam em casa' },
  { key: 'plantas', label: 'Gostam de plantas' },
  { key: 'armarios', label: 'Querem muitos armários' },
  { key: 'curteVaranda', label: 'Curtem a varanda' },
  { key: 'animais', label: 'Têm ou querem animais' },
  { key: 'bar', label: 'Querem um barzinho' },
];

/** Answers per year, or per month for the shorter periods */
function timeline(rows: ProfileRow[], months: number): Bar[] {
  const answered = rows.map((r) => r.answered_at).filter((d): d is string => !!d);
  if (!months) {
    const years = answered.map((d) => Number(new Date(d).toLocaleDateString('pt-BR', { timeZone: ZONE, year: 'numeric' })));
    if (!years.length) return [];
    const from = Math.min(...years);
    const to = new Date().getFullYear();
    return Array.from({ length: to - from + 1 }, (_, i) => ({
      label: String(from + i),
      n: years.filter((y) => y === from + i).length,
    }));
  }
  const now = new Date();
  return Array.from({ length: months }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (months - 1 - i), 1);
    const key = d.toLocaleDateString('pt-BR', { timeZone: ZONE, month: '2-digit', year: 'numeric' });
    return {
      label: d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''),
      n: answered.filter((a) => new Date(a).toLocaleDateString('pt-BR', { timeZone: ZONE, month: '2-digit', year: 'numeric' }) === key).length,
    };
  });
}

/** Horizontal bars, one series: label, bar from a shared baseline, count at the tip */
function Bars({ bars, total, caption }: { bars: Bar[]; total: number; caption: string }) {
  const max = Math.max(1, ...bars.map((b) => b.n));
  if (!bars.some((b) => b.n)) return <p className="muted small">Ainda sem respostas neste período.</p>;
  return (
    <ul className="hbars" aria-label={caption}>
      {bars.map((b) => (
        <li key={b.label} className="hbar" tabIndex={0} aria-label={`${b.label}: ${b.n} (${pct(b.n, total)}%)`}>
          <span className="hbar-label">{b.label}</span>
          <span className="hbar-track">
            <span className="hbar-fill" style={{ width: `${(b.n / max) * 100}%` }} />
            <span className="hbar-value">{b.n}</span>
          </span>
          <span className="tip" role="tooltip">
            {b.n} {b.n === 1 ? 'briefing' : 'briefings'} · {pct(b.n, total)}% de {total}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Columns over time with a hairline baseline; value on each cap (few columns) */
function Columns({ bars, caption }: { bars: Bar[]; caption: string }) {
  const max = Math.max(1, ...bars.map((b) => b.n));
  if (!bars.some((b) => b.n)) return <p className="muted small">Ainda sem respostas neste período.</p>;
  return (
    <ul className="cols" aria-label={caption}>
      {bars.map((b) => (
        <li key={b.label} className="col" tabIndex={0} aria-label={`${b.label}: ${b.n}`}>
          <span className="col-area">
            <span className="col-value">{b.n || ''}</span>
            <span className="col-fill" style={{ height: `${(b.n / max) * 100}%` }} />
          </span>
          <span className="col-label">{b.label}</span>
          <span className="tip" role="tooltip">
            {b.label}: {b.n} {b.n === 1 ? 'briefing respondido' : 'briefings respondidos'}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Panel({ title, note, children, wide }: { title: string; note?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <section className={`panel chart${wide ? ' chart-wide' : ''}`}>
      <h2>{title}</h2>
      {note && <p className="muted small">{note}</p>}
      {children}
    </section>
  );
}

export default function Profile() {
  const [rows, setRows] = useState<ProfileRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [period, setPeriod] = useState('tudo');

  useEffect(() => {
    api
      .profile()
      .then(setRows)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) window.location.assign('/login');
        else setFailed(true);
      });
  }, []);

  const months = PERIODS.find((p) => p.id === period)?.months ?? 0;
  const data = useMemo(() => {
    if (!rows) return null;
    const since = new Date();
    since.setMonth(since.getMonth() - months);
    const inPeriod = (iso: string | null) => !!iso && (!months || new Date(iso) >= since);
    const answered = rows.filter((r) => r.answers && inPeriod(r.answered_at));
    const ages = answered.map(age).filter((n): n is number => n !== null);
    const starts = answered.map((r) => r.answers?.inicio).filter((n): n is number => typeof n === 'number');

    // Personal links only: imported briefings never had one
    const invited = rows.filter((r) => r.invited && inPeriod(r.created_at));
    const sent = invited.filter((r) => r.sent_at || r.answered_at);
    const replied = invited.filter((r) => r.answered_at);
    const waits = replied
      .filter((r) => r.sent_at && r.answered_at)
      .map((r) => (new Date(r.answered_at!).getTime() - new Date(r.sent_at!).getTime()) / DAY)
      .filter((d) => d >= 0);

    const pick = (key: string) => answered.map((r) => list(r.answers?.[key]));
    const estilos = answered.filter((r) => list(r.answers?.estilo).some((e) => optionsOf('estilo').includes(e)));

    return {
      total: answered.length,
      ages,
      agesBars: banded(ages, AGE_BANDS),
      medianAge: median(ages),
      starts,
      startBars: banded(starts, START_BANDS),
      soon: starts.filter((m) => m <= 3).length,
      budgets: budgets(answered),
      budgetTotal: answered.filter((r) => typeof r.answers?.orcamento === 'string' && r.answers.orcamento).length,
      timeline: timeline(rows.filter((r) => r.answers && inPeriod(r.answered_at)), months),
      tom: tally(pick('tom'), optionsOf('tom')),
      materiais: tally(pick('materiais'), optionsOf('materiais')).slice(0, 7),
      setor: tally(pick('setor'), optionsOf('setor')),
      ambiente: tally(pick('ambiente'), optionsOf('ambiente')),
      estilo: tally(estilos.map((r) => list(r.answers?.estilo)), optionsOf('estilo')).filter((b) => b.label !== 'Outro'),
      estilosTotal: estilos.length,
      habits: HABITS.map((h) => ({ ...h, ...habit(answered, h.key) })),
      funnel: { created: invited.length, sent: sent.length, replied: replied.length },
      medianWait: median(waits),
    };
  }, [rows, months]);

  return (
    <div className="page">
      <header className="page-head page-head-row">
        <div>
          <p className="eyebrow">Projetos</p>
          <h1 className="display">Perfil dos clientes</h1>
          <p className="muted">O que os briefings respondidos contam sobre quem procura a Nove.</p>
        </div>
        <select className="select" aria-label="Período" value={period} onChange={(e) => setPeriod(e.target.value)}>
          {PERIODS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </header>

      {failed && <p className="error">Não foi possível carregar os dados. Recarregue a página.</p>}
      {!data && !failed && <p className="muted" aria-busy="true">Carregando…</p>}

      {data && (
        <>
          <div className="kpis">
            <div className="kpi">
              <div className="kpi-text">
                <span className="kpi-value">{data.total}</span>
                <span className="kpi-label">Briefings respondidos</span>
              </div>
            </div>
            <div className="kpi">
              <div className="kpi-text">
                <span className="kpi-value">{data.medianAge === null ? '—' : `${Math.round(data.medianAge)} anos`}</span>
                <span className="kpi-label">Idade mediana</span>
                <span className="kpi-note">de quem respondeu</span>
              </div>
            </div>
            <div className="kpi">
              <div className="kpi-text">
                <span className="kpi-value">{data.starts.length ? `${pct(data.soon, data.starts.length)}%` : '—'}</span>
                <span className="kpi-label">Querem começar em até 3 meses</span>
              </div>
            </div>
            <div className="kpi">
              <div className="kpi-text">
                <span className="kpi-value">
                  {data.medianWait === null ? '—' : data.medianWait < 1 ? 'Menos de 1 dia' : `${Math.round(data.medianWait)} dias`}
                </span>
                <span className="kpi-label">Tempo para responder</span>
                <span className="kpi-note">mediana, entre enviar o link e a resposta</span>
              </div>
            </div>
          </div>

          <div className="charts">
            <Panel
              wide
              title="Briefings respondidos"
              note={months ? 'Por mês.' : 'Por ano. Inclui os 45 do formulário antigo do Google.'}
            >
              <Columns bars={data.timeline} caption="Briefings respondidos ao longo do tempo" />
            </Panel>

            <Panel
              title="Faixa etária"
              note={`Idade de quem respondeu, ${data.ages.length} de ${data.total} informaram.`}
            >
              <Bars bars={data.agesBars} total={data.ages.length} caption="Faixa etária" />
            </Panel>

            <Panel title="Quando querem começar a obra" note={`${data.starts.length} responderam em meses.`}>
              <Bars bars={data.startBars} total={data.starts.length} caption="Início da obra" />
            </Panel>

            <Panel
              title="Investimento"
              note="As faixas do formulário antigo eram diferentes das de hoje, então aparecem separadas."
            >
              <h3 className="chart-sub">Formulário atual</h3>
              <Bars bars={data.budgets.current} total={data.budgetTotal} caption="Investimento, faixas atuais" />
              {data.budgets.old.length > 0 && (
                <>
                  <h3 className="chart-sub">Formulário antigo</h3>
                  <Bars bars={data.budgets.old} total={data.budgetTotal} caption="Investimento, faixas antigas" />
                </>
              )}
            </Panel>

            <Panel title="Hábitos" note="Entre quem respondeu cada pergunta.">
              <ul className="habits">
                {data.habits.map((h) => (
                  <li key={h.key} title={`${h.yes} de ${h.total}`}>
                    <span className="habit-value">{h.total ? `${pct(h.yes, h.total)}%` : '—'}</span>
                    <span className="habit-label">{h.label}</span>
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel title="Tons de cor preferidos" note="Cada pessoa pode escolher mais de um.">
              <Bars bars={data.tom} total={data.total} caption="Tons de cor" />
            </Panel>

            <Panel title="Materiais preferidos" note="Os 7 mais escolhidos.">
              <Bars bars={data.materiais} total={data.total} caption="Materiais" />
            </Panel>

            <Panel title="Setor da casa favorito">
              <Bars bars={data.setor} total={data.total} caption="Setor favorito" />
            </Panel>

            <Panel title="Ambiente preferido">
              <Bars bars={data.ambiente} total={data.total} caption="Ambiente" />
            </Panel>

            <Panel
              title="Estilos"
              note={`${data.estilosTotal} ${data.estilosTotal === 1 ? 'briefing' : 'briefings'}. No formulário antigo o estilo era texto livre: só contam os que citaram um estilo da lista.`}
            >
              <Bars bars={data.estilo} total={data.estilosTotal} caption="Estilos" />
            </Panel>

            <Panel title="Links pessoais" note="Briefings criados no admin, do link criado à resposta.">
              <Bars
                bars={[
                  { label: 'Criados', n: data.funnel.created },
                  { label: 'Enviados', n: data.funnel.sent },
                  { label: 'Respondidos', n: data.funnel.replied },
                ]}
                total={data.funnel.created}
                caption="Links pessoais"
              />
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
