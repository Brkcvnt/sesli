import { test, expect } from "@playwright/test";
import { createApp } from "../server.js";

test("kullanıcılar sunucu oluşturur, geçiş yapar ve kendi sunucularını siler", async ({
  browser,
}) => {
  const { server, io } = await createApp(":memory:");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const aContext = await browser.newContext({ permissions: ["microphone"] });
  const bContext = await browser.newContext({ permissions: ["microphone"] });
  try {
    // İlk yerel hesabın yönetici olması, normal kullanıcı senaryosunu etkilemesin.
    await aContext.request.post(url + "/api/account/signup", {
      headers: { Origin: url },
      data: { name: "Yonetici", password: "123456" },
    });
    await aContext.clearCookies();
    const a = await aContext.newPage();
    const b = await bContext.newPage();
    for (const [page, name] of [
      [a, "Sahip"],
      [b, "Diger"],
    ]) {
      await page.goto(url);
      await page.locator("#name-input").fill(name);
      await page.locator("[name=password]").fill("123456");
      await page.getByRole("tab", { name: "Hesap aç", exact: true }).click();
      await page.getByRole("button", { name: "Hesap aç" }).click();
      await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
    }
    async function create(page, name) {
      await page
        .getByRole("button", { name: "Sunucu oluştur", exact: true })
        .click();
      await page.getByLabel("Sunucu adı", { exact: true }).fill(name);
      await page.getByRole("button", { name: "Oluştur", exact: true }).click();
      await expect(page.locator("#server-name")).toHaveText(name);
      await expect(page.locator("#server-dialog")).not.toBeVisible();
    }
    await create(a, "Oyun Ekibi");
    await expect(
      a.getByRole("button", { name: "Sunucuyu sil", exact: true }),
    ).toBeVisible();
    await expect(
      b.getByRole("button", { name: "Oyun Ekibi sunucusuna geç", exact: true }),
    ).toHaveCount(0);
    await b.goto(await a.locator("#invite").getAttribute("href"));
    await expect(b.locator("#server-name")).toHaveText("Oyun Ekibi");
    await expect(
      b.getByRole("button", { name: "Sunucuyu sil", exact: true }),
    ).not.toBeVisible();
    for (const page of [a, b]) {
      await page.getByRole("button", { name: "Sohbet", exact: true }).click();
      await page.locator("#join-voice").click();
      await expect(page.locator("#leave-voice")).toBeVisible();
    }
    await expect(b.locator("#voice-count")).toHaveText("2 kişi seste");
    await create(b, "Dostlar");
    await expect(
      a.getByRole("button", { name: "Dostlar sunucusuna geç", exact: true }),
    ).toHaveCount(0);
    await expect(b.locator("#join-voice")).toBeVisible();
    await expect(a.locator("#voice-count")).toHaveText("1 kişi seste");
    await a.locator("#message").fill("Oyun ekibine özel mesaj");
    await a.getByRole("button", { name: "Mesaj gönder", exact: true }).click();
    await expect(a.locator("#messages")).toContainText(
      "Oyun ekibine özel mesaj",
    );
    await expect(b.locator("#messages")).not.toContainText(
      "Oyun ekibine özel mesaj",
    );
    await create(a, "İkinci Sunucum");
    await expect(
      b.getByRole("button", {
        name: "İkinci Sunucum sunucusuna geç",
        exact: true,
      }),
    ).toHaveCount(0);
    await a
      .getByRole("button", { name: "Oyun Ekibi sunucusuna geç", exact: true })
      .click();
    await expect(a.locator("#messages")).toContainText(
      "Oyun ekibine özel mesaj",
    );
    await b
      .getByRole("button", { name: "Oyun Ekibi sunucusuna geç", exact: true })
      .click();
    a.on("dialog", (dialog) => dialog.accept());
    await a.getByRole("button", { name: "Sunucuyu sil", exact: true }).click();
    for (const page of [a, b]) {
      await expect(page.locator("#server-name")).toHaveText("Sesli Topluluğu");
      await expect(
        page.getByRole("button", {
          name: "Oyun Ekibi sunucusuna geç",
          exact: true,
        }),
      ).toHaveCount(0);
    }
    await expect(
      a.getByRole("button", {
        name: "İkinci Sunucum sunucusuna geç",
        exact: true,
      }),
    ).toBeVisible();
    await b.setViewportSize({ width: 390, height: 844 });
    await b.getByRole("button", { name: "Sunucular", exact: true }).click();
    await expect(
      b.getByRole("button", { name: "Sunucu oluştur", exact: true }),
    ).toBeVisible();
    await b
      .getByRole("button", { name: "Dostlar sunucusuna geç", exact: true })
      .click();
    b.on("dialog", (dialog) => dialog.accept());
    await b.getByRole("button", { name: "Sunucuyu sil", exact: true }).click();
    await expect(b.locator("#server-name")).toHaveText("Sesli Topluluğu");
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
