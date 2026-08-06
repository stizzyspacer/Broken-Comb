import { json } from "../_lib/respond.js";
import { BARBERS } from "../_lib/config.js";

export async function onRequestGet() {
  return json({
    barbers: BARBERS.map(({ id, name }) => ({ id, name })),
  });
}
