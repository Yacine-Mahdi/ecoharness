'use client';
// Playground: prompt + constraints -> route, savings waterfall, Pareto list, decision graph.
// UI only: every number comes from the API (which reads the dataset). No LLM call here.
import { useState } from 'react';
import DecisionGraph from './components/DecisionGraph';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

type Fp = {
  route_id: string; Host: string; Hardware: string; reasoning_effort: string;
  quality: number; energy_wh: number; carbon_g: number; water_ml: number; ttft_s: number;
};
type Savings = { energy_wh: number; carbon_g: number; water_ml: number };
type RouteRes = {
  signals: { task: string; output: { tokens: number; category: string } };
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
  ['energy_wh', 'Energy (Wh)', 2],
  ['carbon_g', 'Carbon (gCO2e)', 2],
  ['water_ml', 'Water (mL)', 1],
] as const;

// Waterfall per metric: baseline bar, then routed bar + measured router overhead on top.
// Net saving = baseline - routed - overhead. Overhead is tiny, so it gets a minimum visible width.
function Waterfall({ res }: { res: RouteRes }) {
  const net = res.net_savings ?? res.gross_savings;
  const ov = res.overhead;
  return (
    <div>
      <h3>Savings vs baseline (per query)</h3>
      {METRICS.map(([k, label, d]) => {
        const b = res.baseline[k], r = res.route[k], o = ov ? ov[k] : 0;
        const w = (v: number) => `${Math.min(100, (v / b) * 100)}%`;
        return (
          <div key={k} style={{ margin: '10px 0' }}>
            <div style={{ fontSize: 13 }}>
              {label}: baseline {b.toFixed(d)} → routed {r.toFixed(d)}
              {ov ? ` + router overhead ${o.toFixed(4)}` : ' (overhead not measured yet)'} ·{' '}
              <b>net saving {net[k].toFixed(d)} ({b > 0 ? ((net[k] / b) * 100).toFixed(1) : '0'}%)</b>
            </div>
            <div style={{ background: '#eee', height: 12, width: '100%', borderRadius: 3 }}>
              <div style={{ background: '#9e9e9e', height: 12, width: '100%', borderRadius: 3 }} />
            </div>
            <div style={{ display: 'flex', height: 12, width: '100%', marginTop: 2 }}>
              <div style={{ background: '#2e7d32', height: 12, width: w(r), borderRadius: 3 }} />
              {ov && o > 0 && <div style={{ background: '#ef6c00', height: 12, minWidth: 2, width: w(o) }} title={`overhead ${o}`} />}
            </div>
          </div>
        );
      })}
      <p style={{ fontSize: 12, color: '#666' }}>
        Grey = baseline · green = routed model · orange = router overhead (CodeCarbon estimate on CPU).
        {res.fallback_to_baseline && ' No route met the constraints: baseline used, saving 0.'}
      </p>
    </div>
  );
}

