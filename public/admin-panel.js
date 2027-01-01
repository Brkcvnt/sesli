import { icon } from "./icons.js";

export async function adminPanel() {
  const api = async (path = "", body) => {
    const response = await fetch("/api/admin" + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
    const result = await response.json();
    if (!response.ok) throw Error(result.error || "Yönetim işlemi tamamlanamadı.");
    return result;
  };
  try { if (!(await api("/access")).allowed) return; } catch { return; }
  const make = (tag, text, className) => {
    const element = document.createElement(tag); if (text) element.textContent = text;
    if (className) element.className = className; return element;
  };
  const dialog = make("dialog", "", "admin-dialog"), heading = make("header", "", "dialog-heading"), title = make("h2", "Yetkili modu"), close = make("button", "Kapat");
  title.id = "admin-title"; dialog.setAttribute("aria-labelledby", title.id);
  close.onclick = () => dialog.close(); heading.append(title, close);
  const nav = make("nav", "", "admin-tabs"), status = make("p");
  nav.setAttribute("aria-label", "Yönetim bölümleri"); status.setAttribute("role", "status");
  const content = make("section"), searchForm = make("form", "", "admin-search"), search = make("input"), searchButton = make("button", "Ara");
  search.type = "search"; search.maxLength = 24; search.placeholder = "Kullanıcı adı"; search.setAttribute("aria-label", "Hesaplarda ara");
  searchForm.append(search, searchButton); dialog.append(heading, nav, status, searchForm, content); document.body.append(dialog);
  let data, tab = "accounts", selectedRoom = "";
  const button = (text, callback, danger = false) => {
    const element = make("button", text, danger ? "danger" : ""); element.type = "button";
    element.onclick = async () => {
      element.disabled = true; status.textContent = "";
      try { await callback(); } catch (error) { status.textContent = error.message; }
      finally { element.disabled = false; }
    };
    return element;
  };
  const confirm = (label, value) => prompt(label + "\nOnaylamak için aynen yaz: " + value) === value;
  const run = async request => { await api("", request); status.textContent = "İşlem tamamlandı."; await load(); };
  async function messages() {
    const list = content.querySelector(".admin-messages"); if (!list) return;
    list.replaceChildren();
    if (!selectedRoom) return;
    const { messages: entries } = await api("/messages/" + encodeURIComponent(selectedRoom));
    for (const message of entries) {
      const row = make("article", "", "admin-row"), text = make("div");
      text.append(make("strong", message.name), make("p", message.body));
      row.append(text, button("Sil", async () => {
        if (!confirm("Mesaj kalıcı olarak silinsin mi?", "SİL")) return;
        await api("", { action: "deleteMessage", room: selectedRoom, id: message.id }); await messages();
      }, true)); list.append(row);
    }
    if (!entries.length) list.append(make("p", "Bu kanalda mesaj yok."));
  }
  function render() {
    content.replaceChildren(); searchForm.hidden = tab !== "accounts";
    for (const entry of nav.children) entry.setAttribute("aria-pressed", String(entry.dataset.tab === tab));
    if (tab === "accounts") {
      content.append(make("p", "En fazla 100 sonuç. Yasaklama tüm uygulamaya erişimi durdurur. Hesap silme kalıcıdır.", "muted-text"));
      for (const person of data.accounts) {
        const row = make("article", "", "admin-row"), text = make("div");
        text.append(make("strong", person.name), make("p", person.suspended ? "Erişimi yasaklı" : "Etkin hesap", "muted-text"));
        const actions = make("div", "", "admin-actions");
        for (const [action, label] of [["disconnect", "Oturumları kapat"], [person.suspended ? "restore" : "suspend", person.suspended ? "Yasağı kaldır" : "Uygulamadan yasakla"], ["deleteAccount", "Hesabı sil"]])
          actions.append(button(label, () => confirm(label + " — " + person.name, person.name) && run({ action, name: person.name, confirm: person.name }), action !== "disconnect"));
        row.append(text);
        if (person.name !== data.owner) row.append(actions); else text.append(make("p", "Uygulama sahibi", "muted-text"));
        content.append(row);
      }
    } else if (tab === "servers") {
      for (const server of data.servers) {
        const row = make("article", "", "admin-row"), text = make("div");
        text.append(make("strong", server.name), make("p", "Sahibi · " + (server.owner || "Ortak topluluk"), "muted-text")); row.append(text);
        if (server.id !== "community") row.append(button("Sunucuyu sil", () => confirm("Sunucu, kanalları ve mesajları kalıcı silinecek.", server.name) && run({ action: "deleteServer", server: server.id, confirm: server.name }), true));
        content.append(row);
      }
    } else if (tab === "messages") {
      const select = make("select"); select.setAttribute("aria-label", "Mesajları yönetilecek kanal");
      select.add(new Option("Kanal seç", ""));
      for (const room of data.rooms.filter(room => room.kind === "text")) select.add(new Option((data.servers.find(s => s.id === room.server)?.name || "") + " / " + room.name, room.id));
      select.value = selectedRoom;
      select.onchange = () => { selectedRoom = select.value; messages().catch(error => status.textContent = error.message); };
      content.append(select, button("Kanal mesajlarını temizle", async () => {
        const room = data.rooms.find(room => room.id === selectedRoom); if (!room) return;
        if (confirm("Kanalın tüm mesajları ve ekleri kalıcı silinecek.", room.name)) { await api("", { action: "clearMessages", room: room.id, confirm: room.name }); await messages(); }
      }, true), make("div", "", "admin-messages"));
      messages().catch(error => status.textContent = error.message);
    } else {
      const form = make("form", "", "admin-moderation"), server = make("select"), name = make("input"), action = make("select"), submit = make("button", "Uygula");
      server.setAttribute("aria-label", "Yönetilecek sunucu"); name.setAttribute("aria-label", "Yönetilecek kullanıcı"); name.placeholder = "Kullanıcı adı"; name.maxLength = 24; name.required = true;
      action.setAttribute("aria-label", "Moderasyon işlemi");
      for (const item of data.servers) server.add(new Option(item.name, item.id));
      const choices = { mute: "Sunucuda sustur", unmute: "Sunucuda susturmayı kaldır", deafen: "Sunucuda sağırlaştır", undeafen: "Sağırlaştırmayı kaldır", moderator: "Moderatör rolü ver", member: "Moderatör rolünü kaldır", kick: "Sunucudan at", ban: "Sunucudan yasakla", unban: "Sunucu yasağını kaldır" };
      for (const [value, label] of Object.entries(choices)) action.add(new Option(label, value));
      form.append(server, name, action, submit); content.append(form);
      form.onsubmit = async event => {
        event.preventDefault(); if (!confirm(choices[action.value], name.value)) return;
        submit.disabled = true;
        const mode = action.value, request = { action: mode, name: name.value, server: server.value };
        if (["moderator", "member"].includes(mode)) Object.assign(request, { action: "role", role: mode });
        if (["mute", "unmute", "deafen", "undeafen"].includes(mode)) Object.assign(request, { action: mode.replace(/^un/, ""), enabled: !mode.startsWith("un") });
        try { await run(request); } catch (error) { status.textContent = error.message; } finally { submit.disabled = false; }
      };
    }
  }
  async function load() { data = await api("?search=" + encodeURIComponent(search.value)); if (dialog.open) render(); }
  for (const [value, label] of [["accounts", "Hesaplar"], ["servers", "Sunucular"], ["messages", "Mesajlar"], ["moderation", "Moderasyon"]]) {
    const entry = button(label, async () => { tab = value; await load(); }); entry.dataset.tab = value; nav.append(entry);
  }
  searchForm.onsubmit = event => { event.preventDefault(); load().catch(error => status.textContent = error.message); };
  const open = button("Yetkili modu", async () => { status.textContent = ""; dialog.showModal(); await load(); });
  open.id = "open-admin"; open.prepend(icon("shield")); document.querySelector(".sidebar-body").append(open);
  dialog.addEventListener("close", () => content.replaceChildren());
}
