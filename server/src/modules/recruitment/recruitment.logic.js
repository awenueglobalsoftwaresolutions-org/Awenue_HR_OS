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
