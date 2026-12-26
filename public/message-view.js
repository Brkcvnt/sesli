import { icon } from "./icons.js";
import { mentioned } from "./message-indicators.js";
export function messageView({ $, node, avatar, personName, socket, toast, username, read }) {
  let replying;
  function banner() {
    const box = $("reply-banner"); box.replaceChildren(); box.hidden = !replying;
    if (!replying) return;
    const cancel = node("button", "", "Vazgeç"); cancel.type = "button"; cancel.onclick = () => { replying = null; banner(); };
    box.append(node("span", "", replying.name + ": " + replying.body), cancel);
  }
  function filter() {
    const query = $("message-search").value.toLocaleLowerCase("tr");
    for (const row of $("messages").querySelectorAll(".message")) {
      const text = [...row.querySelectorAll(".message-body,.message-quote,.person-name")].map(element => element.textContent).join(" ");
      row.hidden = !text.toLocaleLowerCase("tr").includes(query);
    }
  }
  $("message-search").oninput = filter;
  function addMessage(msg) {
    const { room, state, serverId, admin } = read();
    if (msg.room && msg.room !== room || [...$("messages").children].some((el) => el.dataset.messageId === msg.id)) return;
    $("messages").querySelector(".chat-empty")?.remove();
    const row = node("div", "message");
    row.dataset.messageId = msg.id;
    const body = node("div", "message-content");
    const time = node(
      "time",
      "",
      new Date(msg.time).toLocaleTimeString("tr", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    );
    body.append(personName(msg.name), time, node("p", "message-body", msg.body));
    if (msg.reply_to && msg.reply_body != null) {
      const quote = node("blockquote", "message-quote", msg.reply_name + ": " + msg.reply_body);
      quote.dataset.replyTo = msg.reply_to; body.insertBefore(quote, body.querySelector(".message-body"));
    }
    row.classList.toggle("is-mention", mentioned(msg.body, username));
    const reply = node("button", "message-control", "Yanıtla");
    reply.onclick = () => { replying = { id: msg.id, name: msg.name, body: body.querySelector(".message-body").textContent }; banner(); $("message").focus(); };
    body.append(reply);
    if (msg.attachment) {
      const link = node("a", "attachment", "Dosyayı aç / indir: " + msg.attachment);
      link.href = "/api/attachment/" + encodeURIComponent(msg.id); link.target = "_blank"; link.rel = "noopener";
      body.append(link);
      if (/\.(png|jpe?g)$/i.test(msg.attachment)) {
        const preview = node("img", "attachment-preview"); preview.src = link.href;
        preview.alt = msg.attachment; preview.loading = "lazy"; body.append(preview);
      }
    }
    const reactions = node("div", "reactions");
    const trigger = node("button", "reaction-trigger"); trigger.append(icon("reaction"));
    trigger.setAttribute("aria-label", "Tepki ekle");
    trigger.setAttribute("aria-expanded", "false");
    const picker = node("div", "reaction-picker"); picker.popover = "auto";
    picker.setAttribute("role", "group"); picker.setAttribute("aria-label", "Emoji tepkileri");
    trigger.popoverTargetElement = picker;
    picker.addEventListener("toggle", () => {
      trigger.setAttribute("aria-expanded", String(picker.matches(":popover-open")));
    });
    trigger.onclick = () => {
      const bounds = trigger.getBoundingClientRect();
      picker.style.left = Math.max(8, Math.min(bounds.left, innerWidth - 208)) + "px";
      picker.style.top = Math.max(8, bounds.top - 60) + "px";
    };
    const reactionCount = node("span", "reaction-count", (msg.reactions || []).map((r) => `${r.emoji} ${r.count}`).join(" · "));
    for (const emoji of ["👍", "❤️", "😂", "🎉"]) {
      const control = node("button", "message-control", emoji);
      control.setAttribute("aria-label", emoji + " tepkisi");
      control.onclick = async () => {
        picker.hidePopover();
        try { const result = await socket.timeout(5000).emitWithAck("reactMessage", { id: msg.id, emoji }); if (result.error) toast(result.error); }
        catch { toast("Tepki kaydedilemedi."); }
      };
      picker.append(control);
    }
    reactions.append(trigger, picker, reactionCount); body.append(reactions);
    const currentServer = state.servers.find((s) => s.id === serverId);
    const moderator = currentServer?.owner === username || currentServer?.role === "moderator" || serverId === "community" && admin;
    if (msg.name === username || moderator) {
      for (const [text, remove] of msg.name === username ? [["Düzenle", false], ["Sil", true]] : [["Sil", true]]) {
        const control = node("button", "message-control", text);
        control.onclick = async () => {
          const value = remove ? (confirm("Mesaj silinsin mi?") ? null : undefined) : prompt("Mesajı düzenle", body.querySelector(".message-body").textContent);
          if (value === undefined || !remove && value === null) return;
          try {
            const result = await socket.timeout(5000).emitWithAck("editMessage", { id: msg.id, body: value });
            if (result.error) toast(result.error);
          } catch { toast("Mesaj değiştirilemedi."); }
        };
        body.append(control);
      }
    }
    row.append(avatar(msg.name), body);
    $("messages").append(row);
    while ($("messages").children.length > 100) $("messages").firstChild.remove();
    filter();
    $("messages").scrollTop = $("messages").scrollHeight;
  }
  return { add: addMessage, filter, reply: () => replying?.id || null, clear: () => { replying = null; banner(); }, changed: value => {
    for (const quote of $("messages").querySelectorAll(".message-quote")) if (quote.dataset.replyTo === value.id) quote.textContent = value.body === null ? "Mesaj silindi" : quote.textContent.split(": ")[0] + ": " + value.body;
    if (replying?.id === value.id) { if (value.body === null) replying = null; else replying.body = value.body; banner(); }
    filter();
  } };
}
