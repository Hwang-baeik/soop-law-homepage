import { createHash, createHmac, sign, timingSafeEqual } from "node:crypto";

export const RULES = [
  ["#안내완료", "정보 취합 후 서류작성 해야합니다."],
  ["#서류작성완료", "날인 및 접수준비를 해야합니다."],
  ["#비용확인", "비용이 확인되었습니다."],
  ["#접수완료", "완료, 보정 등 대기 중입니다."],
  ["#등기완료", "등기완료서류 준비를 해야합니다."],
  ["#완료서류발송", "업무 정리를 해야합니다."],
] as const;
const CHANNEL_ID_COMMAND = "#채널ID";
export const WELCOME = "업무 안내 봇입니다.\n봇 사용법은 아래 공지사항 게시판에서 확인해주세요.\n\n"
  + "https://board.worksmobile.com/main/post/4070000000216164570?ogToken=24101.baf7404f91ee4f669883404ee2905415"
  + "\n\n이 안내는 대화방별 최초 1회만 발송합니다.";

type Environment = Record<string, string | undefined>;
type Event = { type: string; issuedTime: string; source: { channelId?: string; userId?: string }; content?: { type?: string; text?: string }; data?: string };
type CalendarTime = { date: string; dateTime?: never; timeZone?: never } | { date?: never; dateTime: string; timeZone: string };
type CalendarEntry = { eventId: string; summary: string; start: CalendarTime; end?: CalendarTime };
type QuickReply = { items: { action: { type: "postback"; label: string; data: string; text: string } }[] };
type Job = { channelId: string; text: string; kind: "welcome" | "message"; status: "pending" | "sending" | "sent" | "uncertain"; calendar?: CalendarEntry; quickReply?: QuickReply };
type StatusSelection = { index: number; nonce: string; issuedTime: number; expiresAt: number; active: boolean };
const STATUS_PREFIX = "soop:status:v1:", DATE_PREFIX = "soop:date:v1:";
const seoulDate = (time: number) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(time);
function validDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < "1900-01-01") return false;
  const time = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date;
}
const CALENDAR_HELP = "일정을 아래 형식으로 보내주세요. (한국 시간, 제목은 200자 이내)\n#일정\n2026-12-04 13시 : 애드럼 날인\n분은 13시 30분 또는 13:30으로 입력할 수 있습니다.\n시간 없이 ‘2026-12-04 : 애드럼 날인’으로 보내면 종일 일정으로 등록합니다.";

export function parseCalendarCommand(text: string): Omit<CalendarEntry, "eventId"> | undefined {
  const lines = text.trim().split(/\r?\n/).map(line => line.trim());
  if (lines.length !== 2 || lines[0] !== "#일정" || lines[1].length > 200) return;
  const match = lines[1].match(/^(\d{4}-\d{2}-\d{2})(?:[ \t]+(?:(\d{1,2})시(?:[ \t]*(\d{1,2})분)?|(\d{1,2}):(\d{2})))?[ \t]*[:：][ \t]*(\S.*)$/u);
  if (!match) return;
  const [, date, hourKorean, minuteKorean, hourClock, minuteClock] = match;
  const hour = Number(hourKorean ?? hourClock), minute = Number(minuteKorean ?? minuteClock ?? 0);
  const parsedDate = new Date(`${date}T00:00:00Z`);
  if (date < "1900-01-01" || !Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || hour > 23 || minute > 59) return;
  if (hourKorean === undefined && hourClock === undefined) {
    // All-day event end dates are exclusive: next day means exactly one day.
    const nextDate = new Date(parsedDate.getTime() + 86400000).toISOString().slice(0, 10);
    return { summary: lines[1], start: { date }, end: { date: nextDate } };
  }
  return { summary: lines[1], start: { dateTime: `${date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`, timeZone: "Asia/Seoul" } };
}
export class BotError extends Error {
  constructor(public code: string, public status = 503) { super(code); }
}
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
export function validSignature(raw: Uint8Array, signature: string, secret: string) {
  return safeEqual(createHmac("sha256", secret).update(raw).digest("base64"), signature);
}

