// The 4-step status stepper (C9, D4): Dispatched → Arrived at pickup → In transit → Completed.
export const STEPS = [
  ['dispatched', 'Dispatched'],
  ['arrived_at_pickup', 'Arrived at pickup'],
  ['in_transit', 'In transit'],
  ['completed', 'Completed'],
];

export default function TransitStepper({ status }) {
  const current = STEPS.findIndex(([key]) => key === status);
  return (
    <ol className="stepper" aria-label="Move progress">
      {STEPS.map(([key, label], i) => {
        const state = status === 'completed' || i < current ? 'done' : i === current ? 'current' : 'todo';
        return (
          <li key={key} className={state} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="dot">{state === 'done' ? '✓' : i + 1}</span>
            <span className="lbl">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
