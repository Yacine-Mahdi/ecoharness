'use client';
// Offline evaluation (TASKS.md 14/15): baselines table + PGR curve vs the random weak/strong line.
// All numbers come from ml-service artifacts (computed from the dataset), never hardcoded here.
import { useEffect, useState } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

type Baseline = {
  policy: string; energy_wh: string; carbon_g: string; water_ml: string; quality_retention: string;
  energy_wh_reduction_pct: string; carbon_g_reduction_pct: string; water_ml_reduction_pct: string;
};
type PgrPoint = { floor: string; x_energy_share: string; pgr: string };
type ApgrRow = { policy: string; apgr: string };
type Eval = { baselines: Baseline[]; pgr_curve: PgrPoint[]; apgr: ApgrRow[] };

const LABELS: Record<string, string> = {
  baseline: 'Baseline: GPT-5 (high)',
  random_feasible: 'Random feasible route',
  gar_carbon_only: 'GAR (carbon-only)',
  smallest_model: 'GAR-style: smallest model',
  accuracy_max: 'GAR-style: accuracy-max',
  ecoharness: 'EcoHarness',
  oracle_footprint: 'Oracle footprint (k_std=0)',
};

// PGR plot: x = energy share of baseline, y = quality gap recovered. Random router = straight
// line from (x_weak, 0) to (1, 1); EcoHarness curve should sit above it (APGR 0.94 vs 0.50).
function PgrPlot({ curve, apgr }: { curve: PgrPoint[]; apgr: ApgrRow[] }) {
  const W = 640, H = 360, L = 50, B = 40;
  const xw = Number(apgr.find((a) => a.policy === 'x_weak_mean_energy_share')?.apgr ?? 0);
  const px = (x: number) => L + x * (W - L - 20);
  const py = (y: number) => H - B - y * (H - B - 20);
  const pts = curve.map((p) => ({ x: Number(p.x_energy_share), y: Math.min(1, Number(p.pgr)), f: p.floor }))
    .sort((a, b) => a.x - b.x);
  const ecoApgr = apgr.find((a) => a.policy === 'ecoharness')?.apgr;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="PGR curve">
      <line x1={L} y1={H - B} x2={W - 20} y2={H - B} stroke="#666" />
      <line x1={L} y1={20} x2={L} y2={H - B} stroke="#666" />
      {[0, 0.25, 0.5, 0.75, 1].map((v) => (
        <g key={v}>
          <text x={px(v)} y={H - B + 16} fontSize={11} textAnchor="middle" fill="#666">{v}</text>
          <text x={L - 8} y={py(v) + 4} fontSize={11} textAnchor="end" fill="#666">{v}</text>
        </g>
      ))}
      <text x={(L + W) / 2} y={H - 6} fontSize={12} textAnchor="middle" fill="#333">energy share of baseline</text>
      <text x={14} y={H / 2} fontSize={12} fill="#333" transform={`rotate(-90 14 ${H / 2})`} textAnchor="middle">PGR</text>
      <line x1={px(xw)} y1={py(0)} x2={px(1)} y2={py(1)} stroke="#999" strokeDasharray="5 4" />
      <polyline points={pts.map((p) => `${px(p.x)},${py(p.y)}`).join(' ')} fill="none" stroke="#2e7d32" strokeWidth={2} />
      {pts.map((p) => <circle key={p.f} cx={px(p.x)} cy={py(p.y)} r={3} fill="#2e7d32" />)}
      <text x={px(0.55)} y={py(0.85)} fontSize={12} fill="#2e7d32">EcoHarness (APGR {Number(ecoApgr).toFixed(2)})</text>
      <text x={px(0.62)} y={py(0.42)} fontSize={12} fill="#777">random weak/strong mix (APGR 0.50)</text>
    </svg>
  );
}

export default function Evaluation() {
  const [d, setD] = useState<Eval | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    fetch(`${API}/evaluation`).then((r) => r.json()).then(setD).catch((e) => setErr(String(e)));
  }, []);
  return (
    <main style={{ maxWidth: 900, margin: '0 auto', padding: 16, fontFamily: 'system-ui, sans-serif' }}>
      <h1>Offline evaluation</h1>
      <p><a href="/">← Playground</a> · mean over 7 tasks × 3 lengths at a 90% quality floor, from the dataset.</p>
      {err && <pre style={{ color: 'crimson' }}>{err}</pre>}
      {!d && !err && <p>Loading…</p>}
      {d && (
        <>
          <table cellPadding={8} style={{ borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr><th>Policy</th><th>Wh</th><th>gCO2e</th><th>mL</th><th>Wh saved %</th><th>gCO2e saved %</th><th>mL saved %</th><th>Quality kept %</th></tr>
            </thead>
            <tbody>
              {d.baselines.map((b) => (
                <tr key={b.policy} style={b.policy === 'ecoharness' ? { fontWeight: 700, background: '#e8f5e9' } : undefined}>
                  <td>{LABELS[b.policy] ?? b.policy}</td>
                  <td>{Number(b.energy_wh).toFixed(2)}</td><td>{Number(b.carbon_g).toFixed(2)}</td><td>{Number(b.water_ml).toFixed(1)}</td>
                  <td>{Number(b.energy_wh_reduction_pct).toFixed(1)}</td><td>{Number(b.carbon_g_reduction_pct).toFixed(1)}</td>
                  <td>{Number(b.water_ml_reduction_pct).toFixed(1)}</td><td>{(Number(b.quality_retention) * 100).toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ fontSize: 12, color: '#666' }}>
            Oracle footprint knows the mean exactly (no uncertainty penalty): upper bound of the decision step.
            PGR/APGR adapted from RouteLLM, integrated over energy share of the baseline (not call share).
          </p>
          <h3>Quality gap recovered vs energy share</h3>
          <PgrPlot curve={d.pgr_curve} apgr={d.apgr} />
        </>
      )}
    </main>
  );
}
