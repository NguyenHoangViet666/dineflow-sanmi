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

    function render(announce = true) {
      const normalized = searchable(query.value);
      const terms = normalized ? normalized.split(/\s+/) : [];
      let total = 0;

      for (const section of sections) {
        const inCategory = selected === "all" || selected === section.category;
        let count = 0;

        for (const item of section.items) {
          const visible = inCategory && terms.every(term => item.text.includes(term));
          item.element.hidden = !visible;
          if (visible) count += 1;
        }

        section.element.hidden = count === 0;
        total += count;
      }

      for (const button of filters) {
        button.setAttribute("aria-pressed", String(button.dataset.menuFilter === selected));
      }

      if (reset) reset.hidden = selected === "all" && !query.value;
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
      renderAll();
    }

    function showFragment(announce) {
      const id = fragmentId();
      const target = document.getElementById(id);
      const category = target?.closest("[data-menu-category]")?.dataset.menuCategory;
      if (!categories.has(category)) return false;

      selected = category;
      query.value = "";
      render(announce);
      requestAnimationFrame(() => {
        if (fragmentId() === id) target.scrollIntoView({ block: "start" });
      });
      return true;
    }

    query.addEventListener("input", renderFromControls);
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
