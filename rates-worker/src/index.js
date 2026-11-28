/**
 * Shakhashero rates worker (Cloudflare Workers + KV)
 *
 * - Pulls Syrian pound rates from SP Today (الليرة اليوم) on a schedule.
 * - Lets authorised staff override any rate from a Telegram bot.
 * - Serves the merged board to the website at GET /rates.
 *
 * Secrets (wrangler secret put):  SPTODAY_KEY, TELEGRAM_TOKEN, TELEGRAM_SECRET
 * Vars (wrangler.toml):           ALLOWED_IDS, BOARD, CITY, OPEN_HOUR, CLOSE_HOUR, ALLOWED_ORIGINS
 * KV binding:                     RATES
 */

const SPTODAY_URL = "https://api-v2.sp-today.com/api/v1/currencies";
const TZ = "Asia/Damascus";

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

const list = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);

function damascusClock(date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(date);
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  return { hour: get("hour") % 24, minute: get("minute") };
}

/** Inside opening hours: refresh on every cron tick. Outside: once an hour. */
export function shouldRefresh(env, date = new Date()) {
  const { hour, minute } = damascusClock(date);
  const open = Number(env.OPEN_HOUR ?? 9);
  const close = Number(env.CLOSE_HOUR ?? 18);
  if (hour >= open && hour < close) return true;
  return minute < 2; // the */2 cron lands once in the first two minutes of each hour
}

const round = (n) => Math.round(n * 100) / 100;

/* ------------------------------------------------------------------ */
/* SP Today                                                            */
/* ------------------------------------------------------------------ */

/** Normalise the SP Today payload to new pounds for the configured city. */
export function normaliseSpToday(json, env) {
  if (!json || !json.ok || !json.data || !Array.isArray(json.data.currencies)) {
    throw new Error("Unexpected SP Today payload");
  }
  const city = env.CITY || "damascus";
  const divisor = json.data.unit === "old" ? 100 : 1;
  const rates = {};
  for (const c of json.data.currencies) {
    const p = c.cities && c.cities[city];
    if (!p || !(p.buy > 0) || !(p.sell > 0)) continue;
    rates[c.code] = {
      code: c.code,
      name: c.name_ar || c.name || c.code,
      buy: round(p.buy / divisor),
      sell: round(p.sell / divisor),
      change: typeof p.change === "number" ? p.change : 0, // percent
    };
  }
  return { updatedAt: json.data.updated_at, fetchedAt: new Date().toISOString(), rates };
}

export async function refreshFromSpToday(env) {
  const res = await fetch(SPTODAY_URL, {
    headers: { "X-API-Key": env.SPTODAY_KEY, Accept: "application/json" },
  });
  const remaining = res.headers.get("X-Ratelimit-Remaining");
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const code = json && json.error && json.error.code;
    throw new Error("SP Today " + res.status + (code ? " " + code : ""));
  }
  const snap = normaliseSpToday(json, env);
  snap.quotaRemaining = remaining === null ? null : Number(remaining);
  await env.RATES.put("auto", JSON.stringify(snap));
  return snap;
}

/* ------------------------------------------------------------------ */
/* Board                                                               */
/* ------------------------------------------------------------------ */

async function readJSON(env, key, fallback) {
  const v = await env.RATES.get(key);
  return v ? JSON.parse(v) : fallback;
}

/** Merge automatic rates with manual overrides, in board order. */
export async function buildBoard(env) {
  const auto = await readJSON(env, "auto", { rates: {}, updatedAt: null });
  const overrides = await readJSON(env, "overrides", {});
  const board = list(env.BOARD || "USD,EUR,TRY,SAR,AED,GBP");

  let latest = auto.updatedAt ? Date.parse(auto.updatedAt) : 0;
  const rates = [];
  for (const code of board) {
    const a = auto.rates[code];
    const o = overrides[code];
    if (!a && !o) continue;
    if (o) {
      latest = Math.max(latest, Date.parse(o.at));
      rates.push({ code, name: (a && a.name) || o.name || code, buy: o.buy, sell: o.sell,
        change: a ? a.change : 0, source: "manual" });
    } else {
      rates.push({ code, name: a.name, buy: a.buy, sell: a.sell, change: a.change, source: "auto" });
    }
  }
  return {
    ok: true,
    unit: "new",
    updatedAt: latest ? new Date(latest).toISOString() : null,
    rates,
  };
}

