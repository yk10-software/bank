// Telegram webhook: staff send rates here. URL: /api/telegram
import { getStore } from "@netlify/blobs";
import { handleTelegram, makeEnv } from "../../bot/core.mjs";

export default async (request) => {
  const store = getStore({ name: "rates", consistency: "strong" });
  return handleTelegram(request, makeEnv(store, process.env));
};

export const config = { path: "/api/telegram" };
