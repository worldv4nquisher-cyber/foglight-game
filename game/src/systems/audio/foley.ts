import type { AudioSystem } from '@/systems/AudioSystem';

// 原创拟音。短冲击激发不等距模态；木头的箱体低鸣、钢索的高频余振和黄铜棘爪各用不同衰减。
const modes = {
  timber: [[103, 0.53, 0.062], [196, 0.32, 0.044], [367, 0.19, 0.026], [872, 0.13, 0.013]],
  cable: [[112, 0.32, 0.092], [324, 0.33, 0.15], [777, 0.14, 0.11], [786, 0.1, 0.12], [1790, 0.11, 0.055]],
  brass: [[204, 0.33, 0.033], [621, 0.31, 0.04], [1380, 0.18, 0.056], [3100, 0.14, 0.018]],
} as const;
type Material = keyof typeof modes;
type Foley = Material | 'oar';
const frameRate = 24000;
const cache = new Map<Foley, AudioBuffer>();

function strike(samples: Float32Array, material: Material, at: number, force: number): void {
  const start = Math.round(at * frameRate);
  for (const [frequency, level, decay] of modes[material]) {
    const n = Math.min(samples.length - start, Math.ceil(decay * 7 * frameRate));
    for (let i = 0; i < n; i++) {
      const t = i / frameRate;
      const attack = Math.min(1, i / 16);
      samples[start + i] = samples[start + i]! + force * attack * level * Math.exp(-t / decay) * Math.sin(2 * Math.PI * frequency * t);
    }
  }
}

/** 双桨入水：两边独立的低频压水声、短促飞沫与分散上浮的气泡。 */
function paddle(samples: Float32Array, seed: number): void {
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  let water = 0;
  let spray = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / frameRate;
    const noise = random() * 2 - 1;
    water += 0.052 * (noise - water);
    spray += 0.54 * (noise - spray);
    samples[i] = Math.min(1, t / 0.024) * (water * 1.32 * Math.exp(-7 * t) + (spray - water) * 0.17 * Math.exp(-5.5 * t));
  }
  for (let drop = 0; drop < 72; drop++) {
    const start = Math.floor((0.04 + 0.72 * random() ** 2) * frameRate);
    const f = 290 + random() ** 2 * 2000;
    const level = 0.066 * (1 - start / samples.length);
    for (let i = 0; i < frameRate * 0.095; i++) {
      const t = i / frameRate;
      samples[start + i] = samples[start + i]! + level * Math.exp(-85 * t) * Math.sin(2 * Math.PI * f * t * (1 + 4 * t));
    }
  }
}

export function playFoley(audio: AudioSystem, kind: Foley, volume: number, rate = 1, pan = 0): void {
  if (!audio.running || !audio.context?.createBuffer) return;
  let buffer = cache.get(kind);
  if (!buffer) {
    buffer = audio.context.createBuffer(kind === 'oar' ? 2 : 1, frameRate, frameRate);
    if (kind === 'oar') {
      paddle(buffer.getChannelData(0), 53);
      paddle(buffer.getChannelData(1), 97);
    } else {
      const data = buffer.getChannelData(0);
      strike(data, kind, 0, 0.78);
      strike(data, kind, kind === 'cable' ? 0.087 : 0.034, 0.32);
    }
    cache.set(kind, buffer);
  }
  audio.playBuffer(buffer, volume, rate * (0.965 + 0.07 * Math.random()), pan);
}
