// Hands raw mic samples to the page. Nothing is written or sent anywhere.
class Tap extends AudioWorkletProcessor {
  process(inputs) { const c = inputs[0]?.[0]; if (c) this.port.postMessage(c.slice(0)); return true; }
}
registerProcessor('tap', Tap);
