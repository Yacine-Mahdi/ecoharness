'use client';
// Playground: prompt + constraints -> route, savings waterfall, Pareto list, decision graph.
// UI only: every number comes from the API (which reads the dataset). No LLM call here.
import { useState } from 'react';
import DecisionGraph from '../components/DecisionGraph';
import Term, { UnitsKey } from '../components/Term';
import ApiError from '../components/ApiError';
import { Fp, RouteRes, fmt, getJson } from '../lib/api';
import Waterfall from '../components/Waterfall';

const EXAMPLES = [
  'Write a Python function that reverses a linked list',
  'Prove that the square root of 2 is irrational',
  'Write a cover letter for a marketing internship',
  'Why does a superconductor expel magnetic fields?',
  'What is the capital of Tunisia?',
];

export default function Playground() {
  const [prompt, setPrompt] = useState(EXAMPLES[0]);
  const [retention, setRetention] = useState(0.9);
  const [ttft, setTtft] = useState(''); // '' = no limit
  const [res, setRes] = useState<RouteRes | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [context, setContext] = useState('');
  const [fileName, setFileName] = useState('');

  async function go() {
    setErr(''); setBusy(true);
    try {
      setRes(await getJson<RouteRes>('/route', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          prompt,
          quality_retention: retention,
          max_ttft_s: ttft ? Number(ttft) : undefined,
          context: context || undefined,
        }),
      }));
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="container page">
      <h1 style={{ fontSize: '2rem' }}>Playground</h1>
      <p className="muted intro">Type a request as your app would send it to an AI model. EcoHarness picks the model, thinking effort and cloud with the
        smallest environmental footprint that still gives a good enough answer, and shows what that saves. It decides in milliseconds, without calling any AI model.</p>
      <ol className="how-to">
        <li>Type a request or pick an example.</li>
        <li>Choose how good the answer must be, and how long you are willing to wait.</li>
        <li>Press <b>Route prompt</b>. Hover or tap any <span className="term-q" aria-hidden="true" style={{ display: 'inline-grid' }}>?</span> for an explanation.</li>
      </ol>

      <div className="grid pg-grid">
        <div className="card" style={{ position: 'sticky', top: 76 }}>
          <label className="field"><span>Your request (prompt)</span>
            <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={5} />
          </label>
          <div className="chips">
            {EXAMPLES.map((x) => <button key={x} className="chip" onClick={() => setPrompt(x)}>{x.length > 32 ? x.slice(0, 32) + '…' : x}</button>)}
          </div>
          <div className="field"><span><span id="quality-floor-label">Minimum answer quality</span> <Term k="qualityFloor" /></span>
            <div className="seg" role="group" aria-labelledby="quality-floor-label">
              {[0.8, 0.9, 0.95].map((v) => <button key={v} aria-pressed={retention === v} className={retention === v ? 'on' : ''} onClick={() => setRetention(v)}>{Math.round(v * 100)}%</button>)}
            </div>
          </div>
          <div className="field"><span><span id="max-ttft-label">Longest wait before the answer starts</span> <Term k="ttft" /></span>
            <div className="seg" role="group" aria-labelledby="max-ttft-label">
              {[['', 'No limit'], ['10', '10 s'], ['30', '30 s']].map(([v, l]) => <button key={v} aria-pressed={ttft === v} className={ttft === v ? 'on' : ''} onClick={() => setTtft(v)}>{l}</button>)}
            </div>
          </div>
          <label className="field"><span>Attach a text file (optional): only the parts that match your request are sent</span>
            <input type="file" accept=".txt,.md,.csv,.json" style={{ fontSize: 13 }} onChange={async (e) => {
              const f = e.target.files?.[0];
              setFileName(f?.name ?? '');
              setContext(f ? await f.text() : '');
            }} />
          </label>
          <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} onClick={go} disabled={busy || !prompt.trim()}>
            {busy ? 'Routing…' : 'Route prompt'}
          </button>
          {err && <div style={{ marginTop: 12 }}><ApiError error={err} /></div>}
        </div>

        <div>
          {!res && (
            <div className="card" style={{ textAlign: 'center', padding: 40 }}>
              <h3>No route yet</h3>
              <p className="muted small">Pick an example or type a request, then press Route prompt. The chosen model, the saving and the other options appear here.</p>
            </div>
          )}
          {res && (
            <>
              <div className="grid grid-3">
                <div className="stat"><div className="stat-label"><Term k="task">Kind of request</Term></div><div className="stat-value" style={{ fontSize: '1.4rem' }}>{res.signals.task.replace('_', ' ')}</div><div className="stat-sub">{res.signals.method === 'tfidf_lr' ? 'detected by a small text classifier' : 'detected by keyword rules'}</div></div>
                <div className="stat"><div className="stat-label"><Term k="output">Expected answer length</Term></div><div className="stat-value" style={{ fontSize: '1.4rem' }}>{res.signals.output.category}</div><div className="stat-sub">about {res.signals.output.tokens} tokens (≈ {Math.round(res.signals.output.tokens * 0.75)} words)</div></div>
                <div className="stat"><div className="stat-label">Time EcoHarness took to decide</div><div className="stat-value" style={{ fontSize: '1.4rem' }}>{fmt(res.router_latency_ms, 2)} ms</div><div className="stat-sub">no AI model called to decide</div></div>
              </div>

              <div className="card" style={{ marginTop: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
                  <h3 style={{ margin: 0 }}><Term k="route">Chosen route</Term> versus the <Term k="baseline">baseline</Term></h3>
                  {res.fallback_to_baseline
                    ? <span className="badge warn">No option met your quality and wait limits, so the baseline is kept</span>
                    : <span className="badge green">At least {Math.round(retention * 100)}% as good as the baseline{ttft ? `, answer starts within ${ttft} s` : ''}</span>}
                </div>
                <UnitsKey extra={<> · Quality = benchmark score for this kind of task (1 = perfect) · Wait = seconds before the answer starts</>} />
                <div className="table-wrap" style={{ marginTop: 8 }}>
                  <table className="t">
                    <thead><tr><th></th><th>Model</th><th>Thinking effort</th><th>Cloud</th><th className="num">Quality</th><th className="num">Wh</th><th className="num">gCO2e</th><th className="num">mL</th><th className="num">Wait (s)</th></tr></thead>
                    <tbody>
                      {([['Baseline', res.baseline, false], ...(res.default_baseline ? [['Popular default', res.default_baseline, false]] : []), ['EcoHarness', res.route, true]] as [string, Fp, boolean][]).map(([l, f, hl]) => {
                        const x = f as Fp;
                        return (
                          <tr key={l as string} className={hl ? 'hl' : ''}>
                            <td>{l as string}</td><td>{x.route_id}</td><td>{x.reasoning_effort}</td><td>{x.Host}</td>
                            <td className="num">{fmt(x.quality, 2)}</td><td className="num">{fmt(x.energy_wh, 2)}</td>
                            <td className="num">{fmt(x.carbon_g, 2)}</td><td className="num">{fmt(x.water_ml, 1)}</td><td className="num">{fmt(x.ttft_s, 1)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {res.context_gate && (
                  <p className="small muted" style={{ marginTop: 12, marginBottom: 0 }}>
                    File <b>{fileName}</b>: {res.context_gate.decision} · kept {res.context_gate.chunks_kept}/{res.context_gate.chunks_total} chunks ·{' '}
                    {res.context_gate.input_tokens_saved} of {res.context_gate.input_tokens_before} input tokens not sent ({res.context_gate.saved_pct}%)
                  </p>
                )}
              </div>

              <div style={{ marginTop: 16 }}><Waterfall res={res} /></div>

              <div className="card">
                <h3><Term k="pareto">Best trade-off options</Term></h3>
                <p className="tiny">Each option here is the greenest you can get for its quality: to go greener you must accept lower quality. Highlighted: the one EcoHarness chose.</p>
                <div className="table-wrap">
                  <table className="t">
                    <thead><tr><th>Model</th><th>Thinking effort</th><th>Cloud</th><th className="num">Quality</th><th className="num">Wh</th><th className="num">gCO2e</th><th className="num">mL</th><th className="num">Wait (s)</th></tr></thead>
                    <tbody>
                      {res.pareto.map((p) => (
                        <tr key={p.route_id} className={p.route_id === res.route.route_id ? 'hl' : ''}>
                          <td>{p.route_id}</td><td>{p.reasoning_effort}</td><td>{p.Host}</td><td className="num">{fmt(p.quality, 2)}</td>
                          <td className="num">{fmt(p.energy_wh, 2)}</td><td className="num">{fmt(p.carbon_g, 2)}</td><td className="num">{fmt(p.water_ml, 1)}</td><td className="num">{fmt(p.ttft_s, 1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: 24 }}>
        <h3><Term k="graph">How the decision was made</Term></h3>
        <p className="tiny">Read left to right: kind of request → benchmark that scores quality for it → model and thinking effort → cloud → chips.
          Every option in the dataset is drawn; the green line is the path EcoHarness chose, red is the baseline.</p>
        {res
          ? <DecisionGraph task={res.signals.task} routeId={res.route.route_id} baselineId={res.baseline.route_id} host={res.route.Host} hardware={res.route.Hardware} />
          : <DecisionGraph />}
      </div>
    </main>
  );
}
