function parseCron(expr: string) {
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5) return;
  const sets: Set<number>[] = [];
  const bounds = [
    [0, 59],
    [0, 23],
    [1, 31],
    [1, 12],
    [0, 7],
  ] as const;
  for (const [index, [min, max]] of bounds.entries()) {
    const values = new Set<number>();
    for (const part of fields[index]!.split(',')) {
      const match = /^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/.exec(part);
      if (!match || (match[1] === '*' && match[2])) return;
      const start = match[1] === '*' ? min : Number(match[1]);
      const end = Number(match[2] ?? (match[1] === '*' || match[3] ? max : start));
      const step = Number(match[3] ?? 1);
      if (start < min || start > end || end > max || step < 1 || !Number.isSafeInteger(step)) return;
      for (let v = start; v <= end; v += step) values.add(index === 4 && v === 7 ? 0 : v);
    }
    sets.push(values);
  }
  return { sets, fields };
}
export function isValidCronExpression(expr: string) {
  return !!parseCron(expr);
}
function formatter(timeZone: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  });
}
export function matchesCronAt(expr: string, date: Date, timezone: string) {
  const parsed = parseCron(expr);
  if (!parsed || !Number.isFinite(date.getTime())) return false;
  try {
    const parts = Object.fromEntries(
      formatter(timezone)
        .formatToParts(date)
        .map((p) => [p.type, Number(p.value)]),
    );
    const dow = new Date(Date.UTC(parts['year']!, parts['month']! - 1, parts['day'])).getUTCDay();
    const { sets, fields } = parsed;
    const domOk = sets[2]!.has(parts['day']!),
      dowOk = sets[4]!.has(dow);
    // Cron uses OR when both day fields are restricted.
    return (
      sets[0]!.has(parts['minute']!) &&
      sets[1]!.has(parts['hour']!) &&
      sets[3]!.has(parts['month']!) &&
      (fields[2]!.startsWith('*') || fields[4]!.startsWith('*') ? domOk && dowOk : domOk || dowOk)
    );
  } catch {
    return false;
  }
}
