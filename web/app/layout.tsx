import './globals.css';

export const metadata = {
  title: 'EcoHarness: the sustainability-aware LLM router',
  description: 'Route every LLM request to the lowest-footprint model, effort and host that still meets your quality bar.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="header">
          <div className="container">
            <a href="/" className="logo"><svg className="logo-mark" width="28" height="28" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" fill="#0A7D2C" /><path d="M26 74 C 26 40, 50 24, 78 22 C 78 52, 60 76, 26 74 Z" fill="#FFFFFF" /><path d="M26 74 L 70 30" stroke="#0A7D2C" strokeWidth="4" strokeLinecap="round" /><path d="M44 56 L 44 40 M52 48 L 64 48 M38 62 L 52 62" stroke="#0A7D2C" strokeWidth="3" strokeLinecap="round" /><circle cx="44" cy="40" r="3.5" fill="#0A7D2C" /><circle cx="64" cy="48" r="3.5" fill="#0A7D2C" /><circle cx="52" cy="62" r="3.5" fill="#0A7D2C" /></svg><span><span style={{ color: 'var(--brand)' }}>Eco</span>Harness</span></a>
            <nav className="nav">
              <a href="/playground/">Playground</a>
              <a href="/dashboard/">Dashboard</a>
              <a href="/budget/">Budget</a>
              <a href="/evaluation/">Evaluation</a>
              <a href="/#api">API</a>
            </nav>
            <a href="/playground/" className="btn btn-primary">Try it</a>
          </div>
        </header>
        {children}
        <footer className="footer">
          <div className="container tiny">
            <span>EcoHarness · MIT licence · footprint figures from the MindShift 3.0 environmental dataset (estimates).</span>
            <span><a href="https://github.com/Yacine-Mahdi/ecoharness">GitHub</a></span>
          </div>
        </footer>
      </body>
    </html>
  );
}
