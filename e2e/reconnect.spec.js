import { test, expect } from "@playwright/test";
import { createApp } from "../server.js";

test("olmayan kanal genel kanalına döner, kaybolan oturum giriş ekranını açar", async ({
  page,
}) => {
  let app = await createApp(":memory:");
  const listen = (port) =>
    new Promise((resolve) => app.server.listen(port, "127.0.0.1", resolve));
  const close = () =>
    new Promise((resolve) => {
      app.io.close(resolve);
      // Restart simulation must also terminate in-flight browser HTTP requests.
      app.server.closeAllConnections();
    });
  await listen(0);
  const port = app.server.address().port;
  const url = `http://127.0.0.1:${port}`;
  try {
    // Yeniden bağlanırken tarayıcıda kalmış, artık bulunmayan kanal.
    await page.route("**/app.js", async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        body: (await response.text()).replace(
          'room = "lounge"',
          'room = "silinmis-kanal"',
        ),
      });
    });
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto(url);
    await page.locator("#name-input").fill("YenidenBaglan");
    await expect(
      page.getByRole("button", { name: "Kurtarma koduyla parola sıfırla" }),
    ).toHaveCount(0);
    await page.locator("[name=password]").fill("123456");
    await page.getByRole("tab", { name: "Hesap aç", exact: true }).click();
    await page.getByRole("button", { name: "Hesap aç" }).click();
    await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
    await expect(page.locator("#room-title")).toHaveText("genel");
    await expect(page.locator("#online-users")).toContainText("YenidenBaglan");
    await page.locator("#people-search").fill("bulunmayan-kisi");
    await expect(page.locator("#online-users")).toContainText(
      "Aramana uygun kimse bulunamadı.",
    );
    await page.locator("#people-search").fill("yeniden");
    await expect(page.locator(".online-user")).toHaveCount(1);
    await page.getByRole("button", { name: "Sohbet", exact: true }).click();
    await page.locator("#message").fill("Kanal kurtarıldı");
    await page
      .locator("#message-form")
      .evaluate((form) => form.requestSubmit());
    await expect(page.locator("#messages")).toContainText("Kanal kurtarıldı");

    await close();
    app = await createApp(":memory:");
    await listen(port);
    await expect(page.locator("#welcome")).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: "Giriş yap" })).toBeVisible();
  } finally {
    await close();
  }
});
