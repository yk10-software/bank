import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  buildBoard, handleCommand, handleTelegram, handleRates, parseSet, toNewPounds, toLatin, makeEnv,
} from "../core.mjs";

// In-memory stand-in for a Netlify Blobs store (get returns string|null, set stores a string).
function memoryStore() {
  const m = new Map();
  return { get: async (k) => (m.has(k) ? m.get(k) : null), set: async (k, v) => { m.set(k, v); } };
}
function env(extra = {}) {
  return makeEnv(memoryStore(), {
    TELEGRAM_TOKEN: "tok", TELEGRAM_SECRET: "s3cret", ADMIN_IDS: "100",
    BOARD: "USD,EUR,TRY", ALLOWED_ORIGINS: "https://yk10-software.github.io", ...extra,
  });
}
const boss = { id: "100", name: "المدير" };
const sami = { id: "111", name: "سامي" };

let sent;
beforeEach(() => {
  sent = [];
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).startsWith("https://api.telegram.org/bottok/sendMessage")) {
      sent.push(JSON.parse(init.body));
      return new Response("{}");
    }
    throw new Error("unexpected fetch " + url);
  };
});

const tg = (e, from, text, secret = "s3cret") => handleTelegram(new Request("https://site/api/telegram", {
  method: "POST", headers: { "X-Telegram-Bot-Api-Secret-Token": secret },
  body: JSON.stringify({ message: { text, from, chat: { id: from.id } } }),
}), e);

test("parses Arabic digits, /set and «تأكيد»", () => {
  assert.deepEqual(parseSet("usd ١٥٤ ١٥٤٫٥"), { code: "USD", buy: 154, sell: 154.5, confirmed: false });
  assert.deepEqual(parseSet("/set EUR 168 169.4"), { code: "EUR", buy: 168, sell: 169.4, confirmed: false });
  assert.equal(parseSet("USD 200 201 تأكيد").confirmed, true);
  assert.equal(parseSet("hello"), null);
  assert.equal(toLatin("١٬٥٤٠"), "1540");
});

test("old vs new pounds", () => {
  assert.equal(toNewPounds(15500, 154), 155);
  assert.equal(toNewPounds(155, 154), 155);
  assert.equal(toNewPounds(15400, 0), 154);
  assert.equal(toNewPounds(302, 0), 302);
  assert.equal(toNewPounds(3.02, 0), 3.02);
});

test("empty board, then setting prices", async () => {
  const e = env();
  assert.match(await handleCommand("الأسعار", e, sami), /الشاشة فارغة/);
  const r = await handleCommand("USD 15400 15450", e, sami);
  assert.match(r, /سُجّل USD: شراء 154.00، مبيع 154.50/);
  assert.match(r, /15,400 \/ 15,450/);
  await handleCommand("EUR 167.5 169.4", e, sami);
  const b = await buildBoard(e);
  assert.deepEqual(b.rates.map((x) => [x.code, x.buy, x.sell]), [["USD", 154, 154.5], ["EUR", 167.5, 169.4]]);
  assert.match(await handleCommand("الأسعار", e, sami), /لم تُسعَّر بعد: TRY/);
});

test("daily change is measured from the day's first price", async () => {
  const e = env();
  await handleCommand("USD 154 154.5", e, sami);
  await handleCommand("USD 155.54 156", e, sami);
  const usd = (await buildBoard(e)).rates[0];
  assert.equal(usd.buy, 155.54);
  assert.equal(usd.change, 1);
});

test("guards: buy > sell, unknown currency, big jump needs «تأكيد»", async () => {
  const e = env();
  await handleCommand("USD 154 154.5", e, sami);
  assert.match(await handleCommand("USD 156 155", e, sami), /أعلى من سعر المبيع/);
  assert.match(await handleCommand("XYZ 1 2", e, sami), /غير موجودة/);
  assert.match(await handleCommand("USD 200 201", e, sami), /تأكيد/);
  assert.equal((await buildBoard(e)).rates[0].buy, 154);
  assert.match(await handleCommand("USD 200 201 تأكيد", e, sami), /سُجّل USD/);
  assert.equal((await buildBoard(e)).rates[0].buy, 200);
  assert.match(await handleCommand("شو الوضع", e, sami), /لم أفهم/);
});

test("log records who changed what, newest first", async () => {
  const e = env();
  assert.match(await handleCommand("السجل", e, sami), /لا توجد تعديلات/);
  await handleCommand("USD 154 154.5", e, sami);
  await handleCommand("TRY 3.02 3.05", e, { id: "222", name: "ريم" });
  const log = await handleCommand("السجل", e, sami);
  assert.match(log, /TRY 3.02 \/ 3.05  \(ريم\)/);
  assert.ok(log.indexOf("ريم") < log.indexOf("سامي"));
});

test("manager adds and removes staff from the bot", async () => {
  const e = env();
  await tg(e, { id: 111, first_name: "سامي" }, "USD 154 155");
  assert.match(sent.at(-1).text, /مخصص لموظفي/);

  await tg(e, { id: 100, first_name: "المدير" }, "إضافة ١١١ سامي");
  assert.match(sent.at(-1).text, /أُضيف سامي \(111\)/);

  await tg(e, { id: 111, first_name: "سامي" }, "USD 154 155");
  assert.match(sent.at(-1).text, /سُجّل USD/);

  // staff cannot manage staff
  await tg(e, { id: 111, first_name: "سامي" }, "إضافة 999");
  assert.match(sent.at(-1).text, /لم أفهم/);

  await tg(e, { id: 100, first_name: "المدير" }, "الموظفين");
  assert.match(sent.at(-1).text, /سامي  111/);
  await tg(e, { id: 100, first_name: "المدير" }, "إزالة 111");
  assert.match(sent.at(-1).text, /أُزيل سامي/);
  await tg(e, { id: 111, first_name: "سامي" }, "USD 154 155");
  assert.match(sent.at(-1).text, /مخصص لموظفي/);

  await tg(e, { id: 100 }, "مساعدة");
  assert.match(sent.at(-1).text, /أوامر المدير/);
  await tg(e, { id: 100 }, "إضافة 222 ريم");
  await tg(e, { id: 222 }, "مساعدة");
  assert.doesNotMatch(sent.at(-1).text, /أوامر المدير/);
});

test("telegram: secret header, method, myid", async () => {
  const e = env();
  assert.equal((await tg(e, { id: 1 }, "x", "wrong")).status, 403);
  assert.equal((await tg(env({ TELEGRAM_SECRET: "" }), { id: 1 }, "x", "")).status, 403);
  assert.equal((await handleTelegram(new Request("https://site/api/telegram"), e)).status, 405);
  await tg(e, { id: 999 }, "رقمي");
  assert.match(sent.at(-1).text, /999/);
  assert.equal(await e.RATES.get("rates"), null);
});

test("/api/rates: board JSON, CORS only for listed origins", async () => {
  const e = env();
  await handleCommand("USD 154 154.5", e, sami);
  let res = await handleRates(new Request("https://site/api/rates", { headers: { Origin: "https://yk10-software.github.io" } }), e);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://yk10-software.github.io");
  const body = await res.json();
  assert.equal(body.unit, "new");
  assert.equal(body.rates[0].name, "دولار أمريكي");
  res = await handleRates(new Request("https://site/api/rates", { headers: { Origin: "https://evil.example" } }), e);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
});
