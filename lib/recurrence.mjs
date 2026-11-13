const window = {};
(function () {
  const validDate = (value) =>
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value + 'T12:00Z')) &&
    new Date(value + 'T12:00Z').toISOString().slice(0, 10) === value;
  const frequency = (event) => event.recurrence || (event.weekdays?.length ? 'weekly' : 'none');
  function occurs(event, date) {
    if (
      event._trash ||
      !validDate(date) ||
      date < event.date ||
      (event.repeat_until && date > event.repeat_until) ||
      (event.excluded_dates || []).includes(date)
    )
      return false;
    const kind = frequency(event);
    if (kind === 'monthly') return date.slice(8) === event.date.slice(8);
    if (kind === 'weekly')
      return (event.weekdays || []).includes(new Date(date + 'T12:00Z').getUTCDay());
    return date === event.date;
  }
  function validate(data) {
    const recurrence = data.recurrence ?? (data.weekdays?.length ? 'weekly' : 'none'),
      repeat_until = data.repeat_until || '';
    if (!['none', 'weekly', 'monthly'].includes(recurrence))
      throw Error('Escolhe uma repetição válida.');
    if (repeat_until && (!validDate(repeat_until) || repeat_until < data.date))
      throw Error('A data de fim da repetição deve ser igual ou posterior à data do compromisso.');
    if (recurrence === 'weekly' && (!Array.isArray(data.weekdays) || !data.weekdays.length))
      throw Error('Escolhe pelo menos um dia da semana.');
    return {
      recurrence,
      repeat_until: recurrence === 'none' ? '' : repeat_until,
      weekdays: recurrence === 'weekly' ? [...new Set(data.weekdays)] : [],
    };
  }
  window.VQRecurrence = { occurs, validate, frequency };
})();

export const { occurs, validate: validateRecurrence, frequency } = window.VQRecurrence;