// Queue writes and claims are atomic across concurrent Vercel instances.
const ENQUEUE = `if not redis.call('GET',KEYS[1]) then
  redis.call('SET',KEYS[1],ARGV[1]); if tonumber(ARGV[2])>0 then redis.call('EXPIRE',KEYS[1],ARGV[2]) end
  redis.call('ZADD',KEYS[2],ARGV[3],KEYS[1]); return 1 end return 0`;
const CLAIM = `local raw=redis.call('GET',KEYS[1]); if not raw then redis.call('ZREM',KEYS[2],KEYS[1]); return false end
  local job=cjson.decode(raw); if job.status~='pending' then redis.call('ZREM',KEYS[2],KEYS[1]); return false end
  job.status='sending'; redis.call('SET',KEYS[1],cjson.encode(job));
  if job.kind=='message' then redis.call('EXPIRE',KEYS[1],86400) end
  redis.call('ZREM',KEYS[2],KEYS[1]); return raw`;
const FINISH = `redis.call('SET',KEYS[1],ARGV[1]); if tonumber(ARGV[2])>0 then redis.call('EXPIRE',KEYS[1],ARGV[2]) end
  if ARGV[3]=='pending' then redis.call('ZADD',KEYS[2],ARGV[4],KEYS[1]) end return 1`;
// Change a member's selection and persist its reply together, without replaying an old callback.
const INTERACT = `-- status-interaction-v1
  if redis.call('GET',KEYS[2]) then return 0 end
  if (redis.call('GET',KEYS[1]) or '')~=ARGV[1] then return -1 end
  if ARGV[2]~='' then redis.call('SET',KEYS[1],ARGV[2],'EX',900) else redis.call('DEL',KEYS[1]) end
  redis.call('SET',KEYS[2],ARGV[3],'EX',86400); redis.call('ZADD',KEYS[3],ARGV[4],KEYS[2]); return 1`;

