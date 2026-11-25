(() => {
  "use strict";

  const mode = document.querySelector('meta[name="sanmi-reservation-mode"]')?.content;
  const api = mode === "api";
  const demo = mode === "demo" ? window.SanmiReservationDemo : null;
  if (!api && !demo) return;

  const endpoint = "/api/v1/reservations";
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  const states = new Set(["confirmed", "canceled", "checked-in", "needs-attention", "no-show"]);

  class ReservationError extends Error {
    constructor(code, status = 0) {
      super(code);
      this.code = code;
      this.status = status;
    }
  }

  async function request(path, payload, key) {
    const headers = { Accept: "application/json" };
    const options = { cache: "no-store", headers };
    if (payload !== undefined) {
      options.method = "POST";
      options.body = JSON.stringify(payload);
      headers["Content-Type"] = "application/json";
    }
    if (key) headers["Idempotency-Key"] = key;

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    options.signal = controller.signal;

    try {
      const response = await fetch(endpoint + path, options);
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new ReservationError(data?.error?.code ?? "HTTP_ERROR", response.status);
      if (!data) throw new ReservationError("INVALID_RESPONSE");
      return data;
    } catch (error) {
      if (error instanceof ReservationError) throw error;
      throw new ReservationError("CONNECTION_ERROR");
    } finally {
      window.clearTimeout(timeout);
    }
  }

  async function reservation(path, payload, key) {
    const { reservation: data } = await request(path, payload, key);
    const valid = data && typeof data.code === "string" && data.code && typeof data.name === "string"
      && datePattern.test(data.date) && timePattern.test(data.time) && Number.isInteger(data.guests)
      && data.guests > 0 && states.has(data.status);
    if (!valid) throw new ReservationError("INVALID_RESPONSE");
    return data;
  }

  async function config() {
    const data = await request("/config");
    const valid = typeof data.timeZone === "string" && datePattern.test(data.minDate)
      && datePattern.test(data.maxDate) && data.minDate <= data.maxDate
      && Array.isArray(data.timeSlots) && data.timeSlots.length > 0
      && data.timeSlots.every(time => timePattern.test(time))
      && Number.isInteger(data.maxGuests) && data.maxGuests > 0
      && Number.isInteger(data.lateMinutes) && data.lateMinutes >= 0;
    if (!valid) throw new ReservationError("INVALID_RESPONSE");
    return data;
  }

  function createKey() {
    if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  }

  window.SanmiReservations = Object.freeze({
    api,
    config,
    createKey,
    lateMinutes: demo?.lateMinutes,
    create: (draft, key) => api ? reservation("", draft, key) : demo.create(draft),
    lookup: credentials => api ? reservation("/lookup", credentials) : demo.lookup(credentials.code, credentials.phone),
    cancel: credentials => api ? reservation("/cancel", credentials) : demo.cancel(credentials.code, credentials.phone),
  });
})();
