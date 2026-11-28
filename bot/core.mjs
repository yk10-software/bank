/**
 * Shakhashero rate-board bot: platform-independent core.
 *
 * - Staff open the bot in a private chat and update rates with buttons.
 * - Access: members of one private Telegram group (linked with /link by an owner),
 *   plus the owners in ADMIN_IDS. Leaving the group removes access at once.
 * - Every published change is announced in the group and kept in a log.
 * - The website reads the board from /api/rates.
 *
 * env = {
 *   RATES: { get(key) -> string|null, put(key, string), delete?(key) },  storage
 *   TELEGRAM_TOKEN, TELEGRAM_SECRET,   secrets
 *   ADMIN_IDS,                         owner Telegram ids (comma separated)
 *   BOARD,                             currencies on the board, in order
 *   ALLOWED_ORIGINS,                   other sites allowed to read /api/rates
 * }
 * Storage keys: "rates", "log", "group", "s:<userId>" (button session).
 */

const TZ = "Asia/Damascus";
const LOG_SIZE = 50;
const JUMP_LIMIT = 0.25;            // a jump over 25% needs a second confirmation
const SESSION_TTL = 30 * 60 * 1000; // an unfinished edit expires after 30 minutes
const MEMBER_STATUSES = ["creator", "administrator", "member"];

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
const nameOf = (code) => NAMES[code] || code;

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
const writeJSON = (env, key, value) => env.RATES.put(key, JSON.stringify(value));

/**
 * Staff may type old pounds (15400) or new (154). With a current price to compare to,
 * a value ~100× bigger is old pounds. Without one, values of 1,000+ are old pounds
 * (no board currency is worth 1,000 new pounds).
 */
export function toNewPounds(value, reference) {
  if (reference > 0) return value / reference > 20 ? round(value / 100) : round(value);
  return value >= 1000 ? round(value / 100) : round(value);
}

/** Button step sizes that make sense for the size of the price. */
export function steps(price) {
  if (price >= 50) return [0.5, 1];
  if (price >= 5) return [0.1, 0.5];
  return [0.01, 0.05];
}

/** Parse typed prices: "154 154.5", "USD 154 154.5", or one number (keeps the spread). */
export function parsePrices(text) {
  const t = toLatin(text).trim();
  const m = t.match(/^(?:([A-Za-z]{3})\s+)?(\d+(?:\.\d+)?)(?:\s+(\d+(?:\.\d+)?))?$/);
  if (!m) return null;
  return { code: m[1] ? m[1].toUpperCase() : null, buy: Number(m[2]), sell: m[3] !== undefined ? Number(m[3]) : null };
}

/* ------------------------------------------------------------------ */
/* Board (shared with the website)                                     */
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
    out.push({ code, name: nameOf(code), buy: r.buy, sell: r.sell, change });
  }
  return { ok: true, unit: "new", updatedAt: latest ? new Date(latest).toISOString() : null, rates: out };
}

/** Validate and save one rate. Returns {ok, error?, needsConfirm?, before?}. */
export async function publishRate(env, code, buy, sell, who, { force = false } = {}) {
  if (board(env).indexOf(code) < 0) return { ok: false, error: "العملة " + code + " غير موجودة على الشاشة." };
  if (!(buy > 0) || !(sell > 0)) return { ok: false, error: "السعر يجب أن يكون أكبر من صفر." };
  if (buy > sell) return { ok: false, error: "سعر الشراء (" + fmt(buy) + ") أعلى من سعر المبيع (" + fmt(sell) + ")." };

  const rates = await readJSON(env, "rates", {});
  const cur = rates[code];
  if (cur && !force && Math.abs(buy - cur.buy) / cur.buy > JUMP_LIMIT) {
    return { ok: false, needsConfirm: true, before: cur };
  }
  const now = new Date();
  const sameDay = cur && damascusDay(new Date(cur.at)) === damascusDay(now);
  const by = who.name || [who.first_name, who.last_name].filter(Boolean).join(" ") || String(who.id);
  rates[code] = { buy, sell, at: now.toISOString(), by, dayOpen: sameDay ? cur.dayOpen : (cur ? cur.buy : buy) };
  await writeJSON(env, "rates", rates);

  const log = await readJSON(env, "log", []);
  log.unshift({ at: now.toISOString(), code, buy, sell, by, id: String(who.id) });
  await writeJSON(env, "log", log.slice(0, LOG_SIZE));
  return { ok: true, before: cur || null };
}

