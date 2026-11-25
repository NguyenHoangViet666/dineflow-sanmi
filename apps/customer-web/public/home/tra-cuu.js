(() => {
  "use strict";

  const form = document.querySelector("[data-lookup-form]");
  if (!form) return;

  const store = window.SanmiReservations;
  if (typeof store?.lookup !== "function" || typeof store?.cancel !== "function") {
    document.querySelector("[data-lookup-unavailable]").hidden = false;
    return;
  }

  const code = form.elements.code;
  const phone = form.elements.phone;
  const find = selector => document.querySelector(selector);
  const submit = find("[data-lookup-submit]");
  const fill = find("[data-lookup-fill]");
  const feedback = find("[data-lookup-feedback]");
  const lookupPending = find("[data-lookup-pending]");
  const sample = find("[data-lookup-sample]");
  const result = find("[data-lookup-result]");
  const resultTitle = find("[data-lookup-result-title]");
  const cancelError = find("[data-lookup-cancel-error]");
  const cancelActions = find("[data-lookup-cancel-actions]");
  const cancel = find("[data-lookup-cancel]");
  const confirmation = find("[data-lookup-confirm]");
  const confirmTitle = find("[data-lookup-confirm-title]");
  const cancelConfirm = find("[data-lookup-cancel-confirm]");
  const cancelPending = find("[data-lookup-cancel-pending]");
  const confirmError = find("[data-lookup-confirm-error]");
  const keep = find("[data-lookup-keep]");
  const states = {
    confirmed: {
      title: "Chi tiết đặt bàn",
      label: "Đã xác nhận",
      tone: "success",
      note: store.api ? "Lượt đặt bàn đã được ghi nhận trong DineFlow cục bộ." : "Vui lòng đến nhà hàng vào giờ đã đặt.",
    },
    canceled: {
      title: "Đặt bàn đã hủy",
      label: "Đã hủy",
      tone: "warning",
      note: "Lượt đặt bàn này đã được hủy.",
    },
    "checked-in": {
      title: "Chi tiết đặt bàn",
      label: "Đã nhận bàn",
      tone: "success",
      note: store.api ? "DineFlow đã ghi nhận lượt đặt này nhận bàn." : "Bàn đã được nhận. Nếu cần hỗ trợ, vui lòng trao đổi với nhân viên tại nhà hàng.",
    },
    "needs-attention": {
      title: "Chi tiết đặt bàn",
      label: "Cần kiểm tra chỗ",
      tone: "warning",
      note: "Lượt đặt đã qua thời gian giữ bàn theo cấu hình DineFlow.",
    },
    "no-show": {
      title: "Chi tiết đặt bàn",
      label: "Vắng mặt",
      tone: "warning",
      note: "Lượt đặt bàn đã được ghi nhận vắng mặt.",
    },
  };
  let credentials = null;
  let current = null;
  let operation = null;

  function canCancel(record) {
    return record?.status === "confirmed" || record?.status === "needs-attention";
  }

  function showSection(section) {
    for (const candidate of [sample, result, confirmation]) candidate.hidden = candidate !== section;
  }

  function setError(element, message) {
    element.textContent = message;
    element.hidden = !message;
  }

  function setPending(value) {
    operation = value;
    for (const button of [submit, fill, cancel, keep, cancelConfirm]) button.disabled = value !== null;
    code.readOnly = phone.readOnly = value !== null;
    lookupPending.hidden = value !== "lookup";
    cancelPending.hidden = value !== "cancel";
  }

  function fieldError(field, message) {
    const error = document.getElementById(field.getAttribute("aria-describedby"));
    setError(error, message);
    if (message) field.setAttribute("aria-invalid", "true");
    else field.removeAttribute("aria-invalid");
  }

  function clearResult() {
    credentials = null;
    current = null;
    setError(feedback, "");
    showSection(sample);
  }

  function showNoMatch() {
    clearResult();
    setError(feedback, "Không tìm thấy đặt bàn phù hợp. Kiểm tra mã đặt bàn và số điện thoại rồi thử lại.");
  }

  function showResult(record, returnToCancel = false) {
    current = record;
    const state = states[record.status];
    const badge = find("[data-lookup-status]");
    const date = find("[data-reservation-date]");
    const time = find("[data-reservation-time]");

    resultTitle.textContent = state.title;
    badge.textContent = state.label;
    badge.dataset.tone = state.tone;
    find("[data-reservation-code]").textContent = record.code;
    find("[data-reservation-name]").textContent = record.name;
    date.dateTime = record.date;
    date.textContent = record.date.split("-").reverse().join("/");
    time.dateTime = record.time;
    time.textContent = record.time;
    find("[data-reservation-guests]").textContent = record.guests + " khách";
    find("[data-lookup-result-note]").textContent = state.note;
    cancelActions.hidden = !canCancel(record);
    setError(cancelError, "");
    showSection(result);
    (returnToCancel && !cancelActions.hidden ? cancel : resultTitle).focus();
  }

  async function lookupSubmitted(event) {
    event.preventDefault();
    if (operation) return;
    clearResult();
    const submittedCode = code.value.trim();
    const submittedPhone = phone.value.trim();
    const digits = submittedPhone.replace(/[^0-9]/g, "");
    const wrongPhone = !/^[+(). 0-9-]+$/.test(submittedPhone) || digits.length < 9 || digits.length > 15;

    fieldError(code, submittedCode ? "" : "Nhập mã đặt bàn.");
    fieldError(phone, !submittedPhone ? "Nhập số điện thoại." : wrongPhone ? "Kiểm tra định dạng số điện thoại." : "");
    if (!submittedCode || wrongPhone) {
      (!submittedCode ? code : phone).focus();
      return;
    }

    credentials = { code: submittedCode, phone: submittedPhone };
    let returnFocus = false;
    setPending("lookup");
    try {
      const record = await store.lookup(credentials);
      if (record) showResult(record);
      else showNoMatch();
    } catch (error) {
      if (error.status === 404) showNoMatch();
      else setError(feedback, "Chưa tra cứu được đặt bàn từ DineFlow. Hãy thử lại.");
      returnFocus = true;
    } finally {
      setPending(null);
      if (returnFocus) submit.focus();
    }
  }

  form.addEventListener("submit", lookupSubmitted);
  for (const field of [code, phone]) {
    field.addEventListener("input", () => {
      fieldError(field, "");
      clearResult();
    });
  }

  fill.addEventListener("click", () => {
    code.value = "SM-4K72";
    phone.value = "0900 000 000";
    fieldError(code, "");
    fieldError(phone, "");
    clearResult();
    submit.focus();
  });

  cancel.addEventListener("click", () => {
    if (operation || !canCancel(current)) return;

    setError(confirmError, "");
    find("[data-lookup-confirm-code]").textContent = current.code;
    showSection(confirmation);
    confirmTitle.focus();
  });

  function keepReservation() {
    if (!operation && current) showResult(current, true);
  }

  keep.addEventListener("click", keepReservation);
  confirmation.addEventListener("keydown", event => {
    if (event.key === "Escape") keepReservation();
  });

  async function refreshAfterCancel() {
    const latest = await store.lookup(credentials);
    if (!latest) {
      showNoMatch();
      return;
    }

    showResult(latest);
    if (canCancel(latest)) {
      setError(cancelError, "Chưa thể hủy đặt bàn. Hãy thử lại.");
    } else if (latest.status !== "canceled") {
      setError(cancelError, "DineFlow từ chối yêu cầu hủy vì trạng thái đặt bàn đã thay đổi.");
    }
  }

  cancelConfirm.addEventListener("click", async () => {
    if (operation || !credentials || !canCancel(current)) return;

    setError(confirmError, "");
    setPending("cancel");
    try {
      let updated;
      try {
        updated = await store.cancel(credentials);
      } catch (error) {
        if (error.code !== "CANCEL_NOT_ALLOWED") throw error;
      }
      if (updated?.status === "canceled") showResult(updated);
      else if (updated) throw new Error("Invalid cancellation");
      else await refreshAfterCancel();
    } catch (error) {
      if (error.status === 404) showNoMatch();
      else {
        setError(confirmError, "Chưa xác nhận được kết quả hủy. Hãy thử lại hoặc tra cứu trạng thái đặt bàn.");
        confirmTitle.focus();
      }
    } finally {
      setPending(null);
      if (!current) submit.focus();
    }
  });

  const prefilled = new URLSearchParams(window.location.search).get("ma");
  if (prefilled) code.value = prefilled.trim().slice(0, code.maxLength);
  form.hidden = false;
  if (store.api) {
    find("[data-lookup-mode]").textContent = "Xem và hủy lượt đặt bàn đã ghi nhận trên hệ thống DineFlow cục bộ.";
    find("#lookup-sample-title").textContent = "Thông tin cần để tra cứu";
    find("[data-lookup-sample-note]").textContent = "Dùng mã bạn nhận được sau khi đặt bàn và số điện thoại đã dùng khi đặt.";
    find("[data-lookup-fixture]").remove();
    code.placeholder = "Mã nhận được khi đặt bàn";
    phone.removeAttribute("placeholder");
  } else {
    fill.hidden = false;
  }
})();
