import * as THREE from 'three';
import { fbm2D, ridgedFbm2D, valueNoise2D } from './noise';

export interface BasaltTextureSet {
  albedoDetail: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates seamless tileable procedural micro-detail textures on HTML5 canvas:
 * - sRGB mineral grain albedo multiplier
 * - linear roughness map
 * - linear bump heightfield
 * - linear Sobel tangent-space normal map derived from the exact basalt heightfield
 * - subtle wind-rippled water normal map
 */
export function createBasaltTextures(maxAnisotropy: number): BasaltTextureSet {
  const size = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(size, size);

  const heightField = new Float32Array(size * size);

  const period = 6.0;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const nx = u * period;
      const ny = v * period;

      const s1 = fbm2D(nx, ny, 4, 2.05, 0.5, 901);
      const s2 = fbm2D(nx - period, ny, 4, 2.05, 0.5, 901);
      const s3 = fbm2D(nx, ny - period, 4, 2.05, 0.5, 901);
      const s4 = fbm2D(nx - period, ny - period, 4, 2.05, 0.5, 901);
      const wx = u * u * (3 - 2 * u);
      const wy = v * v * (3 - 2 * v);
      const base = (s1 * (1 - wx) + s2 * wx) * (1 - wy) + (s3 * (1 - wx) + s4 * wx) * wy;

      const cx = Math.sin(u * Math.PI * 2) * 1.4 + Math.cos(v * Math.PI * 2) * 0.6;
      const cy = Math.cos(u * Math.PI * 2) * 1.4 + Math.sin(v * Math.PI * 2) * 0.6;
      const ridge = ridgedFbm2D(cx * 2.1 + 5.0, cy * 2.1 + 5.0, 3, 2.2, 0.45, 709);
      const fine = valueNoise2D(
        Math.cos(u * Math.PI * 2) * 14.0 + Math.sin(v * Math.PI * 2) * 3.0,
        Math.sin(u * Math.PI * 2) * 14.0 + Math.cos(v * Math.PI * 2) * 3.0,
        401,
      );
      const strata = Math.sin((v * 18.0 + base * 1.9) * Math.PI * 2) * 0.5 + 0.5;

      const shade = 204 + base * 26 + fine * 12 + strata * 10 - ridge * 18;
      const rCol = Math.min(255, Math.max(150, shade + 2));
      const gCol = Math.min(255, Math.max(150, shade + 1));
      const bCol = Math.min(255, Math.max(150, shade - 1));

      const rough = Math.min(255, Math.max(176, 224 - strata * 18 + ridge * 26 - fine * 12));
      const hVal = Math.min(1, Math.max(0, 0.5 + base * 0.28 + fine * 0.12 + (strata - 0.5) * 0.15 - ridge * 0.18));
      heightField[y * size + x] = hVal;
      const bump = Math.round(hVal * 255);

      const idx = (y * size + x) * 4;
      aImg.data[idx] = rCol;
      aImg.data[idx + 1] = gCol;
      aImg.data[idx + 2] = bCol;
      aImg.data[idx + 3] = 255;

      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      bImg.data[idx] = bump;
      bImg.data[idx + 1] = bump;
      bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Sobel 3x3 tangent-space normal map from exact basalt heightfield
  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);
  const sampleH = (xx: number, yy: number) =>
    heightField[((yy + size) % size) * size + ((xx + size) % size)];
  const nStrength = 3.2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * nStrength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * nStrength;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      nImg.data[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  // Subtle wind-rippled water normal map for the shallow basalt basin
  const wSize = 256;
  const wCanvas = document.createElement('canvas');
  wCanvas.width = wSize;
  wCanvas.height = wSize;
  const wCtx = wCanvas.getContext('2d')!;
  const wImg = wCtx.createImageData(wSize, wSize);
  const wField = new Float32Array(wSize * wSize);

  for (let y = 0; y < wSize; y++) {
    const v = (y / wSize) * Math.PI * 2;
    for (let x = 0; x < wSize; x++) {
      const u = (x / wSize) * Math.PI * 2;
      wField[y * wSize + x] =
        Math.sin(u * 3 + Math.cos(v * 2) * 0.8) * 0.35 +
        Math.sin(v * 5 - Math.sin(u * 3) * 0.5) * 0.28 +
        Math.sin(u * 7 + v * 6) * 0.16 +
        Math.cos(u * 11 - v * 9) * 0.1;
    }
  }

  const strength = 1.6;
  for (let y = 0; y < wSize; y++) {
    const ym = (y - 1 + wSize) % wSize;
    const yp = (y + 1) % wSize;
    for (let x = 0; x < wSize; x++) {
      const xm = (x - 1 + wSize) % wSize;
      const xp = (x + 1) % wSize;
      const dx = (wField[y * wSize + xp] - wField[y * wSize + xm]) * strength;
      const dy = (wField[yp * wSize + x] - wField[ym * wSize + x]) * strength;
      const nz = 1.0;
      const len = Math.hypot(dx, dy, nz);
      const idx = (y * wSize + x) * 4;
      wImg.data[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      wImg.data[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      wImg.data[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      wImg.data[idx + 3] = 255;
    }
  }
  wCtx.putImageData(wImg, 0, 0);

  const setup = (canvas: HTMLCanvasElement, isSrgb: boolean, repeat: number) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
    tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const albedoDetail = setup(albedoCanvas, true, 12);
  const roughnessMap = setup(roughCanvas, false, 12);
  const bumpMap = setup(bumpCanvas, false, 12);
  const normalMap = setup(normCanvas, false, 12);
  const waterNormal = setup(wCanvas, false, 3.5);

  return {
    albedoDetail,
    roughnessMap,
    bumpMap,
    normalMap,
    waterNormal,
    dispose: () => {
      albedoDetail.dispose();
      roughnessMap.dispose();
      bumpMap.dispose();
      normalMap.dispose();
      waterNormal.dispose();
    },
  };
}
