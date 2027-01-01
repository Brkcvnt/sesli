const paths = {
  microphone: "M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0ZM5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8",
  "mic-off": "M3 3l18 18M9 9v3a3 3 0 0 0 5 2M9 5a3 3 0 0 1 6 0v6M5 10v2a7 7 0 0 0 12 5M19 10v2M12 19v3M8 22h8",
  headphones: "M3 14v-3a9 9 0 0 1 18 0v3M3 13h4v8H3ZM17 13h4v8h-4Z",
  "headphones-off": "M3 3l18 18M3 14v-3a9 9 0 0 1 1-4M8 3a9 9 0 0 1 13 8v3M3 13h4v8H3ZM17 17v4h4",
  settings: "M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1ZM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  shield: "M12 2 3 6v6c0 5 9 10 9 10s9-5 9-10V6ZM12 7v7M12 17h.01",
  hangup: "M3 15v4h4l1-4a13 13 0 0 1 8 0l1 4h4v-4c-5-6-13-6-18 0Z",
  screen: "M2 3h20v14H2ZM12 17v4M7 21h10",
  plus: "M12 5v14M5 12h14",
  download: "M12 3v12m-5-5 5 5 5-5M5 16v5h14v-5",
  reaction: "M21 12a9 9 0 1 1-9-9M8 9h.01M15 9h.01M8 14s1 3 4 3 4-3 4-3M19 1v6M16 4h6",
  user: "M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2M16 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  message: "M21 14a4 4 0 0 1-4 4H8l-5 4V6a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4Z",
  friend: "M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M13 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM19 8v8M15 12h8",
  mention: "M16 8v6a2 2 0 0 0 4 0v-2a8 8 0 1 0-4 7M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  copy: "M8 8h13v13H8ZM3 16V3h13",
  block: "M20 4 4 20M23 12a11 11 0 1 1-22 0 11 11 0 0 1 22 0Z",
  chevron: "m9 5 7 7-7 7",
  speaker: "m11 3-6 5H1v8h4l6 5ZM15 8a6 6 0 0 1 0 8M18 4a11 11 0 0 1 0 16",
};
export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS(svg.namespaceURI, "path");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-width", "1.7"); svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round"); svg.setAttribute("aria-hidden", "true"); svg.classList.add("menu-icon");
  path.setAttribute("d", paths[name] || paths.chevron); svg.append(path); return svg;
}
