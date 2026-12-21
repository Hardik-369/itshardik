import * as THREE from 'three';
import { mulberry32 } from './noise';

export interface HighlandCloudsResult {
  group: THREE.Group;
  setStormFactor: (factor: number) => void;
  update: (elapsed: number) => void;
  dispose: () => void;
}

/**
 * Generates a soft, realistic volumetric cumulus cloud puff sprite on HTML5 canvas:
 * warm overcast silver-white crown transitioning into cool monsoon slate underbelly,
 * with zero hard edges so overlapping puffs merge seamlessly.
 */
function createCloudPuffTexture(seed: number, isDarkDeck: boolean): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = mulberry32(seed);

  ctx.clearRect(0, 0, size, size);
  const lobes = 14;
  for (let i = 0; i < lobes; i++) {
    const a = rng() * Math.PI * 2;
    const rad = Math.pow(rng(), 0.7) * size * 0.23;
    const cx = size * 0.5 + Math.cos(a) * rad;
    const cy = size * 0.52 + Math.sin(a) * rad * 0.62 - (i < 5 ? size * 0.05 : 0);
    const r = size * (0.18 + rng() * 0.2);

    const g = ctx.createRadialGradient(cx, cy - r * 0.16, r * 0.08, cx, cy, r);
    if (isDarkDeck) {
      g.addColorStop(0.0, 'rgba(218, 224, 229, 0.28)');
      g.addColorStop(0.45, 'rgba(176, 186, 194, 0.18)');
      g.addColorStop(0.78, 'rgba(138, 150, 160, 0.06)');
      g.addColorStop(1.0, 'rgba(138, 150, 160, 0.0)');
    } else {
      g.addColorStop(0.0, 'rgba(242, 246, 248, 0.42)');
      g.addColorStop(0.42, 'rgba(220, 228, 234, 0.26)');
      g.addColorStop(0.76, 'rgba(182, 194, 204, 0.08)');
      g.addColorStop(1.0, 'rgba(182, 194, 204, 0.0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Populates multi-layered Sahyadri highland monsoon clouds:
 * 1. Valley floor sea-of-clouds ringing the outer basalt landmass
 * 2. Mid-altitude drifting cumulus banks giving dramatic parallax around the islands & dragon
 * 3. High translucent overcast stratus wisps drifting slowly overhead
 */
export function buildHighlandClouds(isSoftwareGl: boolean): HighlandCloudsResult {
  const group = new THREE.Group();
  group.name = 'highland_monsoon_clouds';

  const texLight = createCloudPuffTexture(3101, false);
  const texSoft = createCloudPuffTexture(4703, true);
  const texHigh = createCloudPuffTexture(6209, false);

  const puffGeo = new THREE.PlaneGeometry(1, 1);
  const rng = mulberry32(99103);

  interface CloudCluster {
    group: THREE.Group;
    baseX: number;
    baseZ: number;
    baseY: number;
    driftRadius: number;
    speed: number;
    phase: number;
  }
  const clusters: CloudCluster[] = [];
  const mats: THREE.Material[] = [];

  const makeMat = (tex: THREE.CanvasTexture, opacity: number, color: string) => {
    const m = new THREE.SpriteMaterial({
      map: tex,
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      fog: true,
    });
    mats.push(m);
    return m;
  };

  const matMidBright = makeMat(texLight, 0.72, '#eef2f5');
  const matMidShade = makeMat(texSoft, 0.62, '#c5d0d8');
  const matValley = makeMat(texSoft, 0.56, '#cdd6dc');

  const addCumulusCluster = (
    cx: number,
    cy: number,
    cz: number,
    scale: number,
    puffCount: number,
    isValley: boolean,
    speed: number,
  ) => {
    const cl = new THREE.Group();
    cl.position.set(cx, cy, cz);

    for (let i = 0; i < puffCount; i++) {
      const a = rng() * Math.PI * 2;
      const dist = Math.sqrt(rng()) * scale * 0.68;
      const px = Math.cos(a) * dist;
      const pz = Math.sin(a) * dist * 0.78;
      const isBottom = i < Math.ceil(puffCount * 0.42);
      const py = isBottom ? -scale * 0.08 + rng() * scale * 0.06 : rng() * scale * 0.24;

      const sp = new THREE.Sprite(isValley ? matValley : isBottom ? matMidShade : matMidBright);
      const w = scale * (0.95 + rng() * 0.65);
      const h = w * (0.48 + rng() * 0.16);
      sp.position.set(px, py, pz);
      sp.scale.set(w, h, 1);
      cl.add(sp);
    }

    group.add(cl);
    clusters.push({
      group: cl,
      baseX: cx,
      baseY: cy,
      baseZ: cz,
      driftRadius: 3.5 + rng() * 6.5,
      speed,
      phase: rng() * Math.PI * 2,
    });
  };

  // Lightweight atmospheric mist/cloud deck (capped at 6 soft clusters max for smooth 60 FPS)
  const midBankCount = isSoftwareGl ? 3 : 4;
  for (let i = 0; i < midBankCount; i++) {
    const ang = (i / midBankCount) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const rad = 72 + rng() * 68;
    const cx = Math.cos(ang) * rad;
    const cz = Math.sin(ang) * rad - 8;
    const cy = 32 + rng() * 44;
    const scale = 28 + rng() * 18;
    addCumulusCluster(cx, cy, cz, scale, 2, false, 0.035 + rng() * 0.03);
  }

  const valleyCount = 2;
  for (let i = 0; i < valleyCount; i++) {
    const ang = i * Math.PI + 0.6;
    const rad = 96;
    const cx = Math.cos(ang) * rad;
    const cz = Math.sin(ang) * rad;
    addCumulusCluster(cx, 8, cz, 42, 2, true, 0.02);
  }

  // Minimal high translucent stratus wash (2 sheets max)
  const stratusMat = new THREE.MeshBasicMaterial({
    map: texHigh,
    color: '#e8eef2',
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
  });
  mats.push(stratusMat);

  const stratusSheets: Array<{ mesh: THREE.Mesh; baseX: number; baseZ: number; speed: number; phase: number }> = [];
  for (let i = 0; i < 2; i++) {
    const sheet = new THREE.Mesh(puffGeo, stratusMat);
    const sx = (i - 0.5) * 140;
    const sz = -20 + i * 25;
    sheet.position.set(sx, 108 + i * 14, sz);
    sheet.rotation.x = -Math.PI / 2;
    sheet.rotation.z = rng() * Math.PI;
    sheet.scale.set(160, 110, 1);
    group.add(sheet);
    stratusSheets.push({ mesh: sheet, baseX: sx, baseZ: sz, speed: 0.7, phase: i * 1.9 });
  }

  const update = (elapsed: number) => {
    for (const c of clusters) {
      c.group.position.x = c.baseX + Math.sin(elapsed * c.speed + c.phase) * c.driftRadius;
      c.group.position.z = c.baseZ + Math.cos(elapsed * c.speed * 0.72 + c.phase) * (c.driftRadius * 0.55);
      c.group.position.y = c.baseY + Math.sin(elapsed * 0.25 + c.phase) * 0.7;
    }
    for (const s of stratusSheets) {
      s.mesh.position.x = s.baseX + Math.sin(elapsed * 0.03 * s.speed + s.phase) * 14.0;
    }
  };

  const cBrightBase = new THREE.Color('#eef2f5');
  const cShadeBase = new THREE.Color('#c5d0d8');
  const cValleyBase = new THREE.Color('#cdd6dc');
  const cStratusBase = new THREE.Color('#e8eef2');

  const cBrightStorm = new THREE.Color('#3b4550');
  const cShadeStorm = new THREE.Color('#1f262e');
  const cValleyStorm = new THREE.Color('#242b34');
  const cStratusStorm = new THREE.Color('#2e3742');

  const setStormFactor = (factor: number) => {
    const f = THREE.MathUtils.clamp(factor, 0, 1);
    matMidBright.color.copy(cBrightBase).lerp(cBrightStorm, f);
    matMidShade.color.copy(cShadeBase).lerp(cShadeStorm, f);
    matValley.color.copy(cValleyBase).lerp(cValleyStorm, f);
    stratusMat.color.copy(cStratusBase).lerp(cStratusStorm, f);
    matMidBright.opacity = THREE.MathUtils.lerp(0.72, 0.88, f);
    matMidShade.opacity = THREE.MathUtils.lerp(0.62, 0.82, f);
    stratusMat.opacity = THREE.MathUtils.lerp(0.34, 0.62, f);
  };

  return {
    group,
    setStormFactor,
    update,
    dispose: () => {
      puffGeo.dispose();
      mats.forEach((m) => m.dispose());
      texLight.dispose();
      texSoft.dispose();
      texHigh.dispose();
    },
  };
}
