/**
 * Shakhashero rates worker (Cloudflare Workers + KV)
 *
 * Staff set the rate board from a Telegram bot; the website reads it at GET /rates.
 *
 * Secrets (wrangler secret put):  TELEGRAM_TOKEN, TELEGRAM_SECRET
 * Vars (wrangler.toml):           ALLOWED_IDS, BOARD, ALLOWED_ORIGINS
 * KV binding:                     RATES   (keys: "rates", "log")
 */

const TZ = "Asia/Damascus";
const LOG_SIZE = 50;
const JUMP_LIMIT = 0.25; // a change larger than 25% needs «تأكيد»

const NAMES = {
  USD: "دولار أمريكي", EUR: "يورو", TRY: "ليرة تركية", SAR: "ريال سعودي", AED: "درهم إماراتي",
  GBP: "جنيه إسترليني", JOD: "دينار أردني", KWD: "دينار كويتي", QAR: "ريال قطري", EGP: "جنيه مصري",
  SEK: "كرونة سويدية", CAD: "دولار كندي", CHF: "فرنك سويسري", OMR: "ريال عماني", BHD: "دينار بحريني",
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
export function toLatin(s) {
  return String(s)
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/٫/g, ".")
    .replace(/[٬,]/g, "");
}

const list = (s) => String(s || "").split(",").map((x) => x.trim().toUpperCase()).filter(Boolean);
const board = (env) => list(env.BOARD || "USD,EUR,TRY,SAR,AED,GBP");
const round = (n) => Math.round(n * 100) / 100;
const fmt = (n) => Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt0 = (n) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 0 });

/** YYYY-MM-DD in Damascus, used to know when a new trading day starts. */
export function damascusDay(date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(date);
}

function when(iso) {
  return new Date(iso).toLocaleString("ar-SY-u-nu-latn", {
    timeZone: TZ, hour: "numeric", minute: "2-digit", day: "numeric", month: "long",
  });
}

async function readJSON(env, key, fallback) {
  const v = await env.RATES.get(key);
  return v ? JSON.parse(v) : fallback;
}

/* ------------------------------------------------------------------ */
/* Board                                                               */
/* ------------------------------------------------------------------ */

/** The public board, in BOARD order. change = % move since the day's first price. */
export async function buildBoard(env) {
  const rates = await readJSON(env, "rates", {});
  let latest = 0;
  const out = [];
  for (const code of board(env)) {
    const r = rates[code];
    if (!r) continue;
    latest = Math.max(latest, Date.parse(r.at));
    const change = r.dayOpen > 0 ? round(((r.buy - r.dayOpen) / r.dayOpen) * 100) : 0;
    out.push({ code, name: NAMES[code] || code, buy: r.buy, sell: r.sell, change });
  }
  return { ok: true, unit: "new", updatedAt: latest ? new Date(latest).toISOString() : null, rates: out };
}

/* ------------------------------------------------------------------ */
/* Commands                                                            */
/* ------------------------------------------------------------------ */

export const HELP = [
  "أوامر شاشة الأسعار:",
  "",
  "الأسعار  ← عرض الشاشة الحالية",
  "USD 154 154.5  ← سعر الشراء ثم المبيع",
  "السجل  ← آخر التعديلات ومن قام بها",
  "رقمي  ← رقم حسابك على تلغرام",
  "",
  "تُقبل الأرقام العربية والإنكليزية، وبالليرة الجديدة أو القديمة (15400 تُسجَّل 154.00).",
  "إذا تغيّر السعر أكثر من 25% أضف كلمة «تأكيد» في آخر الرسالة.",
].join("\n");

function boardText(b, env) {
  const missing = board(env).filter((c) => !b.rates.some((r) => r.code === c));
  if (!b.rates.length) return "الشاشة فارغة. أرسل السعر بهذه الصيغة:\nUSD 154 154.5";
  const lines = b.rates.map((r) => r.code + "  شراء " + fmt(r.buy) + "  مبيع " + fmt(r.sell));
  let text = lines.join("\n") + "\n\nآخر تحديث: " + when(b.updatedAt);
  if (missing.length) text += "\nلم تُسعَّر بعد: " + missing.join("، ");
  return text;
}

/**
 * Parse "USD 154 154.5" (Arabic digits ok, optional trailing «تأكيد», optional "/set").
 * Returns {code, buy, sell, confirmed} or null.
 */
export function parseSet(text) {
  let t = toLatin(text).replace(/^\/set\s+/i, "").trim();
  let confirmed = false;
  if (/\s+(تأكيد|تاكيد|confirm)$/i.test(t)) { confirmed = true; t = t.replace(/\s+\S+$/, ""); }
  const m = t.match(/^([A-Za-z]{3})\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)$/);
  if (!m) return null;
  return { code: m[1].toUpperCase(), buy: Number(m[2]), sell: Number(m[3]), confirmed };
}

/**
 * Staff may type old pounds (15400) or new (154). With a current price to compare to,
 * a value ~100× bigger is old pounds. Without one, values of 1,000+ are old pounds
 * (no board currency is worth 1,000 new pounds).
 */
export function toNewPounds(value, reference) {
  if (reference > 0) return value / reference > 20 ? round(value / 100) : round(value);
  return value >= 1000 ? round(value / 100) : round(value);
}

