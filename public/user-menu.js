import { icon } from "./icons.js";
export function userMenu({ socket, username, state, social, preferences, applyAudio, message, mention, socialAction, toast }) {
  const $ = id => document.getElementById(id), menu = $("person-dialog");
  let version = 0;
  let pressedOutside = false;
  const outside = event => {
    const bounds = menu.getBoundingClientRect();
    return !menu.contains(event.target) && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom);
  };
  document.addEventListener("pointerdown", event => { pressedOutside = menu.open && outside(event); });
  document.addEventListener("click", event => {
    if (menu.open && pressedOutside && outside(event)) menu.close();
    pressedOutside = false;
  });
  document.addEventListener("keydown", event => { if (menu.open && event.key === "Escape") { event.preventDefault(); menu.close(); } });
  new ResizeObserver(() => {
    if (!menu.open) return;
    const bounds = menu.getBoundingClientRect();
    menu.style.setProperty("top", Math.max(12, Math.min(bounds.top, innerHeight - bounds.height - 12)) + "px", "important");
  }).observe(menu);
  window.addEventListener("resize", () => { if (menu.open) menu.close(); });
  const action = async (event, request) => {
    const result = await socket.timeout(5000).emitWithAck(event, { server: state().server, ...request });
    if (result?.error) throw Error(result.error); return result;
  };
  function button(label, handler, { id, danger = false, disabled = false, symbol = "chevron" } = {}) {
    const button = document.createElement("button"); button.append(icon(symbol), document.createTextNode(label)); button.type = "button";
    if (id) button.id = id;
    button.className = "menu-item" + (danger ? " danger" : ""); button.disabled = disabled;
    button.onclick = async () => { button.disabled = true; try { await handler(); } catch (error) { $("person-feedback").textContent = error.message; } finally { button.disabled = disabled || button.dataset.done === "true"; } };
    return button;
  }
  function check(label, checked, handler, danger = false) {
    const row = document.createElement("label"); row.className = "menu-check" + (danger ? " danger-text" : "");
    const input = document.createElement("input"); input.type = "checkbox"; input.checked = checked;
    input.onchange = async () => { input.disabled = true; try { await handler(input.checked); } catch (error) { input.checked = !input.checked; $("person-feedback").textContent = error.message; } finally { input.disabled = false; } };
    row.append(document.createTextNode(label), input); return row;
  }
  function group() { const group = document.createElement("div"); group.className = "menu-group"; menu.append(group); return group; }
  return async (name, event) => {
    const anchor = event?.currentTarget?.getBoundingClientRect();
    const current = ++version, server = state().server;
    try {
      const card = await action("userCard", { name, server });
      name = card.name || name;
      if (current !== version || state().server !== server) return;
      menu.replaceChildren();
      const heading = document.createElement("h2"); heading.id = "person-title"; heading.textContent = card.nickname || name;
      const feedback = document.createElement("p"); feedback.id = "person-feedback"; feedback.setAttribute("role", "status");
      const header = document.createElement("header"); header.className = "person-popover-header";
      const preview = document.createElement("div"); preview.className = "person-popover-avatar";
      preview.textContent = name.slice(0, 2).toLocaleUpperCase("tr");
      if (card.serverAvatar || card.avatar) {
        const image = document.createElement("img"); image.alt = name + " profil fotoğrafı"; image.src = card.serverAvatar || card.avatar;
        image.onerror = () => image.remove(); preview.append(image);
      }
      const identityText = document.createElement("div"), presence = document.createElement("p"), badge = document.createElement("span");
      presence.className = "profile-card-status"; presence.dataset.status = card.status;
      presence.textContent = ({ online: "Çevrim içi", idle: "Boşta", dnd: "Rahatsız etmeyin" }[card.status]);
      badge.className = "profile-role"; badge.textContent = ({ owner: "Sunucu sahibi", moderator: "Moderatör", member: "Üye" }[card.role]);
      identityText.append(heading, presence, badge); header.append(preview, identityText); menu.append(header, feedback);
      const general = group(), self = name === username, relation = social();
      general.append(button("Profil", () => {
        const content = $("person-card-content"); content.replaceChildren();
        const header = document.createElement("div"); header.className = "profile-card-header";
        const avatar = document.createElement("div"); avatar.className = "profile-card-avatar";
        avatar.textContent = name.slice(0, 2).toLocaleUpperCase("tr");
        if (card.serverAvatar || card.avatar) {
          const image = document.createElement("img"); image.alt = name + " profil fotoğrafı"; image.src = card.serverAvatar || card.avatar;
          image.onerror = () => image.remove(); avatar.append(image);
        }
        const title = document.createElement("h2"); title.textContent = card.nickname || name;
        const handle = document.createElement("p"); handle.className = "profile-card-handle"; handle.textContent = "@" + name;
        const identity = document.createElement("div"); identity.append(title, handle); header.append(avatar, identity);
        const role = document.createElement("span"); role.className = "profile-role"; role.textContent = ({ owner: "Sunucu sahibi", moderator: "Moderatör", member: "Üye" }[card.role]);
        const status = document.createElement("p"); status.className = "profile-card-status"; status.dataset.status = card.status; status.textContent = ({ online: "Çevrim içi", idle: "Boşta", dnd: "Rahatsız etmeyin" }[card.status]);
        content.append(header, status, role);
        if (name === username) content.append(button("Profili düzenle", () => { $("person-card").close(); $("edit-profile").click(); }, { symbol: "user" }));
        menu.close(); $("person-card").showModal();
      }, { symbol: "user" }));
      general.append(button("Bahset", () => { menu.close(); mention(name); }, { symbol: "mention" }));
      const friend = relation.friends.some(person => person.name === name), outgoing = relation.outgoing.some(person => person.name === name), incoming = relation.incoming.some(person => person.name === name), blocked = (relation.blocked || []).some(person => person.name === name);
      const dm = button("Mesaj at", () => { menu.close(); message(name); }, { id: "person-message", symbol: "message", disabled: self || !friend || blocked });
      if (!friend) dm.title = "Özel mesaj için önce arkadaş olmalısın.";
      general.append(dm);
      general.append(button(friend ? "Arkadaşsınız" : outgoing ? "İstek gönderildi" : incoming ? "İsteği kabul et" : "Arkadaşlık isteği gönder", async () => {
        const result = await socialAction("friend", { action: incoming ? "accept" : "request", name }, incoming ? "Arkadaşlık isteği kabul edildi." : "Arkadaşlık isteği gönderildi.");
        feedback.textContent = $("friend-feedback").textContent;
        if (result) { $("person-add").textContent = incoming ? "Arkadaşsınız" : "İstek gönderildi"; $("person-add").dataset.done = "true"; }
      }, { id: "person-add", symbol: "friend", disabled: self || friend || outgoing || blocked }));
      if (!self) {
        const sound = group(), settings = preferences.person(name), label = document.createElement("label"), slider = document.createElement("input"), output = document.createElement("output");
        label.className = "menu-volume"; label.textContent = "Kullanıcı ses seviyesi "; output.textContent = Math.round(settings.volume * 100) + "%";
        slider.type = "range"; slider.min = "0"; slider.max = "200"; slider.value = Math.round(settings.volume * 100); slider.setAttribute("aria-label", "Kullanıcı ses seviyesi");
        const paint = () => { output.textContent = slider.value + "%"; slider.setAttribute("aria-valuetext", slider.value + "%"); slider.style.setProperty("--range-progress", Number(slider.value) / 2 + "%"); };
        paint();
        slider.oninput = () => { settings.volume = Number(slider.value) / 100; paint(); preferences.save(); applyAudio(); };
        label.append(output, slider); sound.append(label);
        sound.append(check("Sustur · yalnızca bende", settings.muted, on => { settings.muted = on; preferences.save(); applyAudio(); }));
        const isolate = check("Yerel sağırlaştır", settings.deafened, on => { settings.deafened = on; preferences.save(); applyAudio(); });
        isolate.title = "Bu kişiyle sesi iki yönde kapatır; diğer katılımcıları etkilemez."; sound.append(isolate);
      }
      const identity = group();
      if (!self) identity.append(button(blocked ? "Engeli kaldır" : "Kişiyi engelle", async () => {
        const result = await socialAction("friend", { action: blocked ? "unblock" : "block", name }, blocked ? "Engel kaldırıldı." : "Kullanıcı engellendi.");
        if (result) menu.close();
      }, { danger: !blocked, symbol: "block" }));
      identity.append(button("Kullanıcı ID’sini kopyala", async () => { await navigator.clipboard.writeText(card.id); toast("Kullanıcı ID’si kopyalandı."); menu.close(); }, { symbol: "copy" }));
      const more = document.createElement("details"), moreTitle = document.createElement("summary");
      more.className = "person-more"; moreTitle.textContent = "Diğer"; identity.before(more); more.append(moreTitle, identity);
      if (!self) {
        const quick = group(); quick.classList.add("person-quick-actions");
        general.after(quick); quick.append(dm, ...menu.querySelectorAll(".menu-group:not(.person-quick-actions) > .menu-check"));
        more.id = "person-more";
        const expand = button("Diğer", () => { more.open = !more.open; expand.setAttribute("aria-expanded", String(more.open)); });
        expand.setAttribute("aria-controls", more.id); expand.setAttribute("aria-expanded", "false"); quick.append(expand);
      }
      if (card.canModerate) {
        const moderation = group();
        const moderate = request => action("moderate", { name, server, ...request });
        moderation.append(button("Sunucu başına profilini düzenle", () => {
          $("server-profile-name").value = card.nickname; $("server-profile-avatar").value = ""; $("server-profile-error").textContent = "";
          $("server-profile-form").onsubmit = async event => {
            event.preventDefault(); const submit = event.submitter; submit.disabled = true;
            try {
              let avatar = card.serverAvatar;
              const file = $("server-profile-avatar").files[0];
              if (file) {
                if (file.size > 2 * 1024 * 1024) throw Error("Avatar 2 MB’tan küçük olmalı.");
                const image = await createImageBitmap(file), canvas = document.createElement("canvas"); canvas.width = canvas.height = 128;
                const size = Math.min(image.width, image.height);
                canvas.getContext("2d").drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, 128, 128); image.close(); avatar = canvas.toDataURL("image/webp", 0.82);
              }
              if (state().server !== server) throw Error("Sunucu değişti. Menüyü yeniden aç.");
              await moderate({ action: "profile", nickname: $("server-profile-name").value, avatar: $("server-profile-clear").checked ? "" : avatar });
              $("server-profile-dialog").close();
            } catch (error) { $("server-profile-error").textContent = error.message; } finally { submit.disabled = false; }
          };
          $("server-profile-clear").checked = false; menu.close(); $("server-profile-dialog").showModal();
        }));
        if (card.canManage) {
          const roles = document.createElement("details"), summary = document.createElement("summary"); summary.textContent = "Roller"; roles.append(summary);
          for (const [role, text] of [["moderator", "Moderatör rolü ver"], ["member", "Moderatör rolünü kaldır"]]) roles.append(button(text, async () => { await action("serverRole", { name, role, server }); menu.close(); toast("Rol güncellendi."); }));
          moderation.append(roles);
        }
        const move = document.createElement("details"), summary = document.createElement("summary"); summary.textContent = "Odaya taşı"; move.append(summary);
        for (const room of state().rooms.filter(room => room.kind === "voice")) move.append(button(room.name, async () => { await moderate({ action: "move", room: room.id }); menu.close(); }));
        moderation.append(move);
        moderation.append(check("Sunucuda sustur", card.serverMuted, enabled => moderate({ action: "mute", enabled }), true));
        moderation.append(check("Sunucuda sağırlaştır", card.serverDeafened, enabled => moderate({ action: "deafen", enabled }), true));
        if (server !== "community") for (const [action, label] of [["kick", "Sunucudan at"], ["ban", "Sunucudan yasakla"]]) moderation.append(button(label, async () => {
          if (!confirm(name + (action === "ban" ? " bu sunucudan yasaklansın mı?" : " sunucudan çıkarılsın mı?"))) return;
          await moderate({ action }); menu.close();
        }, { danger: true }));
      }
      menu.append(button("Kapat", () => menu.close(), { id: "person-close" })); $("person-close").setAttribute("data-dialog-close", "");
      menu.classList.add("user-context-menu");
      menu.classList.toggle("has-quick-actions", !self);
      if (!menu.open) menu.show();
      const x = (innerWidth > 760 && event?.type !== "contextmenu" ? anchor?.right + 8 : event?.clientX) || anchor?.right || 12, y = anchor?.top || event?.clientY || 12;
      menu.style.setProperty("left", Math.max(12, Math.min(x, innerWidth - menu.offsetWidth - 12)) + "px", "important");
      menu.style.setProperty("top", Math.max(12, Math.min(y, innerHeight - menu.offsetHeight - 12)) + "px", "important");
      menu.style.bottom = "auto";
      menu.querySelector("button:not(:disabled)")?.focus();
    } catch (error) { toast(error.message); }
  };
}
