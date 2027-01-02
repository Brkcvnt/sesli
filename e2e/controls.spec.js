import { test, expect } from "@playwright/test";

test("profil kaydırıcısı gerçek çıkış sesini değiştirir ve otomatik oynatma sonrası toparlanır", async ({ page }) => {
  await page.goto("/gizlilik.html");
  await page.evaluate(async () => {
    document.body.innerHTML = '<dialog id="person-dialog"></dialog>';
    const { audioPreferences, audioRouter } = await import("/audio-preferences.js");
    const { userMenu } = await import("/user-menu.js");
    const preferences = audioPreferences("GainTest"), router = audioRouter(preferences, () => {});
    const context = new AudioContext(); await context.resume();
    const oscillator = context.createOscillator(), quiet = context.createGain(), input = context.createMediaStreamDestination();
    quiet.gain.value = 0.1; oscillator.connect(quiet).connect(input); oscillator.start();
    const play = HTMLMediaElement.prototype.play;
    let blocked = true;
    HTMLMediaElement.prototype.play = function () {
      return blocked && this.classList.contains("voice-output") ? Promise.reject(new DOMException("test", "NotAllowedError")) : play.call(this);
    };
    await router.attach("peer", "temporary-id", input.stream, "voice").catch(() => {});
    blocked = false; await router.resume(); HTMLMediaElement.prototype.play = play;
    router.update("peer", "voice", { name: "Speaker" });
    const analyser = context.createAnalyser(), silent = context.createGain(); silent.gain.value = 0;
    context.createMediaStreamSource(document.querySelector(".voice-output").srcObject).connect(analyser).connect(silent).connect(context.destination);
    const samples = new Float32Array(analyser.fftSize);
    window.energy = async () => {
      await new Promise(resolve => setTimeout(resolve, 250)); analyser.getFloatTimeDomainData(samples);
      return Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
    };
    const menu = userMenu({
      socket: { timeout: () => ({ emitWithAck: async () => ({ name: "Speaker", id: "Speaker", status: "online", role: "member" }) }) },
      username: "GainTest", state: () => ({ server: "community" }), social: () => ({ friends: [], incoming: [], outgoing: [], blocked: [] }),
      preferences, applyAudio: () => router.refresh(), socialAction: async () => {}, toast() {}, mention() {}, message() {},
    });
    await menu("Speaker");
    window.closeGainTest = () => { router.close(); oscillator.stop(); context.close(); };
  });
  const energy = () => page.evaluate(() => window.energy());
  const initial = 0.1 / Math.SQRT2;
  await expect.poll(energy).toBeCloseTo(initial, 2);
  const slider = page.getByLabel("Kullanıcı ses seviyesi", { exact: true });
  await slider.focus(); await slider.press("Home"); expect(await energy()).toBeLessThan(0.001);
  await slider.press("End"); await expect.poll(async () => await energy() / initial).toBeCloseTo(2, 1);
  await slider.press("Home");
  for (let i = 0; i < 50; i++) await slider.press("ArrowRight");
  await expect.poll(async () => await energy() / initial).toBeCloseTo(0.5, 1);
  await expect(slider).toHaveAttribute("aria-valuetext", "50%");
  await page.getByLabel("Sustur · yalnızca bende", { exact: true }).check();
  expect(await energy()).toBeLessThan(0.001);
  expect(await page.evaluate(async () => (await import("/audio-preferences.js")).audioPreferences("GainTest").person("Speaker").volume)).toBe(0.5);
  await page.evaluate(() => window.closeGainTest());
});

test("ses kontrol simgelerinin tıklama alanı ve mobil yerleşimi", async ({ page, context }, info) => {
  await context.grantPermissions(["microphone"]);
  await page.goto("/");
  await page.getByRole("tab", { name: "Hesap aç", exact: true }).click();
  await page.locator("#name-input").fill("Control" + Date.now());
  await page.locator("#account-password").fill("123456");
  await page.getByRole("button", { name: "Hesap aç", exact: true }).click();
  await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
  await page.locator("#rooms .room").filter({ hasText: "Sohbet Salonu" }).click();
  await expect(page.locator("#mute")).toBeVisible();
  await expect(page.locator("#mute svg")).toBeVisible();
  for (const id of ["mute", "deafen", "edit-profile", "open-audio-settings"]) {
    const box = await page.locator("#" + id).boundingBox(); expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44);
    expect(await page.locator("#" + id).evaluate(element => {
      const b = element.getBoundingClientRect(); return element.contains(document.elementFromPoint(b.left + 4, b.top + 4));
    })).toBe(true);
  }
  await page.locator("#mute svg").click(); await expect(page.locator("#mute")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#mute")).toHaveAccessibleName("Mikrofonu aç");
  await page.locator("#deafen svg").click(); await expect(page.locator("#deafen")).toHaveAccessibleName("Sesi aç");
  await page.screenshot({ path: info.outputPath("controls-desktop.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Ses", exact: true }).click();
  const dock = page.locator(".call-dock");
  await expect(dock).toBeVisible();
  await expect(dock.getByRole("button", { name: "Mikrofonu aç", exact: true })).toBeVisible();
  await dock.getByRole("button", { name: "Mikrofonu aç", exact: true }).click();
  await expect(dock.getByRole("button", { name: "Mikrofonu kapat", exact: true })).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("controls-mobile.png") });
  await page.locator(".call-dock .danger").click();
});

test("yönetim paneli yalnızca sunucunun izin verdiği hesaba görünür", async ({ page }, info) => {
  let allowed = false;
  await page.route("**/api/admin/access", route => route.fulfill({ json: { allowed } }));
  await page.route(/\/api\/admin\?search=/, route => route.fulfill({ json: { owner: "admin", accounts: [{ name: "admin", status: "online", suspended: 0 }, { name: "TestUyesi", status: "online", suspended: 0 }], servers: [], rooms: [] } }));
  await page.goto("/gizlilik.html");
  await page.evaluate(async () => {
    const aside = document.createElement("aside"); aside.className = "sidebar-body"; document.body.append(aside);
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "/layout.css";
    const loaded = new Promise(resolve => css.onload = resolve); document.head.append(css); await loaded;
    await (await import("/admin-panel.js")).adminPanel();
  });
  await expect(page.locator("#open-admin")).toHaveCount(0);
  allowed = true;
  await page.evaluate(async () => await (await import("/admin-panel.js")).adminPanel());
  await page.getByRole("button", { name: "Yetkili modu", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Yetkili modu" })).toBeVisible();
  await expect(page.locator(".admin-row").filter({ hasText: "Uygulama sahibi" })).toContainText("admin");
  await expect(page.locator(".admin-row").filter({ hasText: "Uygulama sahibi" }).getByRole("button")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("admin-desktop.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.locator(".admin-dialog").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.getByRole("button", { name: "Kapat", exact: true }).click();
});
