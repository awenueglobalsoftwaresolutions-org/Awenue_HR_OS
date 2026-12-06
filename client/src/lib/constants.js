export const CATEGORIES = [
  { value: 'FULL_TIME', label: 'Full-time' },
  { value: 'PART_TIME', label: 'Part-time' },
  { value: 'CONTRACT', label: 'Contract' },
  { value: 'INTERN', label: 'Intern' },
  { value: 'CONSULTANT', label: 'Consultant' },
];
export const categoryLabel = (v) => CATEGORIES.find((c) => c.value === v)?.label ?? v;
export const GENDERS = ['Female', 'Male', 'Other', 'Prefer not to say'];
export const fullName = (e) => (e ? `${e.firstName} ${e.lastName}` : '—');
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const inputCls = 'input';
