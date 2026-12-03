type CalendarTime = { date?: string; dateTime?: string; timeZone?: string };
type CalendarEvent = { eventId: string; summary: string; start: CalendarTime; end?: CalendarTime; recurringEventId?: string };
const DAY = 86400000;
const seoul = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function digestWindow(now = Date.now()) {
  const today = seoul.format(now).slice(0, 10);
  const from = Date.parse(`${today}T00:00:00+09:00`);
  return { today, lastDate: seoul.format(from + 7 * DAY).slice(0, 10), from: new Date(from).toISOString(), until: new Date(from + 8 * DAY).toISOString() };
}

function instant(time: CalendarTime) {
  if (time.date) return Date.parse(`${time.date}T00:00:00+09:00`);
  if (!time.dateTime) throw Error("Missing calendar event time");
  if (/Z$|[+-]\d{2}:\d{2}$/.test(time.dateTime)) return Date.parse(time.dateTime);
  if (time.timeZone === "Asia/Seoul" || time.timeZone === "Asia/Tokyo") return Date.parse(`${time.dateTime}+09:00`);
  if (time.timeZone === "UTC" || time.timeZone === "Etc/UTC") return Date.parse(`${time.dateTime}Z`);
  // Do not silently print an incorrect time for a calendar with an unsupported zone.
  throw Error("Unsupported calendar event time zone");
}

export function formatCalendarDigest(events: CalendarEvent[], window: ReturnType<typeof digestWindow>) {
  const from = Date.parse(window.from), until = Date.parse(window.until);
  const days = new Map<string, { time: string; summary: string; order: number }[]>();
  const seen = new Set<string>();
  for (const event of events) {
    if (!event || typeof event.eventId !== "string" || typeof event.summary !== "string" || !event.start) throw Error("Invalid calendar event");
    const start = instant(event.start), end = event.end ? instant(event.end) : start;
    if (!Number.isFinite(start) || !Number.isFinite(end)) throw Error("Invalid calendar event time");
    if (start >= until || (end > start ? end <= from : start < from)) continue;
    const id = `${event.eventId}:${event.recurringEventId || ""}:${start}`;
    if (seen.has(id)) continue;
    seen.add(id);
    for (let day = from; day < until; day += DAY) {
      if (start >= day + DAY || (end > start ? end <= day : start < day)) continue;
      const date = seoul.format(day).slice(0, 10);
      const entries = days.get(date) || [];
      entries.push({ time: event.start.date ? "종일" : start < day ? "계속" : seoul.format(start).slice(11, 16), summary: event.summary.replace(/[\r\n]+/g, " "), order: event.start.date ? -1 : start });
      days.set(date, entries);
    }
  }
  const lines = [`[사무소 일정] ${window.today} 업무 일정`, "", "■ 오늘", window.today];
  const append = (date: string) => {
    const entries = days.get(date) || [];
    if (!entries.length) lines.push("등록된 일정이 없습니다.");
    else for (const item of entries.sort((a, b) => a.order - b.order || a.summary.localeCompare(b.summary, "ko"))) lines.push(`• ${item.time} | ${item.summary}`);
  };
  append(window.today);
  lines.push("", `■ 향후 1주일 (${seoul.format(from + DAY).slice(0, 10)} ~ ${window.lastDate})`);
  let upcoming = false;
  for (let day = from + DAY; day < until; day += DAY) {
    const date = seoul.format(day).slice(0, 10);
    if (!days.has(date)) continue;
    upcoming = true;
    lines.push("", date);
    append(date);
  }
  if (!upcoming) lines.push("등록된 일정이 없습니다.");
  // Split by line to keep every item within the bot text message limit.
  const messages: string[] = [];
  let current = "";
  for (const line of lines) {
    if (line.length > 1800) throw Error("Calendar event title exceeds message limit");
    if ((current + "\n" + line).length > 1800) { messages.push(current); current = "[사무소 일정] 이어서"; }
    current += (current ? "\n" : "") + line;
  }
  if (current) messages.push(current);
  return messages;
}
