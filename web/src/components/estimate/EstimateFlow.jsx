import { useEffect, useState } from 'react';
import { createEstimate, getAgencies, getCatalog } from '../../api.js';
import { taka, prettyDate } from '../../format.js';
import MoveDetails from './MoveDetails.jsx';
import EstimateResult from './EstimateResult.jsx';
import AgencyList from './AgencyList.jsx';
import BookingForm from '../booking/BookingForm.jsx';
import PaymentPanel from '../booking/PaymentPanel.jsx';
import StageBadge from '../booking/StageBadge.jsx';

const STEPS = [['details', 'Move details'], ['result', 'Estimate'], ['agencies', 'Movers'], ['book', 'Book'], ['pay', 'Pay']];

/**
 * Guest-friendly estimate flow: C4 move details -> C5 estimate -> C6 movers.
 * The flow state lives in App, so it survives logging in when the user presses Select.
 */
export default function EstimateFlow({ flow, setFlow, session, onSelectAgency, onExit, onViewBookings }) {
  const [catalog, setCatalog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});

  const update = (patch) => setFlow((f) => ({ ...f, ...patch }));

  useEffect(() => {
    getCatalog().then(setCatalog).catch((err) => setError(err.message));
  }, []);

  // Load (or reload) the agency list when on the movers step.
  useEffect(() => {
    if (flow.step !== 'agencies' || !flow.estimate) return;
    let cancelled = false;
    update({ agenciesLoading: true });
    getAgencies(flow.estimate.id, flow.moveDate, flow.sort)
      .then((result) => !cancelled && update({ agencies: result, agenciesLoading: false }))
      .catch((err) => {
        if (cancelled) return;
        update({ agenciesLoading: false, step: 'result' });
        setFields({ date: err.fields?.date || err.message });
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow.step, flow.estimate?.id, flow.moveDate, flow.sort]);

  async function calculate() {
    setBusy(true);
    setError('');
    setFields({});
    try {
      const { estimate } = await createEstimate(flow.details, session?.token);
      update({ estimate, step: 'result', agencies: null, selected: null });
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
    } finally {
      setBusy(false);
    }
  }

  if (!catalog) {
    return <div className="card">{error ? <div className="alert">{error}</div> : <p className="muted">Loading…</p>}</div>;
  }

  const stepIndex = STEPS.findIndex(([id]) => id === flow.step);

  return (
    <div className="estimate-flow">
      <ol className="steps">
        {STEPS.map(([id, label], i) => (
          <li key={id} className={i < stepIndex ? 'done' : i === stepIndex ? 'current' : ''}>
            <span>{i + 1}</span>{label}
          </li>
        ))}
        {onExit && <li className="steps-exit"><button type="button" className="link-btn" onClick={onExit}>Close</button></li>}
      </ol>

      {flow.step === 'book' && session && session.user.role !== 'customer' && (
        <div className="alert">Only customer accounts can book a move. Log in with a customer account.</div>
      )}
      {flow.step === 'details' && (
        <MoveDetails catalog={catalog} details={flow.details} setDetails={(fn) => setFlow((f) => ({ ...f, details: fn(f.details) }))}
          onSubmit={calculate} busy={busy} error={error} fields={fields} />
      )}
      {flow.step === 'result' && flow.estimate && (
        <EstimateResult estimate={flow.estimate} moveDate={flow.moveDate}
          setMoveDate={(moveDate) => { setFields({}); update({ moveDate }); }}
          onEdit={() => update({ step: 'details' })}
          onFindMovers={() => { setFields({}); update({ step: 'agencies' }); }}
          busy={flow.agenciesLoading} dateError={fields.date} />
      )}
      {flow.step === 'agencies' && (
        <AgencyList result={flow.agencies} sort={flow.sort} loading={flow.agenciesLoading}
          onSort={(sort) => update({ sort })} onBack={() => update({ step: 'result' })}
          onSelect={onSelectAgency} selectedId={flow.selected?.id} />
      )}
      {flow.step === 'book' && flow.selected && session?.user.role === 'customer' && (
        <BookingForm flow={flow} session={session}
          onBack={() => update({ step: 'agencies', selected: null })}
          onBooked={(booking) => update({ booking, step: 'pay' })} />
      )}
      {flow.step === 'pay' && flow.booking && (
        <PaymentPanel booking={flow.booking} token={session.token}
          onLater={onViewBookings}
          onPaid={(booking) => update({ booking, step: 'done' })} />
      )}
      {flow.step === 'done' && flow.booking && (
        <section className="card estimate-card done-card">
          <div className="done-icon" aria-hidden="true">✓</div>
          <h2>Booking {flow.booking.bookingNo} confirmed</h2>
          <p className="muted">
            {flow.booking.agency.name} · {prettyDate(flow.booking.moveDate)} at {flow.booking.moveTime}
          </p>
          <StageBadge stage={flow.booking.stage} />
          <p>
            {flow.booking.paymentOption === 'cash_on_delivery'
              ? `You will pay ${taka(flow.booking.totalPrice)} in cash on moving day.`
              : `Advance of ${taka(flow.booking.payment.amount)} paid (transaction ${flow.booking.payment.transactionId}).`}
            {' '}The mover will now accept your request; you’ll see the update in My bookings.
          </p>
          <button type="button" className="btn btn-primary" onClick={onViewBookings}>View my bookings</button>
        </section>
      )}
    </div>
  );
}
