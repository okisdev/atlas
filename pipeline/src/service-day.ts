export function serviceDay(date: string, offset: number) {
  return new Date(Date.parse(date) + offset * 86400000).toISOString().slice(0, 10);
}

export function serviceTime(timezone: string, now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return {
    day: [parts.year, parts.month, parts.day].join('-'),
    minute: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

export function serviceClock(minutes: number) {
  const m = Math.floor(minutes);
  const day = Math.floor(m / 1440);
  const within = m - day * 1440;
  return (
    String(Math.floor(within / 60)).padStart(2, '0') +
    ':' +
    String(within % 60).padStart(2, '0') +
    (day ? ' ' + (day > 0 ? '+' : '') + day : '')
  );
}
