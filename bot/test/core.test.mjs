import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  buildBoard, handleTelegram, handleRates, handleUpdate, publishRate, parsePrices, toNewPounds, steps, toLatin, makeEnv, hasAccess,
} from "../core.mjs";

const GROUP = -100777;
const OWNER = 8840531869;

// In-memory stand-in for a Netlify Blobs store.
function memoryStore() {
  const m = new Map();
  return {
    get: async (k) => (m.has(k) ? m.get(k) : null),
    set: async (k, v) => { m.set(k, v); },
    delete: async (k) => { m.delete(k); },
  };
}
const env = (extra = {}) => makeEnv(memoryStore(), {
  TELEGRAM_TOKEN: "tok", TELEGRAM_SECRET: "s3cret", ADMIN_IDS: String(OWNER),
  BOARD: "USD,EUR,TRY", ALLOWED_ORIGINS: "https://yk10-software.github.io", ...extra,
});

// Fake Telegram: records calls, answers getChatMember from `members`.
let calls, members;
beforeEach(() => {
  calls = [];
  members = {};
  globalThis.fetch = async (url, init = {}) => {
    const m = String(url).match(/^https:\/\/api\.telegram\.org\/bottok\/(\w+)$/);
    if (!m) throw new Error("unexpected fetch " + url);
    const body = JSON.parse(init.body);
    calls.push({ method: m[1], body });
    if (m[1] === "getChatMember") {
      const st = members[body.user_id];
      return Response.json(st ? { ok: true, result: { status: st } } : { ok: false, description: "user not found" });
    }
    return Response.json({ ok: true, result: {} });
  };
});
const last = (method) => calls.filter((c) => c.method === method).at(-1);
const buttons = (markup) => markup.inline_keyboard.flat().map((b) => b.callback_data);

const user = (id, first_name) => ({ id, first_name });
const dm = (e, from, text) => handleUpdate({ message: { text, from, chat: { id: from.id, type: "private" } } }, e);
const tap = (e, from, data, message_id = 50) => handleUpdate({
  callback_query: { id: "q" + Math.random(), from, data, message: { message_id, chat: { id: from.id, type: "private" } } },
}, e);
const inGroup = (e, from, text) => handleUpdate({ message: { text, from, chat: { id: GROUP, type: "supergroup", title: "فريق الأسعار" } } }, e);

/* ---------------- parsing ---------------- */

test("parsing typed prices", () => {
  assert.deepEqual(parsePrices("١٥٤ ١٥٤٫٥"), { code: null, buy: 154, sell: 154.5 });
  assert.deepEqual(parsePrices("usd 154 154.5"), { code: "USD", buy: 154, sell: 154.5 });
  assert.deepEqual(parsePrices("155"), { code: null, buy: 155, sell: null });
  assert.equal(parsePrices("مرحبا"), null);
  assert.equal(toLatin("١٬٥٤٠"), "1540");
  assert.equal(toNewPounds(15500, 154), 155);
  assert.equal(toNewPounds(15400, 0), 154);
  assert.equal(toNewPounds(3.02, 0), 3.02);
  assert.deepEqual(steps(154), [0.5, 1]);
  assert.deepEqual(steps(3.02), [0.01, 0.05]);
});

/* ---------------- access ---------------- */

test("access: owner always, others only while in the linked group", async () => {
  const e = env();
  assert.equal(await hasAccess(e, OWNER), true);
  assert.equal(await hasAccess(e, 111), false); // no group linked yet

  await inGroup(e, user(111, "سامي"), "/link");       // a non-owner cannot link
  assert.equal(await e.RATES.get("group"), null);
  await inGroup(e, user(OWNER, "يزن"), "/link@ShakhBot");
  assert.equal(JSON.parse(await e.RATES.get("group")).id, GROUP);
  assert.match(last("sendMessage").body.text, /رُبطت هذه المجموعة/);

  members[111] = "member";
  assert.equal(await hasAccess(e, 111), true);
  members[111] = "left";
  assert.equal(await hasAccess(e, 111), false);
  members[111] = "kicked";
  assert.equal(await hasAccess(e, 111), false);
  members[111] = "administrator";
  assert.equal(await hasAccess(e, 111), true);
});