/* ------------------------------------------------------------------ */
/* Telegram bot                                                        */
/* ------------------------------------------------------------------ */

const HELP = [
  "أوامر تحديث الأسعار:",
  "",
  "الأسعار  ← عرض الشاشة الحالية",
  "USD 154 154.5  ← تثبيت سعر الشراء والمبيع يدوياً",
  "تلقائي USD  ← إرجاع العملة إلى سعر الليرة اليوم",
  "تلقائي الكل  ← إلغاء كل الأسعار اليدوية",
  "تحديث  ← جلب أسعار الليرة اليوم الآن",
  "",
  "تُقبل الأسعار بالليرة الجديدة أو القديمة (15400 تُسجَّل 154.00)، وبالأرقام العربية أو الإنكليزية.",
].join("\n");

const fmt = (n) => Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function boardText(board) {
  if (!board.rates.length) return "لا توجد أسعار بعد. أرسل «تحديث» لجلبها.";
  const lines = board.rates.map((r) =>
    r.code + "  شراء " + fmt(r.buy) + "  مبيع " + fmt(r.sell) + (r.source === "manual" ? "  ✋ يدوي" : ""));
  const when = board.updatedAt
    ? new Date(board.updatedAt).toLocaleString("ar-SY-u-nu-latn", { timeZone: TZ, hour: "numeric", minute: "2-digit", day: "numeric", month: "long" })
    : "—";
  return lines.join("\n") + "\n\nآخر تحديث: " + when;
}

/**
 * Parse "USD 154 154.5" (also Arabic digits, "/set USD ...").
 * Returns {code, buy, sell} or null.
 */
export function parseSet(text) {
  const t = toLatin(text).replace(/^\/set\s+/i, "").trim();
  const m = t.match(/^([A-Za-z]{3})\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)$/);
  if (!m) return null;
  return { code: m[1].toUpperCase(), buy: Number(m[2]), sell: Number(m[3]) };
}

/**
 * Staff may type old pounds (15400) or new (154). If the typed value is
 * roughly 100× the reference rate, treat it as old pounds.
 */
export function toNewPounds(value, reference) {
  if (reference > 0 && value / reference > 20) return round(value / 100);
  return round(value);
}

