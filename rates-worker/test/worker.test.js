import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker, { buildBoard, handleCommand, parseSet, toNewPounds, toLatin } from "../src/index.js";

function makeEnv(extra = {}) {
  const store = new Map();
  return {
    RATES: {
      get: async (k) => (store.has(k) ? store.get(k) : null),
      put: async (k, v) => { store.set(k, v); },
    },
    TELEGRAM_TOKEN: "tok", TELEGRAM_SECRET: "s3cret",
    ALLOWED_IDS: "111,222", BOARD: "USD,EUR,TRY", ALLOWED_ORIGINS: "https://shakhashero.sy",
    ...extra,
  };
}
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

test("parses Arabic digits, /set and «تأكيد»", () => {
  assert.deepEqual(parseSet("usd ١٥٤ ١٥٤٫٥"), { code: "USD", buy: 154, sell: 154.5, confirmed: false });
  assert.deepEqual(parseSet("/set EUR 168 169.4"), { code: "EUR", buy: 168, sell: 169.4, confirmed: false });
  assert.equal(parseSet("USD 200 201 تأكيد").confirmed, true);
  assert.equal(parseSet("hello"), null);
  assert.equal(toLatin("١٬٥٤٠"), "1540");
});

test("old vs new pounds", () => {
  assert.equal(toNewPounds(15500, 154), 155);   // compared with current price
  assert.equal(toNewPounds(155, 154), 155);
  assert.equal(toNewPounds(15400, 0), 154);     // first price ever, typed in old pounds
  assert.equal(toNewPounds(302, 0), 302);       // ambiguous small value stays as typed
  assert.equal(toNewPounds(3.02, 0), 3.02);
});

test("empty board, then setting prices", async () => {
  const env = makeEnv();
  assert.match(await handleCommand("الأسعار", env, sami), /الشاشة فارغة/);

  const r = await handleCommand("USD 15400 15450", env, sami);
  assert.match(r, /سُجّل USD: شراء 154.00، مبيع 154.50/);
  assert.match(r, /15,400 \/ 15,450/);

  await handleCommand("EUR 167.5 169.4", env, sami);
  const b = await buildBoard(env);
  assert.deepEqual(b.rates.map((x) => [x.code, x.buy, x.sell]), [["USD", 154, 154.5], ["EUR", 167.5, 169.4]]);
  assert.equal(b.unit, "new");
  assert.match(await handleCommand("الأسعار", env, sami), /لم تُسعَّر بعد: TRY/);
});

test("daily change is measured from the day's first price", async () => {
  const env = makeEnv();
  await handleCommand("USD 154 154.5", env, sami);
  await handleCommand("USD 155.54 156", env, sami);
  const usd = (await buildBoard(env)).rates[0];
  assert.equal(usd.buy, 155.54);
  assert.equal(usd.change, 1); // (155.54 - 154) / 154
});

test("guards: buy > sell, unknown currency, big jump needs «تأكيد»", async () => {
  const env = makeEnv();
  await handleCommand("USD 154 154.5", env, sami);
  assert.match(await handleCommand("USD 156 155", env, sami), /أعلى من سعر المبيع/);
  assert.match(await handleCommand("XYZ 1 2", env, sami), /غير موجودة/);
  assert.match(await handleCommand("USD 200 201", env, sami), /تأكيد/);
  assert.equal((await buildBoard(env)).rates[0].buy, 154);
  assert.match(await handleCommand("USD 200 201 تأكيد", env, sami), /سُجّل USD/);
  assert.equal((await buildBoard(env)).rates[0].buy, 200);
  assert.match(await handleCommand("شو الوضع", env, sami), /لم أفهم/);
});

test("log records who changed what", async () => {
  const env = makeEnv();
  assert.match(await handleCommand("السجل", env, sami), /لا توجد تعديلات/);
  await handleCommand("USD 154 154.5", env, sami);
  await handleCommand("TRY 3.02 3.05", env, { id: "222", name: "ريم" });
  const log = await handleCommand("السجل", env, sami);
  assert.match(log, /TRY 3.02 \/ 3.05  \(ريم\)/);
  assert.match(log, /USD 154.00 \/ 154.50  \(سامي\)/);
  assert.ok(log.indexOf("ريم") < log.indexOf("سامي"), "newest first");
});

test("telegram: secret header, allow-list, myid", async () => {
  const env = makeEnv();
  const call = (body, secret = "s3cret") => worker.fetch(new Request("https://w/telegram", {
    method: "POST", headers: { "X-Telegram-Bot-Api-Secret-Token": secret }, body: JSON.stringify(body),
  }), env);

  assert.equal((await call({}, "wrong")).status, 403);
  assert.equal((await worker.fetch(new Request("https://w/telegram", { method: "POST", body: "{}" }), makeEnv({ TELEGRAM_SECRET: "" }))).status, 403);

  await call({ message: { text: "رقمي", from: { id: 999 }, chat: { id: 999 } } });
  assert.match(sent.at(-1).text, /999/);

  await call({ message: { text: "USD 154 155", from: { id: 999 }, chat: { id: 999 } } });
  assert.match(sent.at(-1).text, /مخصص لموظفي/);
  assert.equal(await env.RATES.get("rates"), null);

  await call({ message: { text: "USD 154 155", from: { id: 111, first_name: "سامي" }, chat: { id: 111 } } });
  assert.match(sent.at(-1).text, /سُجّل USD/);
  assert.equal(JSON.parse(await env.RATES.get("log"))[0].by, "سامي");
});

test("GET /rates serves the board with CORS for allowed origins only", async () => {
  const env = makeEnv();
  await handleCommand("USD 154 154.5", env, sami);
  let res = await worker.fetch(new Request("https://w/rates", { headers: { Origin: "https://shakhashero.sy" } }), env);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://shakhashero.sy");
  const body = await res.json();
  assert.equal(body.rates[0].name, "دولار أمريكي");

  res = await worker.fetch(new Request("https://w/rates", { headers: { Origin: "https://evil.example" } }), env);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
  assert.equal((await worker.fetch(new Request("https://w/other"), env)).status, 404);
});
