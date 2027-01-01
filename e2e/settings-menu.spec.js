import { test as base, expect } from "@playwright/test";
import { createApp } from "../server.js";

const test = base.extend({
  baseURL: async ({}, use) => {
    const app = await createApp(":memory:");
    await new Promise(resolve => app.server.listen(0, "127.0.0.1", resolve));
    try { await use("http://127.0.0.1:" + app.server.address().port); }
    finally { await new Promise(resolve => app.io.close(resolve)); }
  },
});

test("profil fotoğrafı oranı ve açılır emoji tepkileri", async ({ page }, testInfo) => {
  const name = "Profil" + Date.now();
  await page.goto("/");
  await page.getByRole("tab", { name: "Hesap aç", exact: true }).click();
  await page.locator("#name-input").fill(name); await page.locator("#account-password").fill("123456");
  await page.getByRole("button", { name: "Hesap aç", exact: true }).click();
  await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
  const cueLengths = await page.evaluate(async () => {
    const context = new AudioContext();
    try {
      return await Promise.all(["join", "leave"].map(async kind => {
        const response = await fetch("/sounds/voice-" + kind + ".wav");
        const buffer = await context.decodeAudioData(await response.arrayBuffer());
        return buffer.duration;
      }));
    } finally { await context.close(); }
  });
  expect(cueLengths).toEqual([0.8, 0.8]);
  await page.locator("#edit-profile").click();
  await expect(page.locator("#profile-dialog")).toBeVisible();
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = 300; canvas.height = 100;
    const context = canvas.getContext("2d"); context.fillStyle = "red"; context.fillRect(0, 0, 300, 100);
    context.fillStyle = "blue"; context.fillRect(100, 0, 100, 100); return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.locator("#profile-avatar").setInputFiles({ name: "avatar.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await page.locator("#profile-status").selectOption("dnd");
  await page.locator("#profile-form").getByRole("button", { name: "Kaydet", exact: true }).click();
  await expect(page.locator("#profile-dialog")).not.toBeVisible();
  await expect(page.locator("#connection")).toHaveText("Rahatsız etmeyin");
  expect(await page.locator("#my-avatar").evaluate(avatar => getComputedStyle(avatar, "::after").backgroundColor)).toBe("rgb(236, 92, 104)");
  await page.reload();
  await expect(page.locator("#connection")).toHaveText("Rahatsız etmeyin");
  await page.locator("#online-users").getByRole("button", { name: name + " kullanıcı işlemleri", exact: true }).click();
  await page.locator("#person-dialog").getByRole("button", { name: "Profil", exact: true }).click();
  await expect(page.locator("#person-card .profile-card-handle")).toHaveText("@" + name);
  await expect(page.locator("#person-card .profile-role")).toHaveText("Moderatör");
  const pixel = await page.locator(".profile-card-avatar img").evaluate(async image => {
    await image.decode(); const canvas = document.createElement("canvas"); canvas.width = canvas.height = 128;
    const context = canvas.getContext("2d"); context.drawImage(image, 0, 0); return [...context.getImageData(5, 64, 1, 1).data];
  });
  expect(pixel[0]).toBeLessThan(8); expect(pixel[1]).toBeLessThan(8); expect(pixel[2]).toBeGreaterThan(247); expect(pixel[3]).toBe(255);
  await page.screenshot({ path: testInfo.outputPath("profile-card.png"), animations: "disabled" });
  await page.locator("#person-card").getByRole("button", { name: "Profili düzenle", exact: true }).click();
  await expect(page.locator("#profile-dialog")).toBeVisible(); await page.locator("#close-profile").click();
  await page.locator("#show-chat").click(); await page.locator("#message").fill("Tepki menüsü"); await page.locator("#message").press("Enter");
  const message = page.locator("#messages .message").filter({ hasText: "Tepki menüsü" });
  await expect(message.locator(".reaction-picker")).not.toBeVisible();
  await message.getByRole("button", { name: "Tepki ekle", exact: true }).click();
  await expect(message.locator(".reaction-picker")).toBeVisible();
  await page.keyboard.press("Escape"); await expect(message.locator(".reaction-picker")).not.toBeVisible();
  await message.getByRole("button", { name: "Tepki ekle", exact: true }).click();
  await message.getByRole("button", { name: "👍 tepkisi", exact: true }).click();
  await expect(message.locator(".reaction-count")).toHaveText("👍 1");
  await expect(message.locator(".reaction-picker")).not.toBeVisible();
  await page.setViewportSize({ width: 320, height: 700 });
  await message.getByRole("button", { name: "Tepki ekle", exact: true }).click();
  const bounds = await message.locator(".reaction-picker").boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  await page.screenshot({ path: testInfo.outputPath("reaction-menu.png"), animations: "disabled" });
  await page.mouse.click(2, 2); await expect(message.locator(".reaction-picker")).not.toBeVisible();
});

test("küçük ayarlar menüsü, hesap sekmesi ve parola değiştirme", async ({ page }, testInfo) => {
  const name = "Ayar" + Date.now();
  await page.goto("/");
  await page.getByRole("tab", { name: "Hesap aç", exact: true }).click();
  await page.locator("#name-input").fill(name);
  await page.locator("#account-password").fill("123456");
  await page.getByRole("button", { name: "Hesap aç", exact: true }).click();
  await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.locator("#online-users").getByRole("button", { name: name + " kullanıcı işlemleri", exact: true }).click();
    const menu = page.locator("#person-dialog");
    await expect(menu).toBeVisible();
    await menu.locator("h2").click();
    await expect(menu).toBeVisible();
    const bounds = await menu.boundingBox();
    const inside = { x: bounds.x + 10, y: bounds.y + 10 };
    await page.mouse.move(inside.x, inside.y); await page.mouse.down();
    await page.mouse.move(2, 2); await page.mouse.up();
    await expect(menu).toBeVisible();
    await page.mouse.click(2, 2);
    await expect(menu).not.toBeVisible();
  }
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.locator("#open-audio-settings").click();
  await expect(page.locator("#sound-settings")).toBeVisible();
  await expect(page.locator("#account-password")).not.toBeVisible();
  await page.getByRole("tab", { name: "Güvenlik", exact: true }).click();
  await expect(page.locator("#account-settings")).toBeVisible();
  expect(await page.locator("#account-password").evaluate(input => input.nextElementSibling.htmlFor)).toBe("next-password");
  await page.locator("#account-password").fill("123456");
  await page.locator("#next-password").fill("654321");
  await page.getByRole("tab", { name: "Güvenlik", exact: true }).press("ArrowRight");
  await expect(page.locator("#about-settings")).toBeVisible();
  await page.locator("#close-audio-settings").click();
  await expect(page.locator("#account-password")).toHaveValue("");
  await expect(page.locator("#next-password")).toHaveValue("");
  await page.locator("#open-audio-settings").click();
  await page.getByRole("tab", { name: "Güvenlik", exact: true }).click();
  await expect(page.locator("#account-settings")).toBeVisible();
  await expect(page.locator("#account-tab")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#sound-tab")).toHaveAttribute("aria-selected", "false");
  await page.screenshot({ path: testInfo.outputPath("settings-desktop.png"), animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.locator("#audio-dialog").evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("settings-mobile.png"), animations: "disabled" });
  await page.locator("#account-password").fill("123456");
  await page.locator("#next-password").fill("654321");
  await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "Parolayı değiştir", exact: true }).click()]);
  await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
  await page.getByRole("button", { name: "Sunucular", exact: true }).click();
  await page.locator("#open-audio-settings").click();
  await page.getByRole("tab", { name: "Güvenlik", exact: true }).click();
  await page.getByRole("button", { name: "Çıkış yap", exact: true }).click();
  await page.locator("#name-input").fill(name);
  await page.locator("#account-password").fill("654321");
  await page.getByRole("button", { name: "Giriş yap", exact: true }).click();
  await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
});

