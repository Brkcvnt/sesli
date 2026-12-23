const shell = document.querySelector(".shell");
export function mobilePane(pane) {
  shell.dataset.mobilePane = pane;
  document.querySelectorAll(".mobile-nav button").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.pane === pane)));
}
document.querySelectorAll(".mobile-nav button").forEach(button => { button.onclick = () => mobilePane(button.dataset.pane); });
window.sesliBack = () => {
  const dialog = [...document.querySelectorAll("dialog[open]")].at(-1);
  if (dialog) {
    if (dialog.id === "welcome" && document.body.classList.contains("auth-screen")) return false;
    const close = dialog.querySelector("[data-dialog-close]");
    if (close) close.click(); else dialog.close();
    return true;
  }
  if (matchMedia("(max-width: 760px)").matches && shell.dataset.mobilePane !== "chat") { mobilePane("chat"); return true; }
  return false;
};
mobilePane("chat");