export async function handleCommand(text, env) {
  const raw = String(text || "").trim();
  const t = toLatin(raw).replace(/@\w+$/, "");
  const lower = t.toLowerCase();

  if (/^\/(start|help)$/.test(lower) || t === "مساعدة") return HELP;

  if (/^\/(prices|rates)$/.test(lower) || t === "الأسعار" || t === "الاسعار") {
    return boardText(await buildBoard(env));
  }

  if (/^\/refresh$/.test(lower) || t === "تحديث") {
    try {
      const snap = await refreshFromSpToday(env);
      const q = snap.quotaRemaining === null ? "" : "\nالطلبات المتبقية هذا الشهر: " + snap.quotaRemaining;
      return "تم جلب أسعار الليرة اليوم.\n\n" + boardText(await buildBoard(env)) + q;
    } catch (e) {
      return "تعذّر جلب الأسعار من الليرة اليوم (" + e.message + "). الشاشة تعرض آخر أسعار محفوظة.";
    }
  }

  const auto = t.match(/^(?:\/auto|تلقائي)\s*(.*)$/i);
  if (auto) {
    const arg = auto[1].trim().toUpperCase();
    const overrides = await readJSON(env, "overrides", {});
    if (!arg || arg === "الكل" || arg === "ALL") {
      await env.RATES.put("overrides", "{}");
      return "أُلغيت كل الأسعار اليدوية. الشاشة تتبع الليرة اليوم الآن.";
    }
    if (!overrides[arg]) return arg + " ليس عليها سعر يدوي.";
    delete overrides[arg];
    await env.RATES.put("overrides", JSON.stringify(overrides));
    return arg + " عادت إلى سعر الليرة اليوم.";
  }

  const set = parseSet(t);
  if (set) {
    const board = list(env.BOARD || "USD,EUR,TRY,SAR,AED,GBP");
    const autoSnap = await readJSON(env, "auto", { rates: {} });
    const ref = autoSnap.rates[set.code];
    if (board.indexOf(set.code) < 0 && !ref) {
      return "العملة " + set.code + " غير موجودة على الشاشة. العملات المتاحة: " + board.join("، ");
    }
    const buy = toNewPounds(set.buy, ref ? ref.buy : 0);
    const sell = toNewPounds(set.sell, ref ? ref.sell : 0);
    if (!(buy > 0) || !(sell > 0)) return "السعر يجب أن يكون أكبر من صفر.";
    if (buy > sell) return "سعر الشراء (" + fmt(buy) + ") أعلى من سعر المبيع (" + fmt(sell) + "). أرسل الشراء أولاً ثم المبيع.";
    if (ref && (Math.abs(buy - ref.buy) / ref.buy > 0.25)) {
      return "السعر " + fmt(buy) + " يبتعد أكثر من 25% عن سعر الليرة اليوم (" + fmt(ref.buy) +
        "). تأكد من الرقم وأرسله مرة أخرى بصيغة: " + set.code + " شراء مبيع";
    }
    const overrides = await readJSON(env, "overrides", {});
    overrides[set.code] = { buy, sell, at: new Date().toISOString(), name: ref ? ref.name : set.code };
    await env.RATES.put("overrides", JSON.stringify(overrides));
    return "سُجّل " + set.code + ": شراء " + fmt(buy) + "، مبيع " + fmt(sell) + " (بالليرة الجديدة).\n" +
      "يبقى هذا السعر حتى ترسل «تلقائي " + set.code + "».";
  }

  return "لم أفهم الرسالة.\n\n" + HELP;
}

async function sendTelegram(env, chatId, text) {
  await fetch("https://api.telegram.org/bot" + env.TELEGRAM_TOKEN + "/sendMessage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
  });
}

export async function handleTelegram(request, env) {
  if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.TELEGRAM_SECRET) {
    return new Response("forbidden", { status: 403 });
  }
  const update = await request.json().catch(() => null);
  const msg = update && (update.message || update.edited_message);
  if (!msg || !msg.text) return new Response("ok");

  const fromId = String(msg.from && msg.from.id);
  const text = msg.text.trim();

  // Anyone can ask for their id, so staff can be added without guesswork.
  if (/^\/myid$/i.test(text) || text === "رقمي") {
    await sendTelegram(env, msg.chat.id, "رقمك على تلغرام: " + fromId + "\nأعطه للإدارة لإضافتك.");
    return new Response("ok");
  }
  if (list(env.ALLOWED_IDS).indexOf(fromId) < 0) {
    await sendTelegram(env, msg.chat.id, "هذا البوت مخصص لموظفي شخاشيرو. أرسل «رقمي» واطلب من الإدارة إضافتك.");
    return new Response("ok");
  }
  const reply = await handleCommand(text, env);
  await sendTelegram(env, msg.chat.id, reply);
  return new Response("ok");
}

/* ------------------------------------------------------------------ */
/* HTTP + cron entry points                                            */
/* ------------------------------------------------------------------ */

function cors(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = list(env.ALLOWED_ORIGINS);
  const ok = !allowed.length || allowed.indexOf(origin) >= 0;
  return ok && origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {};
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/rates") {
      const board = await buildBoard(env);
      return new Response(JSON.stringify(board), {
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

  async scheduled(event, env, ctx) {
    if (!shouldRefresh(env, new Date(event.scheduledTime))) return;
    ctx.waitUntil(refreshFromSpToday(env).catch((e) => console.error("refresh failed:", e.message)));
  },
};
