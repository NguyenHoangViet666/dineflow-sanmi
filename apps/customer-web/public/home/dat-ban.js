(() => {
  "use strict";

  const booking = document.querySelector("[data-booking]");
  const service = window.SanmiReservations;
  if (!booking || typeof service?.create !== "function") return;

  const form = booking.querySelector('[data-booking-step="form"]');
  const review = booking.querySelector('[data-booking-step="review"]');
  const confirmation = booking.querySelector('[data-booking-step="confirmation"]');
  const edit = booking.querySelector("[data-booking-edit]");
  const confirm = booking.querySelector("[data-booking-confirm]");
  const pending = booking.querySelector("[data-booking-pending]");
  const failure = booking.querySelector("[data-booking-failure]");
  const failureTitle = booking.querySelector("[data-booking-failure-title]");
  const failureDetail = booking.querySelector("[data-booking-failure-detail]");
  const code = booking.querySelector("[data-booking-code]");
  const copyStatus = booking.querySelector("[data-booking-copy-status]");
  const sample = document.querySelector("[data-booking-sample]");
  const configPending = booking.querySelector("[data-booking-config-pending]");
  const configError = booking.querySelector("[data-booking-config-error]");
  const configRetry = booking.querySelector("[data-booking-config-retry]");
  const fields = Object.fromEntries(
    ["name", "phone", "date", "time", "guests"].map(key => [key, form.elements.namedItem(key)]),
  );

  const dateLabel = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const attempts = new Map();
  const attemptPrefix = "sanmi.customer.pending-reservation.";
  let restaurantClock = clock("Asia/Ho_Chi_Minh");
  let settings;
  let draft;
  let isPending = false;
  let outcomeUncertain = false;
  let editTarget = fields.name;

  const formKey = "sanmi.booking.v1";
  const savedMessage = booking.querySelector("[data-booking-saved]");
  const discard = booking.querySelector("[data-booking-discard]");
  const discardPanel = booking.querySelector("[data-booking-discard-panel]");
  let restoredKey = "";

  function remember(value, key = "") {
    if (!service.api) return;
    discard.hidden = false;
    discardPanel.hidden = true;
    savedMessage.hidden = false;
    try {
      sessionStorage.setItem(formKey, JSON.stringify({ value, key, savedAt: Date.now() }));
      savedMessage.textContent = "Chưa gửi. Thông tin được giữ trong thẻ này tối đa 24 giờ.";
      return true;
    } catch {
      savedMessage.textContent = "Không lưu được vào thẻ này. Hãy giữ trang mở để tránh mất thông tin.";
      return false;
    }
  }

  function clearFormData() {
    restoredKey = "";
    discard.hidden = discardPanel.hidden = savedMessage.hidden = true;
    try { sessionStorage.removeItem(formKey); } catch { /* Storage is unavailable. */ }
  }

  function restoreForm() {
    let saved;
    try { saved = JSON.parse(sessionStorage.getItem(formKey)); } catch { clearFormData(); }
    if (!saved) return;
    const { value, key, savedAt } = saved;
    if (!value || !Number.isFinite(savedAt) || (!key && Date.now() - savedAt >= 86400000) ||
        typeof key !== "string" || (key && !/^[a-zA-Z0-9_-]{8,128}$/.test(key)) ||
        typeof value.name !== "string" || value.name.length > 80 ||
        typeof value.phone !== "string" || value.phone.length > 24 ||
        typeof value.date !== "string" || value.date.length > 10 ||
        typeof value.time !== "string" || value.time.length > 5 || !Number.isInteger(value.guests)) {
      clearFormData();
      return;
    }
    for (const [field, input] of Object.entries(fields)) input.value = String(value[field]);
    if (key && /^\d{4}-\d{2}-\d{2}$/.test(value.date) && Number.isFinite(Date.parse(value.date))) {
      restoredKey = key;
      draft = value;
      outcomeUncertain = true;
      showDetails(review, draft);
      showStep(review, review.querySelector("h2"));
      setFailure("Chưa xác nhận được kết quả đặt bàn", "Thử lại cùng yêu cầu để kiểm tra kết quả đã lưu.", "Sửa thông tin");
      confirm.textContent = "Thử xác nhận lại";
      setPending(false);
      return;
    }
    savedMessage.hidden = discard.hidden = false;
    savedMessage.textContent = "Đã khôi phục thông tin chưa gửi. Hãy kiểm tra lại ngày và giờ đến.";
  }

  discard.addEventListener("click", () => {
    discardPanel.hidden = false;
    booking.querySelector("[data-booking-keep]").focus();
  });
  booking.querySelector("[data-booking-keep]").addEventListener("click", () => {
    discardPanel.hidden = true;
    discard.focus();
  });
  booking.querySelector("[data-booking-delete]").addEventListener("click", () => {
    clearFormData();
    form.reset();
    fields.guests.value = String(Math.min(2, settings.maxGuests));
    fields.time.value = "";
    fields.name.value = fields.phone.value = "";
    for (const field of Object.values(fields)) fieldError(field);
    draft = undefined;
    showForm();
    fields.name.focus();
  });

  function clock(timeZone) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
  }

  function localNow() {
    const parts = Object.fromEntries(restaurantClock.formatToParts(new Date()).map(part => [part.type, part.value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
  }

  function dayAfter(date) {
    return new Date(Date.parse(`${date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  }

  function defaultDate(today) {
    const tomorrow = dayAfter(today);
    if (!settings) return tomorrow;
    if (tomorrow < settings.minDate) return settings.minDate;
    if (tomorrow > settings.maxDate) return settings.maxDate;
    return tomorrow;
  }

  function readDraft() {
    return {
      name: fields.name.value.trim(),
      phone: fields.phone.value.replace(/[\s().-]/g, ""),
      date: fields.date.value,
      time: fields.time.value,
      guests: Number(fields.guests.value),
    };
  }

  function draftIdentity(value) {
    const name = value.name.replace(/\s+/gu, " ").normalize("NFC");
    const phone = value.phone.replace(/^(?:\+84|0084)(\d{9,10})$/, "0$1").replace(/^\+/, "");
    return JSON.stringify({ ...value, name, phone });
  }

  async function pendingAttempt(value) {
    const identity = draftIdentity(value);
    let fingerprint;
    let savedKey;

    try {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity));
      fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
      savedKey = sessionStorage.getItem(attemptPrefix + fingerprint);
    } catch {
      // The full pending form below remains mandatory even when hashing is unavailable.
    }

    const id = fingerprint ?? identity;
    const key = restoredKey || savedKey || attempts.get(id) || service.createKey();
    attempts.set(id, key);
    if (fingerprint) {
      try {
        sessionStorage.setItem(attemptPrefix + fingerprint, key);
      } catch {
        // Do not send unless remember() can store the full pending form.
      }
    }
    return { id, fingerprint, key };
  }

  function clearAttempt(attempt) {
    if (!attempt) return;
    attempts.delete(attempt.id);
    if (attempt.fingerprint) {
      try {
        sessionStorage.removeItem(attemptPrefix + attempt.fingerprint);
      } catch {
        // No persisted item to clear in a restricted context.
      }
    }
  }

  function validation(value) {
    const now = localNow();
    const errors = {};
    if (!value.name || value.name.length > 80 || /[\u0000-\u001f\u007f]/u.test(value.name)) errors.name = "Nhập tên người đặt.";
    if (!/^\+?\d{9,15}$/.test(value.phone)) errors.phone = "Nhập số điện thoại hợp lệ gồm 9–15 chữ số.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value.date)) errors.date = "Chọn ngày đến.";
    else if (value.date < now.date || (settings && value.date < settings.minDate)) {
      errors.date = settings ? "Chọn ngày trong khoảng được mở trên lịch đặt bàn." : "Chọn ngày hôm nay hoặc một ngày sau đó.";
    } else if (settings && value.date > settings.maxDate) {
      errors.date = "Chọn ngày trong khoảng được mở trên lịch đặt bàn.";
    }
    if (!value.time) errors.time = "Chọn giờ đến.";
    else if (settings && !settings.timeSlots.includes(value.time)) errors.time = "Chọn một khung giờ trong danh sách.";
    else if (value.date === now.date && value.time <= now.time) errors.time = "Giờ này đã qua. Hãy chọn giờ đến khác.";
    const maxGuests = settings?.maxGuests ?? 8;
    if (!Number.isInteger(value.guests) || value.guests < 1 || value.guests > maxGuests) {
      errors.guests = `Chọn từ 1 đến ${maxGuests} khách cho lượt thử này.`;
    }
    return errors;
  }

  function fieldError(field, message) {
    const error = document.getElementById(`${field.id}-error`);
    error.hidden = !message;
    error.textContent = message || "";
    if (message) {
      field.setAttribute("aria-invalid", "true");
      field.setAttribute("aria-describedby", error.id);
    } else {
      field.removeAttribute("aria-invalid");
      field.removeAttribute("aria-describedby");
    }
  }

  function showStep(step, focusTarget) {
    for (const panel of [form, review, confirmation]) panel.hidden = panel !== step;
    focusTarget.focus({ preventScroll: true });
    focusTarget.scrollIntoView({ block: "nearest" });
  }

  function showDetails(step, value) {
    const details = {
      ...value,
      date: dateLabel.format(new Date(`${value.date}T12:00:00Z`)),
      guests: `${value.guests} người`,
    };
    for (const node of step.querySelectorAll("[data-booking-value]")) {
      node.textContent = details[node.dataset.bookingValue];
    }
  }

  function setPending(value) {
    isPending = value;
    edit.disabled = value || outcomeUncertain;
    confirm.disabled = value;
    sample.disabled = value || outcomeUncertain;
    pending.hidden = !value;
  }

  function setFailure(title, detail, editLabel, target = fields.name) {
    failureTitle.textContent = title;
    failureDetail.textContent = detail;
    edit.textContent = editLabel;
    editTarget = target;
    failure.hidden = false;
    failureTitle.focus({ preventScroll: true });
    failureTitle.scrollIntoView({ block: "nearest" });
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    const value = readDraft();
    const errors = validation(value);
    for (const [key, field] of Object.entries(fields)) fieldError(field, errors[key]);

    const firstError = Object.keys(errors)[0];
    if (firstError) {
      fields[firstError].focus();
      return;
    }

    draft = value;
    remember(value);
    failure.hidden = true;
    edit.textContent = "Sửa thông tin";
    editTarget = fields.name;
    showDetails(review, value);
    showStep(review, review.querySelector("h2"));
  });

  form.addEventListener("input", event => {
    const field = event.target;
    if (!isPending && !outcomeUncertain && !form.hidden) remember({
      ...readDraft(), name: fields.name.value, phone: fields.phone.value,
    });
    if (field.getAttribute("aria-invalid") === "true") {
      const errors = validation(readDraft());
      fieldError(field, errors[field.name]);
    }
  });

  edit.addEventListener("click", () => {
    showStep(form, editTarget);
  });

  confirm.addEventListener("click", async () => {
    if (isPending || !draft) return;
    if (!outcomeUncertain && service.api) {
      const errors = validation(draft);
      const first = Object.keys(errors)[0];
      if (first) {
        for (const [key, field] of Object.entries(fields)) fieldError(field, errors[key]);
        showStep(form, fields[first]);
        return;
      }
    }
    failure.hidden = true;
    edit.textContent = "Sửa thông tin";
    setPending(true);
    let attempt;
    try {
      if (!service.api) {
        await new Promise(resolve => window.setTimeout(resolve, 500));
        if (draft.time === "19:00") {
          setFailure("Đã hết bàn lúc 19:00", "Hãy thử giờ khác, chẳng hạn 18:30 hoặc 19:30.", "Đổi giờ đến", fields.time);
          return;
        }
      } else {
        attempt = await pendingAttempt(draft);
        // A reload after a lost response must recover both the key and the exact request.
        if (!remember(draft, attempt.key)) {
          setFailure("Chưa gửi đặt bàn vì không lưu được mã yêu cầu",
            "Kiểm tra dung lượng và quyền lưu dữ liệu của thẻ này rồi thử lại.", "Sửa thông tin");
          return;
        }
      }

      const reservation = await service.create(draft, attempt?.key);
      if (!reservation?.code) throw new Error("Invalid confirmation");
      code.textContent = reservation.code;
      booking.querySelector("[data-booking-lookup]").href =
        `./tra-cuu.html?${new URLSearchParams({ ma: reservation.code })}`;
      const late = booking.querySelector("[data-booking-late]");
      if (service.api) {
        const confirmed = reservation.status === "confirmed";
        const status = booking.querySelector("[data-booking-confirmation-status]");
        status.dataset.tone = confirmed ? "success" : "warning";
        status.textContent = confirmed ? "Đặt bàn thành công" : "Yêu cầu đã có mã đặt bàn";
        booking.querySelector("[data-booking-confirmation-note]").textContent = confirmed
          ? "Giữ mã này để tra cứu cùng số điện thoại đã dùng khi đặt bàn."
          : "Tra cứu bằng mã và số điện thoại để xem trạng thái mới nhất.";
        const tolerance = reservation.lateMinutes ?? settings.lateMinutes;
        late.hidden = !confirmed;
        late.textContent = `SANMI giữ bàn thêm ${tolerance} phút sau giờ hẹn. Nếu đến muộn hơn, vui lòng liên hệ lễ tân.`;
      } else {
        late.textContent = `Theo cấu hình mẫu, SANMI giữ bàn thêm ${service.lateMinutes} phút sau giờ đặt. Nếu đến muộn hơn, lễ tân sẽ kiểm tra khả năng giữ bàn.`;
      }
      showDetails(confirmation, reservation);
      copyStatus.hidden = true;
      showStep(confirmation, confirmation.querySelector("h2"));
      outcomeUncertain = false;
      clearAttempt(attempt);
      if (service.api) clearFormData();
    } catch (error) {
      outcomeUncertain = false;
      if (!service.api) {
        setFailure("Chưa tạo được mã đặt bàn mẫu", "Hãy thử xác nhận lại. Bản dùng thử cần trình duyệt cho phép lưu dữ liệu trên thiết bị.", "Sửa thông tin");
      } else if (error.code === "NO_TABLE") {
        clearAttempt(attempt);
        setFailure(`Đã hết bàn lúc ${draft.time}`, "Hãy chọn giờ hoặc ngày khác để kiểm tra bàn phù hợp.", "Đổi giờ đến", fields.time);
      } else if (error.code === "IDEMPOTENCY_CONFLICT") {
        setFailure("Yêu cầu đặt bàn bị trùng", "Kiểm tra lượt đặt bàn hiện tại hoặc sửa thông tin trước khi gửi lại.", "Sửa thông tin");
      } else if (error.status === 400 || error.status === 422) {
        clearAttempt(attempt);
        setFailure("Thông tin đặt bàn chưa hợp lệ", "Kiểm tra lại ngày, giờ, số khách và thông tin liên hệ.", "Sửa thông tin");
      } else if (attempt) {
        outcomeUncertain = true;
        setFailure("Chưa xác nhận được kết quả đặt bàn", "Thử xác nhận lại để kiểm tra kết quả của yêu cầu này.", "Sửa thông tin");
      } else {
        setFailure("Chưa gửi được yêu cầu đặt bàn", "Hãy thử xác nhận lại trên trình duyệt này.", "Sửa thông tin");
      }
    } finally {
      if (service.api && !outcomeUncertain && confirmation.hidden) {
        restoredKey = "";
        clearAttempt(attempt);
        remember(draft);
      }
      if (service.api) confirm.textContent = outcomeUncertain ? "Thử xác nhận lại" : "Xác nhận đặt bàn";
      setPending(false);
    }
  });

  booking.querySelector("[data-booking-copy]").addEventListener("click", async () => {
    let message = "Đã sao chép mã đặt bàn.";
    try {
      await navigator.clipboard.writeText(code.textContent);
    } catch {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(code);
      selection.removeAllRanges();
      selection.addRange(range);
      message = "Đã bôi đen mã. Bạn có thể sao chép trực tiếp.";
    }
    copyStatus.hidden = false;
    copyStatus.textContent = message;
  });

  sample.addEventListener("click", () => {
    const now = localNow();
    const date = defaultDate(now.date);
    const slots = settings?.timeSlots.filter(time => date > now.date || time > now.time) ?? ["18:30"];
    const values = {
      name: "Minh An",
      phone: "0900000000",
      date,
      time: slots.includes("18:30") ? "18:30" : slots[0] ?? "",
      guests: String(Math.min(4, settings?.maxGuests ?? 8)),
    };
    fields.date.min = settings?.minDate ?? now.date;
    for (const [key, field] of Object.entries(fields)) {
      field.value = values[key];
      fieldError(field);
    }
    remember(readDraft());
    showStep(form, fields.name);
  });

  function showForm() {
    const today = localNow().date;
    fields.date.min = settings?.minDate ?? today;
    fields.date.value = defaultDate(today);
    booking.querySelector("[data-booking-unavailable]").hidden = true;
    sample.hidden = false;
    form.hidden = false;
  }

  async function loadConfig(returnFocus = false) {
    configRetry.disabled = true;
    configError.hidden = true;
    configPending.hidden = false;
    try {
      const next = await service.config();
      restaurantClock = clock(next.timeZone);
      settings = next;
      fields.date.max = settings.maxDate;
      fields.time.replaceChildren(new Option("Chọn giờ", ""), ...settings.timeSlots.map(time => new Option(time, time)));
      const guests = Array.from({ length: settings.maxGuests }, (_, index) => new Option(`${index + 1} người`, String(index + 1)));
      fields.guests.replaceChildren(...guests);
      fields.guests.value = String(Math.min(2, settings.maxGuests));
      showForm();
      restoreForm();
      if (!form.hidden && returnFocus) fields.name.focus();
    } catch {
      configError.hidden = false;
      configRetry.disabled = false;
      if (returnFocus) configRetry.focus();
    } finally {
      configPending.hidden = true;
    }
  }

  if (service.api) {
    const messages = {
      intro: "Chọn ngày, giờ và số khách. SANMI sẽ sắp xếp bàn phù hợp và gửi bạn mã xác nhận.",
      mode: "Không cần tài khoản · Bản thử nghiệm",
      "review-note": "Kiểm tra lại thông tin trước khi xác nhận đặt bàn.",
      confirm: "Xác nhận đặt bàn",
      "sample-detail": "Dùng thông tin của bạn hoặc chọn Điền dữ liệu mẫu để thử quy trình với tên Minh An.",
      "sample-availability": "Bạn có thể dùng mã xác nhận và số điện thoại để tra cứu hoặc hủy trên Web và ứng dụng SANMI.",
    };
    for (const [key, text] of Object.entries(messages)) {
      document.querySelector(`[data-booking-${key}]`).textContent = text;
    }
    booking.querySelector("[data-booking-unavailable]").hidden = true;
    configRetry.addEventListener("click", () => loadConfig(true));
    window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
    loadConfig();
  } else {
    showForm();
  }
})();
