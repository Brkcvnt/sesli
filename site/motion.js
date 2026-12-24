export function initMotion() {
  const viewport = document.querySelector(".viewport");
  const panels = [...document.querySelectorAll(".panel")];
  const labels = ["Giriş", "Özellikler", "Sürümler", "İndir"];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const previous = document.querySelector("#previous-panel");
  const next = document.querySelector("#next-panel");
  const progress = document.querySelector("#progress-fill");
  const ambient = [...document.querySelectorAll(".ambient-grid, .ambient-orb")];
  const foreground = [...document.querySelectorAll(".foreground")];
  const wave = document.querySelector(".hero-wave");
  let width = viewport.clientWidth,
    active = 0,
    target = 0,
    position = 0;
  let animation = 0,
    paintFrame = 0,
    lastTime = 0,
    lastX = 0,
    focusPending = false;
  let wheelTimer,
    scrollTimer,
    wheelStart = null,
    drag = null;
  const clamp = (x) => Math.max(0, Math.min(width * (panels.length - 1), x));
  const indexForHash = () => {
    const hash =
      location.hash === "#main"
        ? "#giris"
        : location.hash === "#ses-kalitesi"
          ? "#ozellikler"
          : location.hash;
    return Math.max(
      0,
      panels.findIndex((panel) => `#${panel.id}` === hash),
    );
  };

  panels.forEach((panel) =>
    panel
      .querySelectorAll(".reveal")
      .forEach((element, i) =>
        element.style.setProperty("--delay", `${Math.min(i * 55, 275)}ms`),
      ),
  );
  document.querySelectorAll("[data-wave]").forEach((element, waveIndex) => {
    const count = waveIndex ? 24 : 62;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", `0 0 ${count * 10} 130`);
    svg.setAttribute("preserveAspectRatio", "none");
    const defs = document.createElementNS(svg.namespaceURI, "defs");
    const gradient = document.createElementNS(
      svg.namespaceURI,
      "linearGradient",
    );
    gradient.id = `wave-gradient-${waveIndex}`;
    gradient.setAttribute("x2", "0");
    gradient.setAttribute("y2", "1");
    ["#cbb4ff", "#9a76e8", "#4fc5dc"].forEach((color, i) => {
      const stop = document.createElementNS(svg.namespaceURI, "stop");
      stop.setAttribute("offset", `${i * 50}%`);
      stop.setAttribute("stop-color", color);
      gradient.append(stop);
    });
    defs.append(gradient);
    svg.append(defs);
    for (let i = 0; i < count; i++) {
      const bar = document.createElementNS(svg.namespaceURI, "rect");
      const envelope = Math.sin((i / (count - 1)) * Math.PI);
      const height = 8 + envelope * (24 + (Math.sin(i * 2.7) + 1) * 30);
      bar.setAttribute("x", i * 10 + 2);
      bar.setAttribute("y", 65 - height / 2);
      bar.setAttribute("width", "3");
      bar.setAttribute("height", height);
      bar.setAttribute("rx", "1.5");
      bar.setAttribute("fill", `url(#${gradient.id})`);
      bar.classList.add("wave-bar");
      svg.append(bar);
    }
    element.append(svg);
  });

  function paint() {
    const x = viewport.scrollLeft;
    const index = Math.max(
      0,
      Math.min(panels.length - 1, Math.round(x / width)),
    );
    if (index !== active) {
      active = index;
      panels.forEach((panel, i) => {
        panel.inert = i !== active;
        panel.classList.toggle("is-active", i === active);
      });
      document.querySelector("#scene-number").textContent = String(
        active + 1,
      ).padStart(2, "0");
      document.querySelector("#scene-name").textContent = labels[active];
      document
        .querySelectorAll(".topbar nav a, .scene-dots a")
        .forEach((link) => {
          if (link.hash === `#${panels[active].id}`)
            link.setAttribute("aria-current", "page");
          else link.removeAttribute("aria-current");
        });
    }
    previous.disabled = active === 0;
    next.disabled = active === panels.length - 1;
    const fraction = x / (width * (panels.length - 1));
    progress.style.transform = `scaleX(${fraction})`;
    progress.parentElement.setAttribute(
      "aria-valuenow",
      String(Math.round(fraction * 100)),
    );
    if (!reduced.matches) {
      ambient.forEach((element) => {
        element.style.transform = `translate3d(${-x * 0.2}px,0,0)`;
      });
      foreground.forEach((element) => {
        element.style.transform = `translate3d(${(panels.indexOf(element.closest(".panel")) * width - x) * 0.3}px,0,0)`;
      });
      if (active === 0)
        wave.style.scale = `1 ${1 + Math.min(0.6, Math.abs(x - lastX) / 40)}`;
    }
    lastX = x;
  }

  function settled() {
    paint();
    const hash = `#${panels[active].id}`;
    if (location.hash !== hash) history.replaceState(null, "", hash);
    document.querySelector("#scene-announcement").textContent =
      `${active + 1} / 4 — ${labels[active]}`;
    if (focusPending)
      panels[active].querySelector("h1, h2").focus({ preventScroll: true });
    focusPending = false;
    wave.style.scale = "1 1";
  }

  function tick(time) {
    const dt = Math.min(40, time - (lastTime || time - 16));
    lastTime = time;
    const difference = target - position;
    if (reduced.matches || Math.abs(difference) < 0.6) {
      position = target;
      viewport.scrollLeft = target;
      animation = 0;
      viewport.classList.remove("is-animating");
      settled();
      return;
    }
    position += difference * (1 - Math.exp(-dt / 85));
    viewport.scrollLeft = position;
    paint();
    animation = requestAnimationFrame(tick);
  }

  function moveTo(x) {
    cancelAnimationFrame(paintFrame);
    paintFrame = 0;
    target = clamp(x);
    viewport.classList.add("is-animating");
    if (!animation) {
      position = viewport.scrollLeft;
      lastTime = 0;
      animation = requestAnimationFrame(tick);
    }
  }

  function navigate(index, push = false, focus = false) {
    clearTimeout(wheelTimer);
    wheelStart = null;
    index = Math.max(0, Math.min(panels.length - 1, index));
    focusPending = focus;
    const hash = `#${panels[index].id}`;
    if (push && location.hash !== hash) history.pushState(null, "", hash);
    moveTo(index * width);
  }

  document.addEventListener("click", (event) => {
    const opener = event.target.closest("[data-open]");
    if (opener) {
      document.getElementById(opener.dataset.open).showModal();
      return;
    }
    if (event.target.closest("[data-close]")) {
      event.target.closest("dialog").close();
      return;
    }
    const link = event.target.closest('a[href^="#"]');
    if (
      !link ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const index = panels.findIndex((panel) => `#${panel.id}` === link.hash);
    if (index < 0) return;
    event.preventDefault();
    navigate(index, true, true);
  });
  previous.addEventListener("click", () => navigate(active - 1, true, true));
  next.addEventListener("click", () => navigate(active + 1, true, true));
  addEventListener("hashchange", () => navigate(indexForHash()));
  addEventListener("keydown", (event) => {
    if (
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.target.closest(
        "input, textarea, select, [contenteditable], [data-horizontal-scroll], dialog[open]",
      ) ||
      document.querySelector("dialog[open]")
    )
      return;
    const directions = {
      ArrowRight: active + 1,
      ArrowLeft: active - 1,
      Home: 0,
      End: panels.length - 1,
    };
    if (!(event.key in directions)) return;
    event.preventDefault();
    navigate(directions[event.key], true, true);
  });

  addEventListener(
    "wheel",
    (event) => {
      if (event.ctrlKey) return;
      const raw =
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
          ? event.deltaX
          : event.deltaY;
      const delta =
        raw * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? width : 1);
      if (!delta) return;
      event.preventDefault();
      const inner = event.target.closest("[data-horizontal-scroll]");
      if (
        inner &&
        (delta > 0
          ? inner.scrollLeft < inner.scrollWidth - inner.clientWidth - 2
          : inner.scrollLeft > 2)
      ) {
        inner.scrollBy({
          left: inner.matches(".notes-viewport")
            ? Math.sign(delta) * inner.clientWidth
            : delta,
          behavior: reduced.matches ? "instant" : "smooth",
        });
        return;
      }
      if (document.querySelector("dialog[open]")) return;
      if (wheelStart === null) {
        wheelStart = { index: active, x: viewport.scrollLeft };
        target = viewport.scrollLeft;
      }
      moveTo(target + delta * 1.35);
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => {
        let index = Math.round(target / width);
        const travelled = target - wheelStart.x;
        if (index === wheelStart.index && Math.abs(travelled) > 35)
          index += Math.sign(travelled);
        navigate(index);
      }, 160);
    },
    { passive: false },
  );

  viewport.addEventListener(
    "scroll",
    () => {
      if (!animation && !paintFrame)
        paintFrame = requestAnimationFrame(() => {
          paintFrame = 0;
          paint();
        });
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        if (!animation && !drag && wheelStart === null) settled();
      }, 180);
    },
    { passive: true },
  );
  viewport.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch") {
      cancelAnimationFrame(animation);
      animation = 0;
      target = viewport.scrollLeft;
      viewport.classList.remove("is-animating");
      clearTimeout(wheelTimer);
      wheelStart = null;
      return;
    }
    if (
      event.button !== 0 ||
      event.target.closest("a, button, [data-horizontal-scroll]")
    )
      return;
    cancelAnimationFrame(animation);
    animation = 0;
    clearTimeout(wheelTimer);
    wheelStart = null;
    drag = {
      start: event.clientX,
      x: viewport.scrollLeft,
      last: event.clientX,
      time: performance.now(),
      velocity: 0,
    };
    viewport.classList.remove("is-animating");
    viewport.classList.add("is-dragging");
    viewport.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener("pointermove", (event) => {
    if (!drag) return;
    const now = performance.now();
    drag.velocity = (event.clientX - drag.last) / Math.max(1, now - drag.time);
    drag.last = event.clientX;
    drag.time = now;
    viewport.scrollLeft = clamp(drag.x + drag.start - event.clientX);
  });
  function endDrag(event) {
    if (!drag) return;
    const start = drag.x,
      travelled = viewport.scrollLeft - start;
    let index = Math.round((viewport.scrollLeft - drag.velocity * 150) / width);
    if (index === Math.round(start / width) && Math.abs(travelled) > 40)
      index += Math.sign(travelled);
    drag = null;
    viewport.classList.remove("is-dragging");
    if (viewport.hasPointerCapture(event.pointerId))
      viewport.releasePointerCapture(event.pointerId);
    navigate(index);
  }
  viewport.addEventListener("pointerup", endDrag);
  viewport.addEventListener("pointercancel", endDrag);

  let pointerFrame = 0;
  addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType !== "mouse" || reduced.matches || pointerFrame)
        return;
      pointerFrame = requestAnimationFrame(() => {
        pointerFrame = 0;
        const dx = event.clientX / innerWidth - 0.5,
          dy = event.clientY / innerHeight - 0.5;
        if (active === 0) {
          document.querySelector(".sound-orbit").style.transform =
            `translate3d(${dx * 22}px,${dy * 18}px,0)`;
          if (!animation) wave.style.scale = `1 ${1 + Math.abs(dx) * 0.4}`;
        }
        const button = event.target.closest(".magnetic");
        document
          .querySelectorAll(".magnetic[data-magnet]")
          .forEach((element) => {
            if (element !== button) {
              element.style.removeProperty("--magnet-x");
              element.style.removeProperty("--magnet-y");
              delete element.dataset.magnet;
            }
          });
        if (button) {
          const rect = button.getBoundingClientRect();
          button.dataset.magnet = "";
          button.style.setProperty(
            "--magnet-x",
            `${(event.clientX - rect.left - rect.width / 2) * 0.12}px`,
          );
          button.style.setProperty(
            "--magnet-y",
            `${(event.clientY - rect.top - rect.height / 2) * 0.15}px`,
          );
        }
      });
    },
    { passive: true },
  );
  document.addEventListener("visibilitychange", () =>
    document.body.classList.toggle("is-hidden", document.hidden),
  );
  new ResizeObserver(() => {
    if (viewport.clientWidth === width) return;
    const destination = Math.round(target / width);
    width = viewport.clientWidth;
    navigate(destination);
  }).observe(viewport);
  reduced.addEventListener("change", () => {
    if (reduced.matches) navigate(active);
  });
  viewport.classList.add("is-animating");
  viewport.scrollLeft = 0;
  requestAnimationFrame(() => navigate(indexForHash()));
  paint();
}
