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
async function signup(page, name) {
  await page.goto("/");
  await page.getByRole("tab", { name: "Hesap aç", exact: true }).click();
  await page.locator("#name-input").fill(name); await page.locator("#account-password").fill("123456");
  await page.getByRole("button", { name: "Hesap aç", exact: true }).click();
  await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
}
test("yerleşim: renkler, sekmeler, taşma, mobil çekmece ve azaltılmış hareket", async ({ page, context }, info) => {
  const errors = []; page.on("pageerror", error => errors.push(error.message));
  await context.grantPermissions(["microphone"]);
  await signup(page, "Yerlesim");
  const palette = await page.evaluate(async () => {
    const source = await (await fetch("/style.css")).text();
    const expected = [...source.matchAll(/(--[\w-]+):\s*(#[\da-f]+);/gi)];
    const styles = getComputedStyle(document.documentElement);
    return expected.every(([, name, value]) => styles.getPropertyValue(name).trim() === value);
  });
  expect(palette).toBe(true);
  await page.locator("#show-chat").click();
  await expect(page.locator(".chat-empty")).toBeVisible();
  await page.locator("#message").fill("Düzenli bir sohbet alanı."); await page.locator("#message").press("Enter");
  for (const width of [1440, 1024, 820, 760, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const search = page.locator("#message-search");
    if (width <= 760) await page.getByRole("button", { name: "Mesajlarda ara", exact: true }).click();
    await search.fill("Düzenli"); await expect(page.locator("#messages .message:visible")).toHaveCount(1);
    await search.fill(""); if (width <= 760) await search.press("Escape");
  }
  await page.getByRole("button", { name: "Sunucular", exact: true }).click();
  await page.locator("#open-audio-settings").click();
  for (const id of ["sound-tab", "screen-tab", "profile-tab", "account-tab", "application-tab"]) {
    await page.locator("#" + id).click();
    expect(await page.locator("#audio-dialog").evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
  }
  await page.locator("#sound-tab").click(); await page.locator("#sound-tab").press("ArrowDown");
  await expect(page.locator("#screen-settings")).toBeVisible();
  await page.locator("#settings-quality").selectOption("1080"); await expect(page.locator("#quality")).toHaveValue("1080");
  await page.locator("#sound-tab").click(); await page.locator("#settings-noise").uncheck(); await expect(page.locator("#noise")).not.toBeChecked();
  await page.locator("#close-audio-settings").click();
  await page.getByRole("button", { name: "Ses", exact: true }).click(); await page.locator("#join-voice").click();
  await expect(page.locator(".call-dock")).toBeVisible();
  await page.getByRole("button", { name: "Sohbet", exact: true }).click();
  await expect(page.locator(".call-dock")).toBeVisible();
  await page.locator(".call-controls").getByRole("button", { name: "Mikrofonu kapat", exact: true }).click();
  await expect(page.locator("#mute")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".call-controls").getByRole("button", { name: "Mikrofonu aç", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: info.outputPath("mobile-bottom-sheet.png"), animations: "disabled" });
  await page.locator(".call-controls").getByRole("button", { name: "Ayrıl", exact: true }).click();
  await expect(page.locator(".call-dock")).not.toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: info.outputPath("desktop-layout.png"), animations: "disabled" });
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await page.locator(".message").evaluate(row => getComputedStyle(row).animationName)).toBe("none");
  expect(errors).toEqual([]);
});
test("profil popover arka planı kilitlemez ve yayın sahnesi mobilde erişilir", async ({ page, browser, baseURL }, info) => {
  const other = await browser.newContext(), peer = await other.newPage();
  try {
    await peer.goto(baseURL); await signup(peer, "DigerKisi"); await signup(page, "Popover");
    await page.locator("#online-users").getByRole("button", { name: "DigerKisi kullanıcı işlemleri", exact: true }).click();
    await expect(page.locator("#person-dialog")).toBeVisible();
    expect(await page.locator("#person-dialog").evaluate(dialog => dialog.matches(":modal"))).toBe(false);
    const slider = page.getByLabel("Kullanıcı ses seviyesi", { exact: true });
    await slider.fill("180"); await expect(page.locator("#person-dialog output")).toHaveText("180%");
    await page.locator(".person-quick-actions").getByRole("button", { name: "Diğer", exact: true }).click();
    await expect(page.getByRole("button", { name: "Kullanıcı ID’sini kopyala", exact: true })).toBeVisible();
    await page.locator(".person-quick-actions").getByRole("button", { name: "Diğer", exact: true }).click();
    await expect(page.getByRole("button", { name: "Kullanıcı ID’sini kopyala", exact: true })).not.toBeVisible();
    await page.screenshot({ path: info.outputPath("profile-popover.png"), animations: "disabled" });
    await page.keyboard.press("Escape"); await expect(page.locator("#person-dialog")).not.toBeVisible();
    await page.evaluate(() => {
      const card = document.createElement("section"); card.className = "screen-card watching";
      const heading = document.createElement("strong"); heading.textContent = "Örnek yayın sahnesi";
      const video = document.createElement("video"); video.style.aspectRatio = "16 / 9"; card.append(heading, video);
      document.getElementById("screens").append(card);
    });
    await expect(page.locator(".shell")).toHaveClass(/stage-view/);
    await expect(page.locator(".share-stage")).toBeVisible();
    await page.screenshot({ path: info.outputPath("desktop-stage.png"), animations: "disabled" });
    await page.getByRole("button", { name: "Sohbete dön", exact: true }).click();
    await expect(page.locator(".share-stage")).not.toBeVisible(); await expect(page.locator("#people-view")).toBeVisible();
    await page.getByRole("button", { name: "Yayına dön", exact: true }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Ses", exact: true }).click();
    await expect(page.locator("#voice-panel .share-stage")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("button", { name: "Sohbet", exact: true }).click();
    await expect(page.locator("#conversation-panel .share-stage")).toBeVisible();
  } finally { await other.close(); }
});
test("geçmiş yüklenirken iskelet ve bağlantı durum şeridi", async ({ page }) => {
  await page.route("**/socket.io/socket.io.js", async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: await response.text() + `
      const createSocket = window.io;
      window.io = (...args) => {
        const socket = createSocket(...args), emit = socket.emit.bind(socket);
        socket.emit = (event, ...values) => {
          if (event === "join") {
            const callback = values.pop(); values.push((...result) => { window.finishHistory = () => callback(...result); });
          }
          return emit(event, ...values);
        };
        return socket;
      };` });
  });
  await signup(page, "Yukleniyor"); await page.locator("#show-chat").click();
  await expect(page.locator("#messages")).toHaveAttribute("aria-busy", "true");
  await expect(page.locator(".message-skeleton")).toHaveCount(3);
  await expect.poll(() => page.evaluate(() => typeof window.finishHistory)).toBe("function");
  await page.evaluate(() => window.finishHistory());
  await expect(page.locator("#messages")).toHaveAttribute("aria-busy", "false");
  await expect(page.locator(".message-skeleton")).toHaveCount(0); await expect(page.locator(".chat-empty")).toBeVisible();
  await page.evaluate(() => { document.getElementById("connection").textContent = "Yeniden bağlanıyor…"; });
  await expect(page.locator(".reconnect-strip")).toBeVisible();
  await page.evaluate(() => { document.getElementById("connection").textContent = "Çevrimiçi"; });
  await expect(page.locator(".reconnect-strip")).not.toBeVisible();
});
test("ses kaydırıcıları, mikrofon göstergesi ve bildirim satırı hizalanır", async ({ page, context }, info) => {
  await context.grantPermissions(["microphone"]);
  await signup(page, "AyarDuzeni"); await page.locator("#open-audio-settings").click();
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 900 }); await page.locator("#sound-tab").click();
    for (const id of ["input-volume", "output-volume"]) {
      for (const value of [0, 100, 200]) {
        await page.locator("#" + id).fill(String(value));
        await expect(page.locator("#" + id + "-value")).toHaveText(value + "%");
        await expect(page.locator("#" + id)).toHaveAttribute("aria-valuetext", value + "%");
        expect(await page.locator("#" + id).evaluate(input => input.style.getPropertyValue("--range-progress"))).toBe(value / 2 + "%");
      }
    }
    expect(await page.locator("#microphone-meter").evaluate(meter => meter.getBoundingClientRect().height)).toBe(12);
    expect(await page.locator("#audio-dialog").evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
    if (width === 1280) {
      await page.locator("#test-microphone").click();
      await expect.poll(() => page.locator("#microphone-meter").evaluate(meter => meter.value)).toBeGreaterThan(0);
      await page.screenshot({ path: info.outputPath("sound-settings-desktop.png"), animations: "disabled" });
      await page.locator("#test-microphone").click();
    }
    await page.locator("#profile-tab").click();
    expect(await page.locator("#mention-notifications").evaluate(input => {
      const label = input.closest("label"), text = document.createRange(); text.selectNodeContents(label.lastChild);
      const a = input.getBoundingClientRect(), b = text.getBoundingClientRect();
      return b.left - a.right < 20 && b.left >= a.right && a.top < b.bottom && a.bottom > b.top;
    })).toBe(true);
    await page.screenshot({ path: info.outputPath("profile-settings-" + width + ".png"), animations: "disabled" });
  }
});
