const $ = id => document.getElementById(id);
export function profileEditor(socket, name, notify) {
  const dialog = $("profile-dialog"), fileInput = $("profile-avatar"), save = $("save-profile");
  let avatar = "", revision = 0, processing = false, saving = false, invalid = false;
  function preview() {
    const image = $("profile-preview"), status = $("profile-status");
    image.replaceChildren();
    if (avatar) { const img = document.createElement("img"); img.src = avatar; img.alt = ""; image.append(img); }
    else image.textContent = name.slice(0, 2).toLocaleUpperCase("tr");
    image.dataset.status = status.value;
    $("profile-preview-status").textContent = status.selectedOptions[0].textContent;
    $("choose-avatar").disabled = saving;
    $("profile-status").disabled = saving;
    $("remove-avatar").disabled = saving || !avatar && !invalid;
    save.disabled = processing || saving || invalid;
  }
  $("profile-preview-name").textContent = name;
  $("edit-profile").onclick = async () => {
    if (dialog.open || saving) return;
    try {
      const value = await socket.timeout(5000).emitWithAck("profile", null);
      if (value.error) throw Error(value.error);
      revision++; avatar = value.avatar || ""; processing = saving = invalid = false;
      $("profile-status").value = value.status; fileInput.value = ""; $("profile-error").textContent = "";
      save.textContent = "Kaydet";
      preview(); dialog.showModal();
    } catch { notify("Profil açılamadı."); }
  };
  $("choose-avatar").onclick = () => fileInput.click();
  $("profile-status").onchange = preview;
  $("remove-avatar").onclick = () => {
    revision++; avatar = ""; fileInput.value = ""; invalid = processing = false;
    $("profile-error").textContent = ""; preview();
  };
  fileInput.onchange = async () => {
    const file = fileInput.files[0]; if (!file) return;
    const current = ++revision; processing = true; invalid = false; preview();
    $("profile-error").textContent = "Fotoğraf hazırlanıyor…";
    try {
      if (file.size > 5 * 1024 * 1024) throw Error("Avatar en fazla 5 MB olmalı.");
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw Error("PNG, JPG veya WebP fotoğraf seç.");
      const bitmap = await createImageBitmap(file);
      try {
        const canvas = document.createElement("canvas"); canvas.width = canvas.height = 128;
        const size = Math.min(bitmap.width, bitmap.height);
        canvas.getContext("2d").drawImage(bitmap, (bitmap.width-size)/2, (bitmap.height-size)/2, size, size, 0, 0, 128, 128);
        if (current === revision) avatar = canvas.toDataURL("image/webp", 0.82);
      } finally { bitmap.close(); }
      if (current === revision) $("profile-error").textContent = "";
    } catch (error) {
      if (current === revision) { invalid = true; $("profile-error").textContent = error.message || "Fotoğraf açılamadı."; }
    } finally { if (current === revision) { processing = false; preview(); } }
  };
  $("close-profile").onclick = () => dialog.close();
  dialog.addEventListener("close", () => { revision++; });
  dialog.addEventListener("click", event => {
    const bounds = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)) dialog.close();
  });
  $("profile-form").onsubmit = async event => {
    event.preventDefault(); if (processing || saving || invalid) return;
    const current = revision;
    saving = true; preview(); save.textContent = "Kaydediliyor…";
    try {
      const value = await socket.timeout(5000).emitWithAck("profile", { avatar, status: $("profile-status").value });
      if (value.error) throw Error(value.error);
      if (current === revision) { dialog.close(); notify("Profilin güncellendi."); }
    } catch (error) { if (current === revision) $("profile-error").textContent = error.message; }
    finally { if (current === revision || !dialog.open) { saving = false; save.textContent = "Kaydet"; preview(); } }
  };
}
