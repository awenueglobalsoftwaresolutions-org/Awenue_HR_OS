// "Today" must follow the company's timezone, not UTC: for India, UTC lags by 5h30 and gives the wrong date after midnight.
let companyTz;
export const setCompanyTimezone = (tz) => { companyTz = tz || undefined; };

const fmt = () => new Intl.DateTimeFormat('en-CA', { timeZone: companyTz, year: 'numeric', month: '2-digit', day: '2-digit' });
export const todayISO = () => fmt().format(new Date());          // YYYY-MM-DD
export const monthISO = () => todayISO().slice(0, 7);             // YYYY-MM
