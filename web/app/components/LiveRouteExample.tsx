'use client';

import { useEffect, useState } from 'react';
import { RouteRes, fmt, getJson } from '../lib/api';
import ApiError from './ApiError';
import Waterfall from './Waterfall';

const PROMPT = 'Write a Python function that merges two sorted lists';

// One real request makes the landing page demonstrate the product rather than
// only quoting aggregate savings. It is not written to the usage ledger (?log=false).
export default function LiveRouteExample() {
  const [res, setRes] = useState<RouteRes | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    getJson<RouteRes>('/route?log=false', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: PROMPT, quality_retention: 0.9, max_ttft_s: 10 }),
    }).then(setRes).catch((e) => setErr(String(e)));
  }, []);

  if (err) return <ApiError error={err} />;
  if (!res) return <div className="card"><p className="muted" style={{ margin: 0 }}>Routing a live example…</p></div>;

  return (
    <div className="route-example" aria-label="Live routed example">
      <div className="card">
        <h2 style={{ fontSize: '1.35rem' }}>One prompt. One explainable route.</h2>
        <p className="tiny">Example prompt · 90% quality floor · 10 s TTFT limit</p>
        <blockquote className="example-prompt">{PROMPT}</blockquote>
        <dl className="route-result">
          <div><dt>Chosen model</dt><dd>{res.route.route_id}</dd></div>
          <div><dt>Reasoning effort</dt><dd>{res.route.reasoning_effort}</dd></div>
          <div><dt>Host</dt><dd>{res.route.Host}</dd></div>
          <div><dt>Quality</dt><dd>{fmt(res.route.quality, 2)} <span className="muted">vs {fmt(res.baseline.quality, 2)} baseline</span></dd></div>
          <div><dt>Decision time</dt><dd>{fmt(res.router_latency_ms, 2)} ms <span className="muted">· no LLM call</span></dd></div>
        </dl>
        <a className="small" href="/playground/">Try your own prompt →</a>
      </div>
      <Waterfall res={res} />
    </div>
  );
}
