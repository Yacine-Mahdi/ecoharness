'use client';
// Offline evaluation (TASKS.md 14/15): baselines table + PGR curve vs the random weak/strong line.
// All numbers come from ml-service artifacts (computed from the dataset), never hardcoded here.
import { useEffect, useState } from 'react';
import { ApgrRow, BaselineRow, Evaluation, PgrPoint, fmt, getJson } from '../lib/api';
import ApiError from '../components/ApiError';
import FootprintEstimator from '../components/FootprintEstimator';


type Baseline = BaselineRow;
type Eval = Evaluation;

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
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: W }} role="img" aria-label="PGR curve">
      <line x1={L} y1={H - B} x2={W - 20} y2={H - B} stroke="#b9c4bb" />
      <line x1={L} y1={20} x2={L} y2={H - B} stroke="#b9c4bb" />
      {[0, 0.25, 0.5, 0.75, 1].map((v) => (
        <g key={v}>
          <text x={px(v)} y={H - B + 16} fontSize={11} textAnchor="middle" fill="#666">{v}</text>
          <text x={L - 8} y={py(v) + 4} fontSize={11} textAnchor="end" fill="#666">{v}</text>
        </g>
      ))}
      <text x={(L + W) / 2} y={H - 6} fontSize={12} textAnchor="middle" fill="#333">energy share of baseline</text>
      <text x={14} y={H / 2} fontSize={12} fill="#333" transform={`rotate(-90 14 ${H / 2})`} textAnchor="middle">PGR</text>
      <line x1={px(xw)} y1={py(0)} x2={px(1)} y2={py(1)} stroke="#999" strokeDasharray="5 4" />
      <polyline points={pts.map((p) => `${px(p.x)},${py(p.y)}`).join(' ')} fill="none" stroke="#008a17" strokeWidth={2} />
      {pts.map((p) => <circle key={p.f} cx={px(p.x)} cy={py(p.y)} r={3} fill="#008a17" />)}
      <text x={px(0.55)} y={py(0.85)} fontSize={12} fill="#008a17">EcoHarness (APGR {Number(ecoApgr).toFixed(2)})</text>
      <text x={px(0.62)} y={py(0.42)} fontSize={12} fill="#777">random weak/strong mix (APGR 0.50)</text>
    </svg>
  );
}

export default function EvaluationPage() {
  const [d, setD] = useState<Eval | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { getJson<Eval>('/evaluation').then(setD).catch((e) => setErr(String(e))); }, []);
  return (
    <main className="container page">
      <h1 style={{ fontSize: '2rem' }}>Offline evaluation</h1>
      <p className="muted">Mean over 7 task types × 3 output lengths at a 90% quality floor, computed from the dataset.</p>
      {err && <ApiError error={err} />}
      {!d && !err && <p className="muted">Loading…</p>}
      {d && (
        <>
          <div className="card">
            <h3>EcoHarness versus baselines</h3>
            <div className="table-wrap">
              <table className="t">
                <thead>
                  <tr><th>Policy</th><th className="num">Wh</th><th className="num">gCO2e</th><th className="num">mL</th><th className="num">Energy saved</th><th className="num">Carbon saved</th><th className="num">Water saved</th><th className="num">Quality kept</th></tr>
                </thead>
                <tbody>
                  {d.baselines.map((b) => (
                    <tr key={b.policy} className={b.policy === 'ecoharness' ? 'hl' : ''}>
                      <td>{LABELS[b.policy] ?? b.policy}</td>
                      <td className="num">{fmt(b.energy_wh, 2)}</td><td className="num">{fmt(b.carbon_g, 2)}</td><td className="num">{fmt(b.water_ml, 1)}</td>
                      <td className="num">{fmt(b.energy_wh_reduction_pct)}%</td><td className="num">{fmt(b.carbon_g_reduction_pct)}%</td>
                      <td className="num">{fmt(b.water_ml_reduction_pct)}%</td><td className="num">{fmt(Number(b.quality_retention) * 100)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="tiny" style={{ marginTop: 12, marginBottom: 0 }}>
              Oracle footprint knows the mean exactly (no uncertainty penalty): the upper bound of the decision step.
              On this data a carbon-only router (GAR) picks the same routes, because the three impacts move together.
            </p>
          </div>
          <div className="card">
            <h3>Quality gap recovered versus energy share</h3>
            <p className="tiny">PGR/APGR adapted from RouteLLM, integrated over energy share of the baseline (not call share).</p>
            <PgrPlot curve={d.pgr_curve} apgr={d.apgr} />
          </div>
        </>
      )}
      <FootprintEstimator />
    </main>
  );
}
