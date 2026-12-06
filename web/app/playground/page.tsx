'use client';
// Playground: prompt + constraints -> route, savings waterfall, Pareto list, decision graph.
// UI only: every number comes from the API (which reads the dataset). No LLM call here.
import { useState } from 'react';
import DecisionGraph from '../components/DecisionGraph';
import { Fp, Savings, fmt, getJson } from '../lib/api';

type RouteRes = {
  signals: { task: string; method?: string; output: { tokens: number; category: string } };
  route: Fp; baseline: Fp; gar: Fp;
  gross_savings: Savings;
  net_savings?: Savings;
  overhead?: Savings | null;
  pareto: Fp[];
  fallback_to_baseline: boolean;
  router_latency_ms: number;
  context_gate: null | {
    decision: string; chunks_total: number; chunks_kept: number;
    input_tokens_before: number; input_tokens_saved: number; saved_pct: number;
  };
};

const METRICS = [
  ['energy_wh', 'Energy', 'Wh', 2],
  ['carbon_g', 'Carbon', 'gCO2e', 2],
  ['water_ml', 'Water', 'mL', 1],
] as const;

const EXAMPLES = [
  'Write a Python function that reverses a linked list',
  'Prove that the square root of 2 is irrational',
  'Write a cover letter for a marketing internship',
  'Why does a superconductor expel magnetic fields?',
  'What is the capital of Tunisia?',
];