test("strangers are turned away in chat and on buttons", async () => {
  const e = env();
  await inGroup(e, user(OWNER, "يزن"), "/link");
  await dm(e, user(222, "غريب"), "مرحبا");
  assert.match(last("sendMessage").body.text, /مخصص لفريق شخاشيرو/);
  await tap(e, user(222, "غريب"), "pick");
  assert.equal(last("answerCallbackQuery").body.show_alert, true);
  assert.equal(calls.some((c) => c.method === "editMessageText"), false);
  await dm(e, user(222, "غريب"), "رقمي");
  assert.match(last("sendMessage").body.text, /222/);
});

test("bot removed from the group unlinks it", async () => {
  const e = env();
  await inGroup(e, user(OWNER, "يزن"), "/link");
  await handleUpdate({ my_chat_member: { chat: { id: GROUP }, new_chat_member: { status: "kicked" } } }, e);
  assert.equal(await e.RATES.get("group"), null);
});

/* ---------------- button flow ---------------- */

test("full button flow: menu → currency → type → adjust → publish → announce", async () => {
  const e = env();
  await inGroup(e, user(OWNER, "يزن"), "/link");
  members[111] = "member";
  const sami = user(111, "سامي");

  await dm(e, sami, "/start");
  assert.deepEqual(buttons(last("sendMessage").body.reply_markup), ["pick", "board", "log", "help"]);

  await tap(e, sami, "pick");
  let ed = last("editMessageText").body;
  assert.match(ed.text, /اختر العملة/);
  assert.ok(buttons(ed.reply_markup).includes("c:USD"));

  await tap(e, sami, "c:USD");             // no price yet → asks to type
  ed = last("editMessageText").body;
  assert.match(ed.text, /لا يوجد سعر بعد/);
  assert.equal(buttons(ed.reply_markup).includes("pub"), false);

  await dm(e, sami, "15400 15450");        // typed in old pounds
  let sent = last("sendMessage").body;
  assert.match(sent.text, /الجديد:  شراء 154.00  مبيع 154.50/);
  assert.match(sent.text, /بالقديمة:  15,400 \/ 15,450/);
  assert.ok(buttons(sent.reply_markup).includes("pub"));
  assert.ok(buttons(sent.reply_markup).includes("a:b:0.5"));

  await tap(e, sami, "a:b:0.5");
  await tap(e, sami, "a:s:1");
  assert.match(last("editMessageText").body.text, /الجديد:  شراء 154.50  مبيع 155.50/);

  await tap(e, sami, "pub");
  assert.match(last("editMessageText").body.text, /✅ نُشر USD: شراء 154.50، مبيع 155.50/);
  const ann = calls.filter((c) => c.method === "sendMessage" && c.body.chat_id === GROUP).at(-1).body.text;
  assert.match(ann, /✅ سامي حدّث USD/);
  assert.match(ann, /شراء 154.50/);

  const b = await buildBoard(e);
  assert.deepEqual(b.rates.map((r) => [r.code, r.buy, r.sell]), [["USD", 154.5, 155.5]]);
  assert.equal(JSON.parse(await e.RATES.get("log"))[0].by, "سامي");
});

test("announcement shows before → after when a price changes", async () => {
  const e = env();
  await inGroup(e, user(OWNER, "يزن"), "/link");
  const boss = user(OWNER, "يزن");
  await publishRate(e, "USD", 154, 154.5, boss);
  await tap(e, boss, "c:USD");
  assert.match(last("editMessageText").body.text, /الحالي:  شراء 154.00/);
  await tap(e, boss, "a:b:1");
  await tap(e, boss, "a:s:1");
  await tap(e, boss, "pub");
  const ann = calls.filter((c) => c.body.chat_id === GROUP).at(-1).body.text;
  assert.match(ann, /شراء 154.00 ← 155.00/);
  assert.match(ann, /مبيع 154.50 ← 155.50/);
});

test("one typed number keeps the spread; shortcut 'EUR 167.5 169.4' opens the editor", async () => {
  const e = env();
  const boss = user(OWNER, "يزن");
  await publishRate(e, "USD", 154, 154.5, boss);
  await tap(e, boss, "c:USD");
  await tap(e, boss, "type");
  await dm(e, boss, "156");
  assert.match(last("sendMessage").body.text, /الجديد:  شراء 156.00  مبيع 156.50/);

  await dm(e, boss, "EUR 167.5 169.4");
  assert.match(last("sendMessage").body.text, /^EUR  يورو/);
  assert.equal((await buildBoard(e)).rates.some((r) => r.code === "EUR"), false, "not published until ✅");
});

