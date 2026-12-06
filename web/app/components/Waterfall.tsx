'use client';
import { useState } from 'react';
import { Fp, RouteRes, Savings, fmt } from '../lib/api';
import Term, { UnitsKey } from './Term';

const METRICS = [
  ['energy_wh', 'Electricity', 'Wh', 2],
  ['carbon_g', 'Carbon', 'gCO2e', 2],
  ['water_ml', 'Water', 'mL', 1],
] as const;

// "After cache" step: on a hit no model runs, so the routed footprint is saved too (minus the cache's own use).
// One line by default; the numbers sit behind "Show cache details".
function CacheStep({ res }: { res: RouteRes }) {
  const c = res.cache!;
  if (!c.enabled) {
    return <p className="tiny" style={{ marginTop: 12 }}><Term k="cache">Semantic cache</Term> is off ({c.reason ?? 'not reachable'}): routed without it, nothing else changes.</p>;
  }
  const after = c.net_savings_after_cache;
  return (
    <div className="cache-step">
      <p className="small" style={{ margin: 0 }}>
        {c.hit
          ? <><span className="badge green">Cache hit</span> An earlier answer to the same request was reused, so <b>no model runs</b>: the whole footprint is saved.</>
          : <><span className="badge">No cache hit</span> No earlier request was close enough. This one is stored, so a repeat can reuse its answer.</>}
      </p>
      <details className="disclosure-inline">
        <summary>Show <Term k="cache">semantic cache</Term> details</summary>
        {c.hit ? (
          <p className="small" style={{ margin: '6px 0 0' }}>
            Matched “{c.matched_prompt}” (similarity {fmt(c.similarity, 2)}, needs {fmt(c.threshold, 2)}).
            Saved on top of routing: <b>{fmt(c.saved.energy_wh, 2)} Wh, {fmt(c.saved.carbon_g, 2)} gCO2e, {fmt(c.saved.water_ml, 1)} mL</b>.
            Total saved vs GPT-5 (high): <b>{fmt(after.energy_wh, 2)} Wh, {fmt(after.carbon_g, 2)} gCO2e, {fmt(after.water_ml, 1)} mL</b>.
          </p>
        ) : (
          <p className="small" style={{ margin: '6px 0 0' }}>
            Best similarity {fmt(c.similarity, 2)}, needs {fmt(c.threshold, 2)}; {c.entries ?? 0} requests stored.
          </p>
        )}
        <p className="tiny" style={{ margin: '6px 0 0' }}>
          Cache&apos;s own use per request: {c.overhead ? `${fmt(c.overhead.energy_wh, 6)} Wh, ${fmt(c.overhead.carbon_g, 6)} gCO2e` : 'not measured'} (CodeCarbon CPU estimate, subtracted; no water figure).
        </p>
      </details>
    </div>
  );
}

// Bars for one comparison: the chosen baseline, then the routed model + measured router overhead.
// The tiny overhead gets a minimum visible width; the legend states both that and its real value.
export default function Waterfall({ res }: { res: RouteRes }) {
  const dflt = res.default_baseline;
  const netD = res.net_savings_vs_default ?? res.gross_savings_vs_default;
  const [vs, setVs] = useState<'high' | 'default'>('high');
  const useDefault = vs === 'default' && dflt && netD;
  const base: Fp = useDefault ? dflt! : res.baseline;
  const net: Savings = useDefault ? netD! : (res.net_savings ?? res.gross_savings);
  const ov = res.overhead;
  return (
    <div className="card">
      <div className="row-between">
        <h3 style={{ margin: 0 }}>What this request saves</h3>
        {dflt && netD && (
          <div className="seg seg-sm" role="group" aria-label="Compare with">
            <button aria-pressed={vs === 'high'} className={vs === 'high' ? 'on' : ''} onClick={() => setVs('high')}>vs GPT-5 (high)</button>
            <button aria-pressed={vs === 'default'} className={vs === 'default' ? 'on' : ''} onClick={() => setVs('default')}>vs {dflt.route_id}</button>
          </div>
        )}
      </div>
      <p className="tiny" style={{ margin: '6px 0 0' }}>
        {useDefault
          ? <>Compared with the <Term k="popularDefault">popular default</Term>, {dflt!.route_id}.</>
          : <>Compared with the <Term k="baseline">baseline</Term>, GPT-5 (high).</>}
      </p>
      {METRICS.map(([k, label, unit, d]) => {
        const b = base[k], r = res.route[k], o = ov ? ov[k] : 0;
        const w = (v: number) => `${Math.max(0, Math.min(100, (v / b) * 100))}%`;
        return (
          <div key={k} style={{ margin: '14px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6, gap: 8 }}>
              <span><b>{label}</b> <span className="muted">{fmt(b, d)} → {fmt(r, d)} {unit}</span></span>
              {net[k] >= 0
                ? <span><b>−{fmt(net[k], d)} {unit}</b> <span className="muted">({b > 0 ? fmt((net[k] / b) * 100) : '0'}% less)</span></span>
                : <span><b>+{fmt(-net[k], d)} {unit} more</b> <span className="muted">(your quality minimum needs a stronger model)</span></span>}
            </div>
            <div className="bar-track" title={`comparison ${b} ${unit}`}><div className="bar" style={{ width: '100%', background: 'var(--baseline)' }} /></div>
            <div className="bar-track" style={{ marginTop: 3, background: 'transparent' }}>
              <div className="bar" style={{ width: w(r), background: 'var(--routed)' }} title={`routed ${r} ${unit}`} />
              {ov && o > 0 && <div className="bar" style={{ width: w(o), minWidth: 3, background: 'var(--overhead)' }} title={`router overhead ${o} ${unit}`} />}
            </div>
          </div>
        );
      })}
      <div className="legend">
        <span><i style={{ background: 'var(--baseline)' }} />{useDefault ? dflt!.route_id : 'GPT-5 (high)'}</span>
        <span><i style={{ background: 'var(--routed)' }} />Model EcoHarness picked</span>
        <span><i style={{ background: 'var(--overhead)' }} /><Term k="overhead">EcoHarness&apos;s own footprint</Term> (enlarged to be visible{ov && ov.energy_wh > 0 ? `; ${fmt(ov.energy_wh, 7)} Wh` : ''})</span>
      </div>
      <details className="disclosure-inline">
        <summary>How to read this</summary>
        <UnitsKey />
        {!ov && <p className="tiny" style={{ margin: '6px 0 0' }}>EcoHarness's own footprint is not measured yet: savings shown do not subtract it.</p>}
        {ov && <p className="tiny" style={{ margin: '6px 0 0' }}>Savings subtract EcoHarness's own electricity and carbon (CodeCarbon CPU estimate). Its water use is not measured (CodeCarbon has no water figure).</p>}
      </details>
      {res.cache && <CacheStep res={res} />}
    </div>
  );
}
