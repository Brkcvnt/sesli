import { test, expect } from "@playwright/test";

test("mobil paneller, kullanıcı adına dokunarak arkadaş ekleme ve Android geri köprüsü", async ({ browser }) => {
  const a = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const b = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const name = "Mobil" + Date.now(), other = "Dost" + Date.now();
  try {
    const page = await a.newPage(), peer = await b.newPage();
    for (const [tab, username] of [[page, name], [peer, other]]) {
      await tab.goto("/");
      await tab.getByRole("tab", { name: "Hesap aç", exact: true }).click();
      await tab.locator("#name-input").fill(username);
      await tab.locator("#account-password").fill("123456");
      await tab.getByRole("button", { name: "Hesap aç", exact: true }).click();
      await expect(tab.locator("#connection")).toHaveText("Çevrimiçi");
    }
    await page.locator("#online-users").getByRole("button", { name: other + " kullanıcı işlemleri", exact: true }).click();
    await page.locator("#person-add").click();
    await expect(page.locator("#person-feedback")).toContainText("gönderildi");
    expect(await page.evaluate(() => window.sesliBack())).toBe(true);
    await expect(page.locator("#person-dialog")).not.toBeVisible();
    await peer.getByRole("button", { name: "Sunucular", exact: true }).click();
    await peer.locator("#show-friends").click();
    await expect(peer.locator("#friend-incoming")).toContainText(name);
    await peer.locator("#friend-incoming").getByRole("button", { name: "Kabul et", exact: true }).click();
    await expect(page.locator("#friend-list")).toContainText(other);
    await page.locator("#online-users").getByRole("button", { name: other + " kullanıcı işlemleri", exact: true }).click();
    await page.locator("#person-message").click();
    await expect(page.locator("#dm-dialog")).toBeVisible();
    await page.evaluate(() => window.sesliBack());
    await expect(page.locator("#dm-dialog")).not.toBeVisible();
    for (const width of [320, 390, 760]) {
      await page.setViewportSize({ width, height: 700 });
      for (const pane of ["Sunucular", "Ses", "Üyeler", "Sohbet"]) {
        const tab = page.locator(".mobile-nav").getByRole("button", { name: pane, exact: true });
        await tab.click(); await expect(tab).toHaveAttribute("aria-pressed", "true");
        expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
    }
    await page.getByRole("button", { name: "Sunucular", exact: true }).click();
    await page.locator("#open-audio-settings").click();
    await page.getByRole("tab", { name: "Güvenlik", exact: true }).click();
    await expect(page.locator("#account-settings")).toBeVisible();
    await page.locator("#account-password").fill("temizlenecek");
    expect(await page.evaluate(() => window.sesliBack())).toBe(true);
    await expect(page.locator("#audio-dialog")).not.toBeVisible();
    await expect(page.locator("#account-password")).toHaveValue("");
    await page.evaluate(() => document.getElementById("roles-dialog").showModal());
    const layout = await page.locator("#roles-form").evaluate(form => {
      const [nameLabel, roleLabel] = form.querySelectorAll("label");
      const input = form.querySelector("input"), select = form.querySelector("select");
      return input.getBoundingClientRect().top >= nameLabel.getBoundingClientRect().bottom && select.getBoundingClientRect().top >= roleLabel.getBoundingClientRect().bottom && input.offsetWidth === select.offsetWidth;
    });
    expect(layout).toBe(true);
    await page.evaluate(() => window.sesliBack());
    await page.evaluate(() => window.sesliBack());
    await expect(page.locator('.mobile-nav [data-pane="chat"]')).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => window.sesliBack())).toBe(false);
  } finally { await a.close(); await b.close(); }
});
