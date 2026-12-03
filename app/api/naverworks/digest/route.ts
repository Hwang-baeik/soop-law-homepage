import { createBot } from "../../../../lib/naverworks-bot";
import { digestWindow, formatCalendarDigest } from "../../../../lib/naverworks-digest";

export const maxDuration = 120;
const bot = createBot();

export async function GET(request: Request) {
  if (!bot.authorizedDigest(request)) return new Response(null, { status: 401 });
  try {
    const window = digestWindow();
    const events = await bot.readCalendar(window.from, window.until);
    const messages = formatCalendarDigest(events, window);
    if (new URL(request.url).searchParams.get("preview") === "1") return Response.json({ date: window.today, messages }, { headers: { "Cache-Control": "no-store" } });
    const sent = await bot.sendDigest(window.today, messages);
    console.info("naverworks_digest_result", { date: window.today, parts: messages.length, sent });
    return Response.json({ date: window.today, sent }, { status: sent ? 200 : 503, headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("naverworks_digest_failed");
    return Response.json({ error: "digest_unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
