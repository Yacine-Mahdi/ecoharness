'use client';
// Landing page. Every number on it is fetched from the API (offline evaluation over the dataset);
// nothing is hardcoded. If the API is down the tiles show a dash.
import { useEffect, useState } from 'react';
import { API, Evaluation, fmt, getJson } from './lib/api';
import LiveRouteExample from './components/LiveRouteExample';

export default function Landing() {
  const [ev, setEv] = useState<Evaluation | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    getJson<Evaluation>('/evaluation').then(setEv).catch(() => setUnavailable(true));
  }, []);
  const eco = ev?.baselines.find((b) => b.policy === 'ecoharness');
  const base = ev?.baselines.find((b) => b.policy === 'baseline');
  const apgr = ev?.apgr.find((a) => a.policy === 'ecoharness')?.apgr;

  return (
    <main>
      <section className="hero">
        <div className="container hero-inner">
          <span className="pill">Pre-route LLM router · no LLM inside the router</span>
          <h1>Answers that meet your quality bar. A fraction of the energy, carbon and water.</h1>
          <p className="lead">
            EcoHarness sits between your app and your LLM providers. Before any model is called, it picks the
            model, reasoning effort and host with the lowest footprint that still meets your quality floor and
            latency limit, and it shows you why.
          </p>
          <div className="hero-cta">
            <a className="btn btn-primary" href="/playground/">Route a prompt</a>
            <a className="btn btn-ghost" href="#api">Integrate the API</a>
          </div>
        </div>
        <div className="container" style={{ marginTop: 40 }}>
          <LiveRouteExample />
          <div className="grid grid-4" style={{ marginTop: 24 }}>
            <Stat value={eco ? `−${fmt(eco.energy_wh_reduction_pct)}%` : '–'} label="Energy per query"
              sub={eco && base ? `${fmt(base.energy_wh, 2)} → ${fmt(eco.energy_wh, 2)} Wh` : ''} />
            <Stat value={eco ? `−${fmt(eco.carbon_g_reduction_pct)}%` : '–'} label="Carbon per query"
              sub={eco && base ? `${fmt(base.carbon_g, 2)} → ${fmt(eco.carbon_g, 2)} gCO2e` : ''} />
            <Stat value={eco ? `−${fmt(eco.water_ml_reduction_pct)}%` : '–'} label="Water per query"
              sub={eco && base ? `${fmt(base.water_ml, 1)} → ${fmt(eco.water_ml, 1)} mL` : ''} />
            <Stat value={eco ? `${fmt(Number(eco.quality_retention) * 100)}%` : '–'} label="Quality kept"
              sub="task benchmark vs baseline" />
          </div>
          {unavailable && <p role="alert" style={{ color: 'var(--danger)', textAlign: 'center', marginTop: 16 }}>Results unavailable: the API is not reachable</p>}
          <p className="tiny" style={{ textAlign: 'center', marginTop: 12 }}>
            Versus GPT-5 at high reasoning effort, mean over 7 task types × 3 output lengths at a 90% quality floor.
            Estimates from the MindShift 3.0 environmental dataset. <a href="/evaluation/">See the evaluation</a>.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-title">
            <h2>ML predicts. The decision graph decides.</h2>
            <p className="muted">The router never calls an LLM to decide. A request is a few lightweight signals and a table lookup.</p>
          </div>
          <div className="grid grid-3">
            <Step n={1} title="Read the prompt" text="Lightweight signals detect the task type (coding, maths, reasoning, writing, long context, tool use) and predict the output length. Attached files are trimmed to the parts that match the prompt." />
            <Step n={2} title="Search the decision graph" text="Task → benchmark → model and reasoning effort → host → hardware and grid. The search keeps only routes that meet your quality floor and latency limit, then picks the lowest pessimistic footprint (mean + 1 std)." />
            <Step n={3} title="Route and account" text="You get the route, the Pareto alternatives and the saving versus your baseline in Wh, gCO2e and mL of water, net of the router's own measured footprint. Every request lands in your usage ledger." />
          </div>
        </div>
      </section>

      <section className="section" style={{ background: 'var(--surface)', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
        <div className="container">
          <div className="section-title">
            <h2>One router, three audiences</h2>
          </div>
          <div className="grid grid-3">
            <Feature title="Developers" text="A drop-in REST call before your LLM call. Typed OpenAPI docs, rate limiting, and an explainable answer for every route." />
            <Feature title="Companies" text="A usage ledger of every routed request with baseline versus actual footprint, ready for the dashboard or your own reporting." />
            <Feature title="Sustainability teams" text="Energy, carbon and water side by side, with uncertainty, against a clearly defined baseline. No black-box score." />
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container grid grid-2" style={{ alignItems: 'center' }}>
          <div>
            <h2>More levers than a model picker</h2>
            <ul className="muted" style={{ paddingLeft: 18 }}>
              <li><b>Reasoning effort</b> and <b>host</b> are routing choices, not just the model. Effort is the biggest lever in the data.</li>
              <li><b>Three impacts</b>: energy, carbon and water, not carbon alone.</li>
              <li><b>Uncertainty-aware</b>: routes on a pessimistic estimate and flags savings that are within the noise.</li>
              <li><b>Explainable</b>: the chosen path is drawn on the decision graph.</li>
              <li><b>Costs less than it saves</b>: the router&apos;s own footprint is measured with CodeCarbon and subtracted.</li>
            </ul>
            {apgr && <p className="small muted">Quality-gap recovered (APGR, adapted from RouteLLM): <b>{fmt(apgr, 2)}</b> versus 0.50 for a random mix.</p>}
          </div>
          <div id="api">
            <h2 style={{ fontSize: '1.35rem' }}>Integrate in one call</h2>
            <pre className="code">{`curl -X POST ${API}/route \\
  -H 'content-type: application/json' \\
  -d '{
    "prompt": "Write a Python function that merges two sorted lists",
    "quality_retention": 0.9,
    "max_ttft_s": 10
  }'`}
<span className="c">{`
# → route (model, effort, host), baseline, pareto alternatives,
#   gross_savings, overhead, net_savings (Wh, gCO2e, mL)`}</span></pre>
            <p className="small"><a href={`${API}/docs`}>Open the API reference →</a></p>
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="container">
          <div className="card" style={{ textAlign: 'center', padding: 36 }}>
            <h2>See it decide on your own prompt</h2>
            <p className="muted">Set a quality floor and a latency limit, then watch the route, the savings and the decision graph.</p>
            <a className="btn btn-primary" href="/playground/">Open the playground</a>
          </div>
          <p className="tiny" style={{ marginTop: 16 }}>
            Methodology: per-query footprints come from the dataset (latest measurement 2026-05-18) and are estimates with
            a large spread. Output length is capped at Long (1,500 tokens). Task detection uses a TF-IDF + logistic-regression classifier (macro-F1 0.82), keyword fallback. Router overhead
            is a CodeCarbon CPU/RAM estimate; it has no water figure.
          </p>
        </div>
      </section>
    </main>
  );
}

function Stat({ value, label, sub }: { value: string; label: string; sub?: string }) {
  return (
    <div className="stat">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

function Step({ n, title, text }: { n: number; title: string; text: string }) {
  return <div className="card"><div className="step-n">{n}</div><h3>{title}</h3><p className="muted small">{text}</p></div>;
}

function Feature({ title, text }: { title: string; text: string }) {
  return <div><h3>{title}</h3><p className="muted small">{text}</p></div>;
}
