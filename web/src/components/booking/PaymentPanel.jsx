import { useState } from 'react';
import { payBooking } from '../../api.js';
import { taka } from '../../format.js';

// Screen C8 - Payment (PB-06). Sandbox: no real money moves.
const METHODS = [
  ['bkash', 'bKash', 'Mobile wallet'],
  ['nagad', 'Nagad', 'Mobile wallet'],
  ['card', 'Debit / credit card', 'Visa, Mastercard'],
  ['cash_on_delivery', 'Cash on delivery', 'Pay everything on moving day'],
];

export default function PaymentPanel({ booking, token, onPaid, onLater }) {
  const [method, setMethod] = useState('bkash');
  const [form, setForm] = useState({ walletNumber: '', pin: '', cardNumber: '', expiry: '', cvc: '' });
  const [fields, setFields] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setFields((f) => ({ ...f, [k]: undefined }));
  };
  const wallet = method === 'bkash' || method === 'nagad';
  const amount = method === 'cash_on_delivery' ? booking.totalPrice : booking.advanceAmount;

  async function pay(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setFields({});
    const body = { method };
    if (wallet) Object.assign(body, { walletNumber: form.walletNumber, pin: form.pin });
    if (method === 'card') Object.assign(body, { cardNumber: form.cardNumber, expiry: form.expiry, cvc: form.cvc });
    try {
      const { booking: updated } = await payBooking(booking.id, body, token);
      onPaid(updated);
    } catch (err) {
      setFields(err.fields || {});
      setError(err.status === 402 ? `Payment failed: ${err.message} Your booking is saved; try again or choose another method.` : err.message);
      setBusy(false);
    }
  }

  const field = (key, label, props) => (
    <label className="field">
      <span>{label}</span>
      <input value={form[key]} onChange={set(key)} aria-invalid={Boolean(fields[key])} {...props} />
      {fields[key] && <small className="field-error">{fields[key]}</small>}
    </label>
  );

  return (
    <form className="card estimate-card" onSubmit={pay} noValidate>
      <div className="card-head">
        <div>
          <h2>Payment</h2>
          <p className="muted">Screen C8 · Booking {booking.bookingNo} · {booking.agency.name}</p>
        </div>
        {onLater && <button type="button" className="btn btn-ghost" onClick={onLater}>Pay later</button>}
      </div>

      <div className="pay-amount">
        <span>{method === 'cash_on_delivery' ? 'Pay on moving day' : 'Advance to pay now (20%)'}</span>
        <strong>{taka(amount)}</strong>
        {method !== 'cash_on_delivery' && <small>Remaining {taka(booking.totalPrice - booking.advanceAmount)} on moving day</small>}
      </div>

      {error && <div className="alert" role="alert">{error}</div>}

      <div className="methods" role="radiogroup" aria-label="Payment method">
        {METHODS.map(([id, label, hint]) => (
          <button key={id} type="button" role="radio" aria-checked={method === id}
            className={`method${method === id ? ' selected' : ''}`} onClick={() => { setMethod(id); setFields({}); setError(''); }}>
            <span className="radio-dot" />
            <span><strong>{label}</strong><small>{hint}</small></span>
          </button>
        ))}
      </div>

      {wallet && (
        <div className="two-col">
          {field('walletNumber', `${method === 'bkash' ? 'bKash' : 'Nagad'} number`, { type: 'tel', placeholder: '017XXXXXXXX' })}
          {field('pin', 'PIN', { type: 'password', inputMode: 'numeric', maxLength: 5, placeholder: '•••••' })}
        </div>
      )}
      {method === 'card' && (
        <>
          {field('cardNumber', 'Card number', { inputMode: 'numeric', placeholder: '4242 4242 4242 4242', autoComplete: 'off' })}
          <div className="two-col">
            {field('expiry', 'Expiry (MM/YY)', { placeholder: '12/30', autoComplete: 'off' })}
            {field('cvc', 'CVC', { inputMode: 'numeric', maxLength: 4, placeholder: '123', autoComplete: 'off' })}
          </div>
        </>
      )}

      {method !== 'cash_on_delivery' && (
        <div className="sandbox-hint">
          <strong>Sandbox mode, no real money is charged.</strong>
          {wallet
            ? <> Use any valid number with PIN <code>12345</code>. PIN <code>00000</code> simulates low balance.</>
            : <> Test card <code>4242 4242 4242 4242</code> is approved; <code>4000 0000 0000 0002</code> is declined. Any future expiry and any 3-digit CVC.</>}
        </div>
      )}

      <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
        {busy ? 'Processing…' : method === 'cash_on_delivery' ? 'Confirm with cash on delivery' : `Pay ${taka(amount)}`}
      </button>
    </form>
  );
}
