import * as THREE from 'three';

export type Ch3MatKey =
  | 'sea'
  | 'reef'
  | 'cliff'
  | 'stone'
  | 'stoneDark'
  | 'walk'
  | 'mossStone'
  | 'timber'
  | 'beam'
  | 'bronze'
  | 'bronzeLit'
  | 'iron'
  | 'slate'
  | 'whiteMark'
  | 'glass'
  | 'amber';

interface PaletteSpec {
  color: number;
  roughness: number;
  metalness?: number;
  bumpScale?: number;
  kind: 'ashlar' | 'flagstone' | 'moss' | 'cliff' | 'timber' | 'bronze' | 'iron' | 'slate' | 'whitewash' | 'plain';
}

export const CH3_PALETTE: Record<Ch3MatKey, PaletteSpec> = {
  sea: { color: 0x3b5965, roughness: 0.35, kind: 'plain' },
  reef: { color: 0x47545e, roughness: 0.78, bumpScale: 0.12, kind: 'cliff' },
  cliff: { color: 0x5c6870, roughness: 0.84, bumpScale: 0.14, kind: 'cliff' },
  stone: { color: 0x7c878e, roughness: 0.84, bumpScale: 0.08, kind: 'ashlar' },
  stoneDark: { color: 0x576168, roughness: 0.86, bumpScale: 0.09, kind: 'ashlar' },
  walk: { color: 0xa7a194, roughness: 0.78, bumpScale: 0.06, kind: 'flagstone' },
  mossStone: { color: 0x67746d, roughness: 0.68, bumpScale: 0.09, kind: 'moss' },
  timber: { color: 0x726152, roughness: 0.82, bumpScale: 0.07, kind: 'timber' },
  beam: { color: 0x4c4138, roughness: 0.85, bumpScale: 0.08, kind: 'timber' },
  bronze: { color: 0x567168, roughness: 0.46, metalness: 0.52, bumpScale: 0.04, kind: 'bronze' },
  bronzeLit: { color: 0x94a89a, roughness: 0.36, metalness: 0.62, bumpScale: 0.03, kind: 'bronze' },
  iron: { color: 0x41484f, roughness: 0.56, metalness: 0.58, bumpScale: 0.05, kind: 'iron' },
  slate: { color: 0x3c4751, roughness: 0.72, bumpScale: 0.07, kind: 'slate' },
  whiteMark: { color: 0xdbe2e4, roughness: 0.9, bumpScale: 0.03, kind: 'whitewash' },
  glass: { color: 0x9ab3bc, roughness: 0.18, metalness: 0.12, kind: 'plain' },
  amber: { color: 0xdca95d, roughness: 0.32, metalness: 0.15, kind: 'plain' },
};

const COLOR_TO_KEY = new Map<number, Ch3MatKey>([
  [0x3b5965, 'sea'],
  [0x4c5862, 'reef'],
  [0x5c6870, 'cliff'],
  [0x7a858c, 'stone'],
  [0x586269, 'stoneDark'],
  [0xa7a194, 'walk'],
  [0x727c75, 'mossStone'],
  [0x6f5f50, 'timber'],
  [0x4c4239, 'beam'],
  [0x4c4640, 'beam'],
  [0x5c756c, 'bronze'],
  [0x8ea396, 'bronzeLit'],
  [0x43494f, 'iron'],
  [0x3c4751, 'slate'],
  [0xdbe2e4, 'whiteMark'],
  [0x9ab3bc, 'glass'],
  [0xd8a862, 'amber'],
]);

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rgbStr(r: number, g: number, b: number, a = 1): string {
  const clamp = (n: number): number => Math.max(0, Math.min(255, Math.round(n)));
  return a >= 1
    ? `rgb(${clamp(r)},${clamp(g)},${clamp(b)})`
    : `rgba(${clamp(r)},${clamp(g)},${clamp(b)},${a.toFixed(3)})`;
}

function hexRgb(hex: number): [number, number, number] {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')!];
}

