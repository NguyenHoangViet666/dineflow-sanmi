(() => {
  const storageKey = "sanmi.customer.reservations.v1";
  const phoneDigits = value => String(value ?? "").replace(/[^0-9]/g, "");
  const normalizedCode = value => String(value ?? "").trim().toUpperCase();

  function relativeDate(offset) {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
  }

  const samples = {
    "SM-4K72": { code: "SM-4K72", name: "Minh An", phone: "0900000000", date: relativeDate(1), time: "18:30", guests: 4, status: "confirmed" },
    "SM-CK24": { code: "SM-CK24", name: "Minh An", phone: "0900000000", date: relativeDate(0), time: "18:30", guests: 2, status: "checked-in" },
  };

  function read() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey));
      if (saved && typeof saved === "object" && !Array.isArray(saved)) {
        return { ...samples, ...saved };
      }
    } catch {
      // The built-in examples can still be viewed if storage is unavailable.
    }
    return { ...samples };
  }

  function save(records, record) {
    sessionStorage.setItem(storageKey, JSON.stringify({ ...records, [record.code]: record }));
    return { ...record };
  }

  function create({ name, phone, date, time, guests }) {
    const records = read();
    let code;
    do {
      const suffix = Math.floor(Math.random() * 36 ** 4).toString(36).padStart(4, "0").toUpperCase();
      code = "SM-" + suffix;
    } while (Object.hasOwn(records, code));

    return save(records, {
      code,
      name: String(name).trim(),
      phone: phoneDigits(phone),
      date,
      time,
      guests: Number(guests),
      status: "confirmed",
    });
  }

  function matchingRecord(records, code, phone) {
    const key = normalizedCode(code);
    if (!Object.hasOwn(records, key)) return null;
    const record = records[key];
    return record?.phone === phoneDigits(phone) ? { ...record } : null;
  }

  function lookup(code, phone) {
    return matchingRecord(read(), code, phone);
  }

  function cancel(code, phone) {
    const records = read();
    const record = matchingRecord(records, code, phone);
    if (!record || record.status !== "confirmed") return null;

    try {
      return save(records, { ...record, status: "canceled" });
    } catch {
      return null;
    }
  }

  window.SanmiReservationDemo = Object.freeze({ create, lookup, cancel, lateMinutes: 15 });
})();