export function createBot(env: Environment = process.env, http: typeof fetch = fetch, now = Date.now) {
  function required(name: string) {
    const aliases: Record<string, string> = {
      UPSTASH_REDIS_REST_URL: "KV_REST_API_URL",
      UPSTASH_REDIS_REST_TOKEN: "KV_REST_API_TOKEN",
    };
    const value = env[name] || env[aliases[name]];
    if (!value) throw new BotError(`missing_${name}`);
    return value;
  }
  const prefix = () => `naverworks:${required("NAVERWORKS_BOT_ID")}:`;
  const queue = () => `${prefix()}pending`;
  const channelSet = () => `${prefix()}channels`;
  async function redis(command: (string | number)[]) {
    const response = await http(required("UPSTASH_REDIS_REST_URL"), {
      method: "POST", headers: { Authorization: `Bearer ${required("UPSTASH_REDIS_REST_TOKEN")}`, "Content-Type": "application/json" },
      body: JSON.stringify(command), signal: AbortSignal.timeout(5000), cache: "no-store",
    });
    if (!response.ok) throw new BotError("storage_unavailable");
    const result = await response.json();
    if (result.error) throw new BotError("storage_command_failed");
    return result.result;
  }
  async function channelIds() {
    const migrated = `${prefix()}channels-seeded`;
    if (!await redis(["GET", migrated])) {
      // Preserve IDs already seen by the bot, including replies queued before this registry existed.
      for (const kind of ["welcome", "event"]) {
        let cursor = "0";
        do {
          const [next, keys] = await redis(["SCAN", cursor, "MATCH", `${prefix()}${kind}:*`, "COUNT", 200]) as [string | number, string[]];
          cursor = String(next);
          for (let offset = 0; offset < keys.length; offset += 100) {
            const jobs = await redis(["MGET", ...keys.slice(offset, offset + 100)]) as (string | null)[];
            const ids = new Set<string>();
            for (const raw of jobs) {
              if (!raw) continue;
              const { channelId } = JSON.parse(raw) as Job;
              if (typeof channelId === "string" && channelId && channelId.length <= 256) ids.add(channelId);
            }
            if (ids.size) await redis(["SADD", channelSet(), ...ids]);
          }
        } while (cursor !== "0");
      }
      await redis(["SET", migrated, "1"]);
    }
    return await redis(["SMEMBERS", channelSet()]) as string[];
  }
  function deliveryConfig() {
    for (const key of ["NAVERWORKS_CLIENT_ID", "NAVERWORKS_CLIENT_SECRET", "NAVERWORKS_SERVICE_ACCOUNT", "NAVERWORKS_PRIVATE_KEY", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]) required(key);
  }
  const tokens = new Map<string, { value: string; until: number }>();
  async function accessToken(scope = "bot.message") {
    let token = tokens.get(scope);
    if (token && token.until > now()) return token.value;
    const issued = Math.floor(now() / 1000);
    const encode = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
    const payload = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({ iss: required("NAVERWORKS_CLIENT_ID"), sub: required("NAVERWORKS_SERVICE_ACCOUNT"), iat: issued, exp: issued + 300 })}`;
    const assertion = `${payload}.${sign("RSA-SHA256", Buffer.from(payload), required("NAVERWORKS_PRIVATE_KEY").replace(/\\n/g, "\n")).toString("base64url")}`;
    const response = await http("https://auth.worksmobile.com/oauth2/v2.0/token", {
      method: "POST", body: new URLSearchParams({ assertion, grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", client_id: required("NAVERWORKS_CLIENT_ID"), client_secret: required("NAVERWORKS_CLIENT_SECRET"), scope }),
      signal: AbortSignal.timeout(8000), cache: "no-store",
    });
    if (!response.ok) throw new BotError("token_request_failed");
    const data = await response.json();
    if (typeof data.access_token !== "string" || !Number.isFinite(Number(data.expires_in)) || Number(data.expires_in) <= 0) throw new BotError("invalid_token_response");
    token = { value: data.access_token, until: now() + Math.max(0, Number(data.expires_in) - 60) * 1000 };
    tokens.set(scope, token);
    return token.value;
  }
  async function registerCalendar(entry: CalendarEntry) {
    const endpoint = `https://www.worksapis.com/v1.0/users/${encodeURIComponent(required("NAVERWORKS_CALENDAR_USER_ID"))}/calendars/${encodeURIComponent(required("NAVERWORKS_CALENDAR_ID"))}/events`;
    const bearer = await accessToken("calendar");
    const call = async (url: string, method = "GET", body?: unknown) => {
      const response = await http(url, {
        method, headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }), cache: "no-store", signal: AbortSignal.timeout(10000),
      });
      if (response.status === 401) tokens.delete("calendar");
      return response;
    };
    const existing = async () => {
      const response = await call(`${endpoint}/${encodeURIComponent(entry.eventId)}`);
      if (response.status === 404) return false;
      if (!response.ok) throw new BotError(`calendar_lookup_${response.status}`);
      const data = await response.json();
      if (!data.eventComponents?.some((item: CalendarEntry) => item.eventId === entry.eventId && item.summary === entry.summary
        && (entry.start.date !== undefined
          ? item.start?.date === entry.start.date && item.end?.date === entry.end?.date
          : item.start?.dateTime === entry.start.dateTime && item.start?.timeZone === entry.start.timeZone))) throw new BotError("calendar_event_mismatch");
      return true;
    };
    // A stable event ID lets retries reconcile a creation whose response was lost.
    if (await existing()) return;
    try {
      const response = await call(endpoint, "POST", { eventComponents: [entry], sendNotification: false });
      if (response.ok) return;
      if (response.status < 500 && response.status !== 409) throw new BotError(`calendar_create_${response.status}`);
    } catch (error) {
      if (error instanceof BotError) throw error;
      // A timeout may have created the event; confirm it before reporting success.
    }
    if (!await existing()) throw new BotError("calendar_creation_unconfirmed");
  }
  async function statusInteraction(event: Event, channelId: string) {
    const userId = event.source.userId;
    if (typeof userId !== "string" || !userId || userId === env.NAVERWORKS_BOT_ID) return false;
    const data = event.type === "postback" && typeof event.data === "string" ? event.data : "";
    const text = event.type === "message" && event.content?.type === "text" ? event.content.text?.trim() || "" : "";
    const open = data.startsWith(STATUS_PREFIX) ? data.slice(STATUS_PREFIX.length) : undefined;
    const choice = data.startsWith(DATE_PREFIX) ? data.slice(DATE_PREFIX.length).split(":") : undefined;
    if (open !== undefined && !/^[0-5]$/.test(open)) return false;
    if (choice && (choice.length !== 2 || !/^[a-f0-9]{24}$/.test(choice[0]) || !["today", "yesterday", "input", "cancel"].includes(choice[1]))) return false;
    if (open === undefined && !choice && !/^(?:\d{4}[-./]\d{1,2}[-./]\d{1,2}|오늘|어제|취소|#취소)$/.test(text)) return false;
    const stateKey = `${prefix()}selection:${hash(JSON.stringify([channelId, userId]))}`;
    const jobKey = `${prefix()}interaction:${hash(JSON.stringify(event))}`;
    for (let attempt = 0; attempt < 3; attempt++) {
      const raw = await redis(["GET", stateKey]) as string | null;
      let state: StatusSelection | undefined;
      if (raw) {
        try { state = JSON.parse(raw); } catch { throw new BotError("invalid_status_selection"); }
        if (!state || !Number.isInteger(state.index) || !RULES[state.index] || typeof state.nonce !== "string" || !Number.isFinite(state.issuedTime) || !Number.isFinite(state.expiresAt)) throw new BotError("invalid_status_selection");
      }
      const issuedTime = Date.parse(event.issuedTime);
      if (state && state.issuedTime > issuedTime) return false;
      let next = state;
      let reply: string;
      let quickReply: QuickReply | undefined;
      if (open !== undefined) {
        next = { index: Number(open), nonce: hash(JSON.stringify(event)).slice(0, 24), issuedTime, expiresAt: now() + 15 * 60000, active: true };
        reply = `${RULES[next.index][0]} 날짜를 선택하거나 YYYY-MM-DD 형식으로 입력해주세요.\n예: ${seoulDate(now())}\n선택하신 분이 15분 이내에 응답해주세요.`;
        const nonce = next.nonce;
        quickReply = { items: [["오늘", "today"], ["어제", "yesterday"], ["직접 입력", "input"], ["취소", "cancel"]].map(([label, action]) => ({ action: { type: "postback", label, data: `${DATE_PREFIX}${nonce}:${action}`, text: label } })) };
      } else if (!state?.active || state.expiresAt <= now() || (choice && choice[0] !== state.nonce)) {
        if (!choice) return false;
        reply = "이 날짜 버튼은 만료되었거나 다른 분의 선택입니다. 본인이 하단 상태 메뉴에서 다시 선택해주세요.";
      } else {
        const action = choice?.[1] || (text === "오늘" ? "today" : text === "어제" ? "yesterday" : ["취소", "#취소"].includes(text) ? "cancel" : "date");
        if (action === "cancel") {
          next = { ...state, issuedTime, active: false };
          reply = "날짜 입력을 취소했습니다.";
        } else if (action === "input") {
          reply = `${RULES[state.index][0]} 날짜를 YYYY-MM-DD 형식으로 입력해주세요.\n예: ${seoulDate(now())}`;
        } else {
          const date = action === "today" ? seoulDate(now()) : action === "yesterday" ? seoulDate(now() - 86400000) : text;
          if (!validDate(date)) reply = `올바른 날짜를 YYYY-MM-DD 형식으로 입력해주세요.\n예: ${seoulDate(now())}`;
          else {
            const [keyword, message] = RULES[state.index];
            reply = `${date} ${keyword} · ${message}`;
            next = { ...state, issuedTime, active: false };
          }
        }
      }
      deliveryConfig();
      const job: Job = { channelId, text: reply, kind: "message", status: "pending", ...(quickReply ? { quickReply } : {}) };
      const result = await redis(["EVAL", INTERACT, 3, stateKey, jobKey, queue(), raw || "", next ? JSON.stringify(next) : "", JSON.stringify(job), now()]);
      if (result !== -1) return true;
    }
    throw new BotError("status_selection_conflict");
  }
  async function accept(request: Request) {
    if (request.headers.get("x-works-botid") !== required("NAVERWORKS_BOT_ID")) throw new BotError("invalid_bot", 401);
    if (Number(request.headers.get("content-length")) > 65536) throw new BotError("body_too_large", 413);
    const reader = request.body?.getReader();
    if (!reader) throw new BotError("missing_body", 400);
    const chunks: Uint8Array[] = []; let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 65536) { await reader.cancel(); throw new BotError("body_too_large", 413); }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const raw = Buffer.concat(chunks);
    if (!validSignature(raw, request.headers.get("x-works-signature") || "", required("NAVERWORKS_BOT_SECRET"))) throw new BotError("invalid_signature", 401);
    let event: Event;
    try { event = JSON.parse(raw.toString("utf8")); } catch { throw new BotError("invalid_json", 400); }
    if (!event || typeof event !== "object" || !event.source || typeof event.source !== "object") throw new BotError("invalid_event", 400);
    const timestamp = Date.parse(event.issuedTime);
    if (!Number.isFinite(timestamp) || Math.abs(now() - timestamp) > 10 * 60 * 1000) throw new BotError("expired_event", 400);
    const channelId = event.source.channelId;
    if (typeof channelId !== "string" || !channelId || channelId.length > 256) return false;
    if (await statusInteraction(event, channelId)) return true;
    const actions: Job[] = [];
    let rememberChannel = event.type === "join";
    if (rememberChannel) actions.push({ channelId, text: `${WELCOME}\n\n채널 ID\n${channelId}`, kind: "welcome", status: "pending" });
    if (event.type === "message" && typeof event.source.userId === "string" && event.source.userId !== env.NAVERWORKS_BOT_ID && event.content?.type === "text" && typeof event.content.text === "string") {
      const calendarCommand = /(^|\n)[ \t]*#일정[ \t]*(?:\r?\n|$)/u.test(event.content.text);
      if (calendarCommand) {
        const entry = parseCalendarCommand(event.content.text);
        actions.push({ channelId, kind: "message", status: "pending",
          text: entry ? `${entry.summary}\n[사무소 일정] 캘린더에 등록했습니다.` : CALENDAR_HELP,
          ...(entry ? { calendar: { ...entry, eventId: `soop-bot-${hash(JSON.stringify(event))}` } } : {}),
        });
      }
      const hashtags = new Map<string, string>();
      for (const [, date, keyword] of (calendarCommand ? "" : event.content.text).matchAll(/(?:(?<![\p{L}\p{M}\p{N}_-])(\d{4}-\d{2}-\d{2})[ \t]+)?(#[\p{L}\p{M}\p{N}_]+)/gu)) {
        if (!hashtags.get(keyword)) hashtags.set(keyword, date ?? "");
      }
      for (const [keyword, reply] of RULES) {
        const date = hashtags.get(keyword);
        if (date === undefined) continue;
        const text = date ? `${date} ${keyword} · ${reply}` : reply;
        actions.push({ channelId, text, kind: "message", status: "pending" });
      }
      if (hashtags.has(CHANNEL_ID_COMMAND) || hashtags.has("#채널id")) {
        rememberChannel = true;
        actions.push({ channelId, text: `채널 ID\n${channelId}`, kind: "message", status: "pending" });
      }
    }
    if (!actions.length) return false;
    deliveryConfig();
    if (rememberChannel) await redis(["SADD", channelSet(), channelId]);
    for (const action of actions) {
      const id = action.kind === "welcome" ? `welcome:${hash(channelId)}` : `event:${hash(JSON.stringify(event) + action.text)}`;
      await redis(["EVAL", ENQUEUE, 2, prefix() + id, queue(), JSON.stringify(action), action.kind === "welcome" ? 0 : 86400, now()]);
    }
    return true;
  }
  async function readCalendar(from: string, until: string) {
    const bearer = await accessToken("calendar");
    const query = new URLSearchParams({ fromDateTime: from, untilDateTime: until });
    const response = await http(`https://www.worksapis.com/v1.0/users/${encodeURIComponent(required("NAVERWORKS_CALENDAR_USER_ID"))}/calendars/${encodeURIComponent(required("NAVERWORKS_CALENDAR_ID"))}/events?${query}`, {
      headers: { Authorization: `Bearer ${bearer}` }, signal: AbortSignal.timeout(10000), cache: "no-store",
    });
    if (response.status === 401) tokens.delete("calendar");
    if (!response.ok) throw new BotError(`calendar_list_${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.events) || data.events.some((item: { eventComponents?: unknown }) => !Array.isArray(item.eventComponents))) throw new BotError("invalid_calendar_list");
    return data.events.flatMap((item: { eventComponents: CalendarEntry[] }) => item.eventComponents);
  }
  async function sendDigest(date: string, messages: string[]) {
    const channelId = required("NAVERWORKS_DIGEST_CHANNEL_ID");
    const keys: string[] = [];
    deliveryConfig();
    for (const [index, text] of messages.entries()) {
      const key = `${prefix()}digest:${date}:${hash(channelId)}:${index}`;
      const job: Job = { channelId, text, kind: "message", status: "pending" };
      await redis(["EVAL", ENQUEUE, 2, key, queue(), JSON.stringify(job), 86400, now()]);
      keys.push(key);
    }
    // Target this report even if unrelated callback jobs are pending.
    await drain(keys);
    const records = await redis(["MGET", ...keys]) as (string | null)[];
    return records.every(raw => raw && (JSON.parse(raw) as Job).status === "sent");
  }
  async function drain(selectedKeys?: string[]) {
    // Acquire credentials before claiming jobs: authentication outages remain recoverable.
    const jobs = selectedKeys ?? await redis(["ZRANGE", queue(), 0, RULES.length + 1]) as string[];
    if (!jobs.length) return;
    const bearer = await accessToken();
    for (const key of jobs) {
      const raw = await redis(["EVAL", CLAIM, 2, key, queue()]);
      if (!raw) continue;
      const job = JSON.parse(raw) as Job;
      let state: Job["status"] = "uncertain";
      if (job.calendar) {
        try { await registerCalendar(job.calendar); }
        catch (error) {
          console.error("naverworks_calendar_failed", { job: hash(key), code: error instanceof BotError ? error.code : "calendar_unavailable" });
          job.text = `${job.calendar.summary}\n일정 등록을 확인하지 못했습니다. [사무소 일정] 캘린더에서 등록 여부를 확인한 뒤 다시 시도해주세요.`;
        }
        // Keep the determined outcome when a message delivery is retried.
        delete job.calendar;
        await redis(["EVAL", FINISH, 2, key, queue(), JSON.stringify({ ...job, status: "sending" }), 86400, "sending", now()]);
      }
      try {
        const response = await http(`https://www.worksapis.com/v1.0/bots/${encodeURIComponent(required("NAVERWORKS_BOT_ID"))}/channels/${encodeURIComponent(job.channelId)}/messages`, {
          method: "POST", headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
          body: JSON.stringify({ content: { type: "text", text: job.text, ...(job.quickReply ? { quickReply: job.quickReply } : {}) } }), signal: AbortSignal.timeout(10000), cache: "no-store",
        });
        state = response.ok ? "sent" : response.status >= 500 ? "uncertain" : "pending";
        if (response.status === 401) tokens.delete("bot.message");
        if (!response.ok) console.error("naverworks_delivery_rejected", { job: hash(key), status: response.status });
      } catch {
        // The remote server may have accepted a timed-out request. Never resend blindly.
        console.error("naverworks_delivery_uncertain", { job: hash(key) });
      }
      await redis(["EVAL", FINISH, 2, key, queue(), JSON.stringify({ ...job, status: state }), job.kind === "welcome" ? 0 : 86400, state, now()]);
      if (state === "sent") console.info("naverworks_delivery_sent", { job: hash(key), kind: job.kind });
    }
  }
  function authorizedRetry(request: Request) {
    return !!env.NAVERWORKS_RETRY_SECRET && safeEqual(request.headers.get("authorization") || "", `Bearer ${env.NAVERWORKS_RETRY_SECRET}`);
  }
  function authorizedChannelSync(request: Request) {
    return !!env.NAVERWORKS_CHANNEL_SYNC_SECRET && safeEqual(
      request.headers.get("authorization") || "", `Bearer ${env.NAVERWORKS_CHANNEL_SYNC_SECRET}`,
    );
  }
  function authorizedDigest(request: Request) {
    const authorization = request.headers.get("authorization") || "";
    return [env.CRON_SECRET, env.NAVERWORKS_DIGEST_SECRET].some(secret => !!secret && safeEqual(authorization, `Bearer ${secret}`));
  }
  return { accept, drain, authorizedRetry, authorizedChannelSync, channelIds, readCalendar, sendDigest, authorizedDigest };
}
