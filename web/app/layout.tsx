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
            <a href="/" className="logo"><span className="logo-mark"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 2v12M3 8h9m0 0V4m0 4v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /><circle cx="3" cy="2" r="1.5" fill="currentColor" /><circle cx="12" cy="4" r="1.5" fill="currentColor" /><circle cx="12" cy="12" r="1.5" fill="currentColor" /></svg></span>EcoHarness</a>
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