test("kullanıcı menüsü yetkileri, kişisel ses ayarları, cihaz testi ve özel kategori", async ({ browser }, testInfo) => {
  const ownerContext = await browser.newContext({ permissions: ["microphone"] }), memberContext = await browser.newContext({ permissions: ["microphone"] });
  const owner = await ownerContext.newPage(), member = await memberContext.newPage();
  const names = ["Tasarim" + Date.now(), "SesUye" + Date.now()];
  try {
    for (const [page, name] of [[owner, names[0]], [member, names[1]]]) {
      await page.addInitScript(() => {
        const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        window.testTracks = [];
        navigator.mediaDevices.getUserMedia = async options => { const stream = await original(options); window.testTracks.push(...stream.getTracks()); return stream; };
      });
      await page.goto("/");
      await page.getByRole("tab", { name: "Hesap aç", exact: true }).click();
      await page.locator("#name-input").fill(name); await page.locator("#account-password").fill("123456");
      await page.getByRole("button", { name: "Hesap aç", exact: true }).click();
      await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
    }
    await owner.locator("#new-server").click(); await owner.locator("#server-input").fill("Arayüz Ekibi");
    await owner.locator("#server-form").getByRole("button", { name: "Oluştur", exact: true }).click();
    await expect(owner.locator("#server-name")).toHaveText("Arayüz Ekibi");
    await member.goto(await owner.locator("#invite").getAttribute("href"));
    await expect(member.locator("#server-name")).toHaveText("Arayüz Ekibi");
    await member.locator("#online-users").getByRole("button", { name: names[0] + " kullanıcı işlemleri", exact: true }).click({ button: "right" });
    await expect(member.locator("#person-dialog")).toBeVisible();
    await expect(member.getByLabel("Sunucuda sustur", { exact: true })).toHaveCount(0);
    const personVolume = member.getByLabel("Kullanıcı ses seviyesi", { exact: true });
    await personVolume.evaluate(input => { input.value = "175"; input.dispatchEvent(new Event("input", { bubbles: true })); });
    await member.getByLabel("Sustur · yalnızca bende", { exact: true }).check();
    await member.locator("#person-close").click();
    await owner.locator("#online-users").getByRole("button", { name: names[1] + " kullanıcı işlemleri", exact: true }).click();
    await expect(owner.getByLabel("Sunucuda sustur", { exact: true })).toBeVisible();
    await expect(owner.getByText("Roller", { exact: true })).toBeVisible();
    await owner.locator("#person-close").click();
    await owner.locator("#manage-roles").click(); await owner.locator("#role-name").fill(names[1]); await owner.locator("#role-value").selectOption("moderator");
    await owner.locator("#roles-form").getByRole("button", { name: "Kaydet", exact: true }).click();
    await expect(member.locator("#manage-bans")).toBeVisible();
    await member.locator("#online-users").getByRole("button", { name: names[0] + " kullanıcı işlemleri", exact: true }).click();
    await expect(member.locator("#person-dialog")).toBeVisible();
    await owner.locator("#manage-roles").click(); await owner.locator("#role-name").fill(names[1]); await owner.locator("#role-value").selectOption("member");
    await owner.locator("#roles-form").getByRole("button", { name: "Kaydet", exact: true }).click();
    await expect(member.locator("#person-dialog")).not.toBeVisible();
    await member.locator(".audio-settings > summary").click(); await member.locator("#noise").uncheck();
    await member.locator("#open-audio-settings").click();
    for (const [id, value] of [["input-volume", "125"], ["output-volume", "75"]]) await member.locator("#" + id).evaluate((input, value) => { input.value = value; input.dispatchEvent(new Event("input", { bubbles: true })); }, value);
    await member.locator("#test-microphone").click();
    await expect.poll(() => member.locator("#microphone-meter").evaluate(meter => meter.value)).toBeGreaterThan(0);
    await expect(member.locator("#audio-input option")).not.toHaveCount(0);
    const device = await member.locator("#audio-input option").last().getAttribute("value");
    await member.locator("#audio-input").selectOption(device);
    await expect(member.locator("#audio-feedback")).toContainText("Mikrofon seçimi kaydedildi");
    await member.locator("#close-audio-settings").click();
    await expect.poll(() => member.evaluate(() => window.testTracks.length > 0 && window.testTracks.every(track => track.readyState === "ended"))).toBe(true);
    await member.reload(); await expect(member.locator("#connection")).toHaveText("Çevrimiçi");
    await member.locator("#open-audio-settings").click();
    await expect(member.locator("#input-volume")).toHaveValue("125"); await expect(member.locator("#output-volume")).toHaveValue("75");
    await expect(member.locator("#audio-input")).toHaveValue(device);
    await member.evaluate(() => {
      const original = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices);
      navigator.mediaDevices.enumerateDevices = async () => [...await original(), { kind: "audioinput", deviceId: "test-hotplug", label: "Yeni mikrofon", groupId: "test" }];
      navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
    });
    await expect(member.locator('#audio-input option[value="test-hotplug"]')).toHaveText("Yeni mikrofon");
    if (await member.locator("#audio-output").isEnabled()) {
      await member.locator("#audio-output").selectOption("");
      await expect(member.locator("#audio-feedback")).toContainText("Ses çıkışı kaydedildi");
    }
    await member.getByRole("tab", { name: "Güncellemeler", exact: true }).click();
    await expect(member.locator("#about-settings")).toContainText("Brkcvnt"); await expect(member.locator("#about-settings")).toContainText("Xantheos");
    await member.locator("#close-audio-settings").click();
    await member.locator("#online-users").getByRole("button", { name: names[0] + " kullanıcı işlemleri", exact: true }).click();
    await expect(personVolume).toHaveValue("175"); await expect(member.getByLabel("Sustur · yalnızca bende", { exact: true })).toBeChecked();
    await member.locator("#person-close").click();
    await owner.locator("#open-audio-settings").click(); await expect(owner.locator("#input-volume")).toHaveValue("100"); await owner.locator("#close-audio-settings").click();
    owner.once("dialog", dialog => dialog.accept("yonetim-ui")); await owner.getByTitle("Metin kanalı oluştur", { exact: true }).click();
    await owner.getByRole("button", { name: "yonetim-ui kanal ayarları", exact: true }).click();
    await owner.locator("#channel-category").fill("Ekip"); await owner.locator("#channel-private").check();
    await owner.locator("#channel-form").getByRole("button", { name: "Kaydet", exact: true }).click();
    await expect(member.locator("#rooms .room").filter({ hasText: "yonetim-ui" })).toBeDisabled();
    await member.locator("#rooms summary").filter({ hasText: /^Ekip$/ }).click();
    await member.reload(); await expect(member.locator("#connection")).toHaveText("Çevrimiçi");
    await expect(member.locator("#rooms summary").filter({ hasText: /^Ekip$/ }).locator("..")).not.toHaveAttribute("open", "");
    await owner.screenshot({ path: testInfo.outputPath("desktop.png"), fullPage: true });
    await member.setViewportSize({ width: 390, height: 844 });
    await member.locator("#online-users").getByRole("button", { name: names[0] + " kullanıcı işlemleri", exact: true }).click();
    await expect(member.locator("#person-dialog")).toBeVisible();
    expect(await member.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await member.screenshot({ path: testInfo.outputPath("mobile-menu.png"), fullPage: true });
  } finally { await ownerContext.close(); await memberContext.close(); }
});

