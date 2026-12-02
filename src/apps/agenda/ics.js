// iCalendar (.ics) mínimo: lectura y escritura de VEVENT con repeticiones (RRULE),
// eventos de día completo, ubicación, notas y recordatorios (VALARM).

const pad = (n) => String(n).padStart(2, '0');
export const toLocalISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const parseLocal = (s) => { const [d, t = '00:00'] = s.split('T'); const [y, m, dd] = d.split('-').map(Number); const [hh, mm] = t.split(':').map(Number); return new Date(y, m - 1, dd, hh, mm); };

const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const unesc = (s) => String(s || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
function fold(line) { const out = []; let l = line; while (l.length > 74) { out.push(l.slice(0, 74)); l = ' ' + l.slice(74); } out.push(l); return out.join('\r\n'); }
const icsDate = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const icsDateTimeUTC = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;

export function toICS(events, calName = 'AstroAgenda') {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AstroSoftwareMoon//AstroAgenda//ES', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:' + esc(calName)];
  for (const e of events) {
    const s = parseLocal(e.start); const en = parseLocal(e.end);
    lines.push('BEGIN:VEVENT', 'UID:' + e.id + '@astroagenda', 'DTSTAMP:' + icsDateTimeUTC(new Date()));
    if (e.allDay) { lines.push('DTSTART;VALUE=DATE:' + icsDate(s)); const end = new Date(en); end.setDate(end.getDate() + 1); lines.push('DTEND;VALUE=DATE:' + icsDate(end)); }
    else lines.push('DTSTART:' + icsDateTimeUTC(s), 'DTEND:' + icsDateTimeUTC(en));
    lines.push('SUMMARY:' + esc(e.title));
    if (e.location) lines.push('LOCATION:' + esc(e.location));
    if (e.notes) lines.push('DESCRIPTION:' + esc(e.notes));
    if (e.repeat && e.repeat.freq !== 'none') {
      let r = 'RRULE:FREQ=' + e.repeat.freq.toUpperCase();
      if (e.repeat.interval > 1) r += ';INTERVAL=' + e.repeat.interval;
      if (e.repeat.until) r += ';UNTIL=' + icsDate(parseLocal(e.repeat.until + 'T00:00'));
      lines.push(r);
      for (const x of e.exdates || []) lines.push((e.allDay ? 'EXDATE;VALUE=DATE:' + icsDate(parseLocal(x)) : 'EXDATE:' + icsDateTimeUTC(parseLocal(x))));
    }
    if (e.reminder != null) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(e.title), `TRIGGER:-PT${e.reminder}M`, 'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

function parseICSDate(value, params) {
  if (/VALUE=DATE(;|$)/.test(params) || /^\d{8}$/.test(value)) {
    const y = +value.slice(0, 4); const m = +value.slice(4, 6); const d = +value.slice(6, 8);
    return { date: new Date(y, m - 1, d), allDay: true };
  }
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z?)$/.exec(value);
  if (!m) return null;
  const [, y, mo, d, hh, mm, ss = '0', z] = m;
  return { date: z ? new Date(Date.UTC(+y, +mo - 1, +d, +hh, +mm, +ss)) : new Date(+y, +mo - 1, +d, +hh, +mm, +ss), allDay: false };
}

export function fromICS(text, newId) {
  const raw = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const events = [];
  let cur = null; let inAlarm = false;
  for (const line of raw) {
    if (line === 'BEGIN:VEVENT') { cur = { id: newId(), title: '', location: '', notes: '', allDay: false, repeat: { freq: 'none', interval: 1 }, reminder: null, exdates: [] }; continue; }
    if (line === 'END:VEVENT') { if (cur?.start) { if (!cur.end) { const e = parseLocal(cur.start); if (cur.allDay) cur.end = cur.start; else { e.setHours(e.getHours() + 1); cur.end = toLocalISO(e); } } events.push(cur); } cur = null; continue; }
    if (!cur) continue;
    if (line === 'BEGIN:VALARM') { inAlarm = true; continue; }
    if (line === 'END:VALARM') { inAlarm = false; continue; }
    const idx = line.indexOf(':'); if (idx < 0) continue;
    const head = line.slice(0, idx); const value = line.slice(idx + 1);
    const [name, ...ps] = head.split(';'); const params = ps.join(';');
    if (inAlarm) { if (name === 'TRIGGER') { const m = /-P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/.exec(value); if (m) cur.reminder = (+(m[1] || 0)) * 1440 + (+(m[2] || 0)) * 60 + (+(m[3] || 0)); } continue; }
    switch (name) {
      case 'SUMMARY': cur.title = unesc(value); break;
      case 'LOCATION': cur.location = unesc(value); break;
      case 'DESCRIPTION': cur.notes = unesc(value); break;
      case 'DTSTART': { const d = parseICSDate(value, params); if (d) { cur.allDay = d.allDay; cur.start = toLocalISO(d.date); } break; }
      case 'DTEND': { const d = parseICSDate(value, params); if (d) { if (d.allDay) d.date.setDate(d.date.getDate() - 1); cur.end = toLocalISO(d.date); } break; }
      case 'RRULE': {
        const r = Object.fromEntries(value.split(';').map((kv) => kv.split('=')));
        const freq = (r.FREQ || '').toLowerCase();
        if (['daily', 'weekly', 'monthly', 'yearly'].includes(freq)) cur.repeat = { freq, interval: +(r.INTERVAL || 1), until: r.UNTIL ? toLocalISO(parseICSDate(r.UNTIL.slice(0, 8), 'VALUE=DATE').date).slice(0, 10) : null };
        break;
      }
      case 'EXDATE': for (const v of value.split(',')) { const d = parseICSDate(v, params); if (d) cur.exdates.push(toLocalISO(d.date)); } break;
      default: break;
    }
  }
  return events;
}

/* ---------------------------------------------------------- Repeticiones
   Devuelve las apariciones de un evento que se solapan con [from, to).        */
export function occurrences(e, from, to) {
  const s0 = parseLocal(e.start); const e0 = parseLocal(e.end);
  const dur = e.allDay ? (Math.round((new Date(e0.getFullYear(), e0.getMonth(), e0.getDate()) - new Date(s0.getFullYear(), s0.getMonth(), s0.getDate())) / 864e5) + 1) * 864e5 : Math.max(e0 - s0, 15 * 60000);
  const r = e.repeat || { freq: 'none' };
  const out = [];
  const until = r.until ? parseLocal(r.until + 'T23:59') : null;
  const ex = new Set((e.exdates || []).map((x) => x.slice(0, 10)));
  const push = (start) => {
    const st = new Date(start);
    const end = new Date(st.getTime() + dur);
    if (end > from && st < to && !ex.has(toLocalISO(st).slice(0, 10))) out.push({ ev: e, start: st, end: e.allDay ? new Date(end.getTime() - 1) : end, key: e.id + '|' + toLocalISO(st) });
  };
  if (r.freq === 'none' || !r.freq) { push(s0); return out; }
  const step = Math.max(1, r.interval || 1);
  let i = 0;
  let cur = new Date(s0);
  // Atajo para series largas: saltar hasta cerca del rango
  if (r.freq === 'daily' && cur < from) { const k = Math.floor((from - cur) / (864e5 * step)) - 1; if (k > 0) { cur.setDate(cur.getDate() + k * step); i = k; } }
  if (r.freq === 'weekly' && cur < from) { const k = Math.floor((from - cur) / (7 * 864e5 * step)) - 1; if (k > 0) { cur.setDate(cur.getDate() + k * 7 * step); i = k; } }
  while (cur < to && i < 5000) {
    if (until && cur > until) break;
    push(cur);
    i++;
    cur = new Date(s0);
    if (r.freq === 'daily') cur.setDate(s0.getDate() + i * step);
    else if (r.freq === 'weekly') cur.setDate(s0.getDate() + i * 7 * step);
    else if (r.freq === 'monthly') { cur.setMonth(s0.getMonth() + i * step); if (cur.getDate() !== s0.getDate()) cur.setDate(0); }
    else if (r.freq === 'yearly') cur.setFullYear(s0.getFullYear() + i * step);
  }
  return out;
}
