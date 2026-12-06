'use client';
// Org dashboard: cumulative footprint from the API ledger (GET /usage/totals).
// Net savings subtract the measured router overhead (energy/carbon only; CodeCarbon
// does not measure water, so water savings are gross).
import { useEffect, useState } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

type Totals = {
  requests: number;
  energyWh: number | null; carbonG: number | null; waterMl: number | null;
  baselineEnergyWh: number | null; baselineCarbonG: number | null; baselineWaterMl: number | null;
  overheadEnergyWh: number | null; overheadCarbonG: number | null;
};

export default function Dashboard() {
  const [t, setT] = useState<Totals | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    fetch(`${API}/usage/totals`).then((r) => r.json()).then(setT).catch((e) => setErr(String(e)));
  }, []);

  const rows = t ? ([
    ['Energy (Wh)', t.baselineEnergyWh, t.energyWh, t.overheadEnergyWh, 3],
    ['Carbon (gCO2e)', t.baselineCarbonG, t.carbonG, t.overheadCarbonG, 3],
    ['Water (mL)', t.baselineWaterMl, t.waterMl, null, 1],
  ] as const) : [];

  return (
    <main style={{ maxWidth: 900, margin: '0 auto', padding: 16, fontFamily: 'system-ui, sans-serif' }}>
      <h1>Org dashboard</h1>
      <p><a href="/">← Playground</a> · every routed request is logged in the API ledger.</p>
      {err && <pre style={{ color: 'crimson' }}>{err}</pre>}
      {!t && !err && <p>Loading…</p>}
      {t && (
        <>
          <p><b>{t.requests}</b> routed requests</p>
          {t.requests === 0 ? <p>No requests yet. Route something in the playground.</p> : (
            <table cellPadding={8} style={{ borderCollapse: 'collapse' }}>
              <thead>
                <tr><th>Metric</th><th>Baseline (GPT-5 high)</th><th>Routed</th><th>Router overhead</th><th>Net saved</th><th>Net %</th></tr>
              </thead>
              <tbody>
                {rows.map(([label, base, routed, ov, d]) => {
                  const b = base ?? 0, r = routed ?? 0, o = ov ?? 0;
                  const net = b - r - o;
                  return (
                    <tr key={label}>
                      <td>{label}</td><td>{b.toFixed(d)}</td><td>{r.toFixed(d)}</td>
                      <td>{ov == null ? 'n/a (water)' : o.toFixed(4)}</td>
                      <td><b>{net.toFixed(d)}</b></td><td>{b > 0 ? ((net / b) * 100).toFixed(1) : '0'}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p style={{ fontSize: 12, color: '#666' }}>
            Overhead measured with CodeCarbon (CPU/RAM power model, estimate, Tunisia grid).
            Water overhead is not measurable with CodeCarbon; water savings are gross.
          </p>
        </>
      )}
    </main>
  );
}
