import { LOCATION_TIMEZONE } from "./config.js";

export async function sendEmail(env, { to, subject, html }) {
  if (!env.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is not configured");
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM || "The Broken Comb <onboarding@resend.dev>",
      to,
      subject,
      html,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Resend error (HTTP ${res.status}): ${body}`);
  }
  return res.json();
}

function formatWhen(startAtIso) {
  const date = new Date(startAtIso);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: LOCATION_TIMEZONE,
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatMoney(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

const EMAIL_WRAPPER = (bodyHtml) => `
<div style="background:#151210;padding:32px 16px;font-family:Georgia,serif;">
  <div style="max-width:480px;margin:0 auto;background:#fbf6e9;border-radius:8px;overflow:hidden;">
    <div style="background:#151210;padding:20px 28px;border-bottom:3px solid #e8bb3f;">
      <div style="color:#e8bb3f;font-size:20px;font-weight:bold;letter-spacing:1px;">THE BROKEN COMB</div>
      <div style="color:#f5ecd7;font-size:11px;letter-spacing:2px;text-transform:uppercase;opacity:0.8;">Barber Shop &middot; Punxsutawney, PA</div>
    </div>
    <div style="padding:28px;color:#151210;font-size:15px;line-height:1.6;">
      ${bodyHtml}
    </div>
    <div style="background:#1e1a16;padding:14px 28px;color:#f5ecd7;font-size:11px;letter-spacing:1px;opacity:0.6;text-transform:uppercase;">
      123 Mahoning St, Punxsutawney, PA 15767
    </div>
  </div>
</div>`;

export function clientConfirmationEmail({ customerName, barberName, serviceName, startAtIso, depositCents, priceCents }) {
  const when = formatWhen(startAtIso);
  const paymentLine =
    depositCents > 0
      ? `<p><strong>Deposit paid online:</strong> ${formatMoney(depositCents)} &mdash; remaining ${formatMoney(priceCents - depositCents)} due at the shop.</p>`
      : `<p><strong>Payment:</strong> Pay in shop at your appointment.</p>`;

  return EMAIL_WRAPPER(`
    <h1 style="color:#9c2b2a;font-size:20px;margin:0 0 12px;">You're booked, ${customerName}!</h1>
    <p>Here's your appointment at The Broken Comb:</p>
    <p><strong>Service:</strong> ${serviceName}<br>
       <strong>Barber:</strong> ${barberName}<br>
       <strong>When:</strong> ${when}</p>
    ${paymentLine}
    <p style="margin-top:20px;">See you in the chair. Reply to this email or call the shop if you need to change anything.</p>
  `);
}

export function barberNotificationEmail({ barberName, customerName, customerEmail, customerPhone, serviceName, startAtIso, depositCents, priceCents }) {
  const when = formatWhen(startAtIso);
  const paymentLine =
    depositCents > 0
      ? `<p><strong>Deposit collected:</strong> ${formatMoney(depositCents)} online (${formatMoney(priceCents - depositCents)} due in shop)</p>`
      : `<p><strong>Payment:</strong> Client will pay in shop</p>`;

  return EMAIL_WRAPPER(`
    <h1 style="color:#9c2b2a;font-size:20px;margin:0 0 12px;">New booking, ${barberName}</h1>
    <p><strong>Client:</strong> ${customerName}<br>
       <strong>Email:</strong> ${customerEmail}<br>
       <strong>Phone:</strong> ${customerPhone || "—"}</p>
    <p><strong>Service:</strong> ${serviceName}<br>
       <strong>When:</strong> ${when}</p>
    ${paymentLine}
  `);
}
