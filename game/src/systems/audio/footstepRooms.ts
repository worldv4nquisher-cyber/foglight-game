/** 脚步专用的短反射与扩散尾音。露天只走直达声。 */
const ROOMS = {
  short: { delay: 0.009, length: 0.19, level: 0.09 },
  tower: { delay: 0.017, length: 0.48, level: 0.17 },
  nave: { delay: 0.034, length: 0.86, level: 0.23 },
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
      const sample = tail * Math.exp(-6 * t);
      data[i] = sample;
      energy += sample * sample;
    }
    const gain = level / Math.sqrt(Math.max(energy, 1e-8));
    for (let i = start; i < data.length; i++) data[i] = data[i]! * gain;
    data[start] = level * 0.65;
  }
  return ir;
}

export class FootstepRooms {
  private readonly returns = new Map<StepRoom, ConvolverNode>();

  connect(ctx: AudioContext, input: GainNode, bus: GainNode, pan: number, room?: StepRoom): void {
    const direct = ctx.createStereoPanner();
    direct.pan.value = pan;
    input.connect(direct).connect(bus);
    if (!room) return;
    let node = this.returns.get(room);
    if (!node) {
      node = ctx.createConvolver();
      node.normalize = false;
      node.buffer = impulse(ctx, room);
      node.connect(bus);
      this.returns.set(room, node);
    }
    input.connect(node);
  }

  dispose(): void {
    for (const node of this.returns.values()) node.disconnect();
    this.returns.clear();
  }
}
