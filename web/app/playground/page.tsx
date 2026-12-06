'use client';
// Playground: prompt + constraints -> route, savings waterfall, Pareto list, decision graph.
// UI only: every number comes from the API (which reads the dataset). No LLM call here.
import { useState } from 'react';
import DecisionGraph from '../components/DecisionGraph';
import Term, { UnitsKey } from '../components/Term';
import ApiError from '../components/ApiError';
import { Fp, RouteRes, fmt, getJson } from '../lib/api';
import Waterfall from '../components/Waterfall';
import { SAMPLE_DOC, SAMPLE_DOC_NAME } from '../lib/sample';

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

  const pct = (k: 'energy_wh' | 'carbon_g' | 'water_ml') => {
    if (!res) return '–';
    const net = res.net_savings ?? res.gross_savings;
    return res.baseline[k] > 0 ? fmt((net[k] / res.baseline[k]) * 100, 0) : '0';
  };

  return (
    <main className="container page">
      <h1 style={{ fontSize: '2rem' }}>Playground</h1>
      <p className="muted intro">Type a request as your app would send it to an AI model. EcoHarness picks the greenest model that is still good enough,
        in milliseconds, without calling any AI model to decide. Hover or tap <span className="term-q" aria-hidden="true" style={{ display: 'inline-grid' }}>?</span> for explanations.</p>

      <div className="grid pg-grid">
        <div className="card" style={{ position: 'sticky', top: 76 }}>
          <label className="field"><span>Your request (prompt)</span>
            <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={4} />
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
          <details className="disclosure-inline" style={{ marginBottom: 14 }} open={!!context}>
            <summary>Attach a document (optional)</summary>
            <p className="tiny" style={{ margin: '6px 0' }}>Only the parts of the document that match your request are sent to the model; the rest is filtered out.</p>
            <input type="file" accept=".txt,.md,.csv,.json" style={{ fontSize: 13, maxWidth: '100%' }} onChange={async (e) => {
              const f = e.target.files?.[0];
              setFileName(f?.name ?? '');
              setContext(f ? await f.text() : '');
            }} />
            <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <button type="button" className="chip" onClick={() => { setContext(SAMPLE_DOC); setFileName(SAMPLE_DOC_NAME); }}>Use a sample document</button>
              {context && <span className="tiny">Attached: <b>{fileName}</b> <button type="button" className="link-btn" onClick={() => { setContext(''); setFileName(''); }}>remove</button></span>}
            </div>
          </details>
          <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} onClick={go} disabled={busy || !prompt.trim()}>
            {busy ? 'Routing…' : 'Route prompt'}
          </button>
          {err && <div style={{ marginTop: 12 }}><ApiError error={err} /></div>}
        </div>

        <div>
          {!res && (
            <div className="card" style={{ textAlign: 'center', padding: 40 }}>
              <h3>No route yet</h3>
              <p className="muted small">Pick an example or type a request, then press Route prompt. The model EcoHarness picks and what it saves appear here.</p>
            </div>
          )}
          {res && (
            <>
              <div className="card summary">
                {res.fallback_to_baseline
                  ? <span className="badge warn">No option met your quality and wait limits, so the baseline is kept</span>
                  : <span className="badge green">At least {Math.round(retention * 100)}% as good as GPT-5 (high){ttft ? `, answer starts within ${ttft} s` : ''}</span>}
                <p className="summary-pick">EcoHarness picked <b>{res.route.route_id}</b></p>
                <p className="muted small" style={{ margin: 0 }}>
                  <Term k="effort">thinking effort</Term>: {res.route.reasoning_effort} · <Term k="host">runs on</Term> {res.route.Host}
                </p>
                <p className="summary-savings">
                  <b>{pct('energy_wh')}%</b> less electricity · <b>{pct('carbon_g')}%</b> less carbon · <b>{pct('water_ml')}%</b> less water
                  <span className="muted small"> than GPT-5 (high)</span>
                </p>
                <p className="tiny" style={{ margin: 0 }}>
                  <Term k="task">Kind of request</Term>: {res.signals.task.replace('_', ' ')} ·{' '}
                  <Term k="output">Expected answer</Term>: {res.signals.output.category.toLowerCase()}, about {Math.round(res.signals.output.tokens * 0.75)} words ·{' '}
                  Decided in {fmt(res.router_latency_ms, 2)} ms, no AI model called
                </p>
                {res.context_gate && (
                  <p className="small" style={{ margin: '10px 0 0' }}>
                    <span className="badge">Document filtered</span> <b>{fileName}</b>: kept {res.context_gate.chunks_kept} of {res.context_gate.chunks_total} parts,
                    so {res.context_gate.input_tokens_saved} of {res.context_gate.input_tokens_before} input tokens ({res.context_gate.saved_pct}%) are not sent.
                  </p>
                )}
              </div>

              <div style={{ marginTop: 16 }}><Waterfall res={res} /></div>

              {res.popular_models && res.popular_models.length > 0 && (
                <div className="card" style={{ marginTop: 16 }}>
                  <h3 style={{ marginTop: 0 }}>Versus always using one popular model</h3>
                  <p className="tiny" style={{ marginTop: 0 }}>What this request would cost if the app always sent it to the same model.
                    Saved = how much less EcoHarness&apos;s choice uses ({res.route.route_id}); negative = EcoHarness uses more. &quot;Meets your floor&quot; uses
                    the same quality floor and wait limit as EcoHarness.</p>
                  <div className="table-wrap">
                    <table className="t">
                      <thead><tr><th>Always use</th><th>Cloud</th><th className="num">Quality</th><th>Meets your floor</th><th className="num">Wh</th>
                        <th className="num">Energy saved</th><th className="num">Carbon saved</th><th className="num">Water saved</th></tr></thead>
                      <tbody>
                        {res.popular_models.map((m) => {
                          const pct = (k: 'energy_wh' | 'carbon_g' | 'water_ml') => (1 - res.route[k] / m[k]) * 100;
                          return (
                            <tr key={m.route_id} className={m.route_id === res.route.route_id ? 'hl' : ''}>
                              <td>{m.route_id}</td><td>{m.Host}</td><td className="num">{fmt(m.quality, 2)}</td>
                              <td>{m.meets_floor ? 'yes' : 'no'}</td><td className="num">{fmt(m.energy_wh, 2)}</td>
                              <td className="num">{fmt(pct('energy_wh'))}%</td><td className="num">{fmt(pct('carbon_g'))}%</td><td className="num">{fmt(pct('water_ml'))}%</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p className="tiny" style={{ marginBottom: 0 }}>Same dataset rows as the route itself. All 21 cells: <a href="/evaluation/#vs-models">Evaluation</a>.</p>
                </div>
              )}

              <details className="card disclosure">
                <summary><b>Show the options compared</b> <span className="muted small">GPT-5 (high), the popular default and the <Term k="pareto">best trade-off options</Term></span></summary>
                <UnitsKey extra={<> · Quality = benchmark score for this kind of task (1 = perfect) · Wait = seconds before the answer starts</>} />
                <div className="table-wrap" style={{ marginTop: 8 }}>
                  <table className="t">
                    <thead><tr><th></th><th>Model</th><th>Thinking effort</th><th>Cloud</th><th className="num">Quality</th><th className="num">Wh</th><th className="num">gCO2e</th><th className="num">mL</th><th className="num">Wait (s)</th></tr></thead>
                    <tbody>
                      {([['Baseline', res.baseline, false], ...(res.default_baseline ? [['Popular default', res.default_baseline, false]] : []), ['EcoHarness', res.route, true]] as [string, Fp, boolean][]).map(([l, x, hl]) => (
                        <tr key={l} className={hl ? 'hl' : ''}>
                          <td>{l}</td><td>{x.route_id}</td><td>{x.reasoning_effort}</td><td>{x.Host}</td>
                          <td className="num">{fmt(x.quality, 2)}</td><td className="num">{fmt(x.energy_wh, 2)}</td>
                          <td className="num">{fmt(x.carbon_g, 2)}</td><td className="num">{fmt(x.water_ml, 1)}</td><td className="num">{fmt(x.ttft_s, 1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <h4 style={{ margin: '18px 0 4px' }}>Best trade-off options</h4>
                <p className="tiny" style={{ marginTop: 0 }}>Each option is the greenest you can get for its quality: to go greener you must accept lower quality. Highlighted: the one EcoHarness chose.</p>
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
              </details>

              <details className="card disclosure">
                <summary><b>Show how the decision was made</b> <span className="muted small"><Term k="graph">decision graph</Term>: the path from your request to the model</span></summary>
                <p className="tiny">Read left to right: kind of request → benchmark that scores quality for it → model and thinking effort → cloud → chips.
                  Every option in the dataset is drawn; the green line is the path EcoHarness chose, red is the baseline.</p>
                <DecisionGraph task={res.signals.task} routeId={res.route.route_id} baselineId={res.baseline.route_id} host={res.route.Host} hardware={res.route.Hardware} />
              </details>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
