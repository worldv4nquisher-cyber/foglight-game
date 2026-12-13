import type { StepSurface } from './sfxBank';

/** 脚步专用的短反射与扩散尾音。露天只走直达声。 */
const ROOMS = {
  short: { delay: 0.009, length: 0.19, level: 0.09 },
  tower: { delay: 0.017, length: 0.48, level: 0.17 },
  nave: { delay: 0.034, length: 0.86, level: 0.19 },
} as const;
export type StepRoom = keyof typeof ROOMS;

function impulse(ctx: AudioContext, room: StepRoom): AudioBuffer {
  const { delay, length, level } = ROOMS[room];
  const ir = ctx.createBuffer(2, Math.ceil(length * ctx.sampleRate), ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    const start = Math.floor((delay + ch * 0.003) * ctx.sampleRate);
    let tail = 0;
    let energy = 0;
    for (let i = start; i < data.length; i++) {
      // 高频吸收比低频快；左右声道的反射时间与扩散噪声独立。
      const t = (i - start) / (data.length - start);
      tail += (Math.random() * 2 - 1 - tail) * (0.45 - t * 0.4);
      // 中殿把首反射扩散开，避免延迟 34 ms 再敲一下。
      const swell = room === 'nave' ? Math.min(1, (i - start) / (0.028 * ctx.sampleRate)) : 1;
      const sample = tail * swell * Math.exp(-6 * t);
      data[i] = sample;
      energy += sample * sample;
    }
    const gain = level / Math.sqrt(Math.max(energy, 1e-8));
    for (let i = start; i < data.length; i++) data[i] = data[i]! * gain;
    if (room !== 'nave') data[start] = level * 0.65;
  }
  return ir;
}

export class FootstepRooms {
  private readonly returns = new Map<StepRoom, ConvolverNode>();

  connect(ctx: AudioContext, input: GainNode, bus: GainNode, pan: number, surface: StepSurface, room?: StepRoom): void {
    const reverb = room && this.roomReturn(ctx, bus, room);
    let source: AudioNode = input;
    if (room === 'nave' && (surface === 'stone' || surface === 'wood')) {
      // 保留触地起点，收轻鞋跟、突出后续鞋底摩擦；石材和木板分别压低各自的共振峰。
      const volume = input.gain.value;
      const now = ctx.currentTime;
      input.gain.setValueAtTime(volume * 0.48, now);
      input.gain.linearRampToValueAtTime(volume, now + 0.032);
      if (surface === 'stone') {
        // 石面四个变体在 50–80 ms 还有一次前掌硬击，让随后的擦地声更清晰。
        input.gain.linearRampToValueAtTime(volume * 0.54, now + 0.048);
        input.gain.setValueAtTime(volume * 0.54, now + 0.082);
        input.gain.linearRampToValueAtTime(volume * 1.35, now + 0.108);
        input.gain.linearRampToValueAtTime(volume, now + 0.21);
      }
      const eq = ctx.createBiquadFilter();
      eq.type = 'peaking';
      eq.frequency.value = surface === 'stone' ? 600 : 145;
      eq.Q.value = 1.15;
      eq.gain.value = surface === 'stone' ? -8 : -5;
      source = input.connect(eq);
    }
    const direct = ctx.createStereoPanner();
    direct.pan.value = pan;
    source.connect(direct).connect(bus);
    if (reverb) source.connect(reverb);
  }

  private roomReturn(ctx: AudioContext, bus: GainNode, room: StepRoom): ConvolverNode {
    let node = this.returns.get(room);
    if (!node) {
      node = ctx.createConvolver();
      node.normalize = false;
      node.buffer = impulse(ctx, room);
      node.connect(bus);
      this.returns.set(room, node);
    }
    return node;
  }

  dispose(): void {
    for (const node of this.returns.values()) node.disconnect();
    this.returns.clear();
  }
}
