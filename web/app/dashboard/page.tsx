'use client';
// Org dashboard: cumulative footprint from the API ledger (GET /usage/totals).
// Net savings subtract the measured router overhead (energy/carbon only; CodeCarbon
// does not measure water, so water savings are gross).
import { useEffect, useState } from 'react';
import { fmt, getJson } from '../lib/api';
import Term, { UnitsKey } from '../components/Term';
import ApiError from '../components/ApiError';

type Totals = {
  requests: number;
  energyWh: number | null; carbonG: number | null; waterMl: number | null;
  baselineEnergyWh: number | null; baselineCarbonG: number | null; baselineWaterMl: number | null;
  overheadEnergyWh: number | null; overheadCarbonG: number | null;
  cache?: {
    lookups: number; hits: number;
    savedEnergyWh: number; savedCarbonG: number; savedWaterMl: number;
    overheadEnergyWh: number; overheadCarbonG: number;
  };
  vs_default?: {
    requests: number;
    energyWh: number | null; carbonG: number | null; waterMl: number | null;
    defaultEnergyWh: number | null; defaultCarbonG: number | null; defaultWaterMl: number | null;
    overheadEnergyWh: number | null; overheadCarbonG: number | null;
  };
};

export default function Dashboard() {
  const [t, setT] = useState<Totals | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { getJson<Totals>('/usage/totals').then(setT).catch((e) => setErr(String(e))); }, []);

  const rows = t ? ([
    ['Electricity', 'Wh', t.baselineEnergyWh, t.energyWh, t.overheadEnergyWh, 2],
    ['Carbon', 'gCO2e', t.baselineCarbonG, t.carbonG, t.overheadCarbonG, 2],
    ['Water', 'mL', t.baselineWaterMl, t.waterMl, null, 1],
  ] as const).map(([label, unit, base, routed, ov, d]) => {
    const b = base ?? 0, r = routed ?? 0, o = ov ?? 0;
    const net = b - r - o;
    return { label, unit, b, r, o, ov, d, net, pct: b > 0 ? (net / b) * 100 : 0 };
  }) : [];
  const vd = t?.vs_default;
  const rowsD = vd && vd.requests > 0 ? ([
    ['Electricity', 'Wh', vd.defaultEnergyWh, vd.energyWh, vd.overheadEnergyWh, 2],
    ['Carbon', 'gCO2e', vd.defaultCarbonG, vd.carbonG, vd.overheadCarbonG, 2],
    ['Water', 'mL', vd.defaultWaterMl, vd.waterMl, null, 1],
  ] as const).map(([label, unit, base, routed, ov, d]) => {
    const b = base ?? 0, r = routed ?? 0, o = ov ?? 0;
    const net = b - r - o;
    return { label, unit, b, r, o, ov, d, net, pct: b > 0 ? (net / b) * 100 : 0 };
  }) : [];

  return (
    <main className="container page">
      <h1 style={{ fontSize: '2rem' }}>Organisation dashboard</h1>
      <p className="muted intro">The total saved by every request sent through the EcoHarness API, compared with sending them all to GPT-5 (high),
        the <Term k="baseline">baseline</Term>. Each request is recorded in the <Term k="ledger">usage ledger</Term>.</p>
      {err && <ApiError error={err} />}
      {!t && !err && <p className="muted">Loading…</p>}
      {t && t.requests === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: 40 }}>
          <h3>No requests yet</h3>
          <p className="muted small">Send a request from the playground and its saving will appear here.</p>
          <a className="btn btn-primary" href="/playground/">Open the playground</a>
        </div>
      )}
      {t && t.requests > 0 && (
        <>
          <div className="grid grid-4">
            <div className="stat"><div className="stat-value">{t.requests}</div><div className="stat-label">Requests sent through EcoHarness</div></div>
            {rows.map((x) => (
              <div className="stat" key={x.label}>
                <div className="stat-value">{fmt(x.net, x.d)} <span style={{ fontSize: '1rem', fontWeight: 600 }}>{x.unit}</span></div>
                <div className="stat-label">{x.label} saved{x.ov == null ? '' : ', after EcoHarness’s own use'}</div>
                <div className="stat-sub">{fmt(x.pct)}% less than the baseline</div>
              </div>
            ))}
          </div>
          {t.cache && t.cache.lookups > 0 && (
            <div className="card" style={{ marginTop: 16 }}>
              <p className="small" style={{ margin: 0 }}>
                <span className="badge green">Cache</span>{' '}<b>{t.cache.hits} of {t.cache.lookups}</b> requests were answered from the <Term k="cache">semantic cache</Term>, with no model at all.
              </p>
              <details className="disclosure-inline">
                <summary>Show cache details</summary>
              <p className="small" style={{ margin: '6px 0 0' }}>
                {t.cache.hits} of {t.cache.lookups} requests reused an earlier answer ({fmt((t.cache.hits / t.cache.lookups) * 100)}% hit rate on this ledger).
                Saved on top of routing: <b>{fmt(t.cache.savedEnergyWh - t.cache.overheadEnergyWh, 2)} Wh, {fmt(t.cache.savedCarbonG - t.cache.overheadCarbonG, 2)} gCO2e, {fmt(t.cache.savedWaterMl, 1)} mL</b>,
                after the cache&apos;s own use ({fmt(t.cache.overheadEnergyWh, 5)} Wh, {fmt(t.cache.overheadCarbonG, 5)} gCO2e, CodeCarbon CPU estimate; water not measured).
              </p>
              <p className="tiny" style={{ marginBottom: 0 }}>The breakdown below counts routing only. The hit rate depends on how often your users repeat themselves.</p>
              </details>
            </div>
          )}
          <details className="card disclosure">
            <summary><b>Show the breakdown</b> <span className="muted small">GPT-5 (high), the popular default and EcoHarness&apos;s own use, impact by impact</span></summary>
            <h4 style={{ margin: '0 0 4px' }}>All requests: GPT-5 (high) versus what EcoHarness picked</h4>
            <UnitsKey />
            <div className="table-wrap">
              <table className="t">
                <thead><tr><th>Impact</th><th className="num">With GPT-5 (high)</th><th className="num">With EcoHarness</th><th className="num">EcoHarness&apos;s own use</th><th className="num">Saved</th><th className="num">Saved %</th></tr></thead>
                <tbody>
                  {rows.map((x) => (
                    <tr key={x.label}>
                      <td>{x.label} ({x.unit})</td><td className="num">{fmt(x.b, x.d)}</td><td className="num">{fmt(x.r, x.d)}</td>
                      <td className="num">{x.ov == null ? 'not measured' : fmt(x.o, 6)}</td>
                      <td className="num"><b>{fmt(x.net, x.d)}</b></td><td className="num">{fmt(x.pct)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="tiny" style={{ marginTop: 12, marginBottom: 0 }}>
              Saved = GPT-5 (high) minus EcoHarness minus <Term k="overhead">EcoHarness&apos;s own use</Term>, measured with CodeCarbon
              (an estimate from CPU and memory power, Tunisian grid). CodeCarbon has no water figure, so the water saving does not subtract it.
            </p>
          {vd && rowsD.length > 0 && (
            <div style={{ marginTop: 20 }}>
              <h4 style={{ margin: '0 0 4px' }}>Same requests against the <Term k="popularDefault">popular default</Term>: GPT-5 (medium)</h4>
              <p className="tiny">A fairer comparison than GPT-5 (high), so the savings are smaller. Covers the {vd.requests} requests logged since this comparison was added.</p>
              <div className="table-wrap">
                <table className="t">
                  <thead><tr><th>Impact</th><th className="num">With GPT-5 (medium)</th><th className="num">With EcoHarness</th><th className="num">Saved</th><th className="num">Saved %</th></tr></thead>
                  <tbody>
                    {rowsD.map((x) => (
                      <tr key={x.label}>
                        <td>{x.label} ({x.unit})</td><td className="num">{fmt(x.b, x.d)}</td><td className="num">{fmt(x.r, x.d)}</td>
                        <td className="num"><b>{fmt(x.net, x.d)}</b></td><td className="num">{fmt(x.pct)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          </details>
        </>
      )}
    </main>
  );
}
