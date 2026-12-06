'use client';
// Perspective (planned extension): renewable-aware routing on SIMULATED hourly grid profiles.
// The dataset has one carbon factor per host. ml-service invents only the 24 h shape of each host's grid
// and anchors its daily mean to the real dataset value; energy per request stays the dataset's.
// Read-only: nothing here changes routing, savings, the ledger or any reported figure. This page only renders.
import { useState } from 'react';
import { fmt, getJson } from '../lib/api';
import ApiError from '../components/ApiError';

type Pick = {
  route_id: string; Host: string; hour: number; delay_h: number; energy_wh: number; carbon_g: number;
  quality: number; extra_saving_pct_vs_constant: number; saving_pct_vs_run_now: number;
};
type Res = {
  task: string; disclaimer: string; start_hour: number; max_delay_h: number; candidates: number;
  constant_cif_route: { route_id: string; Host: string; energy_wh: number; carbon_g: number };
  run_now: Pick; best_hour_same_route: Pick; cleanest_host_now: Pick; best_route_and_hour: Pick;
  profiles: Record<string, { cif_mean: number; archetype: string; hourly: number[] }>;
};

const HOST_COLOR: Record<string, string> = {
  Google: '#0a7d2c', AWS: '#1f6fb2', Anthropic: '#7a4fd0', Azure: '#13867f', xAI: '#9aa39c', DeepSeek: '#8a5a2b',
};
const ARCH: Record<string, string> = {
  solar: 'solar-heavy (clean at midday)', wind: 'wind-heavy (clean at night)', mixed: 'solar + wind mix',
  gas: 'gas-heavy (evening peak)', coal: 'coal-heavy (nearly flat)', flat: 'flat',
};
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

function Chart({ res }: { res: Res }) {
  const W = 760, H = 260, L = 44, R = 24, T = 10, B = 28;
  const hosts = Object.keys(res.profiles);
  const all = hosts.flatMap((h) => res.profiles[h].hourly);
  const max = Math.max(...all) * 1.08;
  const x = (h: number) => L + (h / 23) * (W - L - R);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const win = Array.from({ length: res.max_delay_h + 1 }, (_, d) => (res.start_hour + d) % 24);
  const now = res.run_now, best = res.best_route_and_hour;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Simulated grid carbon intensity over 24 hours per host">
      {win.map((h) => (
        <rect key={h} x={x(h) - (W - L - R) / 46} width={(W - L - R) / 23} y={T} height={H - T - B} fill="var(--brand-soft)" opacity={0.6} />
      ))}
      {[0, 6, 12, 18, 23].map((h) => (
        <text key={h} x={x(h)} y={H - 8} fontSize={11} textAnchor="middle" fill="var(--text-3)">{hh(h)}</text>
      ))}
      {[0, max / 2, max].map((v, i) => (
        <g key={i}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--border)" />
          <text x={L - 6} y={y(v) + 4} fontSize={11} textAnchor="end" fill="var(--text-3)">{fmt(v * 1000, 0)}</text>
        </g>
      ))}
      {hosts.map((h) => {
        const p = res.profiles[h], c = HOST_COLOR[h] ?? 'var(--text-2)';
        return (
          <g key={h}>
            <line x1={L} x2={W - R} y1={y(p.cif_mean)} y2={y(p.cif_mean)} stroke={c} strokeDasharray="4 4" opacity={0.6} />
            <polyline fill="none" stroke={c} strokeWidth={2.5} points={p.hourly.map((v, k) => `${x(k)},${y(v)}`).join(' ')} />
          </g>
        );
      })}
      <circle cx={x(now.hour)} cy={y(res.profiles[now.Host].hourly[now.hour])} r={6} fill="var(--overhead)" stroke="#fff" strokeWidth={2}>
        <title>{`Run now: ${now.route_id} on ${now.Host} at ${hh(now.hour)}`}</title>
      </circle>
      <circle cx={x(best.hour)} cy={y(res.profiles[best.Host].hourly[best.hour])} r={7} fill="var(--brand)" stroke="#fff" strokeWidth={2}>
        <title>{`Best: ${best.route_id} on ${best.Host} at ${hh(best.hour)}`}</title>
      </circle>
    </svg>
  );
}

function Card({ title, p, note, reference }: { title: string; p: Pick; note: string; reference?: boolean }) {
  const s = p.saving_pct_vs_run_now, a = p.extra_saving_pct_vs_constant;
  return (
    <div className="stat">
      <div className="stat-label">{title}</div>
      <div className="stat-value" style={{ color: reference ? 'var(--text-2)' : s > 0.05 ? 'var(--brand)' : undefined }}>
        {reference ? `${fmt(p.carbon_g, 3)} g` : s < 0.5 ? 'same' : `−${fmt(s, 0)}%`}
      </div>
      <div className="stat-sub">{reference ? 'gCO2e if it runs right away' : 'carbon vs running now'}</div>
      <div className="small" style={{ marginTop: 8 }}><b>{p.route_id}</b> on {p.Host}, {hh(p.hour)}{p.delay_h ? ` (waits ${p.delay_h} h)` : ''}</div>
      <div className="tiny">{fmt(p.carbon_g, 3)} gCO2e · {a >= 0 ? `${fmt(a, 0)}% below` : `${fmt(-a, 0)}% above`} the average-grid figure · {note}</div>
    </div>
  );
}

