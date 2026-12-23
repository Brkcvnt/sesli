import { test, expect } from "@playwright/test";

test("RNNoise gürültüyü azaltır, kapatılabilir ve mikrofonu bırakır", async ({
  page,
}) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const { createMicrophone } = await import("/audio.js");
    const context = new AudioContext({ sampleRate: 48000 });
    await context.resume();
    const buffer = context.createBuffer(1, 48000, 48000);
    const samples = buffer.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < samples.length; i++) {
      seed = (seed * 16807) % 2147483647;
      samples[i] = ((seed / 2147483647) * 2 - 1) * 0.05;
    }
    const noise = context.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const input = context.createMediaStreamDestination();
    // Sentetik kaynakta fiziksel mikrofon ayarı yoktur.
    input.stream.getAudioTracks()[0].applyConstraints = async () => {};
    noise.connect(input);
    noise.start();
    const original = navigator.mediaDevices.getUserMedia;
    navigator.mediaDevices.getUserMedia = async () => input.stream;
    let microphone;
    try {
      microphone = await createMicrophone(false);
      const analyser = context.createAnalyser();
      const silence = context.createGain();
      silence.gain.value = 0;
      context
        .createMediaStreamSource(microphone.stream)
        .connect(analyser)
        .connect(silence)
        .connect(context.destination);
      const values = new Float32Array(analyser.fftSize);
      const rms = async () => {
        // Filtrenin gürültüye uyum sağlaması için ses akışını bekle.
        await new Promise((resolve) => setTimeout(resolve, 1500));
        let energy = 0;
        for (let i = 0; i < 5; i++) {
          await new Promise((resolve) => setTimeout(resolve, 50));
          analyser.getFloatTimeDomainData(values);
          energy +=
            values.reduce((sum, value) => sum + value * value, 0) /
            values.length;
        }
        return Math.sqrt(energy / 5);
      };
      const before = await rms();
      await microphone.setNoiseSuppression(true);
      const filtered = await rms();
      await microphone.setNoiseSuppression(false);
      const after = await rms();
      microphone.stop();
      return {
        enhanced: microphone.enhanced,
        before,
        filtered,
        after,
        inputStopped: microphone.input
          .getTracks()
          .every((t) => t.readyState === "ended"),
        outputStopped: microphone.stream
          .getTracks()
          .every((t) => t.readyState === "ended"),
      };
    } finally {
      microphone?.stop();
      noise.stop();
      navigator.mediaDevices.getUserMedia = original;
      await context.close();
    }
  });
  expect(result.enhanced).toBe(true);
  expect(result.before).toBeGreaterThan(0.005);
  expect(result.filtered).toBeLessThan(result.before * 0.8);
  expect(result.after).toBeGreaterThan(0.005);
  expect(result.inputStopped && result.outputStopped).toBe(true);
});

test("filtre yüklenemediğinde temel filtre açıkça gösterilir", async ({
  page,
}) => {
  await page.route("**/audio-vendor/*.wasm", (route) => route.abort());
  await page.addInitScript(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await original(constraints);
      window.microphoneTracks = stream.getTracks();
      return stream;
    };
  });
  await page.context().grantPermissions(["microphone"]);
  await page.goto("/");
  await page.locator("#name-input").fill("Filtre" + Date.now());
  await page.locator("[name=password]").fill("123456");
  await page.getByRole("tab", { name: "Hesap aç", exact: true }).click();
  await page.getByRole("button", { name: "Hesap aç" }).click();
  await expect(page.locator("#connection")).toHaveText("Çevrimiçi");
  await page
    .locator("#rooms .room")
    .filter({ hasText: "Sohbet Salonu" })
    .click();
  await expect(page.locator("#leave-voice")).toBeVisible();
  await expect(page.locator("#noise-status")).toHaveText(
    "Temel tarayıcı filtresi açık; gelişmiş filtre yüklenemedi.",
  );
  await page.locator("#leave-voice").click();
  expect(
    await page.evaluate(() =>
      window.microphoneTracks.every((t) => t.readyState === "ended"),
    ),
  ).toBe(true);
});
