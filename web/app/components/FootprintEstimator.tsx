'use client';
// Estimate the footprint of a model that is NOT in the dataset (POST /estimate).
// A trained estimator (gradient-boosted trees, GroupKFold by model): every result is an estimate,
// shown with its validation error on unseen models. The router never uses these numbers to decide.
import { useEffect, useState } from 'react';
import { fmt, getJson } from '../lib/api';
import ApiError from './ApiError';
import Term from './Term';

type Domain = {
  hosts: Record<string, { CIF: number; PUE: number; hardware: string[] }>;
  sizes: string[];
  ranges: Record<string, [number, number]>;
};
type Est = { estimate: number; low: number; high: number; mape: number; r2: number };
type EstRes = { estimates: Record<'energy_wh' | 'carbon_g' | 'water_ml', Est>; outside_training_range: string[] };

// Example inputs for a hypothetical unlisted model (user inputs, not dataset figures).
const EXAMPLE = { model_name: 'Hypothetical mid-size model', host: 'Azure', hardware: 'DGX H200/H100', size: 'Medium', tokens_per_s: 100, ttft_s: 2, output_tokens: 1000 };

export default function FootprintEstimator() {
  const [dom, setDom] = useState<Domain | null>(null);
  const [f, setF] = useState(EXAMPLE);
  const [res, setRes] = useState<EstRes | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { getJson<{ domain: Domain }>('/estimate/options').then((o) => setDom(o.domain)).catch((e) => setErr(String(e))); }, []);

  const run = async () => {
    setBusy(true); setErr('');
    try {
      setRes(await getJson<EstRes>('/estimate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(f) }));
    } catch (e) { setErr(String(e)); } finally { setBusy(false); }
  };
  const hw = dom ? dom.hosts[f.host]?.hardware ?? [] : [];
  const num = (k: 'tokens_per_s' | 'ttft_s' | 'output_tokens', label: string) => (
    <label className="field">{label}
      <input type="number" style={{ marginTop: 6 }} value={f[k]} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })} />
    </label>
  );

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>Estimate a model not in the dataset</h3>
      <p className="small muted">
        For a model that is not in the dataset, enter how fast it answers and where it runs. A model trained on the dataset estimates its
        electricity, carbon and water per request, with how far off it usually is on models it never saw. EcoHarness does not use these estimates to route.
      </p>
      {err && <ApiError error={err} />}
      {dom && (
        <div className="grid grid-2">
          <div>
            <label className="field">Model name (label only)
              <input type="text" style={{ marginTop: 6 }} value={f.model_name} onChange={(e) => setF({ ...f, model_name: e.target.value })} />
            </label>
            <div className="grid grid-2" style={{ gap: 12 }}>
              <label className="field">Host
                <select style={{ marginTop: 6 }} value={f.host} onChange={(e) => setF({ ...f, host: e.target.value, hardware: dom.hosts[e.target.value].hardware[0] })}>
                  {Object.keys(dom.hosts).map((h) => <option key={h}>{h}</option>)}
                </select>
              </label>
              <label className="field">Hardware
                <select style={{ marginTop: 6 }} value={f.hardware} onChange={(e) => setF({ ...f, hardware: e.target.value })}>
                  {hw.map((h) => <option key={h}>{h}</option>)}
                </select>
              </label>
              <label className="field">Model size
                <select style={{ marginTop: 6 }} value={f.size} onChange={(e) => setF({ ...f, size: e.target.value })}>
                  {dom.sizes.map((s) => <option key={s}>{s}</option>)}
                </select>
              </label>
              {num('output_tokens', 'Answer length (tokens, ≈ 0.75 word each)')}
              {num('tokens_per_s', 'Writing speed (tokens per second)')}
              {num('ttft_s', 'Wait before the answer starts (s)')}
            </div>
            <button className="btn btn-primary" onClick={run} disabled={busy}>{busy ? 'Estimating…' : 'Estimate footprint'}</button>
          </div>
          <div>
            {!res && <p className="muted small">The form starts with example inputs for a hypothetical model. Press “Estimate footprint”.</p>}
            {res && (
              <>
                <div className="table-wrap">
                  <table className="t">
                    <thead><tr><th>Per request (estimate)</th><th className="num">Estimate</th><th className="num">Likely range</th><th className="num">Usually off by</th></tr></thead>
                    <tbody>
                      {([['energy_wh', 'Electricity', 'Wh', 2], ['carbon_g', 'Carbon', 'gCO2e', 2], ['water_ml', 'Water', 'mL', 1]] as const).map(([k, label, unit, d]) => (
                        <tr key={k}>
                          <td>{label} ({unit})</td><td className="num"><b>≈ {fmt(res.estimates[k].estimate, d)}</b></td>
                          <td className="num">{fmt(res.estimates[k].low, d)} to {fmt(res.estimates[k].high, d)}</td>
                          <td className="num">±{fmt(res.estimates[k].mape * 100, 0)}% (R² {fmt(res.estimates[k].r2, 2)})</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {res.outside_training_range.length > 0 && (
                  <p className="error" style={{ marginTop: 12 }}>
                    These inputs are outside what the estimator was trained on: {res.outside_training_range.join(', ')}. It cannot extrapolate, so treat this estimate as unreliable.
                  </p>
                )}
                <p className="tiny" style={{ marginTop: 12, marginBottom: 0 }}>
                  <Term k="errorUnseen">Usually off by</Term>: average error when whole models were held out of training (GroupKFold, 5 folds, 51 models).
                  Likely range = estimate ± that error. The cloud&apos;s <Term k="cifPue">grid carbon and efficiency</Term> come from the dataset.
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
