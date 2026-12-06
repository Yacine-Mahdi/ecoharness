'use client';
// Org dashboard: cumulative footprint from the API ledger (GET /usage/totals).
// Net savings subtract the measured router overhead (energy/carbon only; CodeCarbon
// does not measure water, so water savings are gross).
import { useEffect, useState } from 'react';
import { fmt, getJson } from '../lib/api';
import ApiError from '../components/ApiError';

type Totals = {
  requests: number;
  energyWh: number | null; carbonG: number | null; waterMl: number | null;
  baselineEnergyWh: number | null; baselineCarbonG: number | null; baselineWaterMl: number | null;
  overheadEnergyWh: number | null; overheadCarbonG: number | null;
};

export default function Dashboard() {
  const [t, setT] = useState<Totals | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { getJson<Totals>('/usage/totals').then(setT).catch((e) => setErr(String(e))); }, []);

  const rows = t ? ([
    ['Energy', 'Wh', t.baselineEnergyWh, t.energyWh, t.overheadEnergyWh, 2],
    ['Carbon', 'gCO2e', t.baselineCarbonG, t.carbonG, t.overheadCarbonG, 2],
    ['Water', 'mL', t.baselineWaterMl, t.waterMl, null, 1],
  ] as const).map(([label, unit, base, routed, ov, d]) => {
    const b = base ?? 0, r = routed ?? 0, o = ov ?? 0;
    const net = b - r - o;
    return { label, unit, b, r, o, ov, d, net, pct: b > 0 ? (net / b) * 100 : 0 };
  }) : [];

  return (
    <main className="container page">
      <h1 style={{ fontSize: '2rem' }}>Organisation dashboard</h1>
      <p className="muted">Every routed request is written to the usage ledger with its baseline and actual footprint.</p>
      {err && <ApiError error={err} />}
      {!t && !err && <p className="muted">Loading…</p>}
      {t && t.requests === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: 40 }}>
          <h3>No requests yet</h3>
          <p className="muted small">Route a prompt in the playground and it will appear here.</p>
          <a className="btn btn-primary" href="/playground/">Open the playground</a>
        </div>
      )}
      {t && t.requests > 0 && (
        <>
          <div className="grid grid-4">
            <div className="stat"><div className="stat-value">{t.requests}</div><div className="stat-label">Routed requests</div></div>
            {rows.map((x) => (
              <div className="stat" key={x.label}>
                <div className="stat-value">{fmt(x.net, x.d)} <span style={{ fontSize: '1rem', fontWeight: 600 }}>{x.unit}</span></div>
                <div className="stat-label">{x.label} saved{x.ov == null ? ' (gross)' : ' (net)'}</div>
                <div className="stat-sub">{fmt(x.pct)}% less than the baseline</div>
              </div>
            ))}
          </div>
          <div className="card" style={{ marginTop: 16 }}>
            <h3>Baseline versus routed, all requests</h3>
            <div className="table-wrap">
              <table className="t">
                <thead><tr><th>Metric</th><th className="num">Baseline: GPT-5 (high)</th><th className="num">Routed</th><th className="num">Router overhead</th><th className="num">Net saved</th><th className="num">Net %</th></tr></thead>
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
              Overhead measured with CodeCarbon (CPU/RAM power model, an estimate, Tunisia grid).
              CodeCarbon has no water figure, so water savings are gross.
            </p>
          </div>
        </>
      )}
    </main>
  );
}
