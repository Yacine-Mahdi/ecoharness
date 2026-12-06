import { RouteRes, fmt } from '../lib/api';
import Term, { UnitsKey } from './Term';

const METRICS = [
  ['energy_wh', 'Electricity', 'Wh', 2],
  ['carbon_g', 'Carbon', 'gCO2e', 2],
  ['water_ml', 'Water', 'mL', 1],
] as const;

// Baseline bar, then routed bar + measured router overhead. The tiny overhead
// gets a minimum visible width; the legend states both that and its real value.
export default function Waterfall({ res }: { res: RouteRes }) {
  const net = res.net_savings ?? res.gross_savings;
  const ov = res.overhead;
  const dflt = res.default_baseline;
  const netD = res.net_savings_vs_default ?? res.gross_savings_vs_default;
  return (
    <div className="card">
      <h3>What this request saves compared with GPT-5 (high)</h3>
      <UnitsKey />
      {METRICS.map(([k, label, unit, d]) => {
        const b = res.baseline[k], r = res.route[k], o = ov ? ov[k] : 0;
        const w = (v: number) => `${Math.max(0, Math.min(100, (v / b) * 100))}%`;
        return (
          <div key={k} style={{ margin: '14px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6, gap: 8 }}>
              <span><b>{label}</b> <span className="muted">{fmt(b, d)} → {fmt(r, d)} {unit}</span></span>
              <span><b>−{fmt(net[k], d)} {unit}</b> <span className="muted">({b > 0 ? fmt((net[k] / b) * 100) : '0'}% less)</span></span>
            </div>
            <div className="bar-track" title={`baseline ${b} ${unit}`}><div className="bar" style={{ width: '100%', background: 'var(--baseline)' }} /></div>
            <div className="bar-track" style={{ marginTop: 3, background: 'transparent' }}>
              <div className="bar" style={{ width: w(r), background: 'var(--routed)' }} title={`routed ${r} ${unit}`} />
              {ov && o > 0 && <div className="bar" style={{ width: w(o), minWidth: 3, background: 'var(--overhead)' }} title={`router overhead ${o} ${unit}`} />}
            </div>
            {dflt && netD && (
              <div className="tiny" style={{ marginTop: 4 }}>
                vs <Term k="popularDefault">popular default, {dflt.route_id}</Term>: {fmt(dflt[k], d)} {unit},{' '}
                {netD[k] >= 0
                  ? <b>−{fmt(netD[k], d)} {unit} ({dflt[k] > 0 ? fmt((netD[k] / dflt[k]) * 100) : '0'}% less)</b>
                  : <b>+{fmt(-netD[k], d)} {unit} more (the quality floor needs a stronger model)</b>}
              </div>
            )}
          </div>
        );
      })}
      <div className="legend">
        <span><i style={{ background: 'var(--baseline)' }} /><Term k="baseline">Baseline: GPT-5 (high)</Term></span>
        <span><i style={{ background: 'var(--routed)' }} />Model EcoHarness picked</span>
        <span><i style={{ background: 'var(--overhead)' }} /><Term k="overhead">EcoHarness&apos;s own footprint</Term> (CodeCarbon CPU estimate{ov && ov.energy_wh > 0 ? `; enlarged to be visible; ${fmt(ov.energy_wh, 7)} Wh` : ''})</span>
      </div>
      {!ov && <p className="tiny" style={{ marginTop: 8 }}>EcoHarness's own footprint is not measured yet: savings shown do not subtract it.</p>}
      {ov && <p className="tiny" style={{ marginTop: 8 }}>Savings subtract EcoHarness's own electricity and carbon. Its water use is not measured (CodeCarbon has no water figure).</p>}
    </div>
  );
}
