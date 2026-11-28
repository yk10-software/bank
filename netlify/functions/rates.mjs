// Public rate board for the website. URL: /api/rates
import { getStore } from "@netlify/blobs";
import { handleRates, makeEnv } from "../../bot/core.mjs";

export default async (request) => {
  const store = getStore({ name: "rates", consistency: "strong" });
  return handleRates(request, makeEnv(store, process.env));
};

export const config = { path: "/api/rates" };
