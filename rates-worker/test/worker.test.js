import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker, {
  normaliseSpToday, buildBoard, handleCommand, parseSet, toNewPounds, shouldRefresh, toLatin,
} from "../src/index.js";

// Same shape as GET https://api-v2.sp-today.com/api/v1/currencies (values in old pounds)
const fixture = {
  ok: true,
  data: {
    unit: "old",
    updated_at: "2026-11-28T14:09:02+03:00",
    cities: [{ slug: "damascus", name_ar: "سوريا - عام" }],
    currencies: [
      { code: "USD", name_ar: "دولار أمريكي", cities: { damascus: { buy: 15400, sell: 15450, change: 0.65 } } },
      { code: "EUR", name_ar: "يورو", cities: { damascus: { buy: 16750, sell: 16940, change: -0.2 } } },
      { code: "TRY", name_ar: "ليرة تركية", cities: { damascus: { buy: 302, sell: 305, change: 0 } } },
      { code: "IRR", name_ar: "ريال إيراني", cities: { damascus: { buy: 0, sell: 0, change: 0 } } },
    ],
  },
};

function makeEnv(extra = {}) {
  const store = new Map();
  return {
    RATES: {
      get: async (k) => (store.has(k) ? store.get(k) : null),
      put: async (k, v) => { store.set(k, v); },
    },
    SPTODAY_KEY: "test", TELEGRAM_TOKEN: "tok", TELEGRAM_SECRET: "s3cret",
    ALLOWED_IDS: "111,222", BOARD: "USD,EUR,TRY", CITY: "damascus",
    OPEN_HOUR: "9", CLOSE_HOUR: "18", ALLOWED_ORIGINS: "https://shakhashero.sy",
    ...extra,
  };
}

let sent;
beforeEach(() => {
  sent = [];
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).startsWith("https://api-v2.sp-today.com")) {
      assert.equal(init.headers["X-API-Key"], "test");
      return new Response(JSON.stringify(fixture), { headers: { "X-Ratelimit-Remaining": "97" } });
    }
    if (String(url).startsWith("https://api.telegram.org")) {
      sent.push(JSON.parse(init.body));
      return new Response("{}");
    }
    throw new Error("unexpected fetch " + url);
  };
});

test("normalises old pounds to new and skips empty rates", () => {
  const s = normaliseSpToday(fixture, { CITY: "damascus" });
  assert.deepEqual(s.rates.USD, { code: "USD", name: "دولار أمريكي", buy: 154, sell: 154.5, change: 0.65 });
  assert.equal(s.rates.TRY.buy, 3.02);
  assert.equal(s.rates.IRR, undefined);
});

test("rejects a bad payload", () => {
  assert.throws(() => normaliseSpToday({ ok: false }, {}), /Unexpected/);
});

test("parses Arabic digits and old pounds", () => {
  assert.deepEqual(parseSet("usd ١٥٤ ١٥٤٫٥"), { code: "USD", buy: 154, sell: 154.5 });
  assert.deepEqual(parseSet("/set EUR 168 169.4"), { code: "EUR", buy: 168, sell: 169.4 });
  assert.equal(parseSet("hello"), null);
  assert.equal(toNewPounds(15500, 154), 155);
  assert.equal(toNewPounds(155, 154), 155);
  assert.equal(toLatin("١٬٥٤٠"), "1540");
});

test("opening hours: every tick 9–18 Damascus, hourly otherwise", () => {
  const env = makeEnv();
  assert.equal(shouldRefresh(env, new Date("2026-11-28T07:10:00Z")), true);  // 10:10 Damascus
  assert.equal(shouldRefresh(env, new Date("2026-11-28T15:58:00Z")), false); // 18:58
  assert.equal(shouldRefresh(env, new Date("2026-11-28T16:00:00Z")), true);  // 19:00
  assert.equal(shouldRefresh(env, new Date("2026-11-28T03:01:00Z")), true);  // 06:01
  assert.equal(shouldRefresh(env, new Date("2026-11-28T03:30:00Z")), false); // 06:30
});

test("refresh + manual override + back to auto", async () => {
  const env = makeEnv();
  let r = await handleCommand("تحديث", env);
  assert.match(r, /USD  شراء 154.00  مبيع 154.50/);
  assert.match(r, /المتبقية هذا الشهر: 97/);

  r = await handleCommand("USD 15500 15550", env); // typed in old pounds
  assert.match(r, /شراء 155.00، مبيع 155.50/);

  let board = await buildBoard(env);
  assert.deepEqual(board.rates.map((x) => [x.code, x.buy, x.source]),
    [["USD", 155, "manual"], ["EUR", 167.5, "auto"], ["TRY", 3.02, "auto"]]);

  assert.match(await handleCommand("الأسعار", env), /✋ يدوي/);
  assert.match(await handleCommand("تلقائي usd", env), /عادت/);
  board = await buildBoard(env);
  assert.equal(board.rates[0].source, "auto");
});

test("guards against bad input", async () => {
  const env = makeEnv();
  await handleCommand("تحديث", env);
  assert.match(await handleCommand("USD 156 155", env), /أعلى من سعر المبيع/);
  assert.match(await handleCommand("USD 300 301", env), /25%/);
  assert.match(await handleCommand("XYZ 1 2", env), /غير موجودة/);
  assert.match(await handleCommand("شو الوضع", env), /لم أفهم/);
});

test("telegram: secret header, allow-list, myid", async () => {
  const env = makeEnv();
  const call = (body, secret = "s3cret") => worker.fetch(new Request("https://w/telegram", {
    method: "POST", headers: { "X-Telegram-Bot-Api-Secret-Token": secret }, body: JSON.stringify(body),
  }), env);

  assert.equal((await call({}, "wrong")).status, 403);

  await call({ message: { text: "رقمي", from: { id: 999 }, chat: { id: 999 } } });
  assert.match(sent.at(-1).text, /999/);

  await call({ message: { text: "USD 154 155", from: { id: 999 }, chat: { id: 999 } } });
  assert.match(sent.at(-1).text, /مخصص لموظفي/);
  assert.equal(await env.RATES.get("overrides"), null);

  await call({ message: { text: "USD 154 155", from: { id: 111 }, chat: { id: 111 } } });
  assert.match(sent.at(-1).text, /سُجّل USD/);
});

test("GET /rates serves the board with CORS for allowed origins only", async () => {
  const env = makeEnv();
  await handleCommand("تحديث", env);
  let res = await worker.fetch(new Request("https://w/rates", { headers: { Origin: "https://shakhashero.sy" } }), env);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://shakhashero.sy");
  const body = await res.json();
  assert.equal(body.unit, "new");
  assert.equal(body.rates.length, 3);

  res = await worker.fetch(new Request("https://w/rates", { headers: { Origin: "https://evil.example" } }), env);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
});

test("scheduled refresh writes the snapshot", async () => {
  const env = makeEnv();
  const waits = [];
  await worker.scheduled({ scheduledTime: Date.parse("2026-11-28T08:00:00Z") }, env, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  assert.equal(JSON.parse(await env.RATES.get("auto")).rates.USD.sell, 154.5);
});
