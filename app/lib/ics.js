// Continuation whitespace counts toward the 75-octet physical line limit.
export function foldLine(line) {
  const encoder = new TextEncoder();
  let folded = '';
  let length = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (length + bytes > 75) {
      folded += '\r\n ';
      length = 1;
    }
    folded += char;
    length += bytes;
  }
  return folded;
}

const pad = value => String(value).padStart(2, '0');

export function makeMonthlyReminder({ day = 1, hour = 9 } = {}, now = new Date()) {
  if (!Number.isInteger(day) || day < 1 || day > 31 ||
      !Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new RangeError('Choose a day from 1 to 31 and an hour from 0 to 23');
  }
  let month = now.getMonth();
  let start;
  do {
    start = new Date(now.getFullYear(), month++, day, hour);
  } while (start <= now || start.getDate() !== day || start.getHours() !== hour);
  const localStart = `${start.getFullYear()}${pad(start.getMonth() + 1)}${pad(day)}T${pad(hour)}0000`;
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fix your finances//Monthly reminder//EN',
    'BEGIN:VEVENT', `UID:${crypto.randomUUID()}@ai-bookkeeping.fullist.dev`,
    `DTSTAMP:${stamp}`, `DTSTART:${localStart}`, `RRULE:FREQ=MONTHLY;BYMONTHDAY=${day}`,
    'SUMMARY:Close my month', 'DESCRIPTION:Open Claude and type: close my month',
    'BEGIN:VALARM', 'TRIGGER:PT0S', 'ACTION:DISPLAY', 'DESCRIPTION:Close my month',
    'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
  ].map(foldLine).join('\r\n');
}

export function download(filename, text, mime = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement('a');
  try {
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
