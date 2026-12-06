'use client';
// A term with a small "?" that explains it in plain words. Opens on hover, keyboard focus or tap;
// Escape or a second tap closes it. Text comes from lib/glossary.ts.
import { useId, useState } from 'react';
import { GLOSSARY, TermKey } from '../lib/glossary';

export default function Term({ k, children }: { k: TermKey; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className={`term${open ? ' open' : ''}`} onMouseLeave={() => setOpen(false)}>
      {children}
      <button type="button" className="term-q" aria-label={`What does this mean${typeof children === 'string' ? `: ${children}` : ''}?`}
        aria-expanded={open} aria-describedby={id}
        onClick={() => setOpen((o) => !o)} onBlur={() => setOpen(false)}
        onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>?</button>
      <span role="tooltip" id={id} className="term-tip">{GLOSSARY[k]}</span>
    </span>
  );
}

// One line that explains the three footprint units, shown above tables that use them.
export function UnitsKey({ extra }: { extra?: React.ReactNode }) {
  return (
    <p className="tiny" style={{ margin: '4px 0 0' }}>
      Per request: <Term k="wh">Wh = electricity</Term> · <Term k="gco2e">gCO2e = greenhouse gas</Term> · <Term k="ml">mL = water</Term>
      {extra}
    </p>
  );
}