function configureTexture(canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function paintTexturePair(key: Ch3MatKey, spec: PaletteSpec): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const S = 256;
  const [albedo, ctx] = makeCanvas(S);
  const [bump, bctx] = makeCanvas(S);
  const [br, bg, bb] = hexRgb(spec.color);
  const rng = mulberry32(spec.color ^ (key.length * 7919));

  ctx.fillStyle = rgbStr(br, bg, bb);
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = 'rgb(140,140,140)';
  bctx.fillRect(0, 0, S, S);

  if (spec.kind === 'ashlar') {
    const rows = 6;
    const rowH = S / rows;
    for (let r = 0; r < rows; r++) {
      const cols = r % 2 === 0 ? 3 : 4;
      const offset = r % 2 === 0 ? 0 : S / (cols * 2);
      const colW = S / cols;
      for (let c = -1; c <= cols; c++) {
        const x = c * colW + offset;
        const y = r * rowH;
        const delta = (rng() - 0.5) * 24;
        const cool = (rng() - 0.4) * 10;
        ctx.fillStyle = rgbStr(br + delta - cool * 0.4, bg + delta, bb + delta + cool);
        ctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
        // Hand-painted top bevel highlight & lower shadow stroke
        ctx.fillStyle = rgbStr(br + 24, bg + 24, bb + 26, 0.25);
        ctx.fillRect(x + 3, y + 3, colW - 6, 4);
        ctx.fillStyle = rgbStr(br - 28, bg - 26, bb - 20, 0.28);
        ctx.fillRect(x + 3, y + rowH - 7, colW - 6, 4);

        // Mortar joint bump & raised block face
        const bh = 148 + Math.round((rng() - 0.5) * 32);
        bctx.fillStyle = rgbStr(bh, bh, bh);
        bctx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);
      }
      // Horizontal mortar seam
      ctx.fillStyle = rgbStr(br - 40, bg - 38, bb - 34, 0.72);
      ctx.fillRect(0, r * rowH, S, 3);
      bctx.fillStyle = 'rgb(45,45,45)';
      bctx.fillRect(0, r * rowH, S, 3);
    }
    // Painterly damp rain-streaks & lichen flecks
    for (let i = 0; i < 36; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const w = 4 + rng() * 14;
      const h = 16 + rng() * 52;
      ctx.fillStyle = rgbStr(br - 26, bg - 22, bb - 18, 0.14);
      ctx.fillRect(x, y, w, h);
    }
  } else if (spec.kind === 'flagstone') {
    const rows = 5;
    const rowH = S / rows;
    for (let r = 0; r < rows; r++) {
      const cols = 3 + (r % 2);
      const colW = S / cols;
      const off = (r * 37) % colW;
      for (let c = -1; c <= cols; c++) {
        const x = c * colW + off;
        const y = r * rowH;
        const d = (rng() - 0.5) * 20;
        ctx.fillStyle = rgbStr(br + d, bg + d * 0.95, bb + d * 0.85);
        ctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
        ctx.strokeStyle = rgbStr(br - 46, bg - 44, bb - 40, 0.65);
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 1.5, y + 1.5, colW - 3, rowH - 3);
        const bh = 152 + Math.round((rng() - 0.5) * 22);
        bctx.fillStyle = rgbStr(bh, bh, bh);
        bctx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);
      }
    }
    // Subtle damp puddle blotches
    for (let i = 0; i < 20; i++) {
      ctx.fillStyle = rgbStr(br - 22, bg - 18, bb - 12, 0.15);
      ctx.beginPath();
      ctx.ellipse(rng() * S, rng() * S, 12 + rng() * 24, 8 + rng() * 16, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (spec.kind === 'moss') {
    // Damp stone base with irregular slabs + sea-moss / kelp patches
    for (let i = 0; i < 28; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const w = 28 + rng() * 54;
      const h = 24 + rng() * 44;
      const d = (rng() - 0.5) * 24;
      ctx.fillStyle = rgbStr(br + d, bg + d + 4, bb + d, 0.65);
      ctx.fillRect(x, y, w, h);
      const bh = 128 + Math.round((rng() - 0.5) * 44);
      bctx.fillStyle = rgbStr(bh, bh, bh);
      bctx.fillRect(x + 2, y + 2, w - 4, h - 4);
    }
    for (let i = 0; i < 42; i++) {
      ctx.fillStyle = rgbStr(78 + rng() * 24, 102 + rng() * 26, 82 + rng() * 18, 0.28);
      ctx.beginPath();
      ctx.ellipse(rng() * S, rng() * S, 8 + rng() * 22, 6 + rng() * 18, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (spec.kind === 'cliff') {
    // Layered basalt strata with tilted dark fissures & salt highlights
    for (let i = 0; i < 32; i++) {
      const y = (i / 32) * S;
      const h = 6 + rng() * 14;
      const d = (rng() - 0.5) * 30;
      ctx.fillStyle = rgbStr(br + d, bg + d + 2, bb + d + 6, 0.72);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(S, y + (rng() - 0.5) * 18);
      ctx.lineTo(S, y + h + (rng() - 0.5) * 18);
      ctx.lineTo(0, y + h);
      ctx.closePath();
      ctx.fill();

      const bh = 110 + Math.round(rng() * 90);
      bctx.fillStyle = rgbStr(bh, bh, bh);
      bctx.fillRect(0, y, S, h * 0.7);
    }
    for (let i = 0; i < 24; i++) {
      ctx.strokeStyle = rgbStr(br - 38, bg - 36, bb - 32, 0.55);
      ctx.lineWidth = 1.5 + rng() * 2;
      ctx.beginPath();
      const x = rng() * S;
      ctx.moveTo(x, 0);
      ctx.lineTo(x + (rng() - 0.5) * 32, S);
      ctx.stroke();
    }
  } else if (spec.kind === 'timber') {
    const planks = 6;
    const ph = S / planks;
    for (let p = 0; p < planks; p++) {
      const y = p * ph;
      const d = (rng() - 0.5) * 20;
      ctx.fillStyle = rgbStr(br + d, bg + d * 0.9, bb + d * 0.8);
      ctx.fillRect(0, y + 1, S, ph - 2);
      // Woodgrain strokes
      for (let g = 0; g < 14; g++) {
        const gy = y + 3 + rng() * (ph - 6);
        ctx.strokeStyle = rgbStr(br - 24 + rng() * 34, bg - 22 + rng() * 30, bb - 20 + rng() * 26, 0.34);
        ctx.lineWidth = 1 + rng() * 1.5;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(S * 0.33, gy + (rng() - 0.5) * 4, S * 0.66, gy + (rng() - 0.5) * 4, S, gy);
        ctx.stroke();
      }
      // Plank seam & rusted iron nails
      ctx.fillStyle = rgbStr(br - 45, bg - 42, bb - 38, 0.85);
      ctx.fillRect(0, y, S, 2.5);
      bctx.fillStyle = 'rgb(40,40,40)';
      bctx.fillRect(0, y, S, 2.5);
      const bh = 152 + Math.round((rng() - 0.5) * 18);
      bctx.fillStyle = rgbStr(bh, bh, bh);
      bctx.fillRect(0, y + 3, S, ph - 4);
      for (const nx of [18, S - 18]) {
        ctx.fillStyle = 'rgba(42,36,34,0.72)';
        ctx.beginPath();
        ctx.arc(nx, y + ph * 0.5, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (spec.kind === 'bronze') {
    // Verdigris patina clouds & brushed metallic streaks
    for (let i = 0; i < 48; i++) {
      const patina = rng() > 0.45;
      ctx.fillStyle = patina
        ? rgbStr(92 + rng() * 38, 134 + rng() * 36, 122 + rng() * 30, 0.24)
        : rgbStr(br - 24, bg - 22, bb - 20, 0.2);
      ctx.beginPath();
      ctx.ellipse(rng() * S, rng() * S, 10 + rng() * 34, 8 + rng() * 28, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 24; i++) {
      const y = rng() * S;
      bctx.fillStyle = rgbStr(120 + rng() * 45, 120 + rng() * 45, 120 + rng() * 45, 0.35);
      bctx.fillRect(0, y, S, 2 + rng() * 4);
    }
  } else if (spec.kind === 'iron') {
    for (let i = 0; i < 60; i++) {
      const rust = rng() > 0.72;
      ctx.fillStyle = rust
        ? rgbStr(106 + rng() * 26, 74 + rng() * 18, 56 + rng() * 14, 0.28)
        : rgbStr(br + (rng() - 0.5) * 26, bg + (rng() - 0.5) * 26, bb + (rng() - 0.5) * 26, 0.32);
      ctx.beginPath();
      ctx.arc(rng() * S, rng() * S, 3 + rng() * 12, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (spec.kind === 'slate') {
    const rows = 8;
    const cols = 6;
    const rh = S / rows;
    const cw = S / cols;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 === 0 ? 0 : cw * 0.5;
      for (let c = -1; c <= cols; c++) {
        const x = c * cw + off;
        const y = r * rh;
        const d = (rng() - 0.5) * 22;
        ctx.fillStyle = rgbStr(br + d, bg + d + 2, bb + d + 5);
        ctx.fillRect(x + 1, y + 1, cw - 2, rh - 2);
        // Wet silver lower edge highlight
        ctx.fillStyle = rgbStr(br + 34, bg + 38, bb + 44, 0.32);
        ctx.fillRect(x + 2, y + rh - 4, cw - 4, 2);
        ctx.fillStyle = rgbStr(br - 32, bg - 32, bb - 30, 0.7);
        ctx.fillRect(x, y, cw, 2);
        bctx.fillStyle = rgbStr(130 + (r % 2) * 26, 130 + (r % 2) * 26, 130 + (r % 2) * 26);
        bctx.fillRect(x + 1, y + 2, cw - 2, rh - 3);
      }
    }
  } else if (spec.kind === 'whitewash') {
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = rgbStr(br - 26, bg - 24, bb - 20, 0.2);
      ctx.fillRect(rng() * S, rng() * S, 8 + rng() * 24, 2 + rng() * 6);
    }
  }

  return {
    map: configureTexture(albedo, true),
    bumpMap: configureTexture(bump, false),
  };
}

let cache: Map<Ch3MatKey, THREE.MeshStandardMaterial> | null = null;
let mistTexCache: THREE.CanvasTexture | null = null;

/** Feathered painterly sea-mist texture so fog panels have soft cloud edges instead of hard rectangles. */
export function getSoftMistTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (mistTexCache) return mistTexCache;
  const S = 256;
  const [c, ctx] = makeCanvas(S);
  ctx.clearRect(0, 0, S, S);
  const rng = mulberry32(90210);
  // Layered soft radial puffs concentrated near center, fading to 0 alpha at all borders
  for (let i = 0; i < 22; i++) {
    const cx = S * (0.24 + rng() * 0.52);
    const cy = S * (0.28 + rng() * 0.44);
    const r = S * (0.18 + rng() * 0.22);
    const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    grad.addColorStop(0, 'rgba(220,230,236,0.38)');
    grad.addColorStop(0.55, 'rgba(212,224,232,0.18)');
    grad.addColorStop(1, 'rgba(212,224,232,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, S, S);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  mistTexCache = tex;
  return tex;
}

export function getCh3Material(key: Ch3MatKey): THREE.MeshStandardMaterial {
  if (!cache) cache = new Map();
  const existing = cache.get(key);
  if (existing) return existing;

  const spec = CH3_PALETTE[key];
  const mat = new THREE.MeshStandardMaterial({
    color: spec.color,
    roughness: spec.roughness,
    metalness: spec.metalness ?? 0.04,
  });

  if (typeof document !== 'undefined' && spec.kind !== 'plain') {
    const { map, bumpMap } = paintTexturePair(key, spec);
    mat.color.setHex(0xffffff);
    mat.map = map;
    mat.bumpMap = bumpMap;
    mat.bumpScale = spec.bumpScale ?? 0.06;
    mat.needsUpdate = true;
  }

  cache.set(key, mat);
  return mat;
}

/** Upgrade flat Whitebox InstancedMesh materials inside a root to Chapter 3's hand-painted materials. */
export function upgradeWhiteboxMaterials(root: THREE.Object3D): void {
  if (typeof document === 'undefined') return;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    if (!(mesh.material instanceof THREE.MeshStandardMaterial) || mesh.material.map) return;
    const hex = mesh.material.color.getHex();
    const key = COLOR_TO_KEY.get(hex);
    if (!key) return;
    const base = getCh3Material(key);
    const cloned = base.clone();
    cloned.side = mesh.material.side;
    mesh.material.dispose();
    mesh.material = cloned;
  });
}

/**
 * Create a BoxGeometry with world-scale UV coordinates (1 UV unit = tileSize meters)
 * so hand-painted masonry, planks, and slate tiles keep uniform visual density on any box size.
 */
export function worldBoxGeometry(
  sx: number,
  sy: number,
  sz: number,
  tileSize = 2.4,
): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(sx, sy, sz);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  // BoxGeometry face order: +X (sz, sy), -X (sz, sy), +Y (sx, sz), -Y (sx, sz), +Z (sx, sy), -Z (sx, sy)
  const faceScales: ReadonlyArray<readonly [number, number]> = [
    [sz / tileSize, sy / tileSize],
    [sz / tileSize, sy / tileSize],
    [sx / tileSize, sz / tileSize],
    [sx / tileSize, sz / tileSize],
    [sx / tileSize, sy / tileSize],
    [sx / tileSize, sy / tileSize],
  ];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = faceScales[f]!;
    for (let v = 0; v < 4; v++) {
      const idx = f * 4 + v;
      uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
    }
  }
  uv.needsUpdate = true;
  return geo;
}
