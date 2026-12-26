const el = (id) => document.getElementById(id);
async function api(action) {
  const body = Object.fromEntries(new FormData(el("name-form")));
  const response = await fetch("/api/account/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "İşlem tamamlanamadı.");
  return result;
}
export async function authenticate() {
  const info = await api("me");
  const dialog = el("welcome");
  const form = el("name-form");
  document.body.classList.toggle("auth-screen", !info.name);
  dialog.setAttribute("aria-labelledby", "account-title");
  dialog.oncancel = (e) => {
    if (!info.name) e.preventDefault();
  };
  el("rename").onclick = () => { el("open-audio-settings").click(); el("account-tab").click(); };
  el("rename").title = "Hesap ve güvenlik";
  form.innerHTML = `
 ${info.name ? '<h3 id="account-title">Hesap ayarları</h3><p>Parola, güvenlik ve oturumlarını buradan yönet.</p><h4>Parola değiştir</h4>' : `
 <div class="auth-brand"><img src="/icon-512.png?v=transparent-1" alt="" width="44" height="44"><strong>Sesli</strong></div>
 <h2 id="account-title">Sohbet burada başlar.</h2>
 <p class="auth-intro">Arkadaşlarınla buluş, sesli konuş ve ekranını paylaş.</p>
 <div class="auth-tabs" role="tablist" aria-label="Hesap işlemi">
   <button type="button" role="tab" id="login-tab" aria-selected="true" aria-controls="auth-panel">Giriş yap</button>
   <button type="button" role="tab" id="signup-tab" aria-selected="false" aria-controls="auth-panel" tabindex="-1">Hesap aç</button>
 </div>`}
 <div ${info.name ? '' : 'id="auth-panel" role="tabpanel" aria-labelledby="login-tab"'} class="auth-fields">
 ${info.name ? '' : '<label for="name-input">Kullanıcı adı</label><input id="name-input" name="name" autocomplete="username" placeholder="Kullanıcı adın" required maxlength="24">'}
 <label for="account-password">${info.name ? "Mevcut parola" : "Parola"}</label>
 <input id="account-password" type="password" name="password" placeholder="Parolan" autocomplete="current-password" required maxlength="128">
 ${info.name ? '<label for="next-password">Yeni parola</label><input id="next-password" name="next" type="password" autocomplete="new-password" placeholder="6–128 karakter" minlength="6" maxlength="128">' : ''}
 <div id="code-field" class="auth-fields"><label for="account-code">İki adımlı doğrulama kodu <span>(varsa)</span></label>
 <input id="account-code" name="code" placeholder="Doğrulama veya yedek kurtarma kodu" autocomplete="one-time-code" autocapitalize="off" spellcheck="false"></div>
 <p id="password-hint" hidden>Parolan 6–128 karakter olmalı.</p>
 <p id="feedback" role="status"></p>
 ${
   info.name
     ? `
 <button value="password" class="primary">Parolayı değiştir</button>
 <h4>İki adımlı doğrulama</h4><p>Bu işlem için yukarıdaki mevcut parolanı ve gerekiyorsa doğrulama kodunu kullan.</p>
 <button value="${info.mfa ? "disable" : "setup"}">İki adımlı doğrulamayı ${info.mfa ? "kapat" : "aç"}</button>
 <h4>Oturumlar</h4>
 <p>${info.sessions.map((s) => (s.current ? "Bu cihaz" : "Diğer oturum") + " · " + new Date(s.created).toLocaleString("tr")).join("<br>")}</p>
 <button value="others">Diğer oturumları kapat</button>
 <button value="logout" formnovalidate>Çıkış yap</button>
 <button value="delete" class="danger">Hesabı sil</button>`
     : `
 <button type="submit" id="auth-submit" class="primary" value="login">Giriş yap</button>`
 }</div>${info.name ? '' : '<a class="auth-download" href="/indir.html">Sesli’yi bilgisayarına veya telefonuna indir →</a>'}`;
  if (!info.name) {
    const tabs = [el("login-tab"), el("signup-tab")];
    function selectTab(tab) {
      const signup = tab.id === "signup-tab";
      for (const item of tabs) { item.setAttribute("aria-selected", String(item === tab)); item.tabIndex = item === tab ? 0 : -1; }
      el("auth-panel").setAttribute("aria-labelledby", tab.id);
      el("auth-submit").value = signup ? "signup" : "login";
      el("auth-submit").textContent = signup ? "Hesap aç" : "Giriş yap";
      el("account-password").autocomplete = signup ? "new-password" : "current-password";
      el("account-password").minLength = signup ? 6 : 0;
      el("account-password").setAttribute("aria-describedby", signup ? "password-hint" : "");
      el("code-field").hidden = signup;
      el("account-code").disabled = signup;
      el("password-hint").hidden = !signup;
      el("feedback").textContent = "";
    }
    tabs.forEach((tab, index) => {
      tab.onclick = () => selectTab(tab);
      tab.onkeydown = event => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const next = tabs[event.key === "Home" ? 0 : event.key === "End" ? 1 : 1 - index];
        next.focus(); selectTab(next);
      };
    });
  }
  if (info.name) {
    el("account-settings").append(form);
    el("audio-dialog").addEventListener("close", () => { form.reset(); if (el("feedback")) el("feedback").textContent = ""; });
  }
  else dialog.showModal();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const button = e.submitter || el("auth-submit"),
      action = button.value;
    if (action === "delete" && !confirm("Hesabın, mesajların, eklerin ve kişisel ayarların kalıcı olarak silinsin mi? Sahibi olduğun sunucuları önce silmelisin."))
      return;
    button.disabled = true;
    form.querySelectorAll('[role="tab"]').forEach(tab => { tab.disabled = true; });
    try {
      const result = await api(action);
      if (action === "delete") {
        try {
          for (const key of Object.keys(localStorage))
            if (key === "sesli:audio:" + info.name || key.startsWith("sesli:category:" + info.name + ":")) localStorage.removeItem(key);
        } catch { /* Özel gezinmede yerel depolama kapalı olabilir. */ }
      }
      if (result.secret) {
        el("feedback").textContent =
          "Doğrulayıcı uygulamana bu anahtarı ekle ve çıkan kodu gir. " +
          result.secret;
        button.value = "enable";
        button.textContent = "Kodu doğrula";
        return;
      }
      if (result.recoveryCodes) {
        const panel = document.createElement("section"), title = document.createElement("h4"), codes = document.createElement("pre"), done = document.createElement("button");
        title.textContent = "Yedek kurtarma kodların";
        const hint = document.createElement("p"); hint.textContent = "Bu kodlar yalnızca şimdi gösterilir. Güvenli bir yere kaydet; her kod bir kez kullanılabilir.";
        codes.className = "recovery-grid";
        for (const code of result.recoveryCodes) {
          const item = document.createElement("span"); item.textContent = code;
          if (codes.childNodes.length) codes.append("\n");
          codes.append(item);
        }
        const copy = document.createElement("button"), copied = document.createElement("p");
        copy.type = "button"; copy.textContent = "Tümünü Kopyala"; copied.setAttribute("role", "status");
        copy.onclick = async () => {
          try { await navigator.clipboard.writeText(result.recoveryCodes.join("\n")); copied.textContent = "Kodlar kopyalandı."; }
          catch { copied.textContent = "Kopyalanamadı; kodları seçip kopyalayabilirsin."; }
        };
        done.type = "button"; done.textContent = "Kodları kaydettim"; done.onclick = () => location.reload();
        panel.append(title, hint, codes, copy, copied, done); form.replaceChildren(panel);
        el("audio-dialog").addEventListener("close", () => location.reload(), { once: true });
        return;
      }
      location.reload();
    } catch (err) {
      el("feedback").textContent = err.message;
    } finally {
      button.disabled = false;
      form.querySelectorAll('[role="tab"]').forEach(tab => { tab.disabled = false; });
    }
  };
  return info.name;
}
