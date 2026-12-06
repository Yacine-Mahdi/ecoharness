'use client';
// Layered SVG of GET /graph: task -> benchmark -> route -> host -> hardware.
// No graph lib needed: 5 fixed columns, one row per node, chosen path highlighted.
import { useEffect, useState } from 'react';
import { getJson } from '../lib/api';

type GNode = { id: string; kind: string; label: string };
type GLink = { source: string; target: string };
type Graph = { nodes: GNode[]; links: GLink[] };

const COLS: Record<string, number> = { task: 70, benchmark: 310, route: 620, host: 900, hardware: 1020 };
const ROW = 18;

export default function DecisionGraph({ task, routeId, baselineId, host, hardware }: {
  task?: string; routeId?: string; baselineId?: string; host?: string; hardware?: string;
}) {
  const [g, setG] = useState<Graph | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    getJson<Graph>('/graph').then(setG).catch(() => setUnavailable(true));
  }, []);
  if (unavailable) return <p className="error" role="alert">Decision graph unavailable</p>;
  if (!g) return <p className="tiny">Loading decision graph…</p>;

  const byKind: Record<string, GNode[]> = {};
  for (const n of g.nodes) (byKind[n.kind] ??= []).push(n);
  const H = Math.max(...Object.values(byKind).map((a) => a.length)) * ROW + 40;
  const pos = new Map<string, { x: number; y: number }>();
  for (const [kind, nodes] of Object.entries(byKind)) {
    const offset = (H - 40 - nodes.length * ROW) / 2; // centre short columns
    nodes.forEach((n, i) => pos.set(n.id, { x: COLS[kind], y: 30 + offset + i * ROW }));
  }

  // Highlight the decided path: task -> its benchmark -> chosen route -> host -> hardware.
  const hi = new Set<string>();
  const hiLinks = new Set<string>();
  const mark = (a?: string, b?: string) => {
    if (!a || !b) return;
    hi.add(a); hi.add(b); hiLinks.add(`${a}|${b}`);
  };
  if (task) {
    const tid = `task:${task}`;
    const bench = g.links.find((l) => l.source === tid)?.target;
    mark(tid, bench);
    const rid = routeId ? `route:${routeId}` : undefined;
    mark(bench, rid);
    const hid = host ? `host:${host}` : undefined;
    mark(rid, hid);
    mark(hid, hardware ? `hw:${hardware}` : undefined);
  }

  return (
    <div style={{ overflowX: 'auto' }}>
      <p className="tiny graph-scroll-hint">Scroll sideways to explore all routes →</p>
      <svg viewBox={`0 0 1140 ${H}`} width={1140} height={H} role="img" aria-label="Decision graph">
        {g.links.map((l) => {
          const s = pos.get(l.source), t = pos.get(l.target);
          if (!s || !t) return null;
          const on = hiLinks.has(`${l.source}|${l.target}`);
          return <line key={`${l.source}|${l.target}`} x1={s.x} y1={s.y} x2={t.x} y2={t.y}
            stroke={on ? '#008a17' : '#b9c4bb'} strokeWidth={on ? 2 : 0.6} opacity={on ? 1 : 0.35} />;
        })}
        {g.nodes.map((n) => {
          const p = pos.get(n.id)!;
          const chosen = routeId === n.id.slice(6) && n.kind === 'route';
          const base = baselineId === n.id.slice(6) && n.kind === 'route';
          const color = chosen ? '#008a17' : base ? '#c62828' : hi.has(n.id) ? '#0a7d2c' : '#56635a';
          return (
            <g key={n.id}>
              {hi.has(n.id) && <rect x={p.x + 6} y={p.y - 8} width={n.label.length * (n.kind === 'route' ? 6 : 7) + 6} height={15} rx={3} fill="#fff" />}
              <circle cx={p.x} cy={p.y} r={chosen || base ? 5 : 3.5} fill={color} />
              <text x={p.x + 8} y={p.y + 3.5} fontSize={n.kind === 'route' ? 10 : 12}
                fill={color} fontWeight={chosen || base ? 700 : 400}
                stroke="#fff" strokeWidth={3} paintOrder="stroke">{n.kind === 'task' ? n.label.replace('_', ' ') : n.label}</text>
            </g>
          );
        })}
      </svg>
      <div className="legend" style={{ marginTop: 8 }}>
        <span><i style={{ background: '#008a17' }} />Path EcoHarness chose</span>
        <span><i style={{ background: '#c62828' }} />Baseline: GPT-5 (high)</span>
        <span><i style={{ background: '#b9c4bb' }} />Other options in the dataset</span>
      </div>
    </div>
  );
}
