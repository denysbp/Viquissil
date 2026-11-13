(() => {
  const courses = [
      'Tranças e Twist soltas com postiço',
      'Locs',
      'Tranças de homem',
      'Corridas / viradas com postiço',
      'Unhas',
      'Cílios',
      'Tissagem',
      'Penteado elaborado',
    ],
    price = 20000,
    hours = 10,
    capacity = 5,
    minimum = 2;
  const cutoff = '2026-11-10',
    bookingStart = '2026-11-01',
    bookingEnd = '2026-11-30',
    blockedDates = ['2026-12-24', '2026-12-25'];
  // New workshop registrations are paid. Existing free bookings retain their saved price.
  const promotion = () => false;
  const fee = (date = new Date()) => (promotion(date) ? 0 : price);
  const day = (d) => new Date(d + 'T12:00:00Z').getUTCDay();
  const weekend = (d) =>
    /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    !isNaN(Date.parse(d + 'T12:00:00Z')) &&
    [0, 6].includes(day(d));
  const bookable = (d) =>
    weekend(d) && d >= bookingStart && d <= bookingEnd && !blockedDates.includes(d);
  const available = (a, date) =>
    a.dates.includes(date) || a.days.includes(day(date) === 6 ? 'Sábado' : 'Domingo');
  function metrics(apps, sessions, today = new Date().toISOString().slice(0, 10)) {
    const done = sessions.filter((s) => s.status === 'Concluída'),
      learned = done.reduce((n, s) => n + s.students.length, 0);
    if (!done.length) return { learned: 0, month: 0, day: 0, weekend: 0, period: null };
    const first = done.map((s) => s.date).sort()[0],
      start = new Date(first + 'T12:00:00Z'),
      end = new Date(today + 'T12:00:00Z');
    const months =
      (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
      end.getUTCMonth() -
      start.getUTCMonth() +
      1;
    const days = Math.floor((end - start) / 86400000) + 1,
      weekends = new Set();
    for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
      if ([0, 6].includes(d.getUTCDay())) {
        const sat = new Date(d);
        if (d.getUTCDay() === 0) sat.setUTCDate(sat.getUTCDate() - 1);
        weekends.add(sat.toISOString().slice(0, 10));
      }
    }
    return {
      learned,
      month: learned / months,
      day: learned / days,
      weekend: learned / (weekends.size || 1),
      period: first,
    };
  }
  window.VQWorkshop = {
    start: '08:00',
    end: '18:00',
    courses,
    price,
    hours,
    capacity,
    minimum,
    cutoff,
    bookingStart,
    bookingEnd,
    blockedDates,
    promotion,
    fee,
    weekend,
    bookable,
    available,
    metrics,
  };
})();