test("mikrofon giriş kazancı gerçek ses akışını değiştirir", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const { createMicrophone } = await import("/audio.js");
    const context = new AudioContext(); await context.resume();
    const buffer = context.createBuffer(1, 48000, 48000); buffer.getChannelData(0).fill(0.1);
    const source = context.createBufferSource(); source.buffer = buffer; source.loop = true;
    const input = context.createMediaStreamDestination(); source.connect(input); source.start();
    const original = navigator.mediaDevices.getUserMedia;
    input.stream.getAudioTracks()[0].applyConstraints = async () => {};
    navigator.mediaDevices.getUserMedia = async () => input.stream;
    const microphone = await createMicrophone(false, undefined, { inputVolume: 1 });
    try {
      const samples = new Float32Array(microphone.analyser.fftSize);
      const energy = async () => { await new Promise(resolve => setTimeout(resolve, 250)); microphone.analyser.getFloatTimeDomainData(samples); return samples.reduce((sum, sample) => sum + sample * sample, 0); };
      const initial = await energy(); microphone.volume(0); const silence = await energy(); microphone.volume(2); const loud = await energy();
      return { initial, silence, loud };
    } finally { microphone.stop(); navigator.mediaDevices.getUserMedia = original; await context.close(); }
  });
  expect(result.initial).toBeGreaterThan(0); expect(result.silence).toBe(0); expect(result.loud).toBeGreaterThan(result.initial);
});