test("guards: buy > sell blocks publishing; a big jump needs a second confirmation", async () => {
  const e = env();
  const boss = user(OWNER, "يزن");
  await publishRate(e, "USD", 154, 154.5, boss);

  await tap(e, boss, "c:USD");
  await tap(e, boss, "a:b:1");               // 155 > 154.5
  assert.match(last("editMessageText").body.text, /الشراء أعلى من المبيع/);
  await tap(e, boss, "pub");
  assert.match(last("editMessageText").body.text, /أعلى من سعر المبيع/);
  assert.equal((await buildBoard(e)).rates[0].buy, 154);

  await dm(e, boss, "USD 200 201");
  await tap(e, boss, "pub");
  assert.match(last("editMessageText").body.text, /يبتعد أكثر من 25%/);
  assert.equal((await buildBoard(e)).rates[0].buy, 154);
  await tap(e, boss, "pub!");
  assert.equal((await buildBoard(e)).rates[0].buy, 200);
});

test("cancel clears the edit; stale sessions are refused", async () => {
  const e = env();
  const boss = user(OWNER, "يزن");
  await tap(e, boss, "c:USD");
  await tap(e, boss, "menu");
  await tap(e, boss, "pub");
  assert.match(last("editMessageText").body.text, /انتهت هذه العملية/);
});

test("prices, log and help screens", async () => {
  const e = env();
  const boss = user(OWNER, "يزن");
  await tap(e, boss, "board");
  assert.match(last("editMessageText").body.text, /الشاشة فارغة/);
  await publishRate(e, "USD", 154, 154.5, boss);
  await publishRate(e, "TRY", 3.02, 3.05, { id: 5, name: "ريم" });
  await tap(e, boss, "board");
  assert.match(last("editMessageText").body.text, /USD  شراء 154.00  مبيع 154.50/);
  assert.match(last("editMessageText").body.text, /لم تُسعَّر بعد: EUR/);
  await tap(e, boss, "log");
  const log = last("editMessageText").body.text;
  assert.ok(log.indexOf("ريم") < log.indexOf("يزن"), "newest first");
  await tap(e, boss, "help");
  assert.match(last("editMessageText").body.text, /طريقة الاستعمال/);
});

test("daily change on the board is measured from the day's first price", async () => {
  const e = env();
  await publishRate(e, "USD", 154, 154.5, user(OWNER, "يزن"));
  await publishRate(e, "USD", 155.54, 156, user(OWNER, "يزن"));
  assert.equal((await buildBoard(e)).rates[0].change, 1);
});

/* ---------------- HTTP ---------------- */

test("webhook: secret header and method checks; failures still answer 200", async () => {
  const e = env();
  const req = (secret, body = {}) => new Request("https://site/api/telegram", {
    method: "POST", headers: { "X-Telegram-Bot-Api-Secret-Token": secret }, body: JSON.stringify(body),
  });
  assert.equal((await handleTelegram(req("wrong"), e)).status, 403);
  assert.equal((await handleTelegram(req(""), env({ TELEGRAM_SECRET: "" }))).status, 403);
  assert.equal((await handleTelegram(new Request("https://site/api/telegram"), e)).status, 405);

  globalThis.fetch = async () => { throw new Error("network down"); };
  const r = await handleTelegram(req("s3cret", { message: { text: "/start", from: user(OWNER, "يزن"), chat: { id: OWNER, type: "private" } } }), e);
  assert.equal(r.status, 200);
});

test("/api/rates: board JSON, CORS only for listed origins", async () => {
  const e = env();
  await publishRate(e, "USD", 154, 154.5, user(OWNER, "يزن"));
  let res = await handleRates(new Request("https://site/api/rates", { headers: { Origin: "https://yk10-software.github.io" } }), e);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://yk10-software.github.io");
  assert.equal(res.headers.get("Netlify-CDN-Cache-Control"), "public, s-maxage=60, stale-while-revalidate=60");
  assert.equal((await res.json()).rates[0].name, "دولار أمريكي");
  res = await handleRates(new Request("https://site/api/rates", { headers: { Origin: "https://evil.example" } }), e);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
});
