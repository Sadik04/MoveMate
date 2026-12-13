import { useCallback, useEffect, useState } from 'react';
import { getVerifications, openDocument, verify } from '../../api.js';
import { prettyDate } from '../../format.js';

const STATUS = { pending: ['Pending', 'warn'], verified: ['Verified', 'ok'], rejected: ['Rejected', 'denied'] };

// Screen S2 - Verification: agencies and drivers, their documents, Approve / Reject with reason (PB-15).
export default function AdminVerification({ token }) {
  const [type, setType] = useState('agency');
  const [status, setStatus] = useState('pending');
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState('');

  const load = useCallback(() => {
    getVerifications(type, status, token).then((d) => { setItems(d.items); setError(''); }).catch((e) => setError(e.message));
  }, [type, status, token]);
  useEffect(() => { setItems(null); load(); }, [load]);

  async function decide(item, decision) {
    try {
      await verify(type, item.id, { decision, reason }, token);
      setNotice(`${item.name} ${decision === 'approve' ? 'is now verified' : 'was rejected'}.${type === 'agency' ? (decision === 'approve' ? ' It now appears in customer matching.' : ' It no longer appears in matching.') : ''}`);
      setRejecting(null);
      setReason('');
      load();
    } catch (err) {
      setError(err.fields?.reason || err.message);
    }
  }

  return (
    <>
      <div className="page-head"><h1>Verification</h1><p className="muted">Screen S2 · Unverified agencies never appear in customer matching; unverified drivers cannot be assigned.</p></div>
      {error && <div className="alert" role="alert">{error}</div>}
      {notice && <div className="notice" role="status">{notice}</div>}
      <div className="row-between">
        <div className="sort-chips" role="tablist">
          {[['agency', 'Agencies'], ['driver', 'Drivers']].map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={type === k} className={`chip${type === k ? ' chip-on' : ''}`} onClick={() => setType(k)}>{l}</button>
          ))}
        </div>
        <div className="sort-chips">
          {['pending', 'verified', 'rejected', 'all'].map((s) => (
            <button key={s} type="button" className={`chip${status === s ? ' chip-on' : ''}`} onClick={() => setStatus(s)}>{s[0].toUpperCase() + s.slice(1)}</button>
          ))}
        </div>
      </div>

      {items && items.length === 0 && <section className="card empty"><strong>Nothing {status === 'all' ? '' : status} here.</strong></section>}
      <div className="booking-list">
        {(items || []).map((item) => (
          <article key={item.id} className="card booking">
            <div className="booking-top">
              <div>
                <h3>{item.name}</h3>
                <p className="muted">
                  {type === 'agency'
                    ? `${item.address || ''} · ${item.phone || ''}${item.contact ? ` · contact ${item.contact}` : ''} · ${item.vehicles} vehicles`
                    : `${item.email} · ${item.phone || ''} · ${item.agency || 'no agency'}`}
                </p>
              </div>
              <span className={`status ${STATUS[item.status][1]}`}>{STATUS[item.status][0]}</span>
            </div>
            <div className="booking-facts">
              {type === 'agency' ? (
                <>
                  <div><span>Service areas</span><strong>{(item.serviceAreas || []).join(', ') || '—'}</strong></div>
                  <div><span>Rating</span><strong>★ {item.rating.toFixed(1)} ({item.ratingCount})</strong></div>
                  <div><span>Registered</span><strong>{prettyDate(item.createdAt.slice(0, 10))}</strong></div>
                </>
              ) : (
                <>
                  <div><span>Driving licence</span><strong>{item.licenseNo}</strong></div>
                  <div><span>Registered</span><strong>{prettyDate(item.createdAt.slice(0, 10))}</strong></div>
                </>
              )}
            </div>
            {type === 'agency' && (
              <div className="docs">
                <span className="eyebrow">Documents</span>
                {item.documents.length === 0 && <span className="muted small">No trade licence uploaded yet.</span>}
                {item.documents.map((d) => (
                  <button key={d.id} type="button" className="chip" onClick={() => openDocument(d.id, token).catch((e) => setError(e.message))}>📄 {d.fileName}</button>
                ))}
              </div>
            )}
            {type === 'agency' && item.readiness && !item.readiness.ready && (
              <p className="warn-note">
                {item.status === 'verified' ? 'Verified, but customers can’t find it yet: ' : 'Even after approval, customers won’t find it until: '}
                {item.readiness.steps.filter((s) => !s.done && s.key !== 'verified').map((s) => s.label.toLowerCase()).join(', ') || 'it is verified'}.
              </p>
            )}
            {item.note && <p className="muted small">Reason: “{item.note}”</p>}
            {rejecting === item.id ? (
              <div className="reject-box">
                <label className="field">
                  <span>Reason for rejecting (they will see it)</span>
                  <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Trade licence has expired" autoFocus />
                </label>
                <div className="actions">
                  <button type="button" className="btn btn-danger" disabled={reason.trim().length < 5} onClick={() => decide(item, 'reject')}>Reject</button>
                  <button type="button" className="btn btn-ghost" onClick={() => setRejecting(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <div className="actions">
                {item.status !== 'verified' && <button type="button" className="btn btn-ok" onClick={() => decide(item, 'approve')}>Approve</button>}
                {item.status !== 'rejected' && <button type="button" className="btn btn-danger-outline" onClick={() => { setRejecting(item.id); setReason(''); }}>Reject…</button>}
              </div>
            )}
          </article>
        ))}
      </div>
    </>
  );
}