// Waterfall per metric: baseline bar, then routed bar + measured router overhead.
// Net saving = baseline - routed - overhead. Overhead is tiny, so it gets a minimum visible width.
function Waterfall({ res }: { res: RouteRes }) {
  const net = res.net_savings ?? res.gross_savings;
  const ov = res.overhead;
  return (
    <div className="card">
      <h3>Savings versus baseline, per query</h3>
      {METRICS.map(([k, label, unit, d]) => {
        const b = res.baseline[k], r = res.route[k], o = ov ? ov[k] : 0;
        const w = (v: number) => `${Math.max(0, Math.min(100, (v / b) * 100))}%`;
        return (
          <div key={k} style={{ margin: '14px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
              <span><b>{label}</b> <span className="muted">{fmt(b, d)} → {fmt(r, d)} {unit}</span></span>
              <span><b>−{fmt(net[k], d)} {unit}</b> <span className="muted">({b > 0 ? fmt((net[k] / b) * 100) : '0'}% net)</span></span>
            </div>
            <div className="bar-track" title={`baseline ${b} ${unit}`}><div className="bar" style={{ width: '100%', background: 'var(--baseline)' }} /></div>
            <div className="bar-track" style={{ marginTop: 3, background: 'transparent' }}>
              <div className="bar" style={{ width: w(r), background: 'var(--routed)' }} title={`routed ${r} ${unit}`} />
              {ov && o > 0 && <div className="bar" style={{ width: w(o), minWidth: 3, background: 'var(--overhead)' }} title={`router overhead ${o} ${unit}`} />}
            </div>
          </div>
        );
      })}
      <div className="legend">
        <span><i style={{ background: 'var(--baseline)' }} />Baseline: GPT-5 (high)</span>
        <span><i style={{ background: 'var(--routed)' }} />Routed model</span>
        <span><i style={{ background: 'var(--overhead)' }} />Router overhead (CodeCarbon CPU estimate)</span>
      </div>
      {!ov && <p className="tiny" style={{ marginTop: 8 }}>Router overhead not measured yet: savings shown are gross.</p>}
      {ov && <p className="tiny" style={{ marginTop: 8 }}>Water overhead is not measured (CodeCarbon has no water figure).</p>}
    </div>
  );
}

export default function Playground() {
  const [prompt, setPrompt] = useState(EXAMPLES[0]);
  const [retention, setRetention] = useState(0.9);
  const [ttft, setTtft] = useState(''); // '' = no limit
  const [res, setRes] = useState<RouteRes | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [context, setContext] = useState('');
  const [fileName, setFileName] = useState('');

  async function go() {
    setErr(''); setBusy(true);
    try {
      setRes(await getJson<RouteRes>('/route', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          prompt,
          quality_retention: retention,
          max_ttft_s: ttft ? Number(ttft) : undefined,
          context: context || undefined,
        }),
      }));
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="container page">
      <h1 style={{ fontSize: '2rem' }}>Playground</h1>
      <p className="muted">Route a prompt the way your app would. The router decides before any LLM is called.</p>

      <div className="grid pg-grid">
        <div className="card" style={{ position: 'sticky', top: 76 }}>
          <label className="field"><span>Prompt</span>
            <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={5} />
          </label>
          <div className="chips">
            {EXAMPLES.map((x) => <button key={x} className="chip" onClick={() => setPrompt(x)}>{x.length > 32 ? x.slice(0, 32) + '…' : x}</button>)}
          </div>
          <label className="field"><span>Quality floor (share of baseline quality)</span>
            <div className="seg">
              {[0.8, 0.9, 0.95].map((v) => <button key={v} className={retention === v ? 'on' : ''} onClick={() => setRetention(v)}>{Math.round(v * 100)}%</button>)}
            </div>
          </label>
          <label className="field"><span>Max time to first token</span>
            <div className="seg">
              {[['', 'None'], ['10', '10 s'], ['30', '30 s']].map(([v, l]) => <button key={v} className={ttft === v ? 'on' : ''} onClick={() => setTtft(v)}>{l}</button>)}
            </div>
          </label>
          <label className="field"><span>Attach a text file (optional)</span>
            <input type="file" accept=".txt,.md,.csv,.json" style={{ fontSize: 13 }} onChange={async (e) => {
              const f = e.target.files?.[0];
              setFileName(f?.name ?? '');
              setContext(f ? await f.text() : '');
            }} />
          </label>
          <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} onClick={go} disabled={busy || !prompt.trim()}>
            {busy ? 'Routing…' : 'Route prompt'}
          </button>
          {err && <p className="error" style={{ marginTop: 12 }}>{err}</p>}
        </div>

        <div>
          {!res && (
            <div className="card" style={{ textAlign: 'center', padding: 40 }}>
              <h3>No route yet</h3>
              <p className="muted small">Pick an example or type a prompt, then press Route prompt.</p>
            </div>
          )}
          {res && (
            <>
              <div className="grid grid-3">
                <div className="stat"><div className="stat-label">Detected task</div><div className="stat-value" style={{ fontSize: '1.4rem' }}>{res.signals.task.replace('_', ' ')}</div><div className="stat-sub">via {res.signals.method ?? 'signals'}</div></div>
                <div className="stat"><div className="stat-label">Predicted output</div><div className="stat-value" style={{ fontSize: '1.4rem' }}>{res.signals.output.category}</div><div className="stat-sub">~{res.signals.output.tokens} tokens</div></div>
                <div className="stat"><div className="stat-label">Router decision time</div><div className="stat-value" style={{ fontSize: '1.4rem' }}>{fmt(res.router_latency_ms, 2)} ms</div><div className="stat-sub">no LLM call</div></div>
              </div>

              <div className="card" style={{ marginTop: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
                  <h3 style={{ margin: 0 }}>Chosen route</h3>
                  {res.fallback_to_baseline
                    ? <span className="badge warn">No route met the constraints: baseline kept</span>
                    : <span className="badge green">Meets {Math.round(retention * 100)}% quality floor{ttft ? ` and ${ttft} s TTFT` : ''}</span>}
                </div>
                <div className="table-wrap" style={{ marginTop: 12 }}>
                  <table className="t">
                    <thead><tr><th></th><th>Model</th><th>Effort</th><th>Host</th><th className="num">Quality</th><th className="num">Wh</th><th className="num">gCO2e</th><th className="num">mL</th><th className="num">TTFT s</th></tr></thead>
                    <tbody>
                      {[['Baseline', res.baseline, false], ['EcoHarness', res.route, true]].map(([l, f, hl]) => {
                        const x = f as Fp;
                        return (
                          <tr key={l as string} className={hl ? 'hl' : ''}>
                            <td>{l as string}</td><td>{x.route_id}</td><td>{x.reasoning_effort}</td><td>{x.Host}</td>
                            <td className="num">{fmt(x.quality, 2)}</td><td className="num">{fmt(x.energy_wh, 2)}</td>
                            <td className="num">{fmt(x.carbon_g, 2)}</td><td className="num">{fmt(x.water_ml, 1)}</td><td className="num">{fmt(x.ttft_s, 1)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {res.context_gate && (
                  <p className="small muted" style={{ marginTop: 12, marginBottom: 0 }}>
                    File <b>{fileName}</b>: {res.context_gate.decision} · kept {res.context_gate.chunks_kept}/{res.context_gate.chunks_total} chunks ·{' '}
                    {res.context_gate.input_tokens_saved} of {res.context_gate.input_tokens_before} input tokens not sent ({res.context_gate.saved_pct}%)
                  </p>
                )}
              </div>

              <div style={{ marginTop: 16 }}><Waterfall res={res} /></div>

              <div className="card">
                <h3>Pareto-efficient alternatives</h3>
                <p className="tiny">Routes no other route beats on both quality and footprint. Highlighted: the one chosen.</p>
                <div className="table-wrap">
                  <table className="t">
                    <thead><tr><th>Model</th><th>Effort</th><th>Host</th><th className="num">Quality</th><th className="num">Wh</th><th className="num">gCO2e</th><th className="num">mL</th><th className="num">TTFT s</th></tr></thead>
                    <tbody>
                      {res.pareto.map((p) => (
                        <tr key={p.route_id} className={p.route_id === res.route.route_id ? 'hl' : ''}>
                          <td>{p.route_id}</td><td>{p.reasoning_effort}</td><td>{p.Host}</td><td className="num">{fmt(p.quality, 2)}</td>
                          <td className="num">{fmt(p.energy_wh, 2)}</td><td className="num">{fmt(p.carbon_g, 2)}</td><td className="num">{fmt(p.water_ml, 1)}</td><td className="num">{fmt(p.ttft_s, 1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: 24 }}>
        <h3>Decision graph</h3>
        <p className="tiny">Task → benchmark → model and effort → host → hardware. Every feasible route in the dataset is drawn.</p>
        {res
          ? <DecisionGraph task={res.signals.task} routeId={res.route.route_id} baselineId={res.baseline.route_id} host={res.route.Host} hardware={res.route.Hardware} />
          : <DecisionGraph />}
      </div>
    </main>
  );
}
