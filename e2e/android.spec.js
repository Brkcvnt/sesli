import { test, expect } from "@playwright/test";

test("Android görüşme kanalı durumu, çıkış ve hata iletisi", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const { androidVoice } = await import("/android.js");
    const channel = new MessageChannel(), messages = [];
    channel.port1.onmessage = ({ data }) => messages.push(data);
    // Android portu ana belgeye, native kaynak (null) ile teslim eder.
    androidVoice(true);
    window.dispatchEvent(new MessageEvent("message", { data: "sesli-android", ports: [channel.port2], source: null }));
    document.getElementById("android-route").click();
    androidVoice(false);
    await new Promise(resolve => setTimeout(resolve, 30));
    let error;
    window.addEventListener("sesli-native-error", event => error = event.detail, { once: true });
    channel.port1.postMessage("Aygıt seçilemedi.");
    await new Promise(resolve => setTimeout(resolve, 30));
    channel.port1.close(); channel.port2.close();
    return { messages, error, visible: !document.getElementById("android-route").hidden };
  });
  expect(result).toEqual({ messages: ["voice-on", "client-info", "audio-route", "voice-off"], error: "Aygıt seçilemedi.", visible: true });
});
