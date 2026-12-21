(() => {
  "use strict";

  function searchable(value) {
    return value
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .trim();
  }

  function fragmentId(hash = window.location.hash) {
    try {
      return decodeURIComponent(hash.slice(1));
    } catch {
      return "";
    }
  }

  function setup() {
    const browser = document.querySelector("[data-menu-browser]");
    if (!browser) return;

    const controls = browser.querySelector("[data-menu-controls]");
    const query = controls?.querySelector("[data-menu-query]");
    const filters = [...(controls?.querySelectorAll("[data-menu-filter]") ?? [])];
    const reset = controls?.querySelector("[data-menu-reset]");
    const fallback = browser.querySelector("[data-menu-fallback]");
    const status = browser.querySelector("[data-menu-status]");
    const empty = browser.querySelector("[data-menu-empty]");
    const countLabel = browser.querySelector("[data-menu-count]");
    const available = browser.querySelector("[data-menu-available]");
    const refresh = browser.querySelector("[data-menu-refresh]");
    const note = document.querySelector("[data-menu-note]");
    const hours = document.querySelector("[data-menu-hours]");
    const api = window.SanmiReservations;
    const sections = [...browser.querySelectorAll("[data-menu-category]")].map(section => ({
      element: section,
      category: section.dataset.menuCategory,
      items: [...section.querySelectorAll("[data-menu-item]")].map(item => {
        const title = item.querySelector("[data-menu-title]") ?? item.querySelector("h3, h4");
        const description = item.querySelector("[data-menu-description]") ?? item.querySelector("p");
        const copy = title && description ? title.textContent + " " + description.textContent : item.textContent;
        return { element: item, text: searchable(copy + " " + (item.dataset.search ?? "")) };
      }),
    }));
    if (!controls || !query || !filters.length || !sections.length) return;

    const categories = new Set(["all", ...sections.map(section => section.category)]);
    const catalogSize = sections.reduce((size, section) => size + section.items.length, 0);
    let selected = "all";
    let synced = false;
    const key = "sanmi.menu.filters.v1";
    if (api?.api) {
      try {
        const previous = JSON.parse(sessionStorage.getItem(key));
        if (previous && categories.has(previous.category) && typeof previous.query === "string") {
          selected = previous.category;
          query.value = previous.query.slice(0, 120);
          available.checked = previous.available === true;
        }
      } catch { /* Filters remain usable without storage. */ }
    }

    async function refreshMenu() {
      if (refresh.disabled) return;
      refresh.disabled = true;
      refresh.textContent = "Đang tải…";
      note.textContent = "Đang kiểm tra giá và tình trạng món…";
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 10000);
      try {
        const [response, config] = await Promise.all([
          fetch("/api/v1/menu", { cache: "no-store", signal: controller.signal }),
          api.config(),
        ]);
        if (!response.ok || !config.serviceHours?.length) throw new Error("Menu unavailable");
        const menu = await response.json();
        const items = new Map(menu.categories.flatMap(group => group.items.map(item => [item.id, item])));
        const entries = sections.flatMap(section => section.items);
        if (entries.some(({ element }) => {
          const item = items.get(element.id);
          return !Number.isSafeInteger(item?.price) || item.price < 1 || !["available", "sold-out"].includes(item.availability);
        })) throw new Error("Incomplete menu");

        const price = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });
        for (const { element } of entries) {
          const item = items.get(element.id);
          const stock = element.querySelector(".entry-stock") ?? document.createElement("span");
          stock.className = "entry-stock";
          stock.textContent = item.availability === "available" ? "Còn món" : "Tạm hết";
          if (!stock.parentNode) element.querySelector(".entry-copy").appendChild(stock);
          element.dataset.menuAvailability = item.availability;
          element.querySelector(".entry-price").textContent = price.format(item.price);
        }
        hours.textContent = "Giờ phục vụ · " + config.serviceHours.map(({ opens, closes }) => opens + "–" + closes).join(" · ");
        note.textContent = "Giá và tình trạng món được cập nhật khi mở trang hoặc chọn Làm mới thực đơn.";
        refresh.textContent = "Làm mới thực đơn";
        synced = true;
        available.disabled = false;
        render();
      } catch {
        const message = synced ? "Chưa cập nhật được thực đơn. Đang hiển thị dữ liệu lần trước."
          : "Chưa kết nối được với SANMI. Giá và tình trạng dưới đây chỉ là dữ liệu mẫu.";
        note.textContent = message;
        refresh.textContent = "Thử tải lại";
        countLabel.textContent = message;
      } finally {
        window.clearTimeout(timeout);
        refresh.disabled = false;
      }
    }

    function render(announce = true) {
      if (api?.api) {
        try {
          if (selected === "all" && !query.value && !available.checked) sessionStorage.removeItem(key);
          else sessionStorage.setItem(key, JSON.stringify({
            category: selected, query: query.value.slice(0, 120), available: available.checked,
          }));
        } catch { /* No effect on the menu or availability received from the server. */ }
      }
      const normalized = searchable(query.value);
      const terms = normalized ? normalized.split(/\s+/) : [];
      let total = 0;

      for (const section of sections) {
        const inCategory = selected === "all" || selected === section.category;
        let count = 0;

        for (const item of section.items) {
          const visible = inCategory && (!available.checked || item.element.dataset.menuAvailability !== "sold-out")
            && terms.every(term => item.text.includes(term));
          item.element.hidden = !visible;
          if (visible) count += 1;
        }

        section.element.hidden = count === 0;
        total += count;
      }

      for (const button of filters) {
        button.setAttribute("aria-pressed", String(button.dataset.menuFilter === selected));
      }

      if (reset) reset.hidden = selected === "all" && !query.value && !available.checked;
      if (empty) empty.hidden = total !== 0;
      if (countLabel) countLabel.textContent = total === catalogSize
        ? catalogSize + " món"
        : total + " trong " + catalogSize + " món";
      if (announce && status) {
        const message = total > 0 ? "Đang hiển thị " + total + " món." : "Không tìm thấy món phù hợp.";
        if (status.textContent !== message) status.textContent = message;
      }
    }

    function renderFromControls() {
      const controlsPinned = browser.getBoundingClientRect().top < 0;
      render();
      if (controlsPinned) browser.scrollIntoView({ block: "start", behavior: "instant" });
    }

    function clear(renderAll = render) {
      selected = "all";
      query.value = "";
      available.checked = false;
      renderAll();
    }

    function showFragment(announce) {
      const id = fragmentId();
      const target = document.getElementById(id);
      const category = target?.closest("[data-menu-category]")?.dataset.menuCategory;
      if (!categories.has(category)) return false;

      selected = category;
      query.value = "";
      available.checked = false;
      render(announce);
      requestAnimationFrame(() => {
        if (fragmentId() === id) target.scrollIntoView({ block: "start" });
      });
      return true;
    }

    query.addEventListener("input", renderFromControls);
    available.addEventListener("change", renderFromControls);
    browser.querySelector("[data-menu-stock-filter]").hidden = false;
    if (api?.api) {
      available.disabled = true;
      refresh.hidden = false;
      refresh.addEventListener("click", refreshMenu);
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) void refreshMenu();
      });
      void refreshMenu();
    }
    controls.addEventListener("submit", event => {
      event.preventDefault();
      renderFromControls();
    });
    controls.addEventListener("reset", event => {
      event.preventDefault();
      clear(renderFromControls);
    });
    reset?.addEventListener("click", () => {
      clear(renderFromControls);
      query.focus({ preventScroll: true });
    });

    for (const button of filters) {
      button.addEventListener("click", () => {
        const category = button.dataset.menuFilter;
        if (!categories.has(category)) return;
        selected = category;
        renderFromControls();
      });
    }

    window.addEventListener("hashchange", () => {
      if (!window.location.hash) clear();
      else showFragment(true);
    });
    if (!showFragment(false)) render(false);
    controls.hidden = false;
    if (fallback) fallback.hidden = true;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", setup, { once: true });
  } else {
    setup();
  }
})();
