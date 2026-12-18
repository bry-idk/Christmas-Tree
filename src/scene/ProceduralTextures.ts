import * as THREE from 'three';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iy: number, period: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(u: number, v: number, period: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const n00 = hash2D(ix, iy, period);
  const n10 = hash2D(ix + 1, iy, period);
  const n01 = hash2D(ix, iy + 1, period);
  const n11 = hash2D(ix + 1, iy + 1, period);

  const nx0 = n00 * (1 - sx) + n10 * sx;
  const nx1 = n01 * (1 - sx) + n11 * sx;
  return nx0 * (1 - sy) + nx1 * sy;
}

function fbmTileable(u: number, v: number, basePeriod = 6, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(u, v, freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

export interface MoonstoneTextures {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export function createMoonstoneTextures(size = 512, octaves = 3, anisotropy = 4): MoonstoneTextures {
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const colorImg = cCtx.createImageData(size, size);
  const roughImg = rCtx.createImageData(size, size);
  const bumpImg = bCtx.createImageData(size, size);

  const cData = colorImg.data;
  const rData = roughImg.data;
  const bData = bumpImg.data;

  // Base moonstone marble + subtle radial obsidian-violet veining
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 = fbmTileable(u, v, 5, octaves);
      const n2 = fbmTileable(u + n1 * 0.25, v - n1 * 0.22, 8, octaves);
      const vein = Math.pow(1.0 - Math.abs(Math.sin((u * 3.0 + v * 2.0 + n2 * 2.4) * Math.PI)), 6.0);

      // Deep indigo-plum slate base with luminous lavender-silver marble swirls
      const baseR = 38 + n1 * 28 + n2 * 18 + vein * 65;
      const baseG = 26 + n1 * 20 + n2 * 15 + vein * 48;
      const baseB = 64 + n1 * 40 + n2 * 30 + vein * 88;

      const idx = (y * size + x) * 4;
      cData[idx] = Math.min(255, baseR);
      cData[idx + 1] = Math.min(255, baseG);
      cData[idx + 2] = Math.min(255, baseB);
      cData[idx + 3] = 255;

      // Roughness: stone satin (0.28..0.58), veins slightly glossier
      const roughVal = Math.max(40, Math.min(220, 118 - vein * 48 + (n2 - 0.5) * 46));
      rData[idx] = roughVal;
      rData[idx + 1] = roughVal;
      rData[idx + 2] = roughVal;
      rData[idx + 3] = 255;

      // Subtle stone grain height
      const bumpVal = Math.max(0, Math.min(255, 128 + (n1 - 0.5) * 54 + vein * 28));
      bData[idx] = bumpVal;
      bData[idx + 1] = bumpVal;
      bData[idx + 2] = bumpVal;
      bData[idx + 3] = 255;
    }
  }

  cCtx.putImageData(colorImg, 0, 0);
  rCtx.putImageData(roughImg, 0, 0);
  bCtx.putImageData(bumpImg, 0, 0);

  // Add subtle terrazzo mineral chips (amethyst, pearl lilac, pale champagne gold)
  const rand = mulberry32(4219);
  const chipPalettes = [
    { fill: 'rgba(195, 160, 255, 0.38)', rough: 'rgba(55,55,55,0.75)' },
    { fill: 'rgba(246, 224, 185, 0.32)', rough: 'rgba(42,42,42,0.8)' },
    { fill: 'rgba(128, 86, 198, 0.42)', rough: 'rgba(62,62,62,0.7)' },
    { fill: 'rgba(232, 218, 255, 0.28)', rough: 'rgba(48,48,48,0.75)' }
  ];

  const chipCount = Math.round(650 * (size / 1024));
  const sizeScale = size / 1024;
  for (let i = 0; i < chipCount; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const radius = (1.6 + rand() * 5.2) * sizeScale;
    const sides = 4 + Math.floor(rand() * 3);
    const rot = rand() * Math.PI * 2;
    const pal = chipPalettes[Math.floor(rand() * chipPalettes.length)];

    const drawChip = (ctx: CanvasRenderingContext2D, style: string, ox: number, oy: number) => {
      ctx.fillStyle = style;
      ctx.beginPath();
      for (let s = 0; s < sides; s++) {
        const ang = rot + (s / sides) * Math.PI * 2;
        const r = radius * (0.72 + rand() * 0.45);
        const px = ox + Math.cos(ang) * r;
        const py = oy + Math.sin(ang) * r;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    };

    // Wrap across tile edges
    for (const dx of [-size, 0, size]) {
      for (const dy of [-size, 0, size]) {
        if (
          cx + dx > -12 &&
          cx + dx < size + 12 &&
          cy + dy > -12 &&
          cy + dy < size + 12
        ) {
          drawChip(cCtx, pal.fill, cx + dx, cy + dy);
          drawChip(rCtx, pal.rough, cx + dx, cy + dy);
        }
      }
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = anisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = anisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = anisotropy;

  return { map, roughnessMap, bumpMap };
}

export interface BarkTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

export function createBarkTextures(size = 256, octaves = 3): BarkTextures {
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = size;
  emCanvas.height = size;
  const eCtx = emCanvas.getContext('2d')!;

  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const eImg = eCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const flute = Math.sin((u * 14 + Math.sin(v * Math.PI * 2) * 0.25) * Math.PI * 2) * 0.5 + 0.5;
      const grain = fbmTileable(u * 2.0, v * 0.75, 8, octaves);
      const ridge = flute * 0.65 + grain * 0.35;

      // Dark obsidian-plum enchanted wood
      const r = 34 + ridge * 32;
      const g = 18 + ridge * 17;
      const b = 48 + ridge * 40;

      // Glowing amethyst sap vein nestled inside deep crevices
      const veinMask = Math.pow(Math.max(0, 1.0 - flute * 2.1), 3.0) * smoothstep(0.35, 0.78, grain);

      const idx = (y * size + x) * 4;
      cImg.data[idx] = Math.min(255, r + veinMask * 55);
      cImg.data[idx + 1] = Math.min(255, g + veinMask * 24);
      cImg.data[idx + 2] = Math.min(255, b + veinMask * 85);
      cImg.data[idx + 3] = 255;

      const bump = Math.max(0, Math.min(255, ridge * 235));
      bImg.data[idx] = bump;
      bImg.data[idx + 1] = bump;
      bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;

      eImg.data[idx] = Math.min(255, veinMask * 190);
      eImg.data[idx + 1] = Math.min(255, veinMask * 95);
      eImg.data[idx + 2] = Math.min(255, veinMask * 255);
      eImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  eCtx.putImageData(eImg, 0, 0);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap, emissiveMap };
}

export function createSparkleSpriteTexture(size = 64): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;

  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.16, 'rgba(248, 232, 255, 0.92)');
  grad.addColorStop(0.42, 'rgba(206, 150, 255, 0.35)');
  grad.addColorStop(0.75, 'rgba(150, 88, 255, 0.08)');
  grad.addColorStop(1.0, 'rgba(120, 60, 240, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle 4-point star flare core
  ctx.save();
  ctx.translate(half, half);
  const flareHalfThick = Math.max(1.2, size * 0.02);
  for (let i = 0; i < 2; i++) {
    ctx.rotate(Math.PI / 2);
    const flare = ctx.createLinearGradient(-half * 0.8, 0, half * 0.8, 0);
    flare.addColorStop(0, 'rgba(255,255,255,0)');
    flare.addColorStop(0.45, 'rgba(255,245,255,0.22)');
    flare.addColorStop(0.5, 'rgba(255,255,255,0.65)');
    flare.addColorStop(0.55, 'rgba(255,245,255,0.22)');
    flare.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = flare;
    ctx.fillRect(-half * 0.8, -flareHalfThick, size * 0.8, flareHalfThick * 2);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRibbonNoiseTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = fbmTileable(u, v, 4, 4);
      const val = Math.floor(n * 255);
      const idx = (y * size + x) * 4;
      img.data[idx] = val;
      img.data[idx + 1] = val;
      img.data[idx + 2] = val;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
