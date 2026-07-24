import type { DealInput } from "./types";

/**
 * LLM extraction of happy-hour offers from venue-site text: unlike the regex
 * pass (times only), this captures what is actually offered — "$5 draft beer,
 * half-price appetizers" — as the deal description.
 *
 * Provider order: OpenRouter (OPENROUTER_API_KEY, model from EXTRACT_MODEL,
 * default gpt-5-nano ≈ $0.0007/venue) → Anthropic direct (ANTHROPIC_API_KEY,
 * Haiku ≈ $0.012/venue) → caller falls back to regex.
 */

const OPENROUTER_MODEL = process.env.EXTRACT_MODEL ?? "openai/gpt-5-nano";
const ANTHROPIC_MODEL = "claude-haiku-4-5-20251001";

export function aiEnabled(): boolean {
  return !!(process.env.OPENROUTER_API_KEY || process.env.ANTHROPIC_API_KEY);
}

const PROMPT = `Extract the happy hour deals from this restaurant/bar web page text.

Respond with ONLY a JSON array, no prose. Each element:
{
  "description": string,   // the actual offer with prices, e.g. "$5 draft beer, $6 house wine, half-price appetizers" — max 140 chars, English
  "days": number[],        // days this window runs: 0=Sunday … 6=Saturday
  "start": "HH:MM" | null, // 24-hour start time, null only when allDay
  "end": "HH:MM" | null,   // 24-hour end time, null when untilClose or allDay
  "untilClose": boolean,
  "allDay": boolean
}

Rules:
- Only recurring weekly happy hour / drink-and-food-special windows that the page states. No one-off events, no regular menus, no brunch.
- Times without am/pm mean afternoon/evening (e.g. "3 - 6" is 15:00-18:00).
- Read the days carefully. A window that says "daily", "every day" or names no day is [0,1,2,3,4,5,6] — do NOT narrow it to one day. Only restrict days when the text explicitly names them (e.g. "Monday only", "Fri-Sat").
- IMPORTANT — multi-location menus: a menu may list deals for several locations (e.g. one section "available at Kits, White Rock…" and another "X location only"). Include ONLY deals that apply to THIS venue's location; ignore any section explicitly limited to a different location.
- Different schedules (e.g. weekday afternoon vs late-night) are separate elements. At most 4 elements.
- Summarize the best concrete offers into the description; if the page names no specific items or prices, use "Drink & food specials".
- If the page contains no happy hour information at all, respond with [].`;

type RawDeal = {
  description?: unknown;
  days?: unknown;
  start?: unknown;
  end?: unknown;
  untilClose?: unknown;
  allDay?: unknown;
};

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

function validate(raw: RawDeal[]): DealInput[] {
  const out: DealInput[] = [];
  for (const d of raw) {
    if (typeof d.description !== "string") continue;
    const days = Array.isArray(d.days)
      ? [...new Set(d.days.filter((x): x is number => Number.isInteger(x) && x >= 0 && x <= 6))].sort(
          (a, b) => a - b
        )
      : [];
    if (days.length === 0) continue;
    const untilClose = d.untilClose === true;
    const start = typeof d.start === "string" && HM.test(d.start) ? d.start : null;
    const end = typeof d.end === "string" && HM.test(d.end) ? d.end : null;
    // models sometimes express "all day" as 00:00–23:59
    const allDay = d.allDay === true || (start === "00:00" && end != null && end >= "23:30");
    if (!allDay && !start) continue;
    if (!allDay && !untilClose && !end) continue;
    out.push({
      description: d.description.trim().slice(0, 140) || "Drink & food specials",
      days,
      allDay,
      start: allDay ? null : start,
      end: allDay || untilClose ? null : end,
      untilClose: allDay ? false : untilClose,
    });
  }
  return out.slice(0, 4);
}

type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } }
  | { type: "file"; file: { filename: string; file_data: string } };

/** `pdfEngine` attaches OpenRouter's file-parser plugin for PDF content. */
async function callOpenRouter(
  content: string | ContentPart[],
  pdfEngine?: "pdf-text" | "mistral-ocr"
): Promise<string | null> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return null;
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://happyeverhour.com",
      "X-Title": "HappyEverHour discovery",
    },
    body: JSON.stringify({
      model: OPENROUTER_MODEL,
      // Reasoning models spend part of this budget on hidden reasoning tokens;
      // keep it high so the JSON answer is never truncated.
      max_tokens: 6000,
      messages: [{ role: "user", content }],
      // Keep reasoning cheap and fast; OpenRouter drops this for models that don't support it.
      ...(OPENROUTER_MODEL.startsWith("openai/") ? { reasoning: { effort: "low" } } : {}),
      ...(pdfEngine ? { plugins: [{ id: "file-parser", pdf: { engine: pdfEngine } }] } : {}),
    }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return data.choices?.[0]?.message?.content ?? null;
}

