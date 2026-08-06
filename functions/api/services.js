import { json } from "../_lib/respond.js";
import { SERVICES } from "../_lib/config.js";

export async function onRequestGet() {
  return json({
    services: SERVICES.map(({ id, name, note, priceCents, depositCents, durationMinutes }) => ({
      id,
      name,
      note: note || null,
      priceCents,
      depositCents,
      durationMinutes,
      payInShop: depositCents === 0,
    })),
  });
}
