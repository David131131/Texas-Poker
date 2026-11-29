/* 极简 WebAudio 合成音效：不依赖任何音频文件，符合"轻量 demo"的取向 */

type Ctx = AudioContext & { _unlocked?: boolean }

let ctx: Ctx | null = null
let muted = true

export function setMuted(next: boolean) {
  muted = next
  if (!next) unlock()
}

export function isMuted() {
  return muted
}

function unlock() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as any).webkitAudioContext
    if (!AC) return
    ctx = new AC() as Ctx
  }
  if (ctx.state === 'suspended') void ctx.resume()
}

function blip(freq: number, dur: number, type: OscillatorType, gain: number, slideTo?: number) {
  if (!ctx || muted) return
  const t0 = ctx.currentTime
  const osc = ctx.createOscillator()
  const amp = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t0)
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur)
  amp.gain.setValueAtTime(0.0001, t0)
  amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.008)
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  osc.connect(amp).connect(ctx.destination)
  osc.start(t0)
  osc.stop(t0 + dur + 0.02)
}

function noise(dur: number, gain: number) {
  if (!ctx || muted) return
  const rate = ctx.sampleRate
  const buf = ctx.createBuffer(1, Math.floor(rate * dur), rate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < data.length; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2.2)
  }
  const src = ctx.createBufferSource()
  src.buffer = buf
  const amp = ctx.createGain()
  amp.gain.value = gain
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 1800
  src.connect(filter).connect(amp).connect(ctx.destination)
  src.start()
}

export type SoundKind = 'card' | 'chip' | 'flip' | 'win' | 'lose'

export function play(kind: SoundKind) {
  if (muted) return
  unlock()
  switch (kind) {
    case 'card':
      noise(0.08, 0.16)
      break
    case 'chip':
      blip(880, 0.05, 'triangle', 0.10)
      blip(1320, 0.04, 'triangle', 0.05)
      break
    case 'flip':
      noise(0.06, 0.12)
      blip(320, 0.06, 'sine', 0.05)
      break
    case 'win':
      blip(392, 0.5, 'sine', 0.09, 523)
      blip(587, 0.6, 'sine', 0.06, 784)
      break
    case 'lose':
      blip(196, 0.45, 'sine', 0.07, 146)
      break
  }
}
