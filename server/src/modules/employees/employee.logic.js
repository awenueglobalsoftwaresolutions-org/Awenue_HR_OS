// Pure employee rules (no database).

// Fields that make a profile complete. Managers are optional (top-level roles have none), so they are not counted.
export const PROFILE_FIELDS = [
  ['phone', 'Phone'],
  ['address', 'Address'],
  ['dateOfBirth', 'Date of birth'],
  ['gender', 'Gender'],
  ['departmentId', 'Department'],
  ['designationId', 'Job title'],
  ['locationId', 'Location'],
];

export function completeness(emp) {
  const missing = PROFILE_FIELDS.filter(([key]) => emp[key] == null || emp[key] === '').map(([, label]) => label);
  const done = PROFILE_FIELDS.length - missing.length;
  return { percent: Math.round((done / PROFILE_FIELDS.length) * 100), missing };
}

// Empty cells in CSV exports and table cells never show "null".
export const text = (v) => (v == null ? '' : String(v));
