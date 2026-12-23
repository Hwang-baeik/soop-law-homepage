"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState, useMemo, useRef } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BellRing,
  Building2,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  FilePenLine,
  House,
  LayoutGrid,
  Mail,
  Search,
  Sheet,
  UserRound,
  UsersRound,
} from "lucide-react";
import { adminLinks } from "../../components/admin-nav";
import { getSession, rest, signOut } from "../../lib/supabase-browser";
import {
  dashboard,
  firms,
  labels,
  records,
  type Task,
  type HomeData,
} from "../../lib/erp-home";
import { seoulToday } from "../../lib/term-notices";
import { Followup } from "./followup";
import "./home.css";

function Header({ data }: { data: HomeData }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const links = adminLinks.filter(
    ([, url]) =>
      data.admin ||
      [
        "/admin",
        "/admin/companies",
        "/admin/estimates",
        ...(data.permitted ? ["/admin/deadlines", "/admin/term-notices"] : []),
      ].includes(url),
  );
  useEffect(() => {
    function outside(e: MouseEvent) {
      if (menu.current && !menu.current.contains(e.target as Node))
        menu.current.open = false;
    }
    document.addEventListener("click", outside);
    return () => document.removeEventListener("click", outside);
  }, []);
  return (
    <>
      <header>
        <div className="wrap mast flex spread">
          <div className="flex">
            <Link href="/">
              <Image
                className="logo"
                src="/soop-logo-horizontal.png"
                width={177}
                height={48}
                alt="숲 법무사 사무소"
                style={{ height: "auto" }}
              />
            </Link>
            <span className="bar" />
            <span className="brand">사무소 ERP</span>
          </div>
          <div className="flex">
            <button
              className="tag"
              onClick={async () => {
                try {
                  await signOut();
                } finally {
                  location.replace("/login");
                }
              }}
            >
              로그아웃
            </button>
            <span className="bar" />
            <a href="/account-settings" className="avatar" aria-label="내 계정">
              <UserRound />
            </a>
            <b className="who">{data.admin ? "관리자" : "직원"}</b>
          </div>
        </div>
      </header>
      <nav>
        <div className="wrap">
          <a className="chosen" href="/admin">
            <House /> 홈
          </a>
          <a href="/admin/companies">
            <Building2 /> 회사관리
          </a>
          {data.permitted && (
            <>
              <a href="/admin/deadlines">
                <CalendarDays /> 기한관리
              </a>
              <a className="wide" href="/admin/term-notices">
                <Mail /> 임기 만료 안내
              </a>
            </>
          )}
          <a className="wide" href="/admin/estimates">
            <FilePenLine /> 견적서 작성
          </a>
          {data.admin && (
            <a className="wide" href="/admin/data">
              <Sheet /> 엑셀 관리
            </a>
          )}
          <details ref={menu}>
            <summary>
              <LayoutGrid /> 전체 메뉴 <ChevronDown />
            </summary>
            <div>
              {links.map(([name, url]) => (
                <a key={url} href={url}>
                  {name} ↗
                </a>
              ))}
            </div>
          </details>
        </div>
      </nav>
    </>
  );
}
function badge(g: Task) {
  if (g.due) return "재연락";
  if (g.kind === "review") return "원본 대조";
  if (g.kind === "agm") return g.gap <= 0 ? "미확정" : "준비 예정";
  return g.gap < 0 ? -g.gap + "일 경과" : g.gap ? "D-" + g.gap : "오늘";
}
const dot = (s: string) => s.replaceAll("-", ".");
function Board({
  data,
  today,
  reload,
}: {
  data: HomeData;
  today: string;
  reload: () => void;
}) {
  const { lists, priority, future } = useMemo(
    () => dashboard(data, today),
    [data, today],
  );
  const [mode, setMode] = useState(1);
  const [term, search] = useState("");
  const [date, filter] = useState("");
  const [limit, more] = useState(10);
  const [message, notify] = useState("");
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => notify(""), 4000);
    return () => clearTimeout(timer);
  }, [message]);
  const [task, select] = useState<Task | null>(null);
  const prep = future
    ? Number(future.slice(5, 7)) + "월 주총 준비 알림"
    : "주총 준비 예정";
  const headings = [
    "경과한 임기 확인",
    "45일 내 임기 만료 예정",
    "정기주총일 미확정",
    prep,
    "46~90일 내 임기 만료",
    "오늘 연락할 고객",
    "재연락 도래",
    "수임 대기",
    "이번 달 수임",
    "권리·기타 기한",
    "연락·수임 이력",
    "전체 일정",
  ];
  const cards = [
    {
      name: "기한 경과",
      info: "중임·퇴임 처리 여부 확인",
      color: "red",
      Icon: CircleAlert,
    },
    {
      name: "45일 내 임기 만료",
      info:
        "이 중 30일 이내 " + firms(lists[1].filter((g) => g.gap <= 30)) + "곳",
      color: "green",
      Icon: CalendarClock,
    },
    {
      name: "주총일 확인 필요",
      info: "준비일 도래 · 일자 미확정",
      color: "orange",
      Icon: UsersRound,
    },
    {
      name: prep,
      info: future ? dot(future) + " 알림 예정" : "예약된 알림 없음",
      color: "blue",
      Icon: BellRing,
    },
  ];
  function choose(i: number, d = "") {
    setMode(i);
    search("");
    more(10);
    filter(d);
    if (d || i === 4)
      document.getElementById("heading")?.scrollIntoView({ block: "center" });
  }
  const rows = lists[mode].filter(
    (g) =>
      (!date || g.day === date) &&
      g.company_name.toLowerCase().includes(term.trim().toLowerCase()),
  );
  const agenda = [3, 1, 4, 9]
    .flatMap((i) =>
      Array.from(
        new Set(lists[i].filter((g) => g.gap >= 0).map((g) => g.day)),
        (day) => ({ day, i, group: lists[i].filter((g) => g.day === day) }),
      ),
    )
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(0, 3);
  const workflow = mode >= 5 && mode !== 9;
  return (
    <main id="main-content" className="wrap">
      {message && (
        <div role="status" className="saved">
          {message}
        </div>
      )}
      <div className="intro flex spread">
        <div>
          <h1>오늘의 업무</h1>
          <p>
            관리 법인 {data.count}곳의 임원 임기와 권리 행사 일정을 확인하세요.
          </p>
        </div>
        <span className="date">
          <CalendarDays />
          {new Date(today).toLocaleDateString("ko-KR", {
            dateStyle: "full",
            timeZone: "Asia/Seoul",
          })}
        </span>
      </div>
      <div className="metrics">
        {cards.map(({ name, info, color, Icon }, i) => (
          <button
            key={i}
            className={"metric " + color}
            aria-pressed={mode === i}
            onClick={() => choose(i)}
          >
            <span className="ic">
              <Icon />
            </span>
            <strong>{name}</strong>
            <div className="count">
              <b>{firms(lists[i])}</b>
              <span>곳</span>
              <em>{records(lists[i])}건</em>
            </div>
            <small>{info}</small>
          </button>
        ))}
      </div>
      <div className="panel flow">
        {[5, 6, 7, 8].map((i) => (
          <button key={i} aria-pressed={mode === i} onClick={() => choose(i)}>
            {headings[i]}{" "}
            <b>{i === 8 ? lists[i].length + "건" : firms(lists[i]) + "곳"}</b>
          </button>
        ))}
      </div>
      <div className="grid">
        <section className="panel">
          <div className="paneltop flex spread">
            <div className="flex">
              <h2 id="heading">{headings[mode]}</h2>
              <span className="pill">
                {firms(rows)}곳 · {workflow ? rows.length : records(rows)}건
              </span>
            </div>
            <label className="search">
              <Search />
              <input
                type="search"
                value={term}
                onChange={(e) => {
                  search(e.target.value);
                  more(10);
                }}
                aria-label="목록에서 법인명 검색"
                placeholder="목록에서 법인명 검색"
              />
            </label>
          </div>
          <div className="filters flex">
            {[11, 9, 10, 4].map((i) => (
              <button
                key={i}
                aria-pressed={mode === i}
                onClick={() => choose(i)}
              >
                {headings[i]}
              </button>
            ))}
            {date && <button onClick={() => choose(mode)}>{date} ×</button>}
          </div>
          <table>
            <thead>
              <tr>
                <th>법인명</th>
                <th>
                  {mode === 8
                    ? "수임일"
                    : mode === 2 || mode === 3
                      ? "준비 알림일"
                      : workflow || mode === 9
                        ? "관리일"
                        : "임기 관리일"}
                </th>
                <th>관리 항목</th>
                <th>상태</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((g) => (
                <tr key={g.key} data-id={g.key} onClick={() => select(g)}>
                  <td>
                    <button>{g.company_name}</button>
                  </td>
                  <td>
                    {dot(mode === 8 ? g.wonAt : g.day)}
                    {g.next && <small>재연락 {dot(g.next)}</small>}
                  </td>
                  <td>
                    {g.kind === "agm" ? "주총 준비 · " : ""}
                    {g.title}
                  </td>
                  <td>
                    <span
                      className={
                        "badge " +
                        (g.finished
                          ? "green"
                          : g.due || g.gap < 0
                            ? "red"
                            : g.kind === "agm"
                              ? "blue"
                              : g.gap < 15
                                ? "orange"
                                : "green")
                      }
                    >
                      {g.finished ? labels[g.stage] : badge(g)}
                    </span>
                    {!g.finished && g.stage !== "open" && (
                      <small>{labels[g.stage]}</small>
                    )}
                  </td>
                  <td>
                    <ChevronRight />
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={5}>해당 법인이 없습니다.</td>
                </tr>
              )}
            </tbody>
          </table>
          {rows.length > limit && (
            <button id="overflow" onClick={() => more(limit + 20)}>
              더 보기 <ChevronDown />
            </button>
          )}
          <div className="flex spread below">
            <small>
              {mode === 8
                ? "한국 시간 기준 · 법인별 같은 유형·관리일은 1건"
                : mode === 5
                  ? "재연락 도래 · 권리 일정 · 전후 45일 임기 · 주총 확인"
                  : mode === 0
                    ? "최근 경과 순 · 과거 기록 포함"
                    : "법인명을 눌러 상세 확인 및 연락 기록"}
            </small>
            <a className="link" href="/admin/term-notices">
              임기 만료 안내 작성 <ArrowUpRight />
            </a>
          </div>
        </section>
        <aside className="aside">
          <div className="panel pad">
            <h2>우선 확인할 법인</h2>
            {priority.map((g, i) => (
              <button
                className={"notice " + ["red", "orange", "green"][i]}
                key={g.key}
                onClick={() => select(g)}
              >
                <div className="flex spread">
                  <b>{g.company_name}</b>
                  <span className="pill">{badge(g)}</span>
                </div>
                <p>
                  {g.due
                    ? g.next + " 재연락 예정 · " + g.title
                    : g.kind === "review"
                      ? g.history.at(-1)?.memo
                      : dot(g.day) +
                        " · " +
                        g.title +
                        " · " +
                        (g.kind === "agm"
                          ? "실제 주총일을 확인하세요."
                          : g.kind === "officer"
                            ? "정관과 최근 중임·퇴임 내역을 확인하세요."
                            : "권리 행사 여부를 확인하세요.")}
                </p>
              </button>
            ))}
            {!priority.length && <small>우선 확인할 일정이 없습니다.</small>}
          </div>
          <div className="agenda">
            <h2>다가오는 일정</h2>
            {agenda.map(({ day, i, group }) => (
              <button
                key={i + day}
                className="line"
                onClick={() => choose(i, day)}
              >
                <i>
                  {Number(day.slice(5, 7))}월<b>{day.slice(8)}</b>
                </i>
                <div>
                  <p>
                    {i === 3
                      ? "정기주총 준비 시작"
                      : group
                          .slice(0, 2)
                          .map((g) => g.company_name)
                          .join(" · ") + (group.length > 2 ? " 외" : "")}
                  </p>
                  <small>
                    {day.slice(0, 4)}년 · {firms(group)}곳 ·{" "}
                    {i === 3 ? "개최일 확인" : i === 9 ? "권리·기타" : "임원"}{" "}
                    {records(group)}건
                  </small>
                </div>
                <ChevronRight />
              </button>
            ))}
            {!agenda.length && <small>예정된 일정이 없습니다.</small>}
          </div>
        </aside>
      </div>
      <footer className="foot flex spread">
        <span>
          정관과 후속 등기에 따라 실제 임기 만료일이 달라질 수 있습니다. 주총
          준비 알림일은 개최일과 구분합니다.
        </span>
        <button className="link" onClick={() => choose(4)}>
          46~90일 일정 {firms(lists[4])}곳 <ArrowRight />
        </button>
      </footer>
      {task && (
        <Followup
          task={task}
          close={() => select(null)}
          saved={() => {
            notify(task.company_name + " 업무 기록을 저장했습니다.");
            select(null);
            reload();
          }}
        />
      )}
    </main>
  );
}
export default function Home() {
  const [data, setData] = useState<HomeData | null>(null);
  const [today, setToday] = useState("");
  const [error, setError] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let seq = 0;
    async function load() {
      const id = ++seq;
      try {
        const session = getSession();
        if (!session) throw Error();
        const r = await rest("rpc/erp_home", session.access_token, {
          method: "POST",
          body: "{}",
        });
        if (!r.ok) throw Error();
        const result = await r.json();
        if (id === seq) {
          setToday(seoulToday());
          setData(result);
          setError(false);
        }
      } catch {
        if (id === seq) {
          setData(null);
          setError(true);
        }
      }
    }
    void load();
    window.addEventListener("focus", load);
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 300000);
    return () => {
      seq++;
      clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [revision]);
  return (
    <div className="erp">
      {data ? (
        <>
          <Header data={data} />
          {data.permitted ? (
            <Board
              data={data}
              today={today}
              reload={() => refresh((r) => r + 1)}
            />
          ) : (
            <main className="wrap">
              회사관리와 견적서 작성은 상단 메뉴에서 이용하세요. 기한관리는 별도
              권한이 필요합니다.
            </main>
          )}
        </>
      ) : (
        <main className="wrap" role="status">
          {error ? (
            <>
              <p>홈을 불러오지 못했습니다. 권한과 로그인 상태를 확인하세요.</p>
              <button className="link" onClick={() => refresh((r) => r + 1)}>
                다시 시도
              </button>
              <a href="/admin/companies">회사관리로 이동</a>
            </>
          ) : (
            "업무 일정을 불러오고 있습니다."
          )}
        </main>
      )}
    </div>
  );
}
