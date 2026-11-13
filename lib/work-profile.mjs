export const employmentOptions = [
  'Full-time',
  'Part-time',
  'Trabalhador independente',
  'Trabalho ocasional / por contrato',
  'Trabalho sazonal',
  'Reformado/a',
  'Desempregado/a',
  'Estudante',
  'Doméstico/a',
  'Prefiro não indicar',
];
export function validateEmployment(value) {
  if (!employmentOptions.includes(value)) throw Error('Escolha a sua situação profissional.');
  return value;
}
const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const validTime = (t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
export function validatePeriods(value) {
  if (!Array.isArray(value) || !value.length || value.length > 28)
    throw Error('Indique pelo menos um dia e o respetivo horário.');
  const periods = value
    .map((p) => {
      if (
        !p ||
        !Number.isInteger(p.day) ||
        p.day < 0 ||
        p.day > 6 ||
        !validTime(p.start) ||
        !(validTime(p.end) || p.end === '24:00') ||
        minutes(p.start) >= minutes(p.end)
      )
        throw Error('Indique uma hora de início e fim válida em cada dia.');
      return { day: p.day, start: p.start, end: p.end };
    })
    .sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  if ([0, 1, 2, 3, 4, 5, 6].some((day) => periods.filter((p) => p.day === day).length > 4))
    throw Error('Pode indicar até quatro períodos por dia.');
  for (let i = 1; i < periods.length; i++)
    if (
      periods[i].day === periods[i - 1].day &&
      minutes(periods[i].start) < minutes(periods[i - 1].end)
    )
      throw Error('Os períodos do mesmo dia não podem sobrepor-se.');
  return periods;
}
export function weeklySchedule(value, previous = {}) {
  const periods = validatePeriods(value);
  return {
    ...previous,
    instant: previous.instant ?? true,
    weekdays: [...new Set(periods.map((p) => p.day))],
    start: periods.reduce((s, p) => (p.start < s ? p.start : s), '23:59'),
    end: periods.reduce((s, p) => (p.end > s ? p.end : s), '00:00'),
    daysOff: previous.daysOff || [],
    breakStart: '',
    breakEnd: '',
    fallbackMinutes: previous.fallbackMinutes ?? 120,
    periods,
  };
}
export function withinWeeklySchedule(p, b) {
  if (!p.schedule?.periods) return true;
  const day = new Date(b.date + 'T12:00:00Z').getUTCDay(),
    start = minutes(b.time || ''),
    end = start + Number(b.duration || 0);
  return (
    Number.isFinite(start) &&
    Number(b.duration) > 0 &&
    p.schedule.periods.some(
      (r) => r.day === day && start >= minutes(r.start) && end <= minutes(r.end),
    )
  );
}
