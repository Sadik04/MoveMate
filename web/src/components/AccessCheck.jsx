import { useState } from 'react';
import { api } from '../api.js';

// Demo panel for the Sprint Review: calls every role's endpoint with the current
// token. Your own role returns 200; the others must return 403 Forbidden.
const ENDPOINTS = [
  ['Customer', '/api/customer/home'],
  ['Agency', '/api/agency/dashboard'],
  ['Driver', '/api/driver/jobs'],
  ['Admin', '/api/admin/overview'],
];

export default function AccessCheck({ token }) {
  const [results, setResults] = useState({});
  const [running, setRunning] = useState(false);

  async function runAll() {
    setRunning(true);
    const next = {};
    for (const [, path] of ENDPOINTS) {
      try {
        await api(path, { token });
        next[path] = { status: 200, message: 'Allowed' };
      } catch (err) {
        next[path] = { status: err.status, message: err.message };
      }
    }
    setResults(next);
    setRunning(false);
  }

  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h3>Role-based access check</h3>
          <p className="muted">Calls each role’s API with your token. Only your own role should be allowed.</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={runAll} disabled={running}>
          {running ? 'Checking…' : 'Run check'}
        </button>
      </div>
      <table className="table">
        <thead>
          <tr><th>Role area</th><th>Endpoint</th><th>Result</th></tr>
        </thead>
        <tbody>
          {ENDPOINTS.map(([label, path]) => {
            const r = results[path];
            return (
              <tr key={path}>
                <td><strong>{label}</strong></td>
                <td><code>GET {path}</code></td>
                <td>
                  {r ? (
                    <span className={`status ${r.status === 200 ? 'ok' : 'denied'}`} title={r.message}>
                      {r.status === 200 ? '200 Allowed' : `${r.status} ${r.status === 403 ? 'Forbidden' : r.message}`}
                    </span>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
