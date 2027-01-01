// A quiet alien air: slow detuned chords, wind and a few far glassy calls, all made here.
export function startSound() {
  const c = new AudioContext(), out = c.createGain(), echo = c.createDelay(2), back = c.createGain()
  out.gain.value = 0
  out.gain.linearRampToValueAtTime(0.5, c.currentTime + 4)
  echo.delayTime.value = 0.61
  back.gain.value = 0.55
  echo.connect(back).connect(echo)
  echo.connect(out)
  out.connect(c.destination)
  const noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = noise.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  const hiss = (freq, gain, loop = true) => {
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = noise; s.loop = loop; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.7; g.gain.value = gain
    s.connect(f).connect(g).connect(out)
    return { s, f, g }
  }
  const wind = hiss(260, 0.09)
  wind.s.start()
  for (const [f, g] of [[55, 0.1], [82.6, 0.06], [110.4, 0.045], [164.3, 0.02], [207.9, 0.014]]) {
    const o = c.createOscillator(), v = c.createGain(), l = c.createOscillator(), k = c.createGain()
    o.type = 'triangle'; o.frequency.value = f; v.gain.value = g; l.frequency.value = 0.03 + Math.random() * 0.06; k.gain.value = g * 0.7
    l.connect(k).connect(v.gain); o.connect(v).connect(out); o.start(); l.start()
  }
  const call = () => {
    if (document.hidden) return
    const t = c.currentTime + 0.05, root = [523, 622, 698, 932, 1046][Math.floor(Math.random() * 5)]
    for (let i = 0; i < 2 + Math.random() * 3; i++) {
      const o = c.createOscillator(), g = c.createGain(), s = t + i * (0.16 + Math.random() * 0.2)
      o.frequency.setValueAtTime(root * (1 + i * 0.125), s); o.frequency.exponentialRampToValueAtTime(root * (0.8 + Math.random() * 0.5), s + 0.5)
      g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.022, s + 0.04); g.gain.exponentialRampToValueAtTime(1e-4, s + 0.9)
      o.connect(g); g.connect(echo); g.connect(out); o.start(s); o.stop(s + 1)
    }
  }
  setInterval(call, 7000)
  let on = true
  return {
    step(hard) { const h = hiss(150 + Math.random() * 90, 0, false), t = c.currentTime; h.g.gain.setValueAtTime(hard ? 0.3 : 0.14, t); h.g.gain.exponentialRampToValueAtTime(1e-3, t + 0.16); h.s.start(t, Math.random() * 3, 0.2) },
    toggle() { on = !on; out.gain.cancelScheduledValues(0); out.gain.setTargetAtTime(on ? 0.5 : 0, c.currentTime, 0.2) },
  }
}
