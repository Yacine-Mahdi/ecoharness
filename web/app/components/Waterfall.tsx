import { RouteRes, fmt } from '../lib/api';
import Term, { UnitsKey } from './Term';

const METRICS = [
  ['energy_wh', 'Electricity', 'Wh', 2],
  ['carbon_g', 'Carbon', 'gCO2e', 2],
  ['water_ml', 'Water', 'mL', 1],
] as const;

// "After cache" step: on a hit no model runs, so the routed footprint is saved too (minus the cache's own use).
function CacheStep({ res }: { res: RouteRes }) {
  const c = res.cache!;
  if (!c.enabled) {
    return <p className="tiny" style={{ marginTop: 12 }}><Term k="cache">Semantic cache</Term> is off ({c.reason ?? 'not reachable'}): routed without it, nothing else changes.</p>;
  }
  const after = c.net_savings_after_cache;
  return (
    <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border, #e3e8e4)' }}>
      <h4 style={{ margin: '0 0 6px' }}>After the <Term k="cache">semantic cache</Term></h4>
      {c.hit ? (
        <>
          <p className="small" style={{ margin: '0 0 6px' }}>
            <span className="badge green">Cache hit</span> Same request as “{c.matched_prompt}” (similarity {fmt(c.similarity, 2)}, needs {fmt(c.threshold, 2)}).
            The earlier answer is reused, so no model runs.
          </p>
          <p className="small" style={{ margin: 0 }}>
            Saved on top of routing: <b>{fmt(c.saved.energy_wh, 2)} Wh, {fmt(c.saved.carbon_g, 2)} gCO2e, {fmt(c.saved.water_ml, 1)} mL</b>.
            Total saved vs GPT-5 (high): <b>{fmt(after.energy_wh, 2)} Wh, {fmt(after.carbon_g, 2)} gCO2e, {fmt(after.water_ml, 1)} mL</b>.
          </p>
        </>
      ) : (
        <p className="small" style={{ margin: 0 }}>
          No earlier request close enough (best similarity {fmt(c.similarity, 2)}, needs {fmt(c.threshold, 2)}, {c.entries ?? 0} stored).
          This request is stored so a repeat can reuse its answer.
        </p>
      )}
      <p className="tiny" style={{ margin: '6px 0 0' }}>
        Cache&apos;s own use per request: {c.overhead ? `${fmt(c.overhead.energy_wh, 6)} Wh, ${fmt(c.overhead.carbon_g, 6)} gCO2e` : 'not measured'} (CodeCarbon CPU estimate, subtracted above; no water figure).
      </p>
    </div>
  );
}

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
      {res.cache && <CacheStep res={res} />}
      {!ov && <p className="tiny" style={{ marginTop: 8 }}>EcoHarness's own footprint is not measured yet: savings shown do not subtract it.</p>}
      {ov && <p className="tiny" style={{ marginTop: 8 }}>Savings subtract EcoHarness's own electricity and carbon. Its water use is not measured (CodeCarbon has no water figure).</p>}
    </div>
  );
}
