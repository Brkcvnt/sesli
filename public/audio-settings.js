import { createMicrophone } from "./audio.js";

export function audioSettings(preferences, router, currentMicrophone, noiseEnabled) {
  const $ = id => document.getElementById(id), dialog = $("audio-dialog"), value = preferences.value;
  let test, controller, timer;
  const status = message => $("audio-feedback").textContent = message;
  async function devices() {
    const list = await navigator.mediaDevices.enumerateDevices();
    for (const [id, kind, saved] of [["audio-input", "audioinput", value.inputId], ["audio-output", "audiooutput", value.outputId]]) {
      const select = $(id); select.replaceChildren(new Option("Sistem varsayılanı", ""));
      const items = list.filter(device => device.kind === kind && device.deviceId !== "default");
      items.forEach((device, index) => select.add(new Option(device.label || (kind === "audioinput" ? "Mikrofon " : "Ses çıkışı ") + (index + 1), device.deviceId)));
      if (saved && !items.some(device => device.deviceId === saved)) {
        const missing = new Option(items.some(device => device.label) ? "Kaydedilen cihaz · şu an bulunamadı" : "Kaydedilen cihaz · izinden sonra doğrulanır", saved);
        missing.disabled = true; select.add(missing);
      }
      select.value = [...select.options].some(option => option.value === saved) ? saved : "";
    }
    $("audio-output").disabled = !HTMLMediaElement.prototype.setSinkId;
    $("output-support").textContent = $("audio-output").disabled ? "Bu ortamda ses çıkışını işletim sisteminden seç. Android’de görüşme içindeki Ses çıkışını seç düğmesini kullan." : "Seçimin yalnızca bu hesabın bu cihazdaki ses çıkışını değiştirir.";
  }
  $("audio-input").onchange = async event => {
    const id = event.target.value;
    try { await (currentMicrophone() || test)?.device(id); value.inputId = id; preferences.save(); status("Mikrofon seçimi kaydedildi."); }
    catch (error) { event.target.value = value.inputId; status(error.message); }
  };
  $("audio-output").onchange = async event => {
    try { await router.output(event.target.value); value.outputId = event.target.value; preferences.save(); status("Ses çıkışı kaydedildi."); }
    catch (error) { event.target.value = value.outputId; status(error.message); }
  };
  for (const [id, key] of [["input-volume", "inputVolume"], ["output-volume", "outputVolume"]]) {
    $(id).value = Math.round(value[key] * 100); $(id + "-value").textContent = $(id).value + "%";
    const paint = () => {
      $(id).style.setProperty("--range-progress", Number($(id).value) / 2 + "%");
      $(id).setAttribute("aria-valuetext", $(id).value + "%");
    };
    paint();
    $(id).oninput = event => {
      paint();
      value[key] = Number(event.target.value) / 100; $(id + "-value").textContent = event.target.value + "%";
      if (key === "inputVolume") (currentMicrophone() || test)?.volume(value[key]); else router.refresh();
      preferences.save();
    };
  }
  function stopTest() {
    clearInterval(timer); timer = null; controller?.abort(); controller = null; test?.stop(); test = null;
    $("microphone-meter").value = 0; $("test-microphone").textContent = "Mikrofonu test et";
  }
  $("test-microphone").onclick = async () => {
    if (timer || controller) return stopTest();
    const request = new AbortController(); controller = request;
    $("test-microphone").disabled = true;
    try {
      const media = currentMicrophone() || await createMicrophone(noiseEnabled(), request.signal, value);
      if (request.signal.aborted || !dialog.open) { if (media !== currentMicrophone()) media.stop(); return; }
      if (media !== currentMicrophone()) test = media;
      if (media.deviceFallback) { value.inputId = ""; preferences.save(); }
      await devices(); status("Konuş; çubuk mikrofon seviyeni gösterir. Sesin hoparlöre verilmez.");
      $("test-microphone").textContent = "Testi durdur";
      const samples = new Float32Array(media.analyser.fftSize);
      timer = setInterval(() => {
        media.analyser.getFloatTimeDomainData(samples);
        $("microphone-meter").value = Math.min(1, Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length) * 4);
      }, 80);
    } catch (error) { if (!request.signal.aborted) status(error.message); stopTest(); }
    finally { $("test-microphone").disabled = false; }
  };
  $("open-audio-settings").onclick = async () => {
    status(""); $("sound-tab").click(); dialog.showModal();
    try { await devices(); } catch { status("Ses aygıtları listelenemedi. HTTPS ve mikrofon izinlerini kontrol et."); }
  };
  $("close-audio-settings").onclick = () => { stopTest(); dialog.close(); };
  dialog.addEventListener("cancel", stopTest);
  dialog.addEventListener("close", stopTest);
  navigator.mediaDevices?.addEventListener("devicechange", async () => {
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      if (!currentMicrophone() && !test) { if (dialog.open) await devices(); return; }
      if (!list.some(device => device.kind === "audioinput" && device.label)) return;
      if (value.inputId && !list.some(device => device.kind === "audioinput" && device.deviceId === value.inputId)) {
        await (currentMicrophone() || test)?.device(""); value.inputId = ""; preferences.save();
      }
      if (value.outputId && !list.some(device => device.kind === "audiooutput" && device.deviceId === value.outputId)) {
        await router.output(""); value.outputId = ""; preferences.save();
      }
      if (dialog.open) await devices();
    } catch (error) { if (dialog.open) status(error.message); }
  });
  const tabs = [...dialog.querySelectorAll(".settings-tabs [role=tab]")];
  for (const [index, tab] of tabs.entries()) {
    tab.onclick = () => {
      stopTest();
      for (const item of tabs) { item.setAttribute("aria-selected", String(item === tab)); item.tabIndex = item === tab ? 0 : -1; }
      for (const panel of dialog.querySelectorAll("[role=tabpanel]")) panel.hidden = panel.id !== tab.getAttribute("aria-controls");
    };
    tab.onkeydown = event => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const next = tabs[event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + (["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : -1) + tabs.length) % tabs.length];
      next.click(); next.focus();
    };
  }
}
