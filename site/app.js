import { releaseAssets } from "./releases.js";
import { initMotion } from "./motion.js?v=perf1";
import { initNotes, noteSections } from "./notes.js";

initMotion();
const showNotes = initNotes();
const repository = "https://github.com/Brkcvnt/sesli";
let releases = [],
  latestTag,
  selectedTag;
const dateLabel = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("tr-TR", {
        day: "numeric",
        month: "long",
        year: "numeric",
      });
};

async function getJSON(url) {
  const response = await fetch(url, {
    cache: "no-cache",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error("GitHub yanıt vermedi");
  return response.json();
}

function showRelease(release) {
  selectedTag = release.tag_name;
  const url = `${repository}/releases/tag/${encodeURIComponent(selectedTag)}`;
  document.querySelector("#release-badge").textContent =
    selectedTag === latestTag ? "SON KARARLI SÜRÜM" : "ÖNCEKİ KARARLI SÜRÜM";
  const title = document.querySelector("#release-title");
  title.textContent = release.name || `Sesli ${selectedTag}`;
  title.title = title.textContent;
  const date = document.querySelector("#release-date");
  date.textContent = dateLabel(release.published_at);
  if (date.textContent)
    date.dateTime = new Date(release.published_at).toISOString();
  else date.removeAttribute("datetime");
  showNotes(release.body);
  document.querySelector("#release-link").href = url;
  document.querySelector("#release-download").href = url;
  document
    .querySelectorAll(".version-stop[data-tag]")
    .forEach((button) =>
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.tag === selectedTag),
      ),
    );
}

function showTimeline() {
  const timeline = document.querySelector("#release-timeline");
  const scroll = timeline.scrollLeft;
  timeline.replaceChildren(
    ...releases.map((release) => {
      const button = document.createElement("button");
      button.className = "version-stop";
      button.dataset.tag = release.tag_name;
      button.setAttribute(
        "aria-pressed",
        String(release.tag_name === selectedTag),
      );
      const version = document.createElement("strong");
      version.textContent = release.tag_name;
      const status = document.createElement("span");
      status.textContent =
        release.tag_name === latestTag ? "SON KARARLI SÜRÜM" : "KARARLI SÜRÜM";
      const date = document.createElement("time");
      date.textContent = dateLabel(release.published_at);
      const summary = document.createElement("small");
      summary.textContent = noteSections(release.body)[0].text;
      button.append(version, status, date, summary);
      button.addEventListener("click", () => showRelease(release));
      return button;
    }),
  );
  timeline.scrollLeft = scroll;
}

function showDownloads(release) {
  const assets = releaseAssets(release);
  const labels = {
    "Sesli-Kurulum.exe": "Windows için indir ↓",
    "Sesli-Kurulum-ARM64.exe": "ARM64 sürümünü indir ↗",
    "Sesli-Linux.deb": ".deb paketini indir ↓",
    "Sesli-Linux.flatpak": "Flatpak paketini indir ↗",
    "Sesli-Android.apk": "Android için indir ↓",
  };
  for (const element of document.querySelectorAll("[data-download]")) {
    const asset = assets.get(element.dataset.download);
    const link = document.createElement("a");
    link.href = asset?.browser_download_url || `${repository}/releases/latest`;
    if (!element.classList.contains("alternate"))
      link.className = "button primary magnetic";
    link.textContent = asset
      ? labels[element.dataset.download]
      : "Paket için sürümleri gör ↗";
    if (asset)
      link.setAttribute(
        "aria-label",
        `${labels[element.dataset.download]} · ${release.tag_name} · ${(asset.size / 1048576).toFixed(1)} MB`,
      );
    element.replaceChildren(link);
  }
}

async function refreshRelease() {
  try {
    let latest;
    try {
      latest = await getJSON(
        "https://api.github.com/repos/Brkcvnt/sesli/releases/latest",
      );
      releaseAssets(latest);
    } catch {
      latest = await getJSON("./updates.json");
      releaseAssets(latest);
    }
    const followingLatest = !selectedTag || selectedTag === latestTag;
    latestTag = latest.tag_name;
    if (followingLatest) selectedTag = latestTag;
    showDownloads(latest);
    document.querySelector("#release-status").textContent =
      `${latestTag} · Son kararlı sürüm`;
    releases = [
      latest,
      ...releases.filter((release) => release.tag_name !== latestTag),
    ];
    if (
      !selectedTag ||
      !releases.some((release) => release.tag_name === selectedTag)
    )
      selectedTag = latestTag;
    showTimeline();
    showRelease(releases.find((release) => release.tag_name === selectedTag));
    let history;
    try {
      history = await getJSON(
        "https://api.github.com/repos/Brkcvnt/sesli/releases?per_page=8",
      );
    } catch {
      history = await getJSON("./releases.json").catch(() => []);
    }
    if (Array.isArray(history)) {
      releases = [
        latest,
        ...history.filter((release) => {
          try {
            releaseAssets(release);
            return release.tag_name !== latestTag;
          } catch {
            return false;
          }
        }),
      ].slice(0, 8);
      if (!releases.some((release) => release.tag_name === selectedTag))
        selectedTag = latestTag;
      showTimeline();
      showRelease(releases.find((release) => release.tag_name === selectedTag));
    }
  } catch {
    document.querySelector("#release-status").textContent =
      "Sürüm bilgisi şu an alınamıyor. GitHub’dan indirebilirsin.";
  }
}

refreshRelease();
setInterval(
  () => {
    if (!document.hidden) refreshRelease();
  },
  5 * 60 * 1000,
);