export default function Home() {
  const [prompt, setPrompt] = useState('Write a Python function that reverses a linked list');
  const [retention, setRetention] = useState(0.9);
  const [ttft, setTtft] = useState(''); // '' = no limit
  const [res, setRes] = useState<RouteRes | null>(null);
  const [err, setErr] = useState('');
  const [context, setContext] = useState('');
  const [fileName, setFileName] = useState('');

  async function go() {
    setErr('');
    try {
      const r = await fetch(`${API}/route`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          prompt,
          quality_retention: retention,
          max_ttft_s: ttft ? Number(ttft) : undefined,
          context: context || undefined,
        }),
      });
      if (!r.ok) throw new Error(await r.text());
      setRes(await r.json());
    } catch (e) {
      setErr(String(e));
    }
  }

  const row = (label: string, f: Fp, bold = false) => (
    <tr style={bold ? { fontWeight: 700 } : undefined}>
      <td>{label}</td><td>{f.route_id}</td><td>{f.Host}</td><td>{f.quality.toFixed(2)}</td>
      <td>{f.energy_wh.toFixed(2)}</td><td>{f.carbon_g.toFixed(2)}</td><td>{f.water_ml.toFixed(1)}</td>
      <td>{f.ttft_s.toFixed(1)}</td>
    </tr>
  );

  return (
    <main style={{ maxWidth: 1180, margin: '0 auto', padding: 16, fontFamily: 'system-ui, sans-serif' }}>
      <h1>EcoHarness</h1>
      <p>Pre-route, sustainability-aware LLM router. No LLM call inside the router. <a href="/dashboard/">Org dashboard →</a> · <a href="/evaluation/">Offline evaluation →</a></p>
      <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={4} style={{ width: '100%' }} />
      <fieldset style={{ border: '1px solid #ddd', borderRadius: 6, margin: '8px 0' }}>
        <legend style={{ fontSize: 13 }}>Constraints</legend>
        <label style={{ marginRight: 16 }}>
          Quality floor (share of baseline):{' '}
          <select value={retention} onChange={(e) => setRetention(Number(e.target.value))}>
            <option value={0.8}>0.80</option>
            <option value={0.9}>0.90</option>
            <option value={0.95}>0.95</option>
          </select>
        </label>
        <label>
          Max TTFT:{' '}
          <select value={ttft} onChange={(e) => setTtft(e.target.value)}>
            <option value="">none</option>
            <option value="10">10 s</option>
            <option value="30">30 s</option>
          </select>
        </label>
      </fieldset>
      <p>
        Attach a text file (optional):{' '}
        <input type="file" accept=".txt,.md,.csv,.json" onChange={async (e) => {
          const f = e.target.files?.[0];
          setFileName(f?.name ?? '');
          setContext(f ? await f.text() : '');
        }} />
      </p>
      <button onClick={go}>Route</button>
      {err && <pre style={{ color: 'crimson', whiteSpace: 'pre-wrap' }}>{err}</pre>}
      {res && (
        <section>
          <p>
            Task: <b>{res.signals.task}</b> · predicted output: {res.signals.output.tokens} tokens
            ({res.signals.output.category}) · router decision took {res.router_latency_ms} ms
          </p>
          {res.context_gate && (
            <p>
              File {fileName}: <b>{res.context_gate.decision}</b> · kept {res.context_gate.chunks_kept}/
              {res.context_gate.chunks_total} chunks · {res.context_gate.input_tokens_saved} of{' '}
              {res.context_gate.input_tokens_before} input tokens not sent ({res.context_gate.saved_pct}%)
            </p>
          )}
          <table cellPadding={6} style={{ borderCollapse: 'collapse' }}>
            <thead><tr><th></th><th>Model</th><th>Host</th><th>Quality</th><th>Wh</th><th>gCO2e</th><th>mL water</th><th>TTFT s</th></tr></thead>
            <tbody>{row('Baseline', res.baseline)}{row('EcoHarness', res.route, true)}</tbody>
          </table>
          <Waterfall res={res} />
          <h3>Pareto-efficient candidates (quality vs footprint)</h3>
          <table cellPadding={6} style={{ borderCollapse: 'collapse', fontSize: 13 }}>
            <thead><tr><th>Model</th><th>Host</th><th>Effort</th><th>Quality</th><th>Wh</th><th>gCO2e</th><th>mL</th><th>TTFT s</th></tr></thead>
            <tbody>
              {res.pareto.map((p) => (
                <tr key={p.route_id} style={p.route_id === res.route.route_id ? { fontWeight: 700, background: '#e8f5e9' } : undefined}>
                  <td>{p.route_id}</td><td>{p.Host}</td><td>{p.reasoning_effort}</td><td>{p.quality.toFixed(2)}</td>
                  <td>{p.energy_wh.toFixed(2)}</td><td>{p.carbon_g.toFixed(2)}</td><td>{p.water_ml.toFixed(1)}</td><td>{p.ttft_s.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Decision graph</h3>
          <DecisionGraph task={res.signals.task} routeId={res.route.route_id} baselineId={res.baseline.route_id}
            host={res.route.Host} hardware={res.route.Hardware} />
        </section>
      )}
      {!res && (
        <section>
          <h3>Decision graph</h3>
          <DecisionGraph />
        </section>
      )}
    </main>
  );
}
