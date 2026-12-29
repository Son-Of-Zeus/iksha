// AudioContext resamples the microphone to 16 kHz. Send 80 ms of mono PCM per frame.
class MicProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.frame = new Int16Array(1280)
    this.used = 0
    this.port.onmessage = () => {
      if (this.used) this.port.postMessage(this.frame.slice(0, this.used))
      this.port.postMessage(null)
      this.done = true
    }
  }

  process(inputs) {
    if (this.done) return false
    const samples = inputs[0][0]
    if (!samples) return true
    for (const sample of samples) {
      this.frame[this.used++] = Math.max(-32768, Math.min(32767, Math.round(sample * 32768)))
      if (this.used === this.frame.length) {
        this.port.postMessage(this.frame)
        this.used = 0
      }
    }
    return true
  }
}

registerProcessor('iksha-mic', MicProcessor)
