'use client';
// Org budget: monthly carbon/water budget enforced with a shadow price (idea from GAR-PD,
// Sheshanarayana et al., arXiv:2605.11603). ml-service decides; the api keeps the ledger and the prices.
// This page only renders: create an org, simulate requests, watch the budget drain and routes turn greener.
import { useCallback, useEffect, useState } from 'react';
import { fmt, getJson } from '../lib/api';
import ApiError from '../components/ApiError';

type Org = { id: string; name: string; carbonBudgetG: number; waterBudgetMl: number; expectedRequests: number; eta: number; lambdaCarbon: number; lambdaWater: number };
type Status = {
  org: Org; requests: number; spent_carbon_g: number; spent_water_ml: number;
  pace_carbon_g: number; pace_water_ml: number; allowance_carbon_g: number; allowance_water_ml: number;
};
type Step = {
  i: number; task: string; route_id: string; eco_route_id: string; reason: string; quality_ratio: number;
  carbon_g: number; water_ml: number; baseline_carbon_g: number; baseline_water_ml: number;
  lambda_carbon: number; lambda_water: number;
};

const KEY = 'ecoharness.orgId';
const post = <T,>(path: string, body: unknown = {}) =>
  getJson<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

function Gauge({ label, unit, spent, budget, pace, d }: { label: string; unit: string; spent: number; budget: number; pace: number; d: number }) {
  const pct = budget > 0 ? (spent / budget) * 100 : 0;
  const over = spent > budget;
  return (
    <div className="stat">
      <div className="stat-label">{label} budget used</div>
      <div className="stat-value">{fmt(pct, 0)}%</div>
      <div className="gauge" role="meter" aria-valuemin={0} aria-valuemax={budget} aria-valuenow={spent} aria-label={`${label} spent`}>
        <div className="gauge-fill" style={{ width: `${Math.min(pct, 100)}%`, background: over ? 'var(--danger)' : 'var(--routed)' }} />
        <div className="gauge-pace" style={{ left: `${Math.min((pace / budget) * 100, 100)}%` }} title="pace" />
      </div>
      <div className="stat-sub">{fmt(spent, d)} of {fmt(budget, d)} {unit} · pace {fmt(pace, d)} {unit}</div>
    </div>
  );
}

// Per-request carbon (bars) vs the per-request allowance (dashed line); colour = why the route was picked.
function Trace({ steps, allowance }: { steps: Step[]; allowance: number }) {
  const W = 1000, H = 180, pad = 4;
  const max = Math.max(allowance * 2, ...steps.map((s) => s.carbon_g));
  const bw = W / Math.max(steps.length, 1);
  const y = (v: number) => H - (v / max) * (H - pad);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" role="img" aria-label="Carbon per request with the allowance line">
      {steps.map((s, k) => (
        <rect key={s.i} x={k * bw + 1} width={Math.max(bw - 2, 1)} y={y(s.carbon_g)} height={H - y(s.carbon_g)} rx={1.5}
          fill={s.reason === 'budget_guard' ? 'var(--brand-strong)' : s.route_id === s.eco_route_id ? 'var(--routed)' : 'var(--baseline)'}>
          <title>{`#${s.i} ${s.task}: ${s.route_id}, ${fmt(s.carbon_g, 2)} gCO2e, quality ${fmt(s.quality_ratio * 100, 0)}% of baseline, λc ${fmt(s.lambda_carbon, 2)}`}</title>
        </rect>
      ))}
      <line x1={0} x2={W} y1={y(allowance)} y2={y(allowance)} stroke="var(--overhead)" strokeWidth={2} strokeDasharray="6 4" />
    </svg>
  );
}

