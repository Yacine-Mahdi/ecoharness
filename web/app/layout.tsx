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
            <a href="/" className="logo"><span className="logo-mark">◆</span>EcoHarness</a>
            <nav className="nav">
              <a href="/playground/">Playground</a>
              <a href="/dashboard/">Dashboard</a>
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
