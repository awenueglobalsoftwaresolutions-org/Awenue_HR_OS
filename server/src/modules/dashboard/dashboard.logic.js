const DAY_MS = 24 * 60 * 60 * 1000;

function dateOnly(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function anniversaryDate(year, month, day) {
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(day, lastDay));
}

export function daysUntil(date, fromDate) {
  return Math.round((dateOnly(date) - dateOnly(fromDate)) / DAY_MS);
}

export function nextOccurrence(month, day, today) {
  const start = dateOnly(today);
  const year = new Date(start).getUTCFullYear();
  let nextDate = anniversaryDate(year, month - 1, day);

  if (nextDate < start) {
    nextDate = anniversaryDate(year + 1, month - 1, day);
  }

  return new Date(nextDate);
}

export function yearsOn(joiningDate, occurrenceDate) {
  return new Date(occurrenceDate).getUTCFullYear() - new Date(joiningDate).getUTCFullYear();
}

export function greetingFor(date = new Date(), timeZone = 'UTC') {
  const hour = Number(new Intl.DateTimeFormat('en', {
    hour: 'numeric',
    hourCycle: 'h23',
    timeZone,
  }).format(date));
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function upcomingWorkAnniversaries(employees, today, days = 30) {
  const start = dateOnly(today);
  const end = start + days * DAY_MS;
  const todayDate = new Date(start);
  const currentYear = todayDate.getUTCFullYear();

  return employees.flatMap((employee) => {
    const joiningDate = new Date(employee.joiningDate);
    const month = joiningDate.getUTCMonth();
    const day = joiningDate.getUTCDate();
    let years = currentYear - joiningDate.getUTCFullYear();
    let nextDate = anniversaryDate(currentYear, month, day);

    if (nextDate < start) {
      years += 1;
      nextDate = anniversaryDate(currentYear + 1, month, day);
    }
    if (years < 1 || nextDate > end) return [];

    return [{
      id: employee.id,
      firstName: employee.firstName,
      lastName: employee.lastName,
      joiningDate: employee.joiningDate,
      years,
      daysUntil: Math.round((nextDate - start) / DAY_MS),
    }];
  }).sort((a, b) => a.daysUntil - b.daysUntil || a.lastName.localeCompare(b.lastName));
}
