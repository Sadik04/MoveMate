import { useEffect, useState } from 'react';
import { createEstimate, getAgencies, getCatalog } from '../../api.js';
import { taka, prettyDate } from '../../format.js';
import MoveDetails from './MoveDetails.jsx';
import EstimateResult from './EstimateResult.jsx';
import AgencyList from './AgencyList.jsx';

const STEPS = [['details', 'Move details'], ['result', 'Estimate'], ['agencies', 'Movers']];

/**
 * Guest-friendly estimate flow: C4 move details -> C5 estimate -> C6 movers.
 * The flow state lives in App, so it survives logging in when the user presses Select.
 */
export default function EstimateFlow({ flow, setFlow, session, onSelectAgency, onExit }) {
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

      {flow.selected && (
        <div className="booking-note" role="status">
          <div>
            <strong>Selected: {flow.selected.name} · {taka(flow.selected.price)} · {prettyDate(flow.moveDate)}</strong>
            <p>
              {!session && 'Log in to book.'}
              {session && session.user.role === 'customer' &&
                `Logged in as ${session.user.fullName}. Your estimate and choice are saved; the booking form (C7) and payment arrive in Sprint 3.`}
              {session && session.user.role !== 'customer' && 'Only customer accounts can book a move.'}
            </p>
          </div>
          <button type="button" className="btn btn-ghost" onClick={() => update({ selected: null })}>Choose another</button>
        </div>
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
    </div>
  );
}
