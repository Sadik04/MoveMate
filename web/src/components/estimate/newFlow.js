import { EMPTY_DETAILS } from './MoveDetails.jsx';
import { dhakaDate } from '../../format.js';

export const newFlow = () => ({
  step: 'details',
  details: { ...EMPTY_DETAILS, heavyItems: {} },
  estimate: null,
  moveDate: dhakaDate(1),
  sort: 'best',
  agencies: null,
  agenciesLoading: false,
  selected: null,
  booking: null,
});