async function callAnthropic(userContent: string): Promise<string | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: ANTHROPIC_MODEL,
      max_tokens: 1024,
      messages: [{ role: "user", content: userContent }],
    }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { content?: { type: string; text?: string }[] };
  return data.content?.find((b) => b.type === "text")?.text ?? null;
}

/** Long pages get focused on the regions around "happy" mentions so the section isn't cut off. */
function focus(text: string): string {
  if (text.length <= 60000) return text;
  const idxs: number[] = [];
  const re = /happy/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && idxs.length < 8) idxs.push(m.index);
  if (idxs.length === 0) return text.slice(0, 60000);
  const windows: [number, number][] = [];
  for (const i of idxs) {
    const s = Math.max(0, i - 2000);
    const e = Math.min(text.length, i + 4000);
    if (windows.length > 0 && s <= windows[windows.length - 1][1]) {
      windows[windows.length - 1][1] = e;
    } else {
      windows.push([s, e]);
    }
  }
  return [text.slice(0, 8000), ...windows.map(([s, e]) => text.slice(s, e))]
    .join("\n…\n")
    .slice(0, 60000);
}

/**
 * Returns the extracted deals, [] when the model says the page has no happy
 * hour, or null when no model is configured / the call failed.
 */
export async function aiExtractDeals(
  pageText: string,
  venueName: string
): Promise<DealInput[] | null> {
  const userContent = `${PROMPT}\n\nVenue: ${venueName}\n\nPage text:\n${focus(pageText)}`;
  try {
    const text = (await callOpenRouter(userContent)) ?? (await callAnthropic(userContent));
    if (!text) return null;
    const json = text.match(/\[[\s\S]*\]/)?.[0];
    if (!json) return null;
    return validate(JSON.parse(json) as RawDeal[]);
  } catch {
    return null;
  }
}

/**
 * PDF menus (very common for happy hour): the file goes to OpenRouter's
 * file-parser with the "mistral-ocr" engine (~$0.006/PDF). Menu PDFs are
 * almost always designed/image-heavy — the free "pdf-text" engine returns
 * garbled partial text on them (wrong days/prices), so OCR is worth the cent.
 * Print-res PDFs are large, hence the generous size cap.
 */
export async function aiExtractDealsFromPdf(
  pdfUrl: string,
  venueName: string
): Promise<DealInput[] | null> {
  if (!process.env.OPENROUTER_API_KEY) return null;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 20000);
    const res = await fetch(pdfUrl, {
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/126.0" },
    }).finally(() => clearTimeout(t));
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 25_000_000) return null;
    const dataUrl = `data:application/pdf;base64,${Buffer.from(buf).toString("base64")}`;
    const content: ContentPart[] = [
      { type: "text", text: `${PROMPT}\n\nVenue: ${venueName}\n\nThe menu is the attached PDF:` },
      { type: "file", file: { filename: "menu.pdf", file_data: dataUrl } },
    ];
    // Small models miss on the first pass of a busy menu; retry on empty.
    return await extractWithRetry(() => callOpenRouter(content, "mistral-ocr"));
  } catch {
    return null;
  }
}

/**
 * Runs an extraction call up to 3 times, returning the first non-empty result.
 * Reason: gpt-5-nano is inconsistent on dense PDF/image menus — a blank first
 * pass is often a flaky miss, not a real "no happy hour". All-blank ⇒ [].
 */
async function extractWithRetry(call: () => Promise<string | null>): Promise<DealInput[]> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const text = await call();
    const json = text?.match(/\[[\s\S]*\]/)?.[0];
    if (json) {
      const deals = validate(JSON.parse(json) as RawDeal[]);
      if (deals.length > 0) return deals;
    }
  }
  return [];
}

/**
 * Vision variant for image-only menus (menu scans/photos): reads the happy-hour
 * schedule straight off the images. OpenRouter-only (needs a multimodal model).
 */
export async function aiExtractDealsFromImages(
  imageUrls: string[],
  venueName: string
): Promise<DealInput[] | null> {
  if (imageUrls.length === 0 || !process.env.OPENROUTER_API_KEY) return null;
  try {
    const content: ContentPart[] = [
      {
        type: "text",
        text: `${PROMPT}\n\nVenue: ${venueName}\n\nThe menu is provided as images:`,
      },
      ...imageUrls.slice(0, 3).map((url) => ({ type: "image_url" as const, image_url: { url } })),
    ];
    return await extractWithRetry(() => callOpenRouter(content));
  } catch {
    return null;
  }
}
