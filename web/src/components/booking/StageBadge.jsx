import { STAGE } from '../../format.js';

export default function StageBadge({ stage }) {
  const [label, tone] = STAGE[stage] || [stage, 'info'];
  return <span className={`status ${tone}`}>{label}</span>;
}
