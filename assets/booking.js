(function () {
  "use strict";

  const SHOP_TIMEZONE = "America/New_York";

  const state = {
    step: 1, // 1 barber, 2 service, 3 date/time, 4 contact, 5 payment, 6 confirmation
    barbers: null,
    services: null,
    selectedBarberId: null,
    selectedServiceId: null,
    selectedDate: null,
    selectedSlot: null, // { startAt, label }
    slots: null,
    slotsError: null,
    customer: { name: "", email: "", phone: "" },
    requestId: null,
    squareConfig: null,
    squarePayments: null,
    squareCard: null,
    submitting: false,
    lastFocused: null,
    confirmation: null,
    error: null,
  };

  let root;

  function on(id, evt, fn) {
    const el = document.getElementById(id);
    if (el) el.addEventListener(evt, fn);
  }

  function escapeHtml(str) {
    return String(str ?? "").replace(/[&<>"']/g, (c) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
  }

  function money(cents) {
    return `$${(Number(cents) / 100).toFixed(2)}`;
  }

  function selectedBarber() {
    return state.barbers?.find((b) => b.id === state.selectedBarberId) || null;
  }
  function selectedService() {
    return state.services?.find((s) => s.id === state.selectedServiceId) || null;
  }
  function needsPaymentStep() {
    const svc = selectedService();
    return !!svc && svc.depositCents > 0;
  }
  function todayLocalDateStr() {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: SHOP_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit",
    }).format(new Date());
  }
  function formatSlotLabel() {
    if (!state.selectedSlot) return "";
    const d = new Date(state.selectedSlot.startAt);
    return new Intl.DateTimeFormat("en-US", {
      timeZone: SHOP_TIMEZONE, weekday: "long", month: "long", day: "numeric",
      hour: "numeric", minute: "2-digit",
    }).format(d);
  }

  function resetState() {
    state.step = 1;
    state.selectedBarberId = null;
    state.selectedServiceId = null;
    state.selectedDate = null;
    state.selectedSlot = null;
    state.slots = null;
    state.slotsError = null;
    state.customer = { name: "", email: "", phone: "" };
    state.requestId = crypto.randomUUID();
    state.submitting = false;
    state.confirmation = null;
    state.error = null;
    destroySquareCard();
  }

  function destroySquareCard() {
    if (state.squareCard) {
      try { state.squareCard.destroy(); } catch { /* already gone */ }
      state.squareCard = null;
    }
  }

  // ---------- shell ----------
  function buildShell() {
    root.innerHTML = `
      <div class="bk-overlay" id="bk-overlay">
        <div class="bk-dialog" role="dialog" aria-modal="true" aria-labelledby="bk-title" id="bk-dialog">
          <div class="bk-header">
            <h2 id="bk-title">Book Your Appointment</h2>
            <button type="button" class="bk-close" id="bk-close" aria-label="Close booking dialog">&times;</button>
          </div>
          <div class="bk-steps" id="bk-steps" aria-hidden="true"></div>
          <div class="bk-body" id="bk-body"></div>
        </div>
      </div>
    `;
    document.getElementById("bk-overlay").addEventListener("click", (e) => {
      if (e.target.id === "bk-overlay") closeModal();
    });
    on("bk-close", "click", closeModal);
    document.addEventListener("keydown", onKeydown);
  }

  function onKeydown(e) {
    const overlay = document.getElementById("bk-overlay");
    if (!overlay || !overlay.classList.contains("open")) return;
    if (e.key === "Escape") { closeModal(); return; }
    if (e.key === "Tab") trapFocus(e);
  }

  function trapFocus(e) {
    const dialog = document.getElementById("bk-dialog");
    const focusable = dialog.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  }

  async function openModal() {
    state.lastFocused = document.activeElement;
    resetState();
    document.getElementById("bk-overlay").classList.add("open");
    document.body.style.overflow = "hidden";
    render();
    if (!state.barbers || !state.services) {
      await loadBaseData();
      render();
    }
    const dialog = document.getElementById("bk-dialog");
    const firstFocusable = dialog.querySelector('input, button, select');
    if (firstFocusable) firstFocusable.focus();
  }

  function closeModal() {
    const overlay = document.getElementById("bk-overlay");
    if (overlay) overlay.classList.remove("open");
    document.body.style.overflow = "";
    destroySquareCard();
    if (state.lastFocused && typeof state.lastFocused.focus === "function") {
      state.lastFocused.focus();
    }
  }

  async function loadBaseData() {
    try {
      const [barbersRes, servicesRes] = await Promise.all([
        fetch("/api/barbers").then((r) => r.json()),
        fetch("/api/services").then((r) => r.json()),
      ]);
      state.barbers = barbersRes.barbers || [];
      state.services = servicesRes.services || [];
      state.error = null;
    } catch {
      state.error = "Could not load booking options. Check your connection and try again.";
    }
  }

  // ---------- render ----------
  function render() {
    renderSteps();
    const body = document.getElementById("bk-body");
    switch (state.step) {
      case 1: body.innerHTML = stepBarberHtml(); bindStepBarber(); break;
      case 2: body.innerHTML = stepServiceHtml(); bindStepService(); break;
      case 3: body.innerHTML = stepDateTimeHtml(); bindStepDateTime(); break;
      case 4: body.innerHTML = stepContactHtml(); bindStepContact(); break;
      case 5: body.innerHTML = stepPaymentHtml(); bindStepPayment(); break;
      case 6: body.innerHTML = stepConfirmationHtml(); bindStepConfirmation(); break;
    }
  }

  function renderSteps() {
    const stepsEl = document.getElementById("bk-steps");
    if (!stepsEl) return;
    if (state.step === 6) { stepsEl.innerHTML = ""; return; }
    const activeIndex = Math.min(state.step - 1, 4);
    stepsEl.innerHTML = Array.from({ length: 5 }).map((_, i) => {
      const cls = i < activeIndex ? "done" : i === activeIndex ? "active" : "";
      return `<span class="bk-step-dot ${cls}"></span>`;
    }).join("");
  }

  // ---------- step 1: barber ----------
  function stepBarberHtml() {
    if (state.error) {
      return `<p class="bk-error" role="alert">${escapeHtml(state.error)}</p>
        <button type="button" class="btn btn-ghost" id="bk-retry">Retry</button>`;
    }
    if (!state.barbers) return `<p class="bk-hint">Loading barbers&hellip;</p>`;
    return `
      <p class="bk-eyebrow">Step 1</p>
      <h3 class="bk-title">Choose Your Barber</h3>
      <fieldset style="border:0;padding:0;margin:0;">
        <legend class="sr-only">Choose your barber</legend>
        <ul class="bk-option-list">
          ${state.barbers.map((b) => `
            <li class="bk-option">
              <input type="radio" name="bk-barber" id="bk-barber-${b.id}" value="${b.id}" ${state.selectedBarberId === b.id ? "checked" : ""}>
              <label for="bk-barber-${b.id}"><span class="bk-option-name">${escapeHtml(b.name)}</span></label>
            </li>`).join("")}
        </ul>
      </fieldset>
      <div class="bk-actions">
        <span></span>
        <button type="button" class="btn btn-primary" id="bk-next" ${state.selectedBarberId ? "" : "disabled"}>Next</button>
      </div>
    `;
  }

  function bindStepBarber() {
    on("bk-retry", "click", async () => {
      state.error = null; state.barbers = null; state.services = null;
      render();
      await loadBaseData();
      render();
    });
    document.querySelectorAll('input[name="bk-barber"]').forEach((input) => {
      input.addEventListener("change", () => {
        state.selectedBarberId = input.value;
        const nextBtn = document.getElementById("bk-next");
        if (nextBtn) nextBtn.disabled = false;
      });
    });
    on("bk-next", "click", () => {
      if (!state.selectedBarberId) return;
      state.step = 2;
      render();
    });
  }

  // ---------- step 2: service ----------
  function stepServiceHtml() {
    return `
      <p class="bk-eyebrow">Step 2</p>
      <h3 class="bk-title">Choose a Service</h3>
      <fieldset style="border:0;padding:0;margin:0;">
        <legend class="sr-only">Choose a service</legend>
        <ul class="bk-option-list">
          ${state.services.map((s) => `
            <li class="bk-option">
              <input type="radio" name="bk-service" id="bk-service-${s.id}" value="${s.id}" ${state.selectedServiceId === s.id ? "checked" : ""}>
              <label for="bk-service-${s.id}">
                <span>
                  <span class="bk-option-name">${escapeHtml(s.name)}</span>
                  ${s.note ? `<span class="bk-option-note">${escapeHtml(s.note)}</span>` : ""}
                </span>
                <span class="bk-option-price">${money(s.priceCents)}<small>${s.payInShop ? "Pay in shop" : `${money(s.depositCents)} deposit`}</small></span>
              </label>
            </li>`).join("")}
        </ul>
      </fieldset>
      <div class="bk-actions">
        <button type="button" class="btn btn-ghost" id="bk-back">Back</button>
        <button type="button" class="btn btn-primary" id="bk-next" ${state.selectedServiceId ? "" : "disabled"}>Next</button>
      </div>
    `;
  }

  function bindStepService() {
    on("bk-back", "click", () => { state.step = 1; render(); });
    document.querySelectorAll('input[name="bk-service"]').forEach((input) => {
      input.addEventListener("change", () => {
        state.selectedServiceId = input.value;
        const nextBtn = document.getElementById("bk-next");
        if (nextBtn) nextBtn.disabled = false;
      });
    });
    on("bk-next", "click", () => {
      if (!state.selectedServiceId) return;
      state.step = 3;
      render();
    });
  }

  // ---------- step 3: date & time ----------
  function slotsInnerHtml() {
    if (state.slots === null) return `<p class="bk-hint">Loading times&hellip;</p>`;
    if (state.slotsError) return `<p class="bk-error" role="alert">${escapeHtml(state.slotsError)}</p>`;
    if (!state.slots.length) return `<p class="bk-hint">No open times that day — try another date.</p>`;
    return `
      <fieldset style="border:0;padding:0;margin:0 0 4px;">
        <legend class="bk-field-legend">Available Times</legend>
        <div class="bk-slots">
          ${state.slots.map((s) => `
            <span class="bk-option">
              <input type="radio" name="bk-slot" id="bk-slot-${s.startAt}" value="${s.startAt}" ${state.selectedSlot?.startAt === s.startAt ? "checked" : ""}>
              <label for="bk-slot-${s.startAt}">${s.label}</label>
            </span>`).join("")}
        </div>
      </fieldset>
    `;
  }

  function stepDateTimeHtml() {
    return `
      <p class="bk-eyebrow">Step 3</p>
      <h3 class="bk-title">Pick a Date &amp; Time</h3>
      <div class="bk-field">
        <label for="bk-date">Date</label>
        <input type="date" id="bk-date" min="${todayLocalDateStr()}" value="${state.selectedDate || ""}">
      </div>
      <div id="bk-slots-wrap">${state.selectedDate ? slotsInnerHtml() : `<p class="bk-hint">Pick a date to see open times.</p>`}</div>
      <div class="bk-actions">
        <button type="button" class="btn btn-ghost" id="bk-back">Back</button>
        <button type="button" class="btn btn-primary" id="bk-next" ${state.selectedSlot ? "" : "disabled"}>Next</button>
      </div>
    `;
  }

  function bindSlotInputs() {
    document.querySelectorAll('input[name="bk-slot"]').forEach((input) => {
      input.addEventListener("change", () => {
        state.selectedSlot = (state.slots || []).find((s) => s.startAt === input.value) || null;
        updateDateTimeNextDisabled();
      });
    });
  }

  function updateDateTimeNextDisabled() {
    const btn = document.getElementById("bk-next");
    if (btn) btn.disabled = !state.selectedSlot;
  }

  async function updateSlotsWrap() {
    const wrap = document.getElementById("bk-slots-wrap");
    if (wrap) wrap.innerHTML = slotsInnerHtml();
    bindSlotInputs();
    updateDateTimeNextDisabled();
  }

  async function onDateChange(e) {
    const date = e.target.value;
    state.selectedDate = date;
    state.selectedSlot = null;
    state.slots = null;
    state.slotsError = null;
    await updateSlotsWrap();
    if (!date) return;
    try {
      const res = await fetch(`/api/availability?barberId=${encodeURIComponent(state.selectedBarberId)}&serviceId=${encodeURIComponent(state.selectedServiceId)}&date=${encodeURIComponent(date)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load times for that date.");
      state.slots = data.slots || [];
    } catch (err) {
      state.slots = [];
      state.slotsError = err.message || "Could not load times for that date.";
    }
    await updateSlotsWrap();
  }

  function bindStepDateTime() {
    on("bk-back", "click", () => { state.step = 2; render(); });
    on("bk-date", "change", onDateChange);
    on("bk-next", "click", () => {
      if (!state.selectedSlot) return;
      state.step = 4;
      render();
    });
    bindSlotInputs();
  }

  // ---------- step 4: contact info ----------
  function stepContactHtml() {
    const needsPayment = needsPaymentStep();
    return `
      <p class="bk-eyebrow">Step 4</p>
      <h3 class="bk-title">Your Info</h3>
      <div class="bk-summary">
        <div><strong>${escapeHtml(selectedBarber()?.name)}</strong> &mdash; ${escapeHtml(selectedService()?.name)}</div>
        <div>${escapeHtml(formatSlotLabel())}</div>
      </div>
      <div class="bk-field">
        <label for="bk-name">Full Name</label>
        <input type="text" id="bk-name" name="name" autocomplete="name" required value="${escapeHtml(state.customer.name)}">
      </div>
      <div class="bk-field">
        <label for="bk-email">Email</label>
        <input type="email" id="bk-email" name="email" autocomplete="email" required value="${escapeHtml(state.customer.email)}">
      </div>
      <div class="bk-field">
        <label for="bk-phone">Phone</label>
        <input type="tel" id="bk-phone" name="phone" autocomplete="tel" value="${escapeHtml(state.customer.phone)}">
      </div>
      <p class="bk-error" role="alert" id="bk-contact-error">${escapeHtml(state.error || "")}</p>
      <div class="bk-actions">
        <button type="button" class="btn btn-ghost" id="bk-back" ${state.submitting ? "disabled" : ""}>Back</button>
        <button type="button" class="btn btn-primary" id="bk-next" ${state.submitting ? "disabled" : ""}>${state.submitting ? "Booking…" : needsPayment ? "Continue to Payment" : "Book Appointment"}</button>
      </div>
    `;
  }

  function bindStepContact() {
    on("bk-back", "click", () => { if (state.submitting) return; state.step = 3; render(); });
    on("bk-next", "click", async () => {
      if (state.submitting) return;
      state.error = null;
      const name = document.getElementById("bk-name").value.trim();
      const email = document.getElementById("bk-email").value.trim();
      const phone = document.getElementById("bk-phone").value.trim();
      const errEl = document.getElementById("bk-contact-error");
      if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        if (errEl) errEl.textContent = "Please enter your name and a valid email.";
        return;
      }
      if (errEl) errEl.textContent = "";
      state.customer = { name, email, phone };
      if (needsPaymentStep()) {
        state.step = 5;
        render();
      } else {
        await submitBooking();
      }
    });
  }

  // ---------- step 5: payment ----------
  function stepPaymentHtml() {
    const service = selectedService();
    return `
      <p class="bk-eyebrow">Step 5</p>
      <h3 class="bk-title">Pay Deposit</h3>
      <div class="bk-summary">
        <div><strong>${escapeHtml(selectedBarber()?.name)}</strong> &mdash; ${escapeHtml(service?.name)}</div>
        <div>${escapeHtml(formatSlotLabel())}</div>
        <div>Deposit due now: <strong>${money(service.depositCents)}</strong> (of ${money(service.priceCents)} total)</div>
      </div>
      <div id="bk-card-container" aria-label="Card payment details"></div>
      <p class="bk-hint">Sandbox test card: 4111 1111 1111 1111, any future expiry date, any CVV, any ZIP.</p>
      <p class="bk-error" role="alert" id="bk-payment-error"></p>
      <div class="bk-actions">
        <button type="button" class="btn btn-ghost" id="bk-back">Back</button>
        <button type="button" class="btn btn-primary" id="bk-pay">Pay ${money(service.depositCents)} &amp; Book</button>
      </div>
    `;
  }

  function setPayButtonState(disabled, label) {
    const payBtn = document.getElementById("bk-pay");
    const backBtn = document.getElementById("bk-back");
    if (payBtn) {
      payBtn.disabled = disabled;
      if (label) payBtn.textContent = label;
      else payBtn.textContent = `Pay ${money(selectedService()?.depositCents)} & Book`;
    }
    if (backBtn) backBtn.disabled = disabled;
  }

  function setPaymentError(msg) {
    const el = document.getElementById("bk-payment-error");
    if (el) el.textContent = msg || "";
  }

  function loadSquareSdk(src) {
    return new Promise((resolve, reject) => {
      if (window.Square) return resolve();
      const existing = document.querySelector("script[data-square-sdk]");
      if (existing) {
        existing.addEventListener("load", () => resolve());
        existing.addEventListener("error", () => reject(new Error("Could not load the Square payment form.")));
        return;
      }
      const script = document.createElement("script");
      script.src = src;
      script.dataset.squareSdk = "true";
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Could not load the Square payment form."));
      document.head.appendChild(script);
    });
  }

  async function ensureSquareCard() {
    if (state.squareCard) return;
    try {
      if (!state.squareConfig) {
        const res = await fetch("/api/config");
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Payments are not configured yet.");
        state.squareConfig = data;
      }
      await loadSquareSdk(state.squareConfig.webPaymentsSdkUrl);
      if (!state.squarePayments) {
        state.squarePayments = window.Square.payments(state.squareConfig.applicationId, state.squareConfig.locationId);
      }
      const card = await state.squarePayments.card({
        style: {
          input: { fontSize: "16px", fontFamily: "Poppins, sans-serif", color: "#151210" },
          "input::placeholder": { color: "#7a6f5f" },
        },
      });
      await card.attach("#bk-card-container");
      state.squareCard = card;
    } catch (err) {
      setPaymentError(err.message || "Could not load the payment form.");
    }
  }

  async function handlePaySubmit() {
    if (state.submitting) return;
    setPaymentError("");
    if (!state.squareCard) {
      setPaymentError("The payment form is still loading — try again in a second.");
      return;
    }
    state.submitting = true;
    setPayButtonState(true, "Processing…");
    try {
      const result = await state.squareCard.tokenize();
      if (result.status !== "OK") {
        throw new Error(result.errors?.[0]?.message || "Card was declined. Check the details and try again.");
      }
      await submitBooking(result.token);
    } catch (err) {
      state.submitting = false;
      setPayButtonState(false);
      setPaymentError(err.message || "Payment failed.");
    }
  }

  function bindStepPayment() {
    on("bk-back", "click", () => { destroySquareCard(); state.step = 4; render(); });
    on("bk-pay", "click", handlePaySubmit);
    ensureSquareCard();
  }

  // ---------- step 6: confirmation ----------
  function stepConfirmationHtml() {
    const c = state.confirmation;
    return `
      <div class="bk-success">
        <h3>You're Booked!</h3>
        <p>Thanks, ${escapeHtml(state.customer.name)}.</p>
        <p><strong>${escapeHtml(c.barberName)}</strong> &mdash; ${escapeHtml(c.serviceName)}<br>${escapeHtml(formatSlotLabel())}</p>
        <p>${c.depositCents > 0
          ? `Deposit of ${money(c.depositCents)} charged. Balance of ${money(c.priceCents - c.depositCents)} due at the shop.`
          : "Pay in shop at your appointment."}</p>
        <p>A confirmation email is on its way${c.emailsSent === false ? " (our email service hiccuped — call the shop if you don't see it)" : ""}.</p>
        <button type="button" class="btn btn-primary" id="bk-done">Done</button>
      </div>
    `;
  }

  function bindStepConfirmation() {
    on("bk-done", "click", closeModal);
  }

  // ---------- submit ----------
  async function submitBooking(sourceId) {
    const inPaymentFlow = needsPaymentStep();
    state.submitting = true;
    if (!inPaymentFlow) render();

    try {
      const res = await fetch("/api/booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          barberId: state.selectedBarberId,
          serviceId: state.selectedServiceId,
          startAt: state.selectedSlot.startAt,
          customer: state.customer,
          sourceId: sourceId || undefined,
          requestId: state.requestId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");

      state.confirmation = data;
      state.submitting = false;
      destroySquareCard();
      state.step = 6;
      render();
    } catch (err) {
      state.submitting = false;
      if (inPaymentFlow) {
        setPayButtonState(false);
        setPaymentError(err.message);
      } else {
        state.error = err.message;
        render();
      }
    }
  }

  // ---------- init ----------
  document.addEventListener("DOMContentLoaded", () => {
    root = document.getElementById("booking-widget-root");
    if (!root) return;
    buildShell();
    document.querySelectorAll("[data-open-booking]").forEach((btn) => {
      btn.addEventListener("click", openModal);
    });
  });
})();
