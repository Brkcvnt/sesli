import { test, expect } from "@playwright/test";
import { createApp } from "../server.js";

test("arkadaş eklenir, istek kabul edilir ve sunucu daveti onaylanır", async ({
  browser,
}) => {
  const { server, io } = await createApp(":memory:");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const aContext = await browser.newContext(),
    bContext = await browser.newContext();
  try {
    const a = await aContext.newPage(),
      b = await bContext.newPage();
    for (const [page, name] of [
      [a, "Burak"],
      [b, "Mert"],
    ]) {
      await page.goto(url);
      await page.locator("#name-input").fill(name);
      await page.locator("[name=password]").fill("123456");
      await page.getByRole("tab", { name: "Hesap aç", exact: true }).click();
      await page.getByRole("button", { name: "Hesap aç", exact: true }).click();
      await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
      await page.locator("#show-friends").click();
    }
    await a.getByLabel("Kullanıcı adıyla arkadaş ekle").fill("Mert");
    await a.getByRole("button", { name: "İstek gönder", exact: true }).click();
    await expect(b.locator("#friend-incoming")).toContainText("Burak");
    await b
      .locator("#friend-incoming")
      .getByRole("button", { name: "Kabul et", exact: true })
      .click();
    await expect(a.locator("#friend-list")).toContainText("Mert");
    await expect(b.locator("#friend-list")).toContainText("Burak");
    await a
      .getByRole("button", { name: "Sunucu oluştur", exact: true })
      .click();
    await a.getByLabel("Sunucu adı", { exact: true }).fill("Arkadaşlarım");
    await a.getByRole("button", { name: "Oluştur", exact: true }).click();
    await expect(a.locator("#server-name")).toHaveText("Arkadaşlarım");
    await a
      .locator("#friend-list")
      .getByRole("button", { name: "Sunucuya davet et", exact: true })
      .click();
    await expect(b.locator("#friend-invitations")).toContainText(
      "Arkadaşlarım",
    );
    await expect(
      b.getByRole("button", {
        name: "Arkadaşlarım sunucusuna geç",
        exact: true,
      }),
    ).toHaveCount(0);
    await b
      .locator("#friend-invitations")
      .getByRole("button", { name: "Katıl", exact: true })
      .click();
    await expect(b.locator("#server-name")).toHaveText("Arkadaşlarım");
    await b.reload();
    await expect(b.locator("#connection")).toHaveText("Çevrimiçi");
    await b.locator("#show-friends").click();
    await expect(b.locator("#friend-list")).toContainText("Burak");
    a.on("dialog", (dialog) => dialog.accept());
    await a
      .locator("#friend-list")
      .getByRole("button", { name: "Kaldır", exact: true })
      .click();
    await expect(b.locator("#friend-list")).not.toContainText("Burak");
    await expect(b.locator("#server-name")).toHaveText("Arkadaşlarım");
    b.on("dialog", (dialog) => dialog.accept());
    await b
      .getByRole("button", { name: "Sunucudan ayrıl", exact: true })
      .click();
    await expect(b.locator("#server-name")).toHaveText("Sesli Topluluğu");
    await expect(
      b.getByRole("button", {
        name: "Arkadaşlarım sunucusuna geç",
        exact: true,
      }),
    ).toHaveCount(0);
    await b.setViewportSize({ width: 390, height: 844 });
    await b.getByRole("button", { name: "Sunucular", exact: true }).click();
    await expect(b.locator("#show-friends")).toBeVisible();
    expect(
      await b.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    await aContext.close();
    await bContext.close();
    await new Promise((resolve) => io.close(resolve));
  }
});
