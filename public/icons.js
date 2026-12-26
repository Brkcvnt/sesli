const paths = {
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
