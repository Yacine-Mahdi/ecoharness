'use client';
// Offline evaluation (TASKS.md 14/15): baselines table + PGR curve vs the random weak/strong line.
// All numbers come from ml-service artifacts (computed from the dataset), never hardcoded here.
import { useEffect, useState } from 'react';
import { ApgrRow, BaselineRow, Evaluation, PgrPoint, fmt, getJson } from '../lib/api';
import ApiError from '../components/ApiError';
import FootprintEstimator from '../components/FootprintEstimator';
import Term, { UnitsKey } from '../components/Term';


type Baseline = BaselineRow;
type Eval = Evaluation;

const LABELS: Record<string, string> = {
  baseline: 'Baseline: GPT-5 (high)',
  popular_default: 'Popular default: GPT-5 (medium)',
  random_feasible: 'Random pick among good-enough options',
  gar_carbon_only: 'GAR (minimises carbon only)',
  smallest_model: 'Always the smallest model',
  accuracy_max: 'Always the most accurate option',
  ecoharness: 'EcoHarness',
  oracle_footprint: 'Oracle: knows exact averages',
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
      <text x={(L + W) / 2} y={H - 6} fontSize={12} textAnchor="middle" fill="#333">share of GPT-5 (high) electricity used</text>
      <text x={14} y={H / 2} fontSize={12} fill="#333" transform={`rotate(-90 14 ${H / 2})`} textAnchor="middle">quality gap recovered</text>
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
      <h1 style={{ fontSize: '2rem' }}>How well does it work?</h1>
      <p className="muted intro">We replayed every combination of 7 kinds of request × 3 answer lengths through EcoHarness and through other ways
        of choosing a model, with answers required to be at least 90% as good as GPT-5 (high). Every figure is computed from the dataset.</p>
      <p className="small jump">Jump to: <a href="#results">Results</a> · <a href="#vs-models">Versus popular models</a> · <a href="#quality-energy">Quality for the energy spent</a> · <a href="#estimate">Estimate a model not in the dataset</a></p>
      {err && <ApiError error={err} />}
      {!d && !err && <p className="muted">Loading…</p>}
      {d && (
        <>
          <div className="card" id="results">
            <h3>EcoHarness versus other ways of choosing a model</h3>
            <UnitsKey extra={<> · Quality kept = benchmark score as a share of GPT-5 (high)</>} />
            <div className="table-wrap">
              <table className="t">
                <thead>
                  <tr><th>Way of choosing</th><th className="num">Wh</th><th className="num">gCO2e</th><th className="num">mL</th><th className="num">Energy saved</th><th className="num">Carbon saved</th><th className="num">Water saved</th><th className="num">Quality kept</th><th className="num">Energy saved vs default</th></tr>
                </thead>
                <tbody>
                  {d.baselines.map((b) => (
                    <tr key={b.policy} className={b.policy === 'ecoharness' ? 'hl' : ''}>
                      <td>{LABELS[b.policy] ?? b.policy}</td>
                      <td className="num">{fmt(b.energy_wh, 2)}</td><td className="num">{fmt(b.carbon_g, 2)}</td><td className="num">{fmt(b.water_ml, 1)}</td>
                      <td className="num">{fmt(b.energy_wh_reduction_pct)}%</td><td className="num">{fmt(b.carbon_g_reduction_pct)}%</td>
                      <td className="num">{fmt(b.water_ml_reduction_pct)}%</td><td className="num">{fmt(Number(b.quality_retention) * 100)}%</td>
                      <td className="num">{fmt(b.energy_wh_reduction_vs_default_pct)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="tiny" style={{ marginTop: 12, marginBottom: 0 }}>
              Savings % are against GPT-5 (high); the last column is against the <Term k="popularDefault">popular default</Term>, GPT-5 (medium)
              (negative = uses more). Carbon and water follow the same pattern (see <code>baselines.csv</code>).{' '}
              <Term k="oracle">Oracle</Term>: the best possible result, for comparison. <Term k="gar">GAR</Term> picks the same routes as
              EcoHarness on this data, because electricity, carbon and water move together; EcoHarness adds water, thinking effort, cloud choice and uncertainty.
            </p>
          </div>
          {d.model_baselines && d.model_baselines.length > 0 && (
            <div className="card" id="vs-models">
              <h3>EcoHarness versus always using one popular model</h3>
              <p className="tiny">Same 21 cells. EcoHarness keeps its 90% floor of GPT-5 (high); the fixed model does not have to.
                Negative = EcoHarness uses more, usually because that model is lighter but misses the quality floor.</p>
              <div className="table-wrap">
                <table className="t">
                  <thead>
                    <tr><th>Always use</th><th>Cloud</th><th className="num">Wh</th><th className="num">Its quality</th><th className="num">Meets floor</th>
                      <th className="num">Energy saved</th><th className="num">Carbon saved</th><th className="num">Water saved</th><th className="num">EcoHarness quality</th></tr>
                  </thead>
                  <tbody>
                    {d.model_baselines.map((m) => (
                      <tr key={m.model}>
                        <td>{m.model}</td><td>{m.host}</td><td className="num">{fmt(m.energy_wh, 2)}</td>
                        <td className="num">{fmt(Number(m.quality_retention) * 100)}%</td>
                        <td className="num">{fmt(Number(m.meets_floor_share) * 100)}% of cells</td>
                        <td className="num">{fmt(m.eco_energy_wh_reduction_pct)}%</td><td className="num">{fmt(m.eco_carbon_g_reduction_pct)}%</td>
                        <td className="num">{fmt(m.eco_water_ml_reduction_pct)}%</td>
                        <td className="num">{fmt(Number(m.eco_quality_retention) * 100)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="tiny" style={{ marginTop: 12, marginBottom: 0 }}>Quality = task benchmark score as a share of GPT-5 (high), mean over cells where the model has a score.
                Saved = 1 − EcoHarness mean / model mean. Source: <code>model_baselines.csv</code>.</p>
            </div>
          )}
          <div className="card" id="quality-energy">
            <h3><Term k="pgr">How much quality you keep for the energy you spend</Term></h3>
            <p className="tiny">Left to right: share of GPT-5 (high)&apos;s electricity used. Bottom to top: share of the quality gap between the cheapest model and GPT-5 (high) recovered.
              Higher and further left is better. The dashed line is a random mix of a cheap and a strong model. Metric (PGR/APGR) adapted from RouteLLM.</p>
            <PgrPlot curve={d.pgr_curve} apgr={d.apgr} />
          </div>
        </>
      )}
      <div id="estimate"><FootprintEstimator /></div>
    </main>
  );
}
