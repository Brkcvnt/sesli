export function noteSections(body) {
  if (typeof body !== "string" || !body.trim())
    return [
      { label: "Yayın notu", text: "Bu sürüm için yayın notu eklenmemiş." },
    ];
  const sections = body
    .replace(/^#{1,6}\s+[^\n]*$/gm, "")
    .split(/\n\s*\n|\n(?=\s*[-*]\s)/)
    .flatMap((block) => {
      const text = block.trim();
      if (!text || /^#{1,6}\s/.test(text)) return [];
      return [
        {
          label: /^[-*]\s/.test(text) ? "Yenilik" : "Yayın notu",
          text: text
            .replace(/^[-*]\s+/, "")
            .replace(/\*\*([^*]+)\*\*/g, "$1")
            .replace(/`([^`]+)`/g, "$1")
            .replace(/\s+/g, " "),
        },
      ];
    });
  return sections.length ? sections : noteSections("");
}

export function initNotes() {
  const viewport = document.querySelector(".notes-viewport");
  const track = document.querySelector("#release-notes");
  const counter = document.querySelector("#notes-counter");
  const previous = document.querySelector('[data-notes="-1"]');
  const next = document.querySelector('[data-notes="1"]');
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let sections = noteSections(""),
    frame = 0,
    currentBody;

  function update() {
    const page = Math.round(
      viewport.scrollLeft / Math.max(1, viewport.clientWidth),
    );
    const total = track.children.length;
    counter.textContent = `${String(page + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
    previous.disabled = page === 0;
    next.disabled = page >= total - 1;
  }

  function render(reset = false) {
    frame = 0;
    if (!viewport.clientHeight || !viewport.clientWidth) return;
    const progress = reset
      ? 0
      : viewport.scrollLeft /
        Math.max(1, viewport.scrollWidth - viewport.clientWidth);
    track.replaceChildren();
    sections.forEach((section, index) => {
      const words = section.text.split(" ");
      let start = 0;
      while (start < words.length) {
        const card = document.createElement("article");
        card.className = "release-note";
        const label = document.createElement("span");
        label.className = "note-label";
        label.textContent = `${String(index + 1).padStart(2, "0")} / ${section.label}${start ? " · Devamı" : ""}`;
        const copy = document.createElement("p");
        card.append(label, copy);
        track.append(card);
        let low = 1,
          high = words.length - start,
          fit = 0;
        while (low <= high) {
          const middle = Math.floor((low + high) / 2);
          copy.textContent = words.slice(start, start + middle).join(" ");
          if (copy.scrollHeight <= copy.clientHeight + 1) {
            fit = middle;
            low = middle + 1;
          } else high = middle - 1;
        }
        // Split an unusually long token rather than hiding any release text.
        if (!fit && words[start].length > 1) {
          const token = words[start],
            middle = Math.ceil(token.length / 2);
          words.splice(start, 1, token.slice(0, middle), token.slice(middle));
          card.remove();
          continue;
        }
        fit = Math.max(1, fit);
        copy.textContent = words.slice(start, start + fit).join(" ");
        start += fit;
      }
    });
    viewport.scrollLeft =
      progress * (viewport.scrollWidth - viewport.clientWidth);
    update();
  }

  previous.addEventListener("click", () =>
    viewport.scrollBy({
      left: -viewport.clientWidth,
      behavior: reduced.matches ? "instant" : "smooth",
    }),
  );
  next.addEventListener("click", () =>
    viewport.scrollBy({
      left: viewport.clientWidth,
      behavior: reduced.matches ? "instant" : "smooth",
    }),
  );
  viewport.addEventListener("scroll", update, { passive: true });
  new ResizeObserver(() => {
    if (!frame) frame = requestAnimationFrame(() => render());
  }).observe(viewport);
  document.fonts.ready.then(() => render());
  return (body) => {
    if (body === currentBody) return;
    currentBody = body;
    sections = noteSections(body);
    render(true);
  };
}
