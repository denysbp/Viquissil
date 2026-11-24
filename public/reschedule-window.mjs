const lisbonTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

export function canReschedule(slot, now = Date.now()) {
  const local = slot.date + ' ' + slot.time;
  const utc = Date.parse(slot.date + 'T' + slot.time + ':00Z');
  if (!Number.isFinite(utc)) return false;
  // Lisbon uses UTC or UTC+1. Choose the earlier occurrence during the autumn overlap.
  const instant = [utc - 3600000, utc].find(t => lisbonTime.format(t) === local);
  return instant !== undefined && instant - now >= 48 * 3600000;
}
