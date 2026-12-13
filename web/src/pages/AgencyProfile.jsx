import { useEffect, useState } from 'react';
import { getAgencyProfile, getAgencyReviews, openDocument, updateAgencyProfile, uploadDocument } from '../api.js';
import Stars from '../components/Stars.jsx';

// Screen A5 - Agency profile & verification documents (PB-08)
const VERIFY = { verified: ['Verified', 'ok'], pending: ['Pending verification', 'warn'], rejected: ['Rejected', 'denied'] };
const MAX_BYTES = 5 * 1024 * 1024;

function toBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export default function AgencyProfile({ token }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [fields, setFields] = useState({});
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [uploading, setUploading] = useState(false);
  const [reviews, setReviews] = useState(null);

  async function load() {
    try {
      const d = await getAgencyProfile(token);
      setData(d);
      getAgencyReviews(d.profile.id).then(setReviews).catch(() => setReviews(null));
      setForm({
        name: d.profile.name, phone: (d.profile.phone || '').replace('+880', '0'), address: d.profile.address || '',
        serviceAreas: d.profile.serviceAreas, baseArea: d.profile.baseArea || '',
      });
    } catch (err) {
      setError(err.message);
    }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [token]);

  const flash = (msg) => { setSaved(msg); setTimeout(() => setSaved(''), 3000); };

  async function save(e) {
    e.preventDefault();
    setFields({});
    setError('');
    try {
      await updateAgencyProfile(form, token);
      flash('Profile saved.');
      load();
    } catch (err) {
      setFields(err.fields || {});
      setError(err.message);
    }
  }

  async function upload(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_BYTES) { setError('The file must be 5 MB or smaller.'); return; }
    setUploading(true);
    setError('');
    try {
      await uploadDocument({ fileName: file.name, mimeType: file.type, dataBase64: await toBase64(file) }, token);
      flash(`${file.name} uploaded.`);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  if (!data || !form) return error ? <div className="alert">{error}</div> : <p className="muted">Loading profile…</p>;
  const [vLabel, vTone] = VERIFY[data.profile.verificationStatus];
  const toggleZone = (z) => setForm((f) => ({
    ...f, serviceAreas: f.serviceAreas.includes(z) ? f.serviceAreas.filter((x) => x !== z) : [...f.serviceAreas, z],
  }));

  return (
    <>
      <div className="page-head">
        <h1>Agency profile</h1>
        <p className="muted">Screen A5 · <span className={`status ${vTone}`}>{vLabel}</span> · ★ {data.profile.rating.toFixed(1)} ({data.profile.ratingCount} reviews)</p>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      {saved && <div className="notice" role="status">{saved}</div>}

      <form className="card" onSubmit={save} noValidate>
        <div className="two-col">
          <label className="field">
            <span>Agency name</span>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-invalid={Boolean(fields.name)} />
            {fields.name && <small className="field-error">{fields.name}</small>}
          </label>
          <label className="field">
            <span>Phone</span>
            <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} aria-invalid={Boolean(fields.phone)} />
            {fields.phone && <small className="field-error">{fields.phone}</small>}
          </label>
        </div>
        <label className="field">
          <span>Office address</span>
          <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} aria-invalid={Boolean(fields.address)} />
          {fields.address && <small className="field-error">{fields.address}</small>}
        </label>
        <label className="field">
          <span>Trucks start from (used to find the nearest mover)</span>
          <select value={form.baseArea} onChange={(e) => setForm({ ...form, baseArea: e.target.value })} aria-invalid={Boolean(fields.baseArea)}>
            <option value="">Choose an area…</option>
            {data.options.areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          {fields.baseArea && <small className="field-error">{fields.baseArea}</small>}
        </label>
        <div className="field">
          <span>Service areas</span>
          <div className="demo-chips">
            {data.options.serviceZones.map((z) => (
              <button key={z} type="button" className={`chip${form.serviceAreas.includes(z) ? ' chip-on' : ''}`} aria-pressed={form.serviceAreas.includes(z)} onClick={() => toggleZone(z)}>{z}</button>
            ))}
          </div>
          {fields.serviceAreas && <small className="field-error">{fields.serviceAreas}</small>}
        </div>
        <button type="submit" className="btn btn-primary">Save profile</button>
      </form>

      <section className="card">
        <div className="card-head">
          <div>
            <h3>Verification documents</h3>
            <p className="muted">Upload your trade licence (PDF, JPG or PNG, max 5 MB). The Super Admin reviews it (Sprint 6).</p>
          </div>
          <label className="btn btn-secondary upload-btn">
            {uploading ? 'Uploading…' : 'Upload trade licence'}
            <input type="file" accept="application/pdf,image/jpeg,image/png" onChange={upload} disabled={uploading} hidden />
          </label>
        </div>
        <table className="table">
          <thead><tr><th>File</th><th>Size</th><th>Uploaded</th><th /></tr></thead>
          <tbody>
            {data.profile.documents.map((d) => (
              <tr key={d.id}>
                <td><strong>{d.fileName}</strong></td>
                <td>{Math.max(1, Math.round(d.sizeBytes / 1024))} KB</td>
                <td>{new Date(d.uploadedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                <td><button type="button" className="link-btn" onClick={() => openDocument(d.id, token).catch((err) => setError(err.message))}>View</button></td>
              </tr>
            ))}
            {data.profile.documents.length === 0 && <tr><td colSpan="4" className="muted">No documents uploaded yet.</td></tr>}
          </tbody>
        </table>
      </section>
      <section className="card">
        <div className="card-head">
          <h3>Customer reviews</h3>
          {reviews && <span className="muted">★ {reviews.agency.rating.toFixed(2)} from {reviews.agency.ratingCount} reviews</span>}
        </div>
        {reviews && reviews.reviews.length === 0 && <p className="muted">No written reviews yet. Customers can rate you after each completed move.</p>}
        <ul className="review-list">
          {(reviews?.reviews || []).map((r) => (
            <li key={r.createdAt}>
              <Stars value={r.rating} size={16} />
              <strong>{r.author}</strong>
              <small className="muted">{new Date(r.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</small>
              {r.comment && <p>{r.comment}</p>}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