/* ------------------------------------------------------------------ */
/* Telegram API                                                        */
/* ------------------------------------------------------------------ */

// Failures never throw: a failed webhook makes Telegram resend the same update.
async function tg(env, method, payload) {
  try {
    const res = await fetch("https://api.telegram.org/bot" + env.TELEGRAM_TOKEN + "/" + method, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return await res.json().catch(() => ({ ok: false }));
  } catch (e) {
    console.error("telegram " + method + " failed:", e.message);
    return { ok: false };
  }
}

const btn = (text, data) => ({ text, callback_data: data });
const kb = (rows) => ({ inline_keyboard: rows });

/* ------------------------------------------------------------------ */
/* Access                                                              */
/* ------------------------------------------------------------------ */

const isOwner = (env, id) => list(env.ADMIN_IDS).indexOf(String(id)) >= 0;

/** Owners always; everyone else must currently be a member of the linked group. */
export async function hasAccess(env, userId) {
  if (isOwner(env, userId)) return true;
  const group = await readJSON(env, "group", null);
  if (!group) return false;
  const r = await tg(env, "getChatMember", { chat_id: group.id, user_id: Number(userId) });
  if (!r.ok || !r.result) return false;
  const s = r.result.status;
  return MEMBER_STATUSES.indexOf(s) >= 0 || (s === "restricted" && r.result.is_member === true);
}

/* ------------------------------------------------------------------ */
/* Screens                                                             */
/* ------------------------------------------------------------------ */

const MAIN = kb([
  [btn("💵 تحديث سعر", "pick"), btn("📊 الأسعار", "board")],
  [btn("🧾 السجل", "log"), btn("❓ مساعدة", "help")],
]);
const BACK = kb([[btn("↩️ القائمة", "menu")]]);

const HELP = [
  "طريقة الاستعمال:",
  "",
  "1. اضغط «💵 تحديث سعر» واختر العملة.",
  "2. عدّل السعر بأزرار + و − أو اضغط «✍️ اكتب السعر».",
  "3. راجع الملخص واضغط «✅ نشر».",
  "",
  "عند الكتابة: الشراء ثم المبيع، مثل 154 154.5. رقم واحد يغيّر الشراء ويحافظ على الفرق.",
  "تُقبل الأرقام العربية، والليرة القديمة (15400 تُسجَّل 154.00).",
  "كل تغيير يصل إشعاره إلى مجموعة الفريق.",
].join("\n");

async function mainText(env) {
  const b = await buildBoard(env);
  const head = "شاشة أسعار شخاشيرو";
  if (!b.rates.length) return head + "\n\nالشاشة فارغة. اضغط «💵 تحديث سعر» لإضافة أول سعر.";
  return head + "\nآخر تحديث: " + when(b.updatedAt);
}

async function boardText(env) {
  const b = await buildBoard(env);
  if (!b.rates.length) return "الشاشة فارغة بعد.";
  const missing = board(env).filter((c) => !b.rates.some((r) => r.code === c));
  let t = "📊 الأسعار الحالية (بالليرة الجديدة):\n\n" +
    b.rates.map((r) => r.code + "  شراء " + fmt(r.buy) + "  مبيع " + fmt(r.sell)).join("\n") +
    "\n\nآخر تحديث: " + when(b.updatedAt);
  if (missing.length) t += "\nلم تُسعَّر بعد: " + missing.join("، ");
  return t;
}

async function logText(env) {
  const log = await readJSON(env, "log", []);
  if (!log.length) return "🧾 لا توجد تعديلات بعد.";
  return "🧾 آخر التعديلات:\n\n" + log.slice(0, 10).map((e) =>
    when(e.at) + "\n" + e.code + "  " + fmt(e.buy) + " / " + fmt(e.sell) + "  (" + e.by + ")").join("\n\n");
}

async function pickScreen(env) {
  const rates = await readJSON(env, "rates", {});
  const codes = board(env);
  const rows = [];
  for (let i = 0; i < codes.length; i += 2) {
    rows.push(codes.slice(i, i + 2).map((c) => btn(c + (rates[c] ? "  " + fmt(rates[c].buy) : "  —"), "c:" + c)));
  }
  rows.push([btn("↩️ القائمة", "menu")]);
  return { text: "💵 اختر العملة:", markup: kb(rows) };
}

function editorScreen(s, cur, note) {
  const lines = [s.code + "  " + nameOf(s.code), ""];
  if (cur) lines.push("الحالي:  شراء " + fmt(cur.buy) + "  مبيع " + fmt(cur.sell));
  if (s.buy > 0) {
    lines.push("الجديد:  شراء " + fmt(s.buy) + "  مبيع " + fmt(s.sell));
    lines.push("بالقديمة:  " + fmt0(s.buy * 100) + " / " + fmt0(s.sell * 100));
  } else {
    lines.push("لا يوجد سعر بعد. اضغط «✍️ اكتب السعر».");
  }
  if (note) lines.push("", note);

  const rows = [];
  if (s.buy > 0) {
    const [a, b] = steps(s.buy);
    rows.push([btn("شراء −" + b, "a:b:-" + b), btn("−" + a, "a:b:-" + a), btn("+" + a, "a:b:" + a), btn("+" + b, "a:b:" + b)]);
    rows.push([btn("مبيع −" + b, "a:s:-" + b), btn("−" + a, "a:s:-" + a), btn("+" + a, "a:s:" + a), btn("+" + b, "a:s:" + b)]);
  }
  rows.push([btn("✍️ اكتب السعر", "type")]);
  if (s.buy > 0) rows.push([btn("✅ نشر", "pub"), btn("✖️ إلغاء", "menu")]);
  else rows.push([btn("✖️ إلغاء", "menu")]);
  return { text: lines.join("\n"), markup: kb(rows) };
}

/* ------------------------------------------------------------------ */
/* Sessions (an edit in progress)                                      */
/* ------------------------------------------------------------------ */

async function getSession(env, uid) {
  const s = await readJSON(env, "s:" + uid, null);
  if (!s || Date.now() - s.ts > SESSION_TTL) return null;
  return s;
}
const saveSession = (env, uid, s) => writeJSON(env, "s:" + uid, { ...s, ts: Date.now() });
async function clearSession(env, uid) {
  if (env.RATES.delete) await env.RATES.delete("s:" + uid);
  else await env.RATES.put("s:" + uid, "");
}

/* ------------------------------------------------------------------ */
/* Update handling                                                     */
/* ------------------------------------------------------------------ */

const who = (from) => ({
  id: String(from.id),
  name: [from.first_name, from.last_name].filter(Boolean).join(" ") || from.username || String(from.id),
});

async function announce(env, text) {
  const group = await readJSON(env, "group", null);
  if (group) await tg(env, "sendMessage", { chat_id: group.id, text });
}

/** Show a screen: edit the button message in place, or send a new message. */
async function show(env, chatId, messageId, text, markup) {
  if (messageId) {
    const r = await tg(env, "editMessageText", { chat_id: chatId, message_id: messageId, text, reply_markup: markup });
    if (r.ok || (r.description || "").indexOf("not modified") >= 0) return;
  }
  await tg(env, "sendMessage", { chat_id: chatId, text, reply_markup: markup });
}

async function doPublish(env, chatId, messageId, user, force) {
  const s = await getSession(env, user.id);
  if (!s || !(s.buy > 0)) return show(env, chatId, messageId, "انتهت هذه العملية. ابدأ من جديد.", MAIN);
  const res = await publishRate(env, s.code, s.buy, s.sell, user, { force });
  if (res.needsConfirm) {
    return show(env, chatId, messageId,
      "⚠️ السعر الجديد " + fmt(s.buy) + " يبتعد أكثر من 25% عن الحالي " + fmt(res.before.buy) + ".\nهل أنت متأكد؟",
      kb([[btn("✅ نعم، انشر", "pub!"), btn("↩️ تعديل", "c:" + s.code)], [btn("✖️ إلغاء", "menu")]]));
  }
  if (!res.ok) {
    const rates = await readJSON(env, "rates", {});
    const e = editorScreen(s, rates[s.code], "⚠️ " + res.error);
    return show(env, chatId, messageId, e.text, e.markup);
  }
  await clearSession(env, user.id);
  const before = res.before;
  const change = before
    ? "شراء " + fmt(before.buy) + " ← " + fmt(s.buy) + "\nمبيع " + fmt(before.sell) + " ← " + fmt(s.sell)
    : "شراء " + fmt(s.buy) + "\nمبيع " + fmt(s.sell);
  await announce(env, "✅ " + user.name + " حدّث " + s.code + " (" + nameOf(s.code) + ")\n" + change);
  return show(env, chatId, messageId, "✅ نُشر " + s.code + ": شراء " + fmt(s.buy) + "، مبيع " + fmt(s.sell) +
    "\nيظهر على الموقع خلال دقيقة أو دقيقتين.", MAIN);
}

async function onCallback(env, q) {
  const user = who(q.from);
  const chatId = q.message && q.message.chat.id;
  const messageId = q.message && q.message.message_id;
  const data = String(q.data || "");

  if (!(await hasAccess(env, user.id))) {
    await tg(env, "answerCallbackQuery", { callback_query_id: q.id, text: "ليست لديك صلاحية. يجب أن تكون عضواً في مجموعة الفريق.", show_alert: true });
    return;
  }
  await tg(env, "answerCallbackQuery", { callback_query_id: q.id });

  if (data === "menu") { await clearSession(env, user.id); return show(env, chatId, messageId, await mainText(env), MAIN); }
  if (data === "board") return show(env, chatId, messageId, await boardText(env), BACK);
  if (data === "log") return show(env, chatId, messageId, await logText(env), BACK);
  if (data === "help") return show(env, chatId, messageId, HELP, BACK);
  if (data === "pick") { const p = await pickScreen(env); return show(env, chatId, messageId, p.text, p.markup); }

  if (data.startsWith("c:")) {
    const code = data.slice(2);
    if (board(env).indexOf(code) < 0) return show(env, chatId, messageId, await mainText(env), MAIN);
    const rates = await readJSON(env, "rates", {});
    const cur = rates[code];
    const s = { code, buy: cur ? cur.buy : 0, sell: cur ? cur.sell : 0, awaiting: !cur };
    await saveSession(env, user.id, s);
    const e = editorScreen(s, cur, cur ? "" : "أرسل الشراء ثم المبيع، مثل: 154 154.5");
    return show(env, chatId, messageId, e.text, e.markup);
  }

  const s = await getSession(env, user.id);
  if (!s) return show(env, chatId, messageId, "انتهت هذه العملية. ابدأ من جديد.", MAIN);
  const rates = await readJSON(env, "rates", {});

  if (data.startsWith("a:")) {
    const [, side, delta] = data.split(":");
    const d = Number(delta);
    if (side === "b") s.buy = round(s.buy + d);
    if (side === "s") s.sell = round(s.sell + d);
    const note = s.buy > s.sell ? "⚠️ الشراء أعلى من المبيع." : (s.buy <= 0 || s.sell <= 0 ? "⚠️ السعر يجب أن يكون أكبر من صفر." : "");
    await saveSession(env, user.id, s);
    const e = editorScreen(s, rates[s.code], note);
    return show(env, chatId, messageId, e.text, e.markup);
  }
  if (data === "type") {
    s.awaiting = true;
    await saveSession(env, user.id, s);
    const e = editorScreen(s, rates[s.code], "✍️ أرسل الآن الشراء ثم المبيع، مثل: 154 154.5");
    return show(env, chatId, messageId, e.text, e.markup);
  }
  if (data === "pub") return doPublish(env, chatId, messageId, user, false);
  if (data === "pub!") return doPublish(env, chatId, messageId, user, true);
}

async function onPrivateText(env, msg) {
  const user = who(msg.from);
  const chatId = msg.chat.id;
  const text = msg.text.trim();

  if (/^\/myid$/i.test(text) || text === "رقمي") {
    return tg(env, "sendMessage", { chat_id: chatId, text: "رقمك على تلغرام: " + user.id });
  }
  if (!(await hasAccess(env, user.id))) {
    return tg(env, "sendMessage", { chat_id: chatId, text: "هذا البوت مخصص لفريق شخاشيرو. يجب أن تكون عضواً في مجموعة الفريق لاستعماله." });
  }

  // Typed prices: complete an edit in progress, or start one ("USD 154 154.5").
  const p = parsePrices(text);
  let s = await getSession(env, user.id);
  if (p && (p.code || (s && s.awaiting))) {
    const code = p.code || s.code;
    if (board(env).indexOf(code) < 0) {
      return tg(env, "sendMessage", { chat_id: chatId, text: "العملة " + code + " غير موجودة على الشاشة.", reply_markup: MAIN });
    }
    const rates = await readJSON(env, "rates", {});
    const cur = rates[code];
    const base = s && s.code === code && s.buy > 0 ? s : cur;
    const buy = toNewPounds(p.buy, base ? base.buy : 0);
    const sell = p.sell !== null ? toNewPounds(p.sell, base ? base.sell : 0) : round(buy + (base ? base.sell - base.buy : 0));
    s = { code, buy, sell, awaiting: false };
    await saveSession(env, user.id, s);
    const note = buy > sell ? "⚠️ الشراء أعلى من المبيع." : "راجع السعر ثم اضغط «✅ نشر».";
    const e = editorScreen(s, cur, note);
    return tg(env, "sendMessage", { chat_id: chatId, text: e.text, reply_markup: e.markup });
  }

  return tg(env, "sendMessage", { chat_id: chatId, text: await mainText(env), reply_markup: MAIN });
}

async function onGroupText(env, msg) {
  const text = msg.text.trim().replace(/@\w+$/, "");
  const user = who(msg.from);
  if (text === "/link") {
    if (!isOwner(env, user.id)) return; // only owners can link a group; ignore others quietly
    await writeJSON(env, "group", { id: msg.chat.id, title: msg.chat.title || "" });
    return tg(env, "sendMessage", {
      chat_id: msg.chat.id,
      text: "✅ رُبطت هذه المجموعة ببوت الأسعار.\nكل أعضائها يستطيعون تحديث الأسعار من محادثة البوت الخاصة، وستصل إشعارات كل تغيير إلى هنا.",
    });
  }
  if (text === "/start" || text === "/help") {
    return tg(env, "sendMessage", { chat_id: msg.chat.id, text: "افتحوا البوت في محادثة خاصة لتحديث الأسعار." });
  }
}

async function onMembership(env, upd) {
  // The bot was removed from the linked group: unlink it so nobody keeps access through it.
  const group = await readJSON(env, "group", null);
  const st = upd.new_chat_member && upd.new_chat_member.status;
  if (group && upd.chat.id === group.id && (st === "left" || st === "kicked")) {
    if (env.RATES.delete) await env.RATES.delete("group"); else await env.RATES.put("group", "");
  }
}

export async function handleUpdate(update, env) {
  if (update.callback_query) {
    const chat = update.callback_query.message && update.callback_query.message.chat;
    if (chat && chat.type === "private") return onCallback(env, update.callback_query);
    return;
  }
  if (update.my_chat_member) return onMembership(env, update.my_chat_member);
  const msg = update.message;
  if (!msg || !msg.text || !msg.from) return;
  if (msg.chat.type === "private") return onPrivateText(env, msg);
  if (msg.chat.type === "group" || msg.chat.type === "supergroup") return onGroupText(env, msg);
}

export async function handleTelegram(request, env) {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!env.TELEGRAM_SECRET || request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.TELEGRAM_SECRET) {
    return new Response("forbidden", { status: 403 });
  }
  const update = await request.json().catch(() => null);
  if (update) {
    try { await handleUpdate(update, env); } catch (e) { console.error("update failed:", e && e.stack); }
  }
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
      delete: store.delete ? (k) => store.delete(k) : undefined,
    },
    TELEGRAM_TOKEN: vars.TELEGRAM_TOKEN,
    TELEGRAM_SECRET: vars.TELEGRAM_SECRET,
    ADMIN_IDS: vars.ADMIN_IDS,
    BOARD: vars.BOARD,
    ALLOWED_ORIGINS: vars.ALLOWED_ORIGINS,
  };
}
