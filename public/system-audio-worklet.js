class SystemAudio extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(48000 * 2 * 2);
    this.read = 0; this.write = 0; this.available = 0;
    this.port.onmessage = ({ data }) => {
      if (!(data instanceof Float32Array) || data.length % 2) return;
      const samples = data.length > this.buffer.length ? data.subarray(data.length - this.buffer.length) : data;
      const overflow = Math.max(0, this.available + samples.length - this.buffer.length);
      this.read = (this.read + overflow) % this.buffer.length;
      this.available -= overflow;
      for (const sample of samples) {
        this.buffer[this.write] = sample;
        this.write = (this.write + 1) % this.buffer.length;
      }
      this.available += samples.length;
    };
  }
  process(_inputs, outputs) {
    const output = outputs[0];
    for (let frame = 0; frame < output[0].length; frame++) {
      for (let channel = 0; channel < output.length; channel++) output[channel][frame] = 0;
      if (this.available < 2) continue;
      for (let channel = 0; channel < 2; channel++) {
        if (output[channel]) output[channel][frame] = this.buffer[this.read];
        this.read = (this.read + 1) % this.buffer.length;
      }
      this.available -= 2;
    }
    return true;
  }
}
registerProcessor("sesli-system-audio", SystemAudio);