test("kişisel 0–200% ses kazancı ve ana çıkış kazancı gerçek akışta uygulanır", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const { audioPreferences, audioRouter } = await import("/audio-preferences.js");
    const preferences = audioPreferences("SesTesti"), router = audioRouter(preferences, () => {});
    const context = new AudioContext(); await context.resume();
    const buffer = context.createBuffer(1, 48000, 48000); buffer.getChannelData(0).fill(0.1);
    const source = context.createBufferSource(); source.buffer = buffer; source.loop = true;
    const input = context.createMediaStreamDestination(); source.connect(input); source.start();
    try {
      await router.attach("peer", "Katilimci", input.stream, "voice");
      const analyser = context.createAnalyser(), silence = context.createGain(); silence.gain.value = 0;
      context.createMediaStreamSource(document.querySelector("audio.voice-output").srcObject).connect(analyser).connect(silence).connect(context.destination);
      const samples = new Float32Array(analyser.fftSize);
      const energy = async () => { await new Promise(resolve => setTimeout(resolve, 200)); analyser.getFloatTimeDomainData(samples); return Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length); };
      const initial = await energy(); preferences.person("Katilimci").volume = 0; router.refresh(); const muted = await energy();
      preferences.person("Katilimci").volume = 2; router.refresh(); const loud = await energy();
      preferences.value.outputVolume = 0.5; preferences.save(); router.refresh(); const master = await energy();
      return { initial, muted, loud, master, remembered: audioPreferences("SesTesti").person("Katilimci").volume, other: audioPreferences("DigerHesap").person("Katilimci").volume };
    } finally { router.close(); await context.close(); }
  });
  expect(result.initial).toBeGreaterThan(0.05); expect(result.muted).toBe(0);
  expect(result.loud / result.initial).toBeCloseTo(2, 1); expect(result.master / result.initial).toBeCloseTo(1, 1);
  expect(result.remembered).toBe(2); expect(result.other).toBe(1);
});
