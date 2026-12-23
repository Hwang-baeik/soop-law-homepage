import { addDays, seoulToday, type TermDeadline } from "./term-notices";

export const labels = {
  open: "확인 필요",
  contacted: "연락 완료",
  waiting: "수임 대기",
  won: "수임 완료",
  closed: "종결",
  mail: "메일 접수",
};
export type Stage = keyof typeof labels;
type Firm = { company_id: string; company_name: string };
type Deadline = Omit<TermDeadline, "details"> & {
  reminder_date: string | null;
  category: string;
};
type Entry = Firm & {
  id: string;
  kind: string;
  target_day: string;
  stage: Stage;
  next_date: string | null;
  memo: string;
  created_at: string;
};
export type HomeData = {
  admin: boolean;
  permitted: boolean;
  count: number;
  rows: Deadline[];
  events: Entry[];
};
type Group = Firm & {
  key: string;
  kind: string;
  day: string;
  items: Deadline[];
  history: Entry[];
};
export function firms(list: Firm[]) {
  return new Set(list.map((x) => x.company_id)).size;
}
export function records(list: Group[]) {
  return list.reduce((n, g) => n + g.items.length, 0);
}
export function dashboard(data: HomeData, today: string) {
  const groups = new Map<string, Group>();
  function group(f: Firm, kind: string, day: string) {
    const key = [f.company_id, kind, day].join("/");
    if (!groups.has(key))
      groups.set(key, {
        key,
        company_id: f.company_id,
        company_name: f.company_name,
        kind,
        day,
        history: [],
        items: [],
      });
    return groups.get(key)!;
  }
  for (const row of data.rows) {
    const day = row.target_date || row.reminder_date;
    if (day)
      group(
        row,
        row.source_type === "officer" && !row.target_date
          ? "agm"
          : row.source_type,
        day,
      ).items.push(row);
  }
  // RPC returns newest events first. Keep historical work after a registry update.
  for (const e of data.events) group(e, e.kind, e.target_day).history.push(e);
  const all = Array.from(groups.values(), (g) => {
    const manual = g.history.find((e) => e.stage !== "mail");
    const current = manual || g.history[0];
    const stage: Stage = current?.stage || "open";
    const next =
      stage === "mail"
        ? addDays(seoulToday(new Date(current.created_at)), 7)
        : current?.next_date;
    const gap = (Date.parse(g.day) - Date.parse(today)) / 86400000;
    const finished = stage === "won" || stage === "closed";
    const active = g.items.length > 0;
    const due = !!next && next <= today && !finished;
    const reminder = g.items.some(
      (x) => x.reminder_date && x.reminder_date <= today,
    );
    const title =
      g.kind === "review"
        ? "원본 대조"
        : !active
          ? "이전 일정"
          : Array.from(new Set(g.items.map((x) => x.title))).join(" · ") +
            (g.items.length > 1 ? " (" + g.items.length + "건)" : "");

    let wonAt = "";
    for (const event of g.history) {
      if (event.stage === "mail") continue;
      if (event.stage !== "won") break;
      wonAt = seoulToday(new Date(event.created_at));
    }
    return {
      ...g,
      stage,
      next,
      gap,
      due,
      active,
      finished,
      reminder,
      title,
      wonAt,
      previous: manual?.id || null,
    };
  }).sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      a.company_name.localeCompare(b.company_name, "ko"),
  );
  const officers = all.filter((g) => g.active && g.kind === "officer");
  const agm = all.filter((g) => g.active && g.kind === "agm");
  const future = agm.find((g) => g.gap > 0)?.day;
  const overdue = officers.filter((g) => g.gap < 0).reverse();
  const upcoming = officers.filter((g) => g.gap >= 0 && g.gap <= 45);
  const check = agm.filter((g) => g.gap <= 0);
  const prep = agm.filter((g) => g.day === future);
  const rights = all.filter(
    (g) => g.active && ["term_item", "special_record"].includes(g.kind),
  );
  const recontact = all
    .filter((g) => g.due)
    .sort((a, b) => a.next!.localeCompare(b.next!));
  const calls = [
    ...recontact,
    ...rights.filter((g) => g.stage === "open" && (g.reminder || g.gap <= 45)),
    ...overdue.filter((g) => g.stage === "open" && g.gap >= -45),
    ...upcoming.filter((g) => g.stage === "open"),
    ...check.filter((g) => g.stage === "open"),
  ];
  const review = all.filter((g) => g.kind === "review" && g.stage === "open");
  const priority = [
    review[0],
    recontact[0],
    rights.find((g) => g.stage === "open" && (g.gap <= 45 || g.reminder)),
    overdue.find((g) => g.stage === "open"),
    upcoming.find((g) => g.stage === "open"),
    ...calls,
  ]
    .filter((x) => x !== undefined)
    .filter(
      (x, i, a) =>
        x && a.findIndex((y) => y?.company_id === x.company_id) === i,
    )
    .slice(0, 3);
  const lists = [
    overdue,
    upcoming,
    check,
    prep,
    officers.filter((g) => g.gap > 45 && g.gap <= 90),
    calls,
    recontact,
    all.filter((g) => g.stage === "waiting"),
    all.filter((g) => g.wonAt.startsWith(today.slice(0, 7))),
    rights,
    all
      .filter((g) => g.history.length > 0)
      .sort((a, b) =>
        b.history[0].created_at.localeCompare(a.history[0].created_at),
      ),
    all,
  ];
  return { lists, priority, future };
}
export type Task = ReturnType<typeof dashboard>["lists"][number][number];
