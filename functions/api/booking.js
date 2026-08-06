import { LOCATION_TIMEZONE, findBarber, findService } from "../_lib/config.js";
import {
  searchAvailability,
  searchCustomerByEmail,
  createCustomer,
  createPayment,
  refundPayment,
  createBooking,
  SquareApiError,
} from "../_lib/square.js";
import { sendEmail, clientConfirmationEmail, barberNotificationEmail } from "../_lib/email.js";
import { json, errorResponse } from "../_lib/respond.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function localDayToUtcRange(dateInstant, timeZone) {
  const dateStr = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(dateInstant);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "shortOffset" }).formatToParts(dateInstant);
  const tzName = parts.find((p) => p.type === "timeZoneName")?.value || "GMT+0";
  const match = tzName.match(/GMT([+-]\d+)(?::(\d+))?/);
  const hours = match ? parseInt(match[1], 10) : 0;
  const minutes = match?.[2] ? parseInt(match[2], 10) : 0;
  const offsetMin = hours * 60 + (hours < 0 ? -minutes : minutes);

  const startUtc = new Date(`${dateStr}T00:00:00Z`);
  startUtc.setUTCMinutes(startUtc.getUTCMinutes() - offsetMin);
  const endUtc = new Date(startUtc.getTime() + 24 * 60 * 60 * 1000);
  return { startAt: startUtc.toISOString(), endAt: endUtc.toISOString() };
}

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Invalid JSON body.", 400);
  }

  const { barberId, serviceId, startAt, sourceId } = body || {};
  const customer = body?.customer || {};
  const requestId = typeof body?.requestId === "string" && body.requestId ? body.requestId : crypto.randomUUID();

  if (!barberId || !serviceId || !startAt) {
    return errorResponse("barberId, serviceId, and startAt are required.", 400);
  }
  if (!customer.name || !customer.email || !EMAIL_RE.test(customer.email)) {
    return errorResponse("A valid customer name and email are required.", 400);
  }

  const barber = findBarber(barberId);
  const service = findService(serviceId);
  if (!barber || !service) {
    return errorResponse("Unknown barber or service.", 404);
  }
  if (service.depositCents > 0 && !sourceId) {
    return errorResponse("Payment information is required for this service.", 400);
  }
  if (!env.SQUARE_LOCATION_ID) {
    return errorResponse("Square is not configured on this deployment yet.", 503);
  }

  // Re-check availability server-side (never trust the slot the client
  // clicked minutes ago) and pull the exact appointment_segments Square
  // quoted for it — this carries the service_variation_version Square
  // requires on booking creation.
  let matchedSegments;
  try {
    const { startAt: dayStart, endAt: dayEnd } = localDayToUtcRange(new Date(startAt), LOCATION_TIMEZONE);
    const availability = await searchAvailability(env, {
      locationId: env.SQUARE_LOCATION_ID,
      serviceVariationId: service.squareServiceVariationId,
      teamMemberId: barber.squareTeamMemberId,
      startAt: dayStart,
      endAt: dayEnd,
    });
    const match = (availability.availabilities || []).find((a) => a.start_at === startAt);
    if (!match) {
      return errorResponse("That time was just taken — please pick another slot.", 409);
    }
    matchedSegments = match.appointment_segments;
  } catch (err) {
    return errorResponse(err instanceof SquareApiError ? err.message : "Could not verify availability.", 502);
  }

  // Find or create the Square customer record.
  let customerId;
  try {
    const found = await searchCustomerByEmail(env, customer.email);
    if (found.customers?.length) {
      customerId = found.customers[0].id;
    } else {
      const created = await createCustomer(env, {
        givenName: customer.name,
        emailAddress: customer.email,
        phoneNumber: customer.phone,
      });
      customerId = created.customer.id;
    }
  } catch (err) {
    return errorResponse(err instanceof SquareApiError ? err.message : "Could not save customer info.", 502);
  }

  // Charge the deposit (or full price) before creating the booking, so we
  // never hold a slot without payment for a paid service.
  let paymentId = null;
  if (service.depositCents > 0) {
    try {
      const payment = await createPayment(env, {
        sourceId,
        idempotencyKey: `${requestId}-payment`,
        amountCents: service.depositCents,
        locationId: env.SQUARE_LOCATION_ID,
        note: `${service.name} with ${barber.name} — ${startAt}`,
      });
      paymentId = payment.payment.id;
    } catch (err) {
      return errorResponse(err instanceof SquareApiError ? err.message : "Payment failed.", 402);
    }
  }

  // Create the booking. If this fails after a successful charge, refund it
  // immediately rather than leaving the client charged with no appointment.
  let booking;
  try {
    const result = await createBooking(env, {
      locationId: env.SQUARE_LOCATION_ID,
      startAt,
      customerId,
      appointmentSegments: matchedSegments,
      note: `Booked online. ${customer.phone ? `Phone: ${customer.phone}` : ""}`.trim(),
    });
    booking = result.booking;
  } catch (err) {
    if (paymentId) {
      try {
        await refundPayment(env, {
          paymentId,
          idempotencyKey: `${requestId}-refund`,
          amountCents: service.depositCents,
          reason: "Booking creation failed after payment",
        });
      } catch {
        // Refund itself failed — surface a distinct message so this can be
        // caught manually rather than silently telling the client "sorry, try again".
        return errorResponse(
          "Payment succeeded but the booking could not be created, and the automatic refund also failed. Please call the shop — we'll sort it out.",
          502
        );
      }
    }
    return errorResponse(err instanceof SquareApiError ? err.message : "Could not create the booking.", 502);
  }

  // Emails are best-effort: the booking + payment already succeeded, so a
  // transient email failure shouldn't turn into a client-facing error.
  const emailPayload = {
    customerName: customer.name,
    barberName: barber.name,
    serviceName: service.name,
    startAtIso: startAt,
    depositCents: service.depositCents,
    priceCents: service.priceCents,
  };
  let emailsSent = true;
  try {
    await Promise.all([
      sendEmail(env, {
        to: customer.email,
        subject: "You're booked at The Broken Comb!",
        html: clientConfirmationEmail(emailPayload),
      }),
      sendEmail(env, {
        to: barber.email,
        subject: `New booking: ${customer.name} — ${service.name}`,
        html: barberNotificationEmail({ ...emailPayload, customerEmail: customer.email, customerPhone: customer.phone }),
      }),
    ]);
  } catch {
    emailsSent = false;
  }

  return json({
    confirmed: true,
    bookingId: booking.id,
    startAt,
    barberName: barber.name,
    serviceName: service.name,
    depositCents: service.depositCents,
    priceCents: service.priceCents,
    emailsSent,
  });
}
