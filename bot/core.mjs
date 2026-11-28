/**
 * Shakhashero rate-board bot: platform-independent core.
 *
 * Staff set the rate board from a Telegram bot; the website reads it from /api/rates.
 * The Netlify functions in netlify/functions/ wrap this with Netlify Blobs storage.
 *
 * env = {
 *   RATES: { get(key) -> string|null, put(key, string) },   storage
 *   TELEGRAM_TOKEN, TELEGRAM_SECRET,                          secrets
 *   ADMIN_IDS,        Telegram ids of managers (comma separated); they can add staff
 *   BOARD,            currencies on the board, in order
 *   ALLOWED_ORIGINS,  sites allowed to read /api/rates from another domain
 * }
 * Storage keys: "rates", "log", "staff".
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
/* People                                                              */
/* ------------------------------------------------------------------ */

const isAdmin = (env, id) => list(env.ADMIN_IDS).indexOf(String(id)) >= 0;

export async function isAllowed(env, id) {
  if (isAdmin(env, id)) return true;
  const staff = await readJSON(env, "staff", {});
  return Object.prototype.hasOwnProperty.call(staff, String(id));
}

/* ------------------------------------------------------------------ */
/* Board                                                               */
/* ------------------------------------------------------------------ */

/** The public board, in BOARD order. change = % move since the previous day's last price. */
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
  "USD 154 154.5  ← سعر الشراء ثم المبيع",
  "الأسعار  ← عرض الشاشة الحالية",
  "السجل  ← آخر التعديلات ومن قام بها",
  "رقمي  ← رقم حسابك على تلغرام",
  "",
  "تُقبل الأرقام العربية والإنكليزية، وبالليرة الجديدة أو القديمة (15400 تُسجَّل 154.00).",
  "إذا تغيّر السعر أكثر من 25% أضف كلمة «تأكيد» في آخر الرسالة.",
].join("\n");

export const ADMIN_HELP = [
  "",
  "أوامر المدير:",
  "إضافة 123456789 سامي  ← إضافة موظف (الرقم من أمر «رقمي»)",
  "إزالة 123456789  ← إزالة موظف",
  "الموظفين  ← قائمة الموظفين",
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

async function adminCommand(t, env) {
  const add = t.match(/^(?:إضافة|اضافة|\/add)\s+(\d{3,15})\s*(.*)$/i);
  if (add) {
    const staff = await readJSON(env, "staff", {});
    staff[add[1]] = add[2].trim() || add[1];
    await env.RATES.put("staff", JSON.stringify(staff));
    return "أُضيف " + staff[add[1]] + " (" + add[1] + "). يستطيع الآن إرسال الأسعار.";
  }
  const del = t.match(/^(?:إزالة|ازالة|حذف|\/remove)\s+(\d{3,15})$/i);
  if (del) {
    const staff = await readJSON(env, "staff", {});
    if (!staff[del[1]]) return "الرقم " + del[1] + " ليس في قائمة الموظفين.";
    const name = staff[del[1]];
    delete staff[del[1]];
    await env.RATES.put("staff", JSON.stringify(staff));
    return "أُزيل " + name + ". لم يعد يستطيع تعديل الأسعار.";
  }
  if (t === "الموظفين" || /^\/staff$/i.test(t)) {
    const staff = await readJSON(env, "staff", {});
    const ids = Object.keys(staff);
    if (!ids.length) return "لا يوجد موظفون بعد. أضف موظفاً بـ: إضافة 123456789 الاسم";
    return "الموظفون:\n" + ids.map((id) => staff[id] + "  " + id).join("\n");
  }
  return null;
}

export async function handleCommand(text, env, who = { id: "", name: "" }) {
  const t = toLatin(String(text || "").trim()).replace(/@\w+/, "").trim();
  const lower = t.toLowerCase();
  const admin = isAdmin(env, who.id);

  if (/^\/(start|help)$/.test(lower) || t === "مساعدة") return HELP + (admin ? ADMIN_HELP : "");

  if (admin) {
    const r = await adminCommand(t, env);
    if (r) return r;
  }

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
    const by = who.name || who.id;
    rates[set.code] = { buy, sell, at: now.toISOString(), by, dayOpen: sameDay ? cur.dayOpen : (cur ? cur.buy : buy) };
    await env.RATES.put("rates", JSON.stringify(rates));

    const log = await readJSON(env, "log", []);
    log.unshift({ at: now.toISOString(), code: set.code, buy, sell, by, id: who.id });
    await env.RATES.put("log", JSON.stringify(log.slice(0, LOG_SIZE)));

    return "سُجّل " + set.code + ": شراء " + fmt(buy) + "، مبيع " + fmt(sell) + "\n" +
      "(بالقديمة: " + fmt0(buy * 100) + " / " + fmt0(sell * 100) + ")\nيظهر على الموقع خلال دقيقة أو دقيقتين.";
  }

  return "لم أفهم الرسالة.\n\n" + HELP + (admin ? ADMIN_HELP : "");
}

/* ------------------------------------------------------------------ */
/* Telegram webhook                                                    */
/* ------------------------------------------------------------------ */

// A failed reply must not fail the webhook: Telegram would resend the update and the
// same price would be applied and logged twice.
async function sendTelegram(env, chatId, text) {
  try {
    await fetch("https://api.telegram.org/bot" + env.TELEGRAM_TOKEN + "/sendMessage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
  } catch (e) {
    console.error("telegram reply failed:", e.message);
  }
}

export async function handleTelegram(request, env) {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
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
  if (!(await isAllowed(env, who.id))) {
    await sendTelegram(env, msg.chat.id, "هذا البوت مخصص لموظفي شخاشيرو. أرسل «رقمي» واطلب من الإدارة إضافتك.");
    return new Response("ok");
  }
  await sendTelegram(env, msg.chat.id, await handleCommand(text, env, who));
  return new Response("ok");
}

/* ------------------------------------------------------------------ */
/* Public rates endpoint                                               */
/* ------------------------------------------------------------------ */

export async function handleRates(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "public, max-age=60",
    // Netlify's CDN answers repeat requests for a minute without running the function (saves credits).
    "Netlify-CDN-Cache-Control": "public, s-maxage=60, stale-while-revalidate=60",
  };
  if (origin && allowed.indexOf(origin) >= 0) { headers["Access-Control-Allow-Origin"] = origin; headers.Vary = "Origin"; }
  return new Response(JSON.stringify(await buildBoard(env)), { headers });
}

/** Build the env object from a key-value store and environment variables. */
export function makeEnv(store, vars) {
  return {
    RATES: {
      get: (k) => store.get(k),
      put: (k, v) => store.set(k, v),
    },
    TELEGRAM_TOKEN: vars.TELEGRAM_TOKEN,
    TELEGRAM_SECRET: vars.TELEGRAM_SECRET,
    ADMIN_IDS: vars.ADMIN_IDS,
    BOARD: vars.BOARD,
    ALLOWED_ORIGINS: vars.ALLOWED_ORIGINS,
  };
}