export default function Perspective() {
  const [prompt, setPrompt] = useState('Write a Python function that reverses a linked list');
  const [start, setStart] = useState(() => new Date().getHours());
  const [delay, setDelay] = useState(6);
  const [res, setRes] = useState<Res | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true); setErr('');
    try {
      setRes(await getJson<Res>('/perspective', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt, start_hour: start, max_delay_h: delay }),
      }));
    } catch (e) { setErr(String(e)); } finally { setBusy(false); }
  }

  return (
    <main className="container page">
      <span className="badge warn">Perspective · planned extension</span>
      <h1 style={{ fontSize: '2rem', marginTop: 10 }}>Route to cleaner power, hour by hour</h1>
      <div role="note" style={{ border: '2px solid var(--overhead)', background: '#fff1e6', color: '#7a3409', borderRadius: 'var(--radius)', padding: '14px 18px', margin: '8px 0 20px', fontWeight: 600 }}>
        ⚠ Simulated grid profiles, not measured data; shows the planned extension.
        <div style={{ fontWeight: 400, marginTop: 4 }}>
          The dataset gives one average carbon factor per cloud. Here, each cloud&apos;s daily average is that real value; only the
          shape over the day (sun at noon, wind at night) is made up. Energy per request is the dataset&apos;s. Nothing on this page
          changes the router, the savings or the dashboard.
        </div>
      </div>

      <div className="card">
        <label className="field"><span>Your request</span>
          <textarea rows={2} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        </label>
        <div className="grid grid-2">
          <label className="field"><span>Arrives at {hh(start)}</span>
            <input type="range" min={0} max={23} value={start} onChange={(e) => setStart(+e.target.value)} style={{ width: '100%', accentColor: 'var(--brand)' }} />
          </label>
          <label className="field"><span>Can wait up to {delay} h</span>
            <input type="range" min={0} max={12} value={delay} onChange={(e) => setDelay(+e.target.value)} style={{ width: '100%', accentColor: 'var(--brand)' }} />
          </label>
        </div>
        <button className="btn btn-primary" onClick={run} disabled={busy || !prompt.trim()}>{busy ? 'Planning…' : 'Find the cleanest time and cloud'}</button>
      </div>

      {err && <div style={{ marginTop: 16 }}><ApiError error={err} /></div>}

      {res && (
        <>
          <p className="muted" style={{ marginTop: 20 }}>
            EcoHarness picked <b>{res.constant_cif_route.route_id}</b> on {res.constant_cif_route.Host} for this {res.task} request:
            {' '}{fmt(res.constant_cif_route.energy_wh, 2)} Wh and {fmt(res.constant_cif_route.carbon_g, 3)} gCO2e on the dataset&apos;s average grid.
            Below, the same choice timed to the grid. Other options are the {res.candidates - 1} routes that also meet your quality and speed limits.
          </p>
          <div className="grid grid-4">
            <Card title="Run now, same route" p={res.run_now} note="reference" reference />
            <Card title="Wait for a cleaner hour" p={res.best_hour_same_route} note="same model and cloud" />
            <Card title="Cleanest cloud right now" p={res.cleanest_host_now} note="no waiting" />
            <Card title="Best cloud and hour" p={res.best_route_and_hour} note="time and cloud together" />
          </div>
          <div className="card" style={{ marginTop: 16 }}>
            <div className="row-between">
              <h3 style={{ margin: 0 }}>Simulated grid carbon over the day (gCO2e per kWh)</h3>
              <span className="badge warn">simulated shape</span>
            </div>
            <Chart res={res} />
            <div className="legend">
              {Object.entries(res.profiles).map(([h, p]) => (
                <span key={h}><i style={{ background: HOST_COLOR[h] ?? 'var(--text-2)' }} />{h}: {ARCH[p.archetype]}, dataset average {fmt(p.cif_mean * 1000, 0)} (dashed)</span>
              ))}
              <span><i style={{ background: 'var(--overhead)', borderRadius: 99 }} />run now</span>
              <span><i style={{ background: 'var(--brand)', borderRadius: 99 }} />best pick</span>
              <span><i style={{ background: 'var(--brand-soft)' }} />allowed waiting window</span>
            </div>
          </div>
          <p className="tiny" style={{ marginTop: 12 }}>{res.disclaimer} To make this real: replace the made-up shapes with hourly grid data per data-centre region (for example a grid-intensity API, added to DATA_SOURCES.md with its licence).</p>
        </>
      )}
    </main>
  );
}
