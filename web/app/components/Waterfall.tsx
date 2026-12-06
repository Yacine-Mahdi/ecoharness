import { RouteRes, fmt } from '../lib/api';

const METRICS = [
  ['energy_wh', 'Energy', 'Wh', 2],
  ['carbon_g', 'Carbon', 'gCO2e', 2],
  ['water_ml', 'Water', 'mL', 1],
] as const;

// Baseline bar, then routed bar + measured router overhead. The tiny overhead
// gets a minimum visible width; the legend states both that and its real value.
export default function Waterfall({ res }: { res: RouteRes }) {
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
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6, gap: 8 }}>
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
        <span><i style={{ background: 'var(--overhead)' }} />Router overhead (CodeCarbon CPU estimate{ov && ov.energy_wh > 0 ? `; enlarged to be visible; ${fmt(ov.energy_wh, 7)} Wh` : ''})</span>
      </div>
      {!ov && <p className="tiny" style={{ marginTop: 8 }}>Router overhead not measured yet: savings shown are gross.</p>}
      {ov && <p className="tiny" style={{ marginTop: 8 }}>Water overhead is not measured (CodeCarbon has no water figure).</p>}
    </div>
  );
}
