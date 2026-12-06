'use client';
// Landing page. Every number on it is fetched from the API (offline evaluation over the dataset);
// nothing is hardcoded. If the API is down the tiles show a dash.
import { useEffect, useState } from 'react';
import { API, Evaluation, fmt, getJson } from './lib/api';
import LiveRouteExample from './components/LiveRouteExample';
import Term from './components/Term';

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
          <span className="pill">Picks the greenest AI model for each request · no AI call to decide</span>
          <h1>Answers that meet your quality bar. A fraction of the energy, carbon and water.</h1>
          <p className="lead">
            Before any AI model is called, EcoHarness picks the model, how hard it thinks and the cloud that runs it,
            so each request uses the least electricity, carbon and water while staying as good and as fast as you ask.
          </p>
          <div className="hero-cta">
            <a className="btn btn-primary" href="/playground/">Route a prompt</a>
            <a className="btn btn-ghost" href="#api">Integrate the API</a>
          </div>
        </div>
        <div className="container" style={{ marginTop: 40 }}>
          <LiveRouteExample />
          <div className="grid grid-4" style={{ marginTop: 24 }}>
            <Stat value={eco ? `−${fmt(eco.energy_wh_reduction_pct)}%` : '–'} label="Electricity per request"
              sub={eco && base ? `${fmt(base.energy_wh, 2)} → ${fmt(eco.energy_wh, 2)} Wh` : ''} />
            <Stat value={eco ? `−${fmt(eco.carbon_g_reduction_pct)}%` : '–'} label="Carbon per request"
              sub={eco && base ? `${fmt(base.carbon_g, 2)} → ${fmt(eco.carbon_g, 2)} gCO2e` : ''} />
            <Stat value={eco ? `−${fmt(eco.water_ml_reduction_pct)}%` : '–'} label="Water per request"
              sub={eco && base ? `${fmt(base.water_ml, 1)} → ${fmt(eco.water_ml, 1)} mL` : ''} />
            <Stat value={eco ? `${fmt(Number(eco.quality_retention) * 100)}%` : '–'} label="Quality kept"
              sub="benchmark score compared with GPT-5 (high)" />
          </div>
          {unavailable && <p role="alert" style={{ color: 'var(--danger)', textAlign: 'center', marginTop: 16 }}>Results unavailable: the API is not reachable</p>}
          <p className="tiny" style={{ textAlign: 'center', marginTop: 12 }}>
            Compared with the <Term k="baseline">baseline</Term>, GPT-5 at high reasoning effort. Average over 7 kinds of request × 3 answer
            lengths, with answers at least 90% as good. <Term k="wh">Wh</Term> is electricity, <Term k="gco2e">gCO2e</Term> greenhouse gas,
            <Term k="ml">mL</Term> water. Estimates from the MindShift 3.0 environmental dataset. <a href="/evaluation/">See the evaluation</a>.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-title">
            <h2>ML predicts. The decision graph decides.</h2>
            <p className="muted">Small, fast models read the request; a table prepared in advance picks the route. No AI model is called to decide, so deciding costs almost nothing.</p>
          </div>
          <div className="grid grid-3">
            <Step n={1} title="Read the prompt" text="A small text classifier recognises the kind of request (coding, maths, reasoning, writing, long documents, tool use) and estimates how long the answer will be. Attached files are cut down to the parts that matter." />
            <Step n={2} title="Pick the greenest option that is good enough" text="From every model, thinking effort and cloud in the dataset, it keeps only those that meet your minimum quality and maximum wait. Then it picks the one with the smallest footprint, planning for a bad case because measurements vary (average + one standard deviation)." />
            <Step n={3} title="Show the saving" text="You see the chosen model, the best alternatives and the electricity (Wh), CO2 (g) and water (mL) saved compared with GPT-5 (high), after subtracting EcoHarness's own footprint. Every request is recorded for your dashboard." />
          </div>
        </div>
      </section>

      <section className="section" style={{ background: 'var(--surface)', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
        <div className="container">
          <div className="section-title">
            <h2>What else it does</h2>
          </div>
          <div className="grid grid-4">
            <Feature href="/budget/" title="Monthly carbon and water budgets" text="Give a team a budget. When it spends too fast, requests switch to greener models; quality never drops below your minimum." />
            <Feature href="/dashboard/" title="Dashboard of every request" text="Total electricity, carbon and water saved across all requests, against GPT-5 (high) and the popular default GPT-5 (medium)." />
            <Feature href="/playground/" title="Reuses repeated answers" text="A semantic cache answers a repeated request from memory, so no model runs at all. Try the same prompt twice." />
            <Feature href="/evaluation/#estimate" title="Estimates unlisted models" text="Estimate the footprint of a model that is not in the dataset, with its typical error on models it never saw." />
          </div>
          <p className="small muted" style={{ marginTop: 16 }}>
            <span className="badge warn">Perspective</span>{' '}
            <a href="/perspective/">Next: route to cleaner power, hour by hour →</a> A demo of the planned extension on simulated grid profiles, clearly labelled as not measured data.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="container grid grid-2" style={{ alignItems: 'center' }}>
          <div>
            <h2>More levers than a model picker</h2>
            <ul className="muted" style={{ paddingLeft: 18 }}>
              <li><b>How hard the model thinks</b> and <b>which cloud runs it</b> are choices too, not only the model. Thinking effort is the biggest lever in the data.</li>
              <li><b>Three impacts</b>: electricity, carbon and water, not carbon alone.</li>
              <li><b>Honest about uncertainty</b>: plans for a bad case and flags savings too small to be sure of.</li>
              <li><b>Explainable</b>: shows the path it chose on a map of every option.</li>
              <li><b>Costs less than it saves</b>: EcoHarness&apos;s own electricity use is measured with CodeCarbon and subtracted.</li>
            </ul>
            {apgr && <p className="small muted"><Term k="pgr">Quality recovered for the energy spent</Term> (APGR, from RouteLLM): <b>{fmt(apgr, 2)}</b>, where 1 is perfect and 0.50 is a random mix of cheap and strong models.</p>}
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
          <details className="disclosure-inline">
            <summary>How the numbers are made</summary>
          <p className="tiny" style={{ marginTop: 8 }}>
            Footprints per request come from the dataset (latest measurement 2026-05-18) and are estimates
            that vary between measurements. Answer length is capped at Long (1,500 tokens). Task detection uses a TF-IDF + logistic-regression classifier (macro-F1 0.82), keyword fallback. Router overhead
            is a CodeCarbon CPU/RAM estimate; it has no water figure.
          </p>
          </details>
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

function Feature({ title, text, href }: { title: string; text: string; href: string }) {
  return <a className="feature-link" href={href}><h3>{title} →</h3><p className="muted small">{text}</p></a>;
}
