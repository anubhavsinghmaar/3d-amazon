// Everything heard is synthesised: water, insects, birds, frogs.
import { FALLS_Z, riverX, riverDist } from './world.js'

export function startAudio() {
  const ac = new AudioContext(), out = ac.createDynamicsCompressor(), master = ac.createGain()
  master.gain.setValueAtTime(0, ac.currentTime)
  master.gain.linearRampToValueAtTime(0.8, ac.currentTime + 3)
  master.connect(out).connect(ac.destination)
  const noise = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate), d = noise.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  const bed = (type, freq, q, level) => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain()
    s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = level
    s.connect(f).connect(g).connect(master)
    s.start(0, Math.random() * 3)
    return g.gain
  }
  const roar = bed('lowpass', 750, 0.4, 0), brook = bed('bandpass', 1500, 0.7, 0)
  bed('lowpass', 240, 0.3, 0.05)
  for (const [f, rate] of [[4700, 17], [6100, 23], [3900, 11]]) { // cicadas and crickets
    const g = bed('bandpass', f, 28, 0.045), lfo = ac.createOscillator(), depth = ac.createGain()
    lfo.type = 'square'; lfo.frequency.value = rate; depth.gain.value = 0.035
    lfo.connect(depth).connect(g); lfo.start()
  }
  const echo = ac.createDelay(1), back = ac.createGain(), wet = ac.createGain()
  echo.delayTime.value = 0.21; back.gain.value = 0.38; wet.gain.value = 0.35
  echo.connect(back).connect(echo); echo.connect(wet).connect(master)
  const note = (pan, at, from, to, len, level, type = 'sine') => {
    const o = ac.createOscillator(), g = ac.createGain()
    o.type = type
    o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + len)
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level, at + len * 0.2); g.gain.linearRampToValueAtTime(0, at + len)
    o.connect(g).connect(pan); o.start(at); o.stop(at + len + 0.05)
  }
  const R = (a, b) => a + Math.random() * (b - a)
  const calls = [
    (p, t, v) => { const f = R(2400, 3400); for (let i = 0; i < 5; i++) note(p, t + i * 0.13, f, f * 1.35, 0.09, v) },
    (p, t, v) => { const f = R(1300, 1900); note(p, t, f, f * 1.5, 0.3, v); note(p, t + 0.36, f * 1.5, f * 0.8, 0.45, v) },
    (p, t, v) => { for (let i = 0; i < 12; i++) note(p, t + i * 0.055, 3900 - i * 90, 3300 - i * 90, 0.045, v * 0.8) },
    (p, t, v) => { for (let i = 0; i < 3; i++) note(p, t + i * 0.55, 520, 410, 0.35, v * 0.9) }, // dove
    (p, t, v) => { for (let i = 0; i < 4; i++) note(p, t + i * 0.24, 190, 150, 0.11, v * 0.5, 'sawtooth') }, // frog
    (p, t, v) => { note(p, t, 900, 1500, 0.22, v * 0.35, 'sawtooth'); note(p, t + 0.27, 1500, 750, 0.4, v * 0.35, 'sawtooth') }, // parrot
    (p, t, v) => { for (let i = 0; i < 3; i++) for (const f of [92, 139, 231]) note(p, t + i * 1.1, f, f * 0.82, 0.95, v * 0.45, 'sawtooth') }, // howler monkey, far off
  ]
  const chatter = () => {
    const pan = ac.createStereoPanner()
    pan.pan.value = R(-0.9, 0.9)
    pan.connect(master); pan.connect(echo)
    if (ac.state === 'running' && !document.hidden) calls[Math.floor(R(0, calls.length))](pan, ac.currentTime + 0.05, R(0.015, 0.075))
    setTimeout(() => pan.disconnect(), 4000)
    setTimeout(chatter, R(500, 3200))
  }
  chatter()
  document.addEventListener('visibilitychange', () => (document.hidden ? ac.suspend() : ac.resume()))
  return {
    move({ x, z }) {
      const fall = Math.hypot(x - riverX(FALLS_Z), z - FALLS_Z)
      roar.setTargetAtTime(0.9 / (1 + (fall / 13) ** 1.6), ac.currentTime, 0.3)
      brook.setTargetAtTime(0.13 / (1 + (Math.max(0, riverDist(x, z)) / 5) ** 1.5), ac.currentTime, 0.3)
    },
    toggle() {
      const mute = master.gain.value > 0.1
      master.gain.cancelScheduledValues(ac.currentTime)
      master.gain.setTargetAtTime(mute ? 0 : 0.8, ac.currentTime, 0.1)
      return mute
    },
  }
}