export async function handleCommand(text, env, who = { id: "", name: "" }) {
  const t = toLatin(String(text || "").trim()).replace(/@\w+/, "").trim();
  const lower = t.toLowerCase();

  if (/^\/(start|help)$/.test(lower) || t === "مساعدة") return HELP;

  if (/^\/(prices|rates)$/.test(lower) || t === "الأسعار" || t === "الاسعار") {
    return boardText(await buildBoard(env), env);
  }

  if (/^\/log$/.test(lower) || t === "السجل") {
    const log = await readJSON(env, "log", []);
    if (!log.length) return "لا توجد تعديلات بعد.";
    return "آخر التعديلات:\n\n" + log.slice(0, 10).map((e) =>
      when(e.at) + "  " + e.code + " " + fmt(e.buy) + " / " + fmt(e.sell) + "  (" + e.by + ")").join("\n");
  }

  const set = parseSet(t);
  if (set) {
    if (board(env).indexOf(set.code) < 0) {
      return "العملة " + set.code + " غير موجودة على الشاشة. العملات المتاحة: " + board(env).join("، ");
    }
    const rates = await readJSON(env, "rates", {});
    const cur = rates[set.code];
    const buy = toNewPounds(set.buy, cur ? cur.buy : 0);
    const sell = toNewPounds(set.sell, cur ? cur.sell : 0);
    if (!(buy > 0) || !(sell > 0)) return "السعر يجب أن يكون أكبر من صفر.";
    if (buy > sell) return "سعر الشراء (" + fmt(buy) + ") أعلى من سعر المبيع (" + fmt(sell) + "). أرسل الشراء أولاً ثم المبيع.";
    if (cur && !set.confirmed && Math.abs(buy - cur.buy) / cur.buy > JUMP_LIMIT) {
      return "السعر الجديد " + fmt(buy) + " يبتعد أكثر من 25% عن السعر الحالي " + fmt(cur.buy) + ".\n" +
        "إذا كان صحيحاً أرسله مع كلمة تأكيد:\n" + set.code + " " + set.buy + " " + set.sell + " تأكيد";
    }

    const now = new Date();
    const sameDay = cur && damascusDay(new Date(cur.at)) === damascusDay(now);
    rates[set.code] = { buy, sell, at: now.toISOString(), by: who.name || who.id, dayOpen: sameDay ? cur.dayOpen : (cur ? cur.buy : buy) };
    await env.RATES.put("rates", JSON.stringify(rates));

    const log = await readJSON(env, "log", []);
    log.unshift({ at: now.toISOString(), code: set.code, buy, sell, by: who.name || who.id, id: who.id });
    await env.RATES.put("log", JSON.stringify(log.slice(0, LOG_SIZE)));

    return "سُجّل " + set.code + ": شراء " + fmt(buy) + "، مبيع " + fmt(sell) + "\n" +
      "(بالقديمة: " + fmt0(buy * 100) + " / " + fmt0(sell * 100) + ")\nيظهر على الموقع خلال دقيقتين.";
  }

  return "لم أفهم الرسالة.\n\n" + HELP;
}

/* ------------------------------------------------------------------ */
/* Telegram                                                            */
/* ------------------------------------------------------------------ */

async function sendTelegram(env, chatId, text) {
  await fetch("https://api.telegram.org/bot" + env.TELEGRAM_TOKEN + "/sendMessage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
  });
}

export async function handleTelegram(request, env) {
  if (!env.TELEGRAM_SECRET || request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.TELEGRAM_SECRET) {
    return new Response("forbidden", { status: 403 });
  }
  const update = await request.json().catch(() => null);
  const msg = update && update.message;
  if (!msg || !msg.text) return new Response("ok");

  const from = msg.from || {};
  const who = { id: String(from.id), name: [from.first_name, from.last_name].filter(Boolean).join(" ") || from.username || "" };
  const text = msg.text.trim();

  // Anyone can ask for their id, so staff can be added without guesswork.
  if (/^\/myid$/i.test(text) || text === "رقمي") {
    await sendTelegram(env, msg.chat.id, "رقمك على تلغرام: " + who.id + "\nأعطه للإدارة لإضافتك.");
    return new Response("ok");
  }
  if (list(env.ALLOWED_IDS).indexOf(who.id) < 0) {
    await sendTelegram(env, msg.chat.id, "هذا البوت مخصص لموظفي شخاشيرو. أرسل «رقمي» واطلب من الإدارة إضافتك.");
    return new Response("ok");
  }
  await sendTelegram(env, msg.chat.id, await handleCommand(text, env, who));
  return new Response("ok");
}

/* ------------------------------------------------------------------ */
/* HTTP                                                                */
/* ------------------------------------------------------------------ */

function cors(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const ok = !allowed.length || allowed.indexOf(origin) >= 0;
  return ok && origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {};
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/rates") {
      return new Response(JSON.stringify(await buildBoard(env)), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "public, max-age=60",
          ...cors(request, env),
        },
      });
    }

    if (request.method === "POST" && url.pathname === "/telegram") {
      return handleTelegram(request, env);
    }

    return new Response("Not found", { status: 404 });
  },
};
