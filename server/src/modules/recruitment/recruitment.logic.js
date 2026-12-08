// Pure recruitment rules (no database).
const MOVES = {
  APPLIED: ['SCREENING', 'REJECTED', 'WITHDRAWN'],
  SCREENING: ['INTERVIEW', 'REJECTED', 'WITHDRAWN'],
  INTERVIEW: ['OFFER', 'REJECTED', 'WITHDRAWN'],
  OFFER: ['HIRED', 'REJECTED'],
  HIRED: [],
  REJECTED: [],
  WITHDRAWN: [],
};
export const STAGES = ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED', 'WITHDRAWN'];
export const canMoveStage = (from, to) => (MOVES[from] ?? []).includes(to);
export const canSchedule = (stage) => stage === 'INTERVIEW';
export const canHire = (stage, employeeId) => stage === 'OFFER' && !employeeId;
export const isFilled = (filledCount, openings) => filledCount >= openings;

// Structured interview scorecard: each criterion is scored 1 (poor) to 4 (excellent).
export const CRITERIA = [
  ['technical', 'Technical depth'],
  ['communication', 'Communication'],
  ['problem', 'Problem solving'],
  ['ownership', 'Ownership & culture'],
];
export const scorecardAverage = (scores) => {
  const values = Object.values(scores ?? {}).filter((n) => Number.isFinite(n));
  return values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null;
};
export const recommendation = (avg) => (avg == null ? 'No scorecard' : avg >= 3.5 ? 'Strong hire' : avg >= 2.75 ? 'Hire' : avg >= 2 ? 'Undecided' : 'No hire');

const OFFER_MOVES = { DRAFT: ['SENT', 'WITHDRAWN'], SENT: ['ACCEPTED', 'DECLINED', 'WITHDRAWN'], ACCEPTED: [], DECLINED: [], WITHDRAWN: [] };
export const canOfferMove = (from, to) => (OFFER_MOVES[from] ?? []).includes(to);