export default function Budget() {
  const [orgId, setOrgId] = useState<string | null>(null);
  const [st, setSt] = useState<Status | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: 'Demo org', carbon_budget_g: 150, water_budget_ml: 2200, expected_requests: 100 });

  const load = useCallback((id: string) => {
    getJson<Status>(`/orgs/${id}`).then(setSt).catch((e) => {
      if (String(e).includes('404')) { localStorage.removeItem(KEY); setOrgId(null); } else setErr(String(e));
    });
  }, []);
  useEffect(() => { const id = localStorage.getItem(KEY); if (id) { setOrgId(id); load(id); } }, [load]);

  const run = async (f: () => Promise<void>) => {
    setBusy(true); setErr('');
    try { await f(); } catch (e) { setErr(String(e)); } finally { setBusy(false); }
  };
  const create = () => run(async () => {
    const o = await post<Org>('/orgs', form);
    localStorage.setItem(KEY, o.id); setOrgId(o.id); setSteps([]); load(o.id);
  });
  const simulate = (n: number) => run(async () => {
    const r = await post<{ trace: Step[]; status: Status }>(`/orgs/${orgId}/simulate`, { n });
    setSteps((s) => [...s, ...r.trace]); setSt(r.status);
  });
  const reset = () => run(async () => { setSt(await post<Status>(`/orgs/${orgId}/reset`)); setSteps([]); });

  const n = steps.length;
  const sum = (f: (s: Step) => number) => steps.reduce((a, s) => a + f(s), 0);
  const greener = steps.filter((s) => s.route_id === s.eco_route_id || s.reason === 'budget_guard').length;

  return (
    <main className="container page">
      <h1 style={{ fontSize: '2rem' }}>Organisation budget</h1>
      <p className="muted" style={{ maxWidth: 820 }}>
        Give an organisation a monthly carbon and water budget. Each request gets the best quality the budget can afford:
        a shadow price on carbon and water rises when the org spends faster than its pace, and the router slides
        down the feasible routes towards the greenest one. The quality floor never moves. Idea from GAR-PD
        (Sheshanarayana et al., 2026); every footprint comes from the dataset.
      </p>
      {err && <ApiError error={err} />}

      {!orgId && (
        <div className="card" style={{ maxWidth: 560 }}>
          <h3>Create an organisation</h3>
          {([['name', 'Name', 'text'], ['carbon_budget_g', 'Monthly carbon budget (gCO2e)', 'number'],
            ['water_budget_ml', 'Monthly water budget (mL)', 'number'], ['expected_requests', 'Requests expected this month', 'number']] as const)
            .map(([k, label, type]) => (
              <label className="field" key={k}>{label}
                <input style={{ marginTop: 6 }} type={type} value={form[k]}
                  onChange={(e) => setForm({ ...form, [k]: type === 'number' ? Number(e.target.value) : e.target.value })} />
              </label>
            ))}
          <p className="tiny">Demo defaults sit between the greenest routes and the best-quality routes for the demo prompt mix, so the budget binds.</p>
          <button className="btn btn-primary" onClick={create} disabled={busy}>Create organisation</button>
        </div>
      )}

      {orgId && st && (
        <>
          <div className="row-between" style={{ marginBottom: 12 }}>
            <div><b>{st.org.name}</b> <span className="muted small">· {st.requests} of {st.org.expectedRequests} expected requests this month</span></div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-primary" onClick={() => simulate(10)} disabled={busy}>Simulate 10 requests</button>
              <button className="btn btn-ghost" onClick={() => simulate(50)} disabled={busy}>Simulate 50</button>
              <button className="btn btn-ghost" onClick={reset} disabled={busy}>Reset month</button>
              <button className="btn btn-ghost" onClick={() => { localStorage.removeItem(KEY); setOrgId(null); setSt(null); setSteps([]); }} disabled={busy}>New org</button>
            </div>
          </div>
          <div className="grid grid-4">
            <Gauge label="Carbon" unit="gCO2e" spent={st.spent_carbon_g} budget={st.org.carbonBudgetG} pace={st.pace_carbon_g} d={1} />
            <Gauge label="Water" unit="mL" spent={st.spent_water_ml} budget={st.org.waterBudgetMl} pace={st.pace_water_ml} d={0} />
            <div className="stat">
              <div className="stat-label">Shadow price, carbon · water</div>
              <div className="stat-value">{fmt(st.org.lambdaCarbon, 2)} · {fmt(st.org.lambdaWater, 2)}</div>
              <div className="stat-sub">{st.spent_carbon_g >= st.org.carbonBudgetG || st.spent_water_ml >= st.org.waterBudgetMl
                ? 'Budget spent: every request takes the greenest route that meets the quality floor'
                : '0 = budget not binding, best quality on the frontier'}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Quality kept (this run)</div>
              <div className="stat-value">{n ? `${fmt((sum((s) => s.quality_ratio) / n) * 100, 0)}%` : '–'}</div>
              <div className="stat-sub">mean share of baseline quality · floor 90%</div>
            </div>
          </div>

          <div className="card" style={{ marginTop: 16 }}>
            <h3>Carbon per request</h3>
            {n === 0 ? <p className="muted small">Press “Simulate 10 requests” to send the demo prompt mix through the router.</p> : (
              <>
                <Trace steps={steps} allowance={st.allowance_carbon_g} />
                <div className="legend" style={{ marginTop: 8 }}>
                  <span><i className="sw" style={{ background: 'var(--baseline)' }} />Higher-quality route (budget allows it)</span>
                  <span><i className="sw" style={{ background: 'var(--routed)' }} />EcoHarness default route (lowest footprint score)</span>
                  <span><i className="sw" style={{ background: 'var(--brand-strong)' }} />Budget guard: budget spent, greenest feasible route</span>
                  <span><i className="sw" style={{ background: 'var(--overhead)' }} />Allowance per request ({fmt(st.allowance_carbon_g, 2)} gCO2e)</span>
                </div>
                <p className="small" style={{ marginTop: 12, marginBottom: 0 }}>
                  {n} requests: {fmt(sum((s) => s.carbon_g), 1)} gCO2e and {fmt(sum((s) => s.water_ml), 0)} mL, against{' '}
                  {fmt(sum((s) => s.baseline_carbon_g), 1)} gCO2e and {fmt(sum((s) => s.baseline_water_ml), 0)} mL on the baseline (GPT-5 high).
                  {' '}{greener} of {n} took the EcoHarness default route or the budget guard.
                </p>
              </>
            )}
          </div>

          {n > 0 && (
            <div className="card" style={{ marginTop: 16 }}>
              <h3>Last requests</h3>
              <div className="table-wrap">
                <table className="t">
                  <thead><tr><th>#</th><th>Task</th><th>Route</th><th>Why</th><th className="num">Quality vs baseline</th><th className="num">gCO2e</th><th className="num">mL</th><th className="num">λ carbon</th></tr></thead>
                  <tbody>
                    {steps.slice(-10).reverse().map((s) => (
                      <tr key={s.i}>
                        <td>{s.i}</td><td>{s.task}</td><td>{s.route_id}</td>
                        <td><span className="badge">{s.reason === 'budget_guard' ? 'budget guard' : s.route_id === s.eco_route_id ? 'EcoHarness default' : 'quality, affordable'}</span></td>
                        <td className="num">{fmt(s.quality_ratio * 100, 0)}%</td><td className="num">{fmt(s.carbon_g, 2)}</td>
                        <td className="num">{fmt(s.water_ml, 1)}</td><td className="num">{fmt(s.lambda_carbon, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="tiny" style={{ marginTop: 12, marginBottom: 0 }}>
                Footprints are dataset means; the router ranks on mean + 1 std. Simulated requests are kept out of the dashboard totals.
                Spend is counted per calendar month (UTC) from the usage ledger.
              </p>
            </div>
          )}
        </>
      )}
      {orgId && !st && !err && <p className="muted">Loading…</p>}
    </main>
  );
}
