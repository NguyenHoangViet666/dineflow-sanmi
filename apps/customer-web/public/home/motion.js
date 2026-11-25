if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const show = element => {
    element.classList.remove("will-reveal");
    element.classList.add("is-visible");
    observer.unobserve(element);
  };

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) show(entry.target);
    }
  }, { rootMargin: "0px 0px 3% 0px", threshold: 0 });

  document.querySelectorAll(".reveal").forEach(element => {
    if (element.getBoundingClientRect().top <= innerHeight) return;

    element.classList.add("will-reveal");
    element.addEventListener("focusin", () => {
      if (element.classList.contains("will-reveal")) show(element);
    }, { once: true });
    observer.observe(element);
  });
}
