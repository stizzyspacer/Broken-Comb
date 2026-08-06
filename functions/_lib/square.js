// Thin fetch wrapper around Square's REST API. Every call in this project
// goes through here so the sandbox->production switch is a single env var
// (SQUARE_ENVIRONMENT) rather than a code change.

const BASE_URLS = {
  sandbox: "https://connect.squareupsandbox.com",
  production: "https://connect.squareup.com",
};

// Pinned Square API version — bump deliberately, not silently on every call.
const SQUARE_VERSION = "2024-10-17";

export function squareEnvironment(env) {
  const mode = (env.SQUARE_ENVIRONMENT || "sandbox").toLowerCase();
  return mode === "production" ? "production" : "sandbox";
}

export function squareBaseUrl(env) {
  return BASE_URLS[squareEnvironment(env)];
}

export class SquareApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = "SquareApiError";
    this.status = status;
    this.square = body;
  }
}

export async function squareFetch(env, path, options = {}) {
  if (!env.SQUARE_ACCESS_TOKEN) {
    throw new Error("SQUARE_ACCESS_TOKEN is not configured");
  }
  const res = await fetch(`${squareBaseUrl(env)}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "Square-Version": SQUARE_VERSION,
      Authorization: `Bearer ${env.SQUARE_ACCESS_TOKEN}`,
      ...(options.headers || {}),
    },
  });

  const text = await res.text();
  const body = text ? JSON.parse(text) : {};

  if (!res.ok) {
    const detail = body?.errors?.[0]?.detail || `Square API error (HTTP ${res.status})`;
    throw new SquareApiError(detail, res.status, body);
  }
  return body;
}

export function searchAvailability(env, { locationId, serviceVariationId, teamMemberId, startAt, endAt }) {
  return squareFetch(env, "/v2/bookings/availability/search", {
    method: "POST",
    body: JSON.stringify({
      query: {
        filter: {
          location_id: locationId,
          start_at_range: { start_at: startAt, end_at: endAt },
          segment_filters: [
            {
              service_variation_id: serviceVariationId,
              team_member_id_filter: { any: [teamMemberId] },
            },
          ],
        },
      },
    }),
  });
}

export function searchCustomerByEmail(env, email) {
  return squareFetch(env, "/v2/customers/search", {
    method: "POST",
    body: JSON.stringify({
      query: { filter: { email_address: { exact: email } } },
      limit: 1,
    }),
  });
}

export function createCustomer(env, { givenName, emailAddress, phoneNumber }) {
  return squareFetch(env, "/v2/customers", {
    method: "POST",
    body: JSON.stringify({
      given_name: givenName,
      email_address: emailAddress,
      phone_number: phoneNumber || undefined,
    }),
  });
}

export function createPayment(env, { sourceId, idempotencyKey, amountCents, locationId, note }) {
  return squareFetch(env, "/v2/payments", {
    method: "POST",
    body: JSON.stringify({
      source_id: sourceId,
      idempotency_key: idempotencyKey,
      amount_money: { amount: amountCents, currency: "USD" },
      location_id: locationId,
      note,
    }),
  });
}

export function refundPayment(env, { paymentId, idempotencyKey, amountCents, reason }) {
  return squareFetch(env, "/v2/refunds", {
    method: "POST",
    body: JSON.stringify({
      idempotency_key: idempotencyKey,
      payment_id: paymentId,
      amount_money: { amount: amountCents, currency: "USD" },
      reason,
    }),
  });
}

// `appointmentSegments` must come verbatim from a Square SearchAvailability
// response (see availability.js / booking.js) — it carries the exact
// service_variation_version that slot was quoted against, which Square
// requires on booking creation and which we should never hand-construct or
// trust from client input.
export function createBooking(env, { locationId, startAt, customerId, appointmentSegments, note }) {
  return squareFetch(env, "/v2/bookings", {
    method: "POST",
    body: JSON.stringify({
      booking: {
        location_id: locationId,
        start_at: startAt,
        customer_id: customerId,
        seller_note: note,
        appointment_segments: appointmentSegments,
      },
    }),
  });
}
