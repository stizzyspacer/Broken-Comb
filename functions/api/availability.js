import { LOCATION_TIMEZONE, findBarber, findService } from "../_lib/config.js";
import { searchAvailability, SquareApiError } from "../_lib/square.js";
import { json, errorResponse } from "../_lib/respond.js";

// Converts a "GMT-4" / "GMT+5:30" style offset string into minutes east of UTC.
function offsetMinutesFromShortOffset(shortOffset) {
  const match = shortOffset.match(/GMT([+-]\d+)(?::(\d+))?/);
  if (!match) return 0;
  const hours = parseInt(match[1], 10);
  const minutes = match[2] ? parseInt(match[2], 10) : 0;
  return hours * 60 + (hours < 0 ? -minutes : minutes);
}

function timeZoneOffsetMinutes(timeZone, atUtcDate) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "shortOffset" }).formatToParts(atUtcDate);
  const tzName = parts.find((p) => p.type === "timeZoneName")?.value || "GMT+0";
  return offsetMinutesFromShortOffset(tzName);
}

// Returns the UTC start/end instants for a full local calendar day, e.g.
// "2026-08-10" in America/New_York -> that day's midnight-to-midnight in UTC.
function localDayToUtcRange(dateStr, timeZone) {
  const noonUtcGuess = new Date(`${dateStr}T12:00:00Z`);
  const offsetMin = timeZoneOffsetMinutes(timeZone, noonUtcGuess);
  const startUtc = new Date(`${dateStr}T00:00:00Z`);
  startUtc.setUTCMinutes(startUtc.getUTCMinutes() - offsetMin);
  const endUtc = new Date(startUtc.getTime() + 24 * 60 * 60 * 1000);
  return { startAt: startUtc.toISOString(), endAt: endUtc.toISOString() };
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const barberId = url.searchParams.get("barberId");
  const serviceId = url.searchParams.get("serviceId");
  const date = url.searchParams.get("date"); // YYYY-MM-DD

  if (!barberId || !serviceId || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return errorResponse("barberId, serviceId, and date (YYYY-MM-DD) are required.", 400);
  }

  const barber = findBarber(barberId);
  const service = findService(serviceId);
  if (!barber || !service) {
    return errorResponse("Unknown barber or service.", 404);
  }
  if (!env.SQUARE_LOCATION_ID) {
    return errorResponse("Square is not configured on this deployment yet.", 503);
  }

  const { startAt, endAt } = localDayToUtcRange(date, LOCATION_TIMEZONE);

  try {
    const result = await searchAvailability(env, {
      locationId: env.SQUARE_LOCATION_ID,
      serviceVariationId: service.squareServiceVariationId,
      teamMemberId: barber.squareTeamMemberId,
      startAt,
      endAt,
    });

    const slots = (result.availabilities || []).map((a) => ({
      startAt: a.start_at,
      label: new Intl.DateTimeFormat("en-US", {
        timeZone: LOCATION_TIMEZONE,
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(a.start_at)),
    }));

    return json({ slots });
  } catch (err) {
    if (err instanceof SquareApiError) {
      return errorResponse(err.message, 502);
    }
    return errorResponse("Could not load availability right now.", 502);
  }
}
