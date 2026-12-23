import { useEffect, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { getSession, rest } from "../../lib/supabase-browser";
import { labels, type Task, type Stage } from "../../lib/erp-home";
import { addDays, createNoticeDraft, seoulToday } from "../../lib/term-notices";

export function Followup({
  task: t,
  close,
  saved,
}: {
  task: Task;
  close: () => void;
  saved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [stage, setStage] = useState<Stage>(
    t.stage === "mail" ? "contacted" : t.stage,
  );
  const [next, setNext] = useState(t.next || addDays(seoulToday(), 7));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copy, setCopy] = useState("");
  const [draft, setDraft] = useState(() => {
    if (!t.active || t.kind !== "officer") return "";
    const { subject, text } = createNoticeDraft({
      name: t.company_name,
      officers: t.items,
    });
    return subject + "\n\n" + text;
  });
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const pending = stage === "contacted" || stage === "waiting";
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const memo = new FormData(e.currentTarget).get("memo");
    setBusy(true);
    setError("");
    try {
      const session = getSession();
      if (!session) throw Error();
      const response = await rest(
        "rpc/record_erp_followup",
        session.access_token,
        {
          method: "POST",
          body: JSON.stringify({
            p_company: t.company_id,
            p_kind: t.kind,
            p_day: t.day,
            p_previous: t.previous,
            p_memo: memo,
            p_stage: stage,
            p_next: pending ? next : null,
          }),
        },
      );
      if (response.status === 409) {
        setError(
          "다른 기록이나 일정 변경이 있습니다. 창을 닫고 새로고침한 뒤 확인해 주세요.",
        );
        return;
      }
      if (!response.ok) throw Error();
      saved();
    } catch {
      setError("저장을 확인하지 못했습니다. 권한과 연결 상태를 확인해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="firm"
      onClose={close}
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
    >
      <div className="flex spread">
        <h2 id="firm">{t.company_name}</h2>
        <button disabled={busy} onClick={close} aria-label="닫기">
          <X />
        </button>
      </div>
      <p>
        {t.day} ·{" "}
        {t.kind === "review"
          ? "보관본 대조 필요"
          : t.kind === "agm"
            ? "주총 준비 알림일 · 개최일 미확정"
            : t.title}
      </p>
      <ul>
        {t.items.map((x) => (
          <li key={x.source_id}>
            {x.category} · {x.title} {x.person_name}
          </li>
        ))}
      </ul>
      <small>
        {!t.active && t.kind !== "review"
          ? "현재 일정에 없는 과거 기록입니다. "
          : ""}
        정관과 최신 등기부에서 실제 기한과 처리 여부를 확인하세요.
      </small>
      <form onSubmit={submit}>
        <div className="flex">
          <label>
            진행 상태
            <select
              value={stage}
              onChange={(e) => {
                setStage(e.target.value as Stage);
                if (!t.next || t.next <= seoulToday())
                  setNext(addDays(seoulToday(), 7));
              }}
            >
              {Object.entries(labels)
                .filter(([k]) => k !== "mail")
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </select>
          </label>
          {pending && (
            <label>
              재연락일
              <input
                required
                type="date"
                value={next}
                onChange={(e) => setNext(e.target.value)}
              />
            </label>
          )}
        </div>
        <label>
          업무 메모
          <textarea
            rows={2}
            name="memo"
            maxLength={1000}
            placeholder="통화 내용이나 다음에 확인할 사항"
          />
        </label>
        <div className="flex spread">
          <small>재연락일에 홈에 표시됩니다.</small>
          <button disabled={busy} className="save">
            {busy ? "저장 중" : "기록 저장"}
          </button>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
      {t.history.length > 0 && (
        <>
          <h3>연락·수임 이력</h3>
          <ul>
            {t.history.map((h) => (
              <li key={h.id}>
                <small>
                  {seoulToday(new Date(h.created_at))} · {labels[h.stage]}{" "}
                  {h.next_date && " · 재연락 " + h.next_date}
                </small>
                <br />
                {h.memo}
              </li>
            ))}
          </ul>
        </>
      )}
      {t.active && t.kind === "officer" && (
        <>
          <label>
            임기 만료 안내문 초안
            <textarea
              rows={6}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setCopy("");
              }}
            />
          </label>
          <div className="flex">
            <button
              className="link"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(draft);
                  setCopy("복사했습니다.");
                } catch {
                  setCopy("본문을 직접 선택해 복사해 주세요.");
                }
              }}
            >
              안내문 복사
            </button>
            <small role="status">{copy}</small>
          </div>
          {t.gap <= 45 && (
            <p>
              <small>
                메일 화면에서는 해당 법인의 조회 기간 전체로 초안을 다시
                작성합니다. 여기서 수정한 문구는 복사해 주세요.
              </small>
            </p>
          )}
        </>
      )}
      <div className="flex">
        <a href={"/admin/company/" + t.company_id}>회사 상세 열기 ↗</a>
        {t.active && t.kind === "officer" && t.gap <= 45 && (
          <a
            href={
              "/admin/term-notices?company=" +
              t.company_id +
              (t.gap < 0 ? "&overdue=1" : "")
            }
          >
            메일 검토·발송 ↗
          </a>
        )}
      </div>
    </dialog>
  );
}
