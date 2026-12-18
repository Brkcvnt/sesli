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
  dialog.oncancel = (e) => {
    if (!info.name) e.preventDefault();
  };
  el("rename").onclick = () => dialog.showModal();
  el("rename").title = "Hesap ve güvenlik";
  form.innerHTML = `
 <h2>${info.name ? "Hesap ve güvenlik" : "Sesli"}</h2>
 ${info.name ? '<button type="button" id="back">Sohbete dön</button>' : '<input id="name-input" name="name" autocomplete="username" placeholder="Kullanıcı adı" required>'}
 <input type="password" name="password" placeholder="Parola (12–128 karakter)" autocomplete="current-password" required minlength="12" maxlength="128">
 <input name="code" placeholder="Varsa doğrulama veya kurtarma kodu" autocomplete="one-time-code">
 <p id="feedback" role="status"></p>
 ${
   info.name
     ? `
 <button value="${info.mfa ? "disable" : "setup"}">İki adımlı doğrulamayı ${info.mfa ? "kapat" : "aç"}</button>
 <input name="next" type="password" autocomplete="new-password" placeholder="Yeni parola">
 <button value="password">Parolayı değiştir</button>
 <p>${info.sessions.map((s) => (s.current ? "Bu cihaz" : "Diğer oturum") + " · " + new Date(s.created).toLocaleString("tr")).join("<br>")}</p>
 <button value="others">Diğer oturumları kapat</button>
 <button value="logout" formnovalidate>Çıkış yap</button>
 <button value="delete" class="danger">Hesabı sil</button>`
     : `
 <button class="primary" value="login">Giriş yap</button>
 <button value="signup">Hesap aç</button>
 <button value="reset">Kurtarma koduyla parola sıfırla</button>`
 }`;
  if (info.name)
    el("back").onclick = () => {
      form.reset();
      dialog.close();
    };
  else dialog.showModal();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const button = e.submitter,
      action = button.value;
    if (action === "delete" && !confirm("Hesabın kalıcı olarak silinsin mi?"))
      return;
    button.disabled = true;
    try {
      const result = await api(action);
      if (result.secret) {
        el("feedback").textContent =
          "Doğrulayıcı uygulamana bu anahtarı ekle ve çıkan kodu gir. " +
          result.secret;
        button.value = "enable";
        button.textContent = "Kodu doğrula";
        return;
      }
      if (result.recovery)
        alert(
          "Tek kullanımlık parola kurtarma kodunu güvenli bir yerde sakla. " +
            result.recovery,
        );
      location.reload();
    } catch (err) {
      el("feedback").textContent = err.message;
    } finally {
      button.disabled = false;
    }
  };
  return info.name;
}
