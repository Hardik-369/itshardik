import * as THREE from 'three';

export interface DragonBuildResult {
  group: THREE.Group;
  routePoints: THREE.Vector3[];
  curve: THREE.CatmullRomCurve3;
  /** Override the existing dragon to fly along a custom finale curve (head progress 0..1). */
  setFinaleSpline: (customCurve: THREE.CatmullRomCurve3, progress: number, elapsed: number) => void;
  /** Return the existing dragon to its peaceful closed sky orbit. */
  clearFinaleOverride: () => void;
  update: (elapsed: number) => void;
  dispose: () => void;
}

/**
 * Generates seamless overlapping Eastern dragon scale PBR textures on canvas:
 * - albedo multiplier (subtle ridge highlights & crevice AO)
 * - bump map (sharp semicircular overlapping carp/dragon scales)
 * - roughness map (damp overcast sheen on raised scale crowns, matte crevices)
 */
function createDragonScaleTextures(): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  dispose: () => void;
} {
  const size = 256;
  const cols = 8;
  const rows = 10;

  const makeCanvas = () => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  };

  const aC = makeCanvas();
  const bC = makeCanvas();
  const rC = makeCanvas();
  const aCtx = aC.getContext('2d')!;
  const bCtx = bC.getContext('2d')!;
  const rCtx = rC.getContext('2d')!;

  const aImg = aCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = (y / size) * rows;
    const row = Math.floor(v);
    const fy = v - row;
    const stagger = (row & 1) * 0.5;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * cols + stagger;
      const fx = u - Math.floor(u);

      // Compute overlapping semicircular scale height (check current + previous offset row)
      const d1 = Math.hypot((fx - 0.5) * 2.0, (fy - 0.15) * 1.15);
      const fx2 = ((u + 0.5) % 1.0) - 0.5;
      const d2 = Math.hypot(fx2 * 2.0, (fy + 0.85) * 1.15);

      let h = 0.25;
      let rim = 0.0;
      if (d2 < 1.05) {
        h = 0.45 + Math.max(0, 1.0 - d2 * d2) * 0.55;
        rim = Math.max(0, 1.0 - Math.abs(d2 - 0.92) * 8.0);
      } else if (d1 < 1.05) {
        h = 0.42 + Math.max(0, 1.0 - d1 * d1) * 0.58;
        rim = Math.max(0, 1.0 - Math.abs(d1 - 0.92) * 8.0);
      } else {
        // Subtle crevice shadow between scales
        h = 0.18 + Math.max(0, 1.0 - d1) * 0.12;
      }

      const alb = Math.min(255, Math.max(135, Math.round(182 + h * 62 - rim * 34)));
      const bmp = Math.min(255, Math.max(0, Math.round(h * 255)));
      // Raised scale crown is slightly glossier (lower roughness ~115) than deep crevice (~210)
      const rgh = Math.min(240, Math.max(105, Math.round(212 - h * 92 + rim * 20)));

      const i = (y * size + x) * 4;
      aImg.data[i] = alb;
      aImg.data[i + 1] = alb;
      aImg.data[i + 2] = alb;
      aImg.data[i + 3] = 255;

      bImg.data[i] = bmp;
      bImg.data[i + 1] = bmp;
      bImg.data[i + 2] = bmp;
      bImg.data[i + 3] = 255;

      rImg.data[i] = rgh;
      rImg.data[i + 1] = rgh;
      rImg.data[i + 2] = rgh;
      rImg.data[i + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const setup = (canvas: HTMLCanvasElement, isSrgb: boolean, rx: number, ry: number) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const albedo = setup(aC, true, 3.0, 14.0);
  const bump = setup(bC, false, 3.0, 14.0);
  const roughness = setup(rC, false, 3.0, 14.0);
  return {
    albedo,
    bump,
    roughness,
    dispose: () => {
      albedo.dispose();
      bump.dispose();
      roughness.dispose();
    },
  };
}

/**
 * Generates an iris texture for fierce golden-amber Eastern dragon eyes with vertical slit pupils.
 */
function createDragonEyeTexture(): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;

  const g = ctx.createRadialGradient(s / 2, s / 2, 8, s / 2, s / 2, s * 0.5);
  g.addColorStop(0.0, '#f3b642');
  g.addColorStop(0.45, '#d68324');
  g.addColorStop(0.78, '#7c2312');
  g.addColorStop(1.0, '#2a0b08');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);

  // Subtle iris striations
  ctx.strokeStyle = 'rgba(255, 224, 130, 0.35)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(s / 2 + Math.cos(a) * 14, s / 2 + Math.sin(a) * 14);
    ctx.lineTo(s / 2 + Math.cos(a) * 52, s / 2 + Math.sin(a) * 52);
    ctx.stroke();
  }

  // Crisp vertical dragon slit pupil
  ctx.fillStyle = '#0c0808';
  ctx.beginPath();
  ctx.ellipse(s / 2, s / 2, 9, 44, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Single continuous closed sky route weaving majestically around all 5 floating basalt islands
 * and high over the Summit monolith — generously clear of every island rim and gateway arch.
 */
export function getDragonSkyRoute(): THREE.Vector3[] {
  return [
    new THREE.Vector3(-38, 25, 24),   // Wide West sweep past Island 1
    new THREE.Vector3(-34, 37, 0),    // Climbing West corridor
    new THREE.Vector3(-33, 52, -24),  // Passing outside Island 3
    new THREE.Vector3(-18, 79, -52),  // Soaring high behind Summit Stone
    new THREE.Vector3(16, 82, -49),   // Dramatic crest behind Summit Arch
    new THREE.Vector3(32, 63, -29),   // Sweeping East of Island 4
    new THREE.Vector3(38, 43, -2),    // Banking wide East of Island 2
    new THREE.Vector3(31, 26, 25),    // Gliding above water basin vista
    new THREE.Vector3(8, 21, 35),     // Low heroic pass over Origin Arch
    new THREE.Vector3(-19, 17, 36),   // Turning gracefully back toward Island 1
  ];
}

/**
 * Anatomical radius profile along normalized spine parameter s ∈ [0..1] (0 = neck behind head, 1 = tail tip).
 */
function sampleBodyRadius(s: number): { rx: number; ry: number } {
  if (s < 0.08) {
    // Muscular neck right behind skull
    const t = s / 0.08;
    const base = THREE.MathUtils.lerp(1.06, 1.38, Math.sin(t * Math.PI * 0.5));
    return { rx: base * 0.94, ry: base * 1.06 };
  }
  if (s < 0.24) {
    // Broad powerful chest
    const t = (s - 0.08) / 0.16;
    const base = 1.38 + Math.sin(t * Math.PI) * 0.24;
    return { rx: base * 0.98, ry: base * 1.08 };
  }
  if (s < 0.62) {
    // Long supple undulating serpent torso
    const t = (s - 0.24) / 0.38;
    const base = THREE.MathUtils.lerp(1.38, 1.04, t) + Math.sin(t * Math.PI * 2.0) * 0.04;
    return { rx: base * 0.94, ry: base * 1.04 };
  }
  // Tapering powerful tail down to plume base
  const t = (s - 0.62) / 0.38;
  const base = Math.max(0.18, 1.04 * Math.pow(1 - t, 1.18));
  return { rx: base * 0.92, ry: base * 1.02 };
}

/**
 * Builds the colossal articulated red-and-white wingless Eastern dragon head (~4.8m long)
 * facing strictly along local +Z, with two-tone crimson & ivory facial patterning, white
 * brow arches, flared nostrils, fangs, fierce amber slit eyes, stag antlers, sweeping
 * whiskers, and crimson-and-white layered cranial mane locks.
 */
function buildDetailedDragonHead(
  redMat: THREE.MeshStandardMaterial,
  whiteMat: THREE.MeshStandardMaterial,
  hornMat: THREE.MeshStandardMaterial,
  eyeMat: THREE.MeshStandardMaterial,
  tongueMat: THREE.MeshStandardMaterial,
  geos: THREE.BufferGeometry[],
): { headGroup: THREE.Group; whiskers: THREE.Mesh[] } {
  const head = new THREE.Group();
  head.name = 'dragon_head_red_white';

  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };

  // --- CRANIUM & UPPER JAW (Red crown + White muzzle sides & upper-lip bridge) ---
  // Broad crimson skull dome
  const skullGeo = track(new THREE.SphereGeometry(1.18, 18, 14));
  skullGeo.scale(1.06, 0.86, 1.28);
  const skull = new THREE.Mesh(skullGeo, redMat);
  skull.position.set(0, 0.24, 0.15);
  skull.castShadow = true;
  head.add(skull);

  // Sculpted ivory cheek armor flares sweeping under the eyes
  const cheekGeo = track(new THREE.SphereGeometry(0.68, 14, 10));
  cheekGeo.scale(0.85, 0.62, 1.48);
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(cheekGeo, whiteMat);
    cheek.position.set(side * 0.86, -0.14, 0.62);
    cheek.rotation.set(0.08, side * 0.28, side * -0.14);
    cheek.castShadow = true;
    head.add(cheek);

    // Bold crimson upper cheekbone accent plate above white cheek
    const cheekRed = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.28, 1.25)), redMat);
    cheekRed.position.set(side * 0.96, 0.14, 0.35);
    cheekRed.rotation.set(0.06, side * 0.34, 0);
    head.add(cheekRed);
  }

  // Elongated upper snout bridge (CRIMSON dorsal center)
  const snoutRedGeo = track(new THREE.BoxGeometry(1.18, 0.62, 2.55));
  const snoutRed = new THREE.Mesh(snoutRedGeo, redMat);
  snoutRed.position.set(0, 0.12, 1.98);
  snoutRed.rotation.x = 0.05;
  snoutRed.castShadow = true;
  head.add(snoutRed);

  // Tapered crimson snout tip crest
  const snoutTipGeo = track(new THREE.SphereGeometry(0.76, 14, 10));
  snoutTipGeo.scale(0.95, 0.58, 1.12);
  const snoutTip = new THREE.Mesh(snoutTipGeo, redMat);
  snoutTip.position.set(0, 0.06, 3.12);
  snoutTip.castShadow = true;
  head.add(snoutTip);

  // Distinct IVORY-WHITE nasal center stripe & sculpted upper-lip flanks
  const noseStripeGeo = track(new THREE.BoxGeometry(0.34, 0.16, 2.25));
  const noseStripe = new THREE.Mesh(noseStripeGeo, whiteMat);
  noseStripe.position.set(0, 0.44, 1.86);
  noseStripe.rotation.x = 0.06;
  head.add(noseStripe);

  const lipSideGeo = track(new THREE.BoxGeometry(0.24, 0.36, 2.45));
  for (const side of [-1, 1]) {
    const lip = new THREE.Mesh(lipSideGeo, whiteMat);
    lip.position.set(side * 0.64, -0.14, 2.02);
    lip.rotation.set(0.04, side * -0.06, side * 0.12);
    lip.castShadow = true;
    head.add(lip);
  }

  // Iconic flared sculpted dragon nostril scrolls (crimson outside, white rim flare)
  const nostrilOuterGeo = track(new THREE.TorusGeometry(0.24, 0.11, 8, 14));
  const nostrilInnerGeo = track(new THREE.SphereGeometry(0.16, 8, 8));
  for (const side of [-1, 1]) {
    const nos = new THREE.Mesh(nostrilOuterGeo, whiteMat);
    nos.position.set(side * 0.46, 0.25, 3.24);
    nos.rotation.set(0.38, side * 0.65, 0);
    head.add(nos);

    const hole = new THREE.Mesh(nostrilInnerGeo, tongueMat);
    hole.position.set(side * 0.48, 0.21, 3.30);
    head.add(hole);
  }

  // --- LOWER JAW (Distinctive IVORY-WHITE chin/plate + crimson outer border) ---
  const jawGroup = new THREE.Group();
  jawGroup.position.set(0, -0.34, 0.55);
  jawGroup.rotation.x = 0.24; // fierce slightly parted roar

  const jawWhiteGeo = track(new THREE.BoxGeometry(1.16, 0.42, 2.55));
  const jawWhite = new THREE.Mesh(jawWhiteGeo, whiteMat);
  jawWhite.position.set(0, -0.08, 1.32);
  jawWhite.castShadow = true;
  jawGroup.add(jawWhite);

  // Crimson jaw trim running along lower sides
  const jawTrimGeo = track(new THREE.BoxGeometry(0.2, 0.26, 2.4));
  for (const side of [-1, 1]) {
    const jt = new THREE.Mesh(jawTrimGeo, redMat);
    jt.position.set(side * 0.6, -0.14, 1.24);
    jawGroup.add(jt);
  }

  // Sculpted ivory chin beard tufts sweeping backward underneath the jaw
  const beardGeo = track(new THREE.ConeGeometry(0.19, 1.45, 7));
  beardGeo.rotateX(-Math.PI * 0.58);
  for (let b = -2; b <= 2; b++) {
    const tuft = new THREE.Mesh(beardGeo, b % 2 === 0 ? whiteMat : redMat);
    tuft.position.set(b * 0.22, -0.34, 2.0 - Math.abs(b) * 0.28);
    tuft.scale.set(0.85, 0.9, 1.05 - Math.abs(b) * 0.14);
    jawGroup.add(tuft);
  }

  // Tongue nestled cleanly inside parted jaws
  const tongueGeo = track(new THREE.BoxGeometry(0.46, 0.12, 1.75));
  const tongue = new THREE.Mesh(tongueGeo, tongueMat);
  tongue.position.set(0, 0.12, 1.25);
  jawGroup.add(tongue);

  // Upper & lower curved ivory fangs
  const fangGeo = track(new THREE.ConeGeometry(0.085, 0.44, 7));
  const smallToothGeo = track(new THREE.ConeGeometry(0.052, 0.25, 6));
  for (const side of [-1, 1]) {
    // Large upper canines
    const uCanine = new THREE.Mesh(fangGeo, whiteMat);
    uCanine.position.set(side * 0.48, -0.32, 2.86);
    uCanine.rotation.set(Math.PI + 0.1, 0, side * 0.08);
    head.add(uCanine);

    // Lower canines pointing up
    const lCanine = new THREE.Mesh(fangGeo, whiteMat);
    lCanine.position.set(side * 0.42, 0.2, 2.34);
    lCanine.rotation.set(0.14, 0, side * -0.06);
    jawGroup.add(lCanine);

    // Rear serrated teeth row
    for (let t = 0; t < 4; t++) {
      const ut = new THREE.Mesh(smallToothGeo, whiteMat);
      ut.position.set(side * 0.52, -0.26, 2.35 - t * 0.36);
      ut.rotation.x = Math.PI;
      head.add(ut);

      const lt = new THREE.Mesh(smallToothGeo, whiteMat);
      lt.position.set(side * 0.46, 0.16, 1.92 - t * 0.34);
      jawGroup.add(lt);
    }
  }
  head.add(jawGroup);

  // --- FIERCE EYES & BOLD WHITE EYEBROW CRESTS ---
  const eyeGeo = track(new THREE.SphereGeometry(0.24, 14, 12));
  const browCurveGeo = (side: number) =>
    track(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.38, 0.56, 1.38),
          new THREE.Vector3(side * 0.72, 0.88, 1.05),
          new THREE.Vector3(side * 0.96, 0.94, 0.42),
          new THREE.Vector3(side * 1.18, 1.18, -0.36),
        ]),
        14,
        0.145,
        8,
        false,
      ),
    );
  const lidGeo = track(new THREE.TorusGeometry(0.26, 0.065, 6, 12, Math.PI));

  for (const side of [-1, 1]) {
    // Deep recessed amber eyeball with vertical slit pupil oriented outward-forward
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.78, 0.48, 1.02);
    eye.rotation.set(0, side * 0.85, 0);
    head.add(eye);

    // Bold sweeping IVORY-WHITE eyebrow ridge (classic red-and-white dragon silhouette!)
    const brow = new THREE.Mesh(browCurveGeo(side), whiteMat);
    brow.castShadow = true;
    head.add(brow);

    // Crimson upper eyelid rim hooding the eye fiercely
    const lid = new THREE.Mesh(lidGeo, redMat);
    lid.position.set(side * 0.78, 0.49, 1.04);
    lid.rotation.set(0.25, side * 0.78, side * -0.18);
    head.add(lid);

    // White teardrop crest sweeping under each eye
    const underMark = new THREE.Mesh(
      track(new THREE.ConeGeometry(0.11, 0.92, 6)),
      whiteMat,
    );
    underMark.position.set(side * 0.88, 0.24, 0.78);
    underMark.rotation.set(-Math.PI * 0.48, 0, side * -0.28);
    head.add(underMark);
  }

  // --- MAJESTIC BRANCHED STAG ANTLERS (Sweeping back ~5.4m, dark horn fading into ivory tines) ---
  for (const side of [-1, 1]) {
    const mainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.52, 0.92, -0.05),
      new THREE.Vector3(side * 0.96, 1.88, -1.25),
      new THREE.Vector3(side * 1.48, 2.48, -2.75),
      new THREE.Vector3(side * 1.85, 2.95, -4.35),
      new THREE.Vector3(side * 1.65, 3.35, -5.35),
    ]);
    const mainHorn = new THREE.Mesh(track(new THREE.TubeGeometry(mainCurve, 18, 0.14, 8, false)), hornMat);
    mainHorn.castShadow = true;
    head.add(mainHorn);

    // Three authentic antler tines branching upward/outward
    const tineConfigs = [
      [new THREE.Vector3(side * 0.98, 1.88, -1.28), new THREE.Vector3(side * 1.38, 2.68, -1.12), 0.085],
      [new THREE.Vector3(side * 1.42, 2.42, -2.55), new THREE.Vector3(side * 2.15, 3.38, -2.65), 0.08],
      [new THREE.Vector3(side * 1.72, 2.82, -3.72), new THREE.Vector3(side * 1.35, 3.78, -3.88), 0.07],
    ] as const;
    for (const [p0, p1, rad] of tineConfigs) {
      const tc = new THREE.CatmullRomCurve3([p0, p0.clone().lerp(p1, 0.55).add(new THREE.Vector3(side * 0.08, 0.14, 0)), p1]);
      const tine = new THREE.Mesh(track(new THREE.TubeGeometry(tc, 8, rad, 6, false)), whiteMat);
      tine.castShadow = true;
      head.add(tine);
    }

    // Swept-back pointed ivory ears flanking the skull
    const ear = new THREE.Mesh(track(new THREE.ConeGeometry(0.24, 1.35, 7)), redMat);
    ear.position.set(side * 1.08, 0.62, -0.45);
    ear.rotation.set(-Math.PI * 0.44, side * 0.35, side * -0.58);
    head.add(ear);
  }

  // --- SWEEPING IVORY-WHITE WHISKERS (Animated barbels streaming 6m back!) ---
  const whiskers: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const wc = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.62, 0.06, 2.95),
      new THREE.Vector3(side * 1.55, -0.08, 2.15),
      new THREE.Vector3(side * 2.38, 0.25, 0.65),
      new THREE.Vector3(side * 2.95, 0.12, -1.35),
      new THREE.Vector3(side * 2.62, 0.42, -3.15),
    ]);
    const wMesh = new THREE.Mesh(track(new THREE.TubeGeometry(wc, 18, 0.055, 6, false)), whiteMat);
    head.add(wMesh);
    whiskers.push(wMesh);
  }

  // --- LAYERED CRIMSON & WHITE CRANIAL MANE FRINGE ---
  const maneLocks = 22;
  const lockGeo = track(new THREE.ConeGeometry(0.32, 2.35, 6));
  lockGeo.rotateX(-Math.PI * 0.52);
  for (let i = 0; i < maneLocks; i++) {
    const ang = (i / maneLocks) * Math.PI * 2;
    const isWhite = i % 2 === 0;
    const lock = new THREE.Mesh(lockGeo, isWhite ? whiteMat : redMat);
    const rx = 1.18 + (i % 3) * 0.14;
    const ry = 0.96 + (i % 2) * 0.12;
    lock.position.set(Math.cos(ang) * rx, Math.sin(ang) * ry + 0.15, -0.92 - (i % 2) * 0.28);
    lock.rotation.set(Math.sin(ang) * 0.32, -Math.cos(ang) * 0.42, ang);
    lock.scale.set(0.95 + (i % 3) * 0.14, 0.62, 0.95 + (i % 2) * 0.45);
    lock.castShadow = true;
    head.add(lock);
  }

  return { headGroup: head, whiskers };
}

/**
 * Builds one powerful scaly wingless Eastern dragon leg with 4 dark-ivory talons
 * and swept crimson/white leg tuft plumes.
 */
function buildDragonLeg(
  side: -1 | 1,
  isFront: boolean,
  redMat: THREE.MeshStandardMaterial,
  whiteMat: THREE.MeshStandardMaterial,
  hornMat: THREE.MeshStandardMaterial,
  geos: THREE.BufferGeometry[],
): THREE.Group {
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const leg = new THREE.Group();
  const s = isFront ? 1.0 : 1.08;

  // Muscular upper thigh/shoulder angled slightly out & back in graceful flying stride
  const upperGeo = track(new THREE.CapsuleGeometry(0.42 * s, 1.35 * s, 6, 10));
  const upper = new THREE.Mesh(upperGeo, redMat);
  upper.position.set(side * 0.65 * s, -0.45 * s, -0.55 * s);
  upper.rotation.set(0.75, 0, side * 0.55);
  upper.castShadow = true;
  leg.add(upper);

  // Lower scaly forearm swept gracefully forward/down
  const foreGeo = track(new THREE.CapsuleGeometry(0.3 * s, 1.45 * s, 6, 10));
  const fore = new THREE.Mesh(foreGeo, whiteMat);
  fore.position.set(side * 1.15 * s, -1.32 * s, -0.35 * s);
  fore.rotation.set(-0.35, 0, side * 0.22);
  fore.castShadow = true;
  leg.add(fore);

  // Trailing crimson-and-white flame tuft plume behind elbow
  const tuftGeo = track(new THREE.ConeGeometry(0.24 * s, 1.8 * s, 6));
  tuftGeo.rotateX(-Math.PI * 0.5);
  const tuft1 = new THREE.Mesh(tuftGeo, whiteMat);
  tuft1.position.set(side * 1.05 * s, -0.95 * s, -1.62 * s);
  const tuft2 = new THREE.Mesh(tuftGeo, redMat);
  tuft2.position.set(side * 0.92 * s, -0.78 * s, -1.48 * s);
  tuft2.scale.setScalar(0.82);
  leg.add(tuft1, tuft2);

  // Paw + 4 splayed curved dark-ivory talons
  const paw = new THREE.Mesh(track(new THREE.SphereGeometry(0.34 * s, 10, 8)), redMat);
  paw.scale.set(1.15, 0.72, 1.25);
  paw.position.set(side * 1.25 * s, -2.02 * s, 0.1 * s);
  leg.add(paw);

  const clawGeo = track(new THREE.ConeGeometry(0.08 * s, 0.65 * s, 6));
  clawGeo.rotateX(Math.PI * 0.68);
  for (let c = -1.5; c <= 1.5; c += 1) {
    const claw = new THREE.Mesh(clawGeo, hornMat);
    claw.position.set(side * 1.25 * s + c * 0.16 * s, -2.14 * s, 0.54 * s - Math.abs(c) * 0.08);
    claw.rotation.y = c * 0.24;
    leg.add(claw);
  }

  return leg;
}

/**
 * Creates the colossal (~48m long) articulated wingless red-and-white Eastern dragon
 * gliding continuously along a single fixed closed sky route around all 5 floating islands.
 */
export function buildWinglessDragon(onLapComplete?: () => void): DragonBuildResult {
  const group = new THREE.Group();
  group.name = 'colossal_red_white_dragon';

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const scaleTex = createDragonScaleTextures();
  const eyeTex = createDragonEyeTexture();

  // Rich weathered imperial cinnabar crimson scale material
  const redScaleMat = new THREE.MeshStandardMaterial({
    color: '#a3241e',
    map: scaleTex.albedo,
    bumpMap: scaleTex.bump,
    bumpScale: 0.14,
    roughnessMap: scaleTex.roughness,
    roughness: 0.56,
    metalness: 0.14,
    envMapIntensity: 0.95,
  });

  // Warm pearl ivory-white armor/plume material
  const whiteMat = new THREE.MeshStandardMaterial({
    color: '#e6e0d4',
    map: scaleTex.albedo,
    bumpMap: scaleTex.bump,
    bumpScale: 0.06,
    roughness: 0.64,
    metalness: 0.05,
    envMapIntensity: 0.8,
  });

  // Body material uses vertex colors to blend crimson dorsal scales & ivory ribbed belly plates seamlessly
  const bodyMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    color: '#ffffff',
    map: scaleTex.albedo,
    bumpMap: scaleTex.bump,
    bumpScale: 0.16,
    roughnessMap: scaleTex.roughness,
    roughness: 0.54,
    metalness: 0.14,
    envMapIntensity: 0.92,
  });

  const hornMat = new THREE.MeshStandardMaterial({
    color: '#5a4e42',
    roughness: 0.72,
    metalness: 0.08,
  });

  const eyeMat = new THREE.MeshStandardMaterial({
    map: eyeTex,
    roughness: 0.08,
    metalness: 0.1,
    emissive: new THREE.Color('#6a3408'),
    emissiveIntensity: 0.28,
  });

  const tongueMat = new THREE.MeshStandardMaterial({
    color: '#56181c',
    roughness: 0.35,
    metalness: 0.02,
  });

  mats.push(redScaleMat, whiteMat, bodyMat, hornMat, eyeMat, tongueMat);

  // --- SINGLE FIXED CLOSED ROUTE AROUND ALL FLOATING ISLANDS ---
  const routePoints = getDragonSkyRoute();
  const curve = new THREE.CatmullRomCurve3(routePoints, true, 'centripetal', 0.5);
  const routeLength = curve.getLength();
  const dragonLength = 48.0; // colossal ~48m wingless sky dragon!

  // --- DYNAMIC LOFTED SERPENTINE BODY GEOMETRY (updated smoothly along fixed route every frame) ---
  const spineSegs = 56;
  const radialSegs = 14;
  const ringVerts = radialSegs + 1;
  const vertCount = (spineSegs + 1) * ringVerts;
  const posArr = new Float32Array(vertCount * 3);
  const uvArr = new Float32Array(vertCount * 2);
  const colArr = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  const colCrimson = new THREE.Color('#a0231d');
  const colDeepCrimson = new THREE.Color('#6e1714');
  const colIvory = new THREE.Color('#e8e2d6');
  const colBellyShade = new THREE.Color('#cbc2b1');
  const tmpCol = new THREE.Color();

  for (let i = 0; i <= spineSegs; i++) {
    const s = i / spineSegs;
    for (let j = 0; j <= radialSegs; j++) {
      const idx = i * ringVerts + j;
      const vFrac = j / radialSegs; // 0 = top (+Y), 0.25 = right (+X), 0.5 = bottom (-Y), 0.75 = left (-X)
      uvArr[idx * 2] = vFrac;
      uvArr[idx * 2 + 1] = s;

      const angle = vFrac * Math.PI * 2;
      const yCos = Math.cos(angle); // +1 top dorsal, -1 bottom belly
      // Crimson dorsal & upper sides transitioning sharply into ivory-white ribbed belly plates
      if (yCos > -0.22) {
        const flank = THREE.MathUtils.smoothstep(yCos, -0.22, 0.35);
        tmpCol.copy(colIvory).lerp(colCrimson, flank);
        // Subtle deeper crimson stripe along very top ridge
        tmpCol.lerp(colDeepCrimson, THREE.MathUtils.smoothstep(yCos, 0.72, 1.0) * 0.45);
      } else {
        const rib = Math.sin(s * Math.PI * 64.0) * 0.5 + 0.5;
        tmpCol.copy(colIvory).lerp(colBellyShade, (1 - rib) * 0.32);
      }
      colArr[idx * 3] = tmpCol.r;
      colArr[idx * 3 + 1] = tmpCol.g;
      colArr[idx * 3 + 2] = tmpCol.b;
    }
  }

  for (let i = 0; i < spineSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringVerts + j;
      const b = a + 1;
      const c = (i + 1) * ringVerts + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const bodyGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(posArr, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  bodyGeo.setAttribute('position', posAttr);
  bodyGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  bodyGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  bodyGeo.setIndex(indices);
  geos.push(bodyGeo);

  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.name = 'dragon_body_mesh';
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.frustumCulled = false;
  group.add(bodyMesh);

  // --- DORSAL SPINE CREST (42 sculpted ivory/crimson ridge fins following live backbone) ---
  const finCount = 42;
  const finGeo = new THREE.ConeGeometry(0.24, 1.25, 5);
  finGeo.rotateX(-Math.PI * 0.28);
  finGeo.translate(0, 0.48, -0.18);
  geos.push(finGeo);
  const finMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.58,
    metalness: 0.08,
  });
  mats.push(finMat);
  const finInst = new THREE.InstancedMesh(finGeo, finMat, finCount);
  finInst.name = 'dragon_dorsal_fins';
  finInst.castShadow = true;
  finInst.frustumCulled = false;
  const finColor = new THREE.Color();
  for (let i = 0; i < finCount; i++) {
    finColor.set(i % 3 === 0 ? '#ebe4d6' : '#a92a22');
    finInst.setColorAt(i, finColor);
  }
  if (finInst.instanceColor) finInst.instanceColor.needsUpdate = true;
  group.add(finInst);

  // --- ARTICULATED HEAD ---
  const { headGroup, whiskers } = buildDetailedDragonHead(
    redScaleMat,
    whiteMat,
    hornMat,
    eyeMat,
    tongueMat,
    geos,
  );
  headGroup.scale.setScalar(1.18); // monumental readable red & white dragon head!
  group.add(headGroup);

  // --- FOUR POWERFUL WINGLESS LEGS ---
  const legFrontL = buildDragonLeg(-1, true, redScaleMat, whiteMat, hornMat, geos);
  const legFrontR = buildDragonLeg(1, true, redScaleMat, whiteMat, hornMat, geos);
  const legRearL = buildDragonLeg(-1, false, redScaleMat, whiteMat, hornMat, geos);
  const legRearR = buildDragonLeg(1, false, redScaleMat, whiteMat, hornMat, geos);
  group.add(legFrontL, legFrontR, legRearL, legRearR);

  // --- MAGNIFICENT RED & WHITE PLUMED TAIL FAN ---
  const tailFan = new THREE.Group();
  tailFan.name = 'dragon_tail_plume';
  const plumeGeo = new THREE.ConeGeometry(0.45, 5.2, 7);
  plumeGeo.rotateX(-Math.PI * 0.5);
  plumeGeo.translate(0, 0, -2.6);
  geos.push(plumeGeo);
  for (let p = -3; p <= 3; p++) {
    const isWhite = Math.abs(p) % 2 === 1;
    const pl = new THREE.Mesh(plumeGeo, isWhite ? whiteMat : redScaleMat);
    pl.rotation.set(0.08 * Math.sin(p), p * 0.14, 0);
    const sc = 1.05 - Math.abs(p) * 0.12;
    pl.scale.set(0.68 * sc, 0.34 * sc, sc);
    tailFan.add(pl);
  }
  group.add(tailFan);

  // Pre-allocated math scratchpads for smooth zero-allocation per-frame spline kinematics
  const spineCenters: THREE.Vector3[] = Array.from({ length: spineSegs + 1 }, () => new THREE.Vector3());
  const spineTangents: THREE.Vector3[] = Array.from({ length: spineSegs + 1 }, () => new THREE.Vector3());
  const spineRights: THREE.Vector3[] = Array.from({ length: spineSegs + 1 }, () => new THREE.Vector3());
  const spineUps: THREE.Vector3[] = Array.from({ length: spineSegs + 1 }, () => new THREE.Vector3());
  const worldUp = new THREE.Vector3(0, 1, 0);
  const tmpPt = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  const tmpBasis = new THREE.Matrix4();
  const dummy = new THREE.Object3D();

  const speedMps = 13.5; // majestic, stately aerial glide (completes full island loop ~every 24s)

  const placeAttachment = (
    obj: THREE.Object3D,
    center: THREE.Vector3,
    right: THREE.Vector3,
    up: THREE.Vector3,
    forward: THREE.Vector3,
  ) => {
    obj.position.copy(center);
    // Align local +Z along forward tangent, +Y along up, +X along right (using negated right for right-handed cross!)
    const left = tmpPt.copy(right).negate();
    tmpBasis.makeBasis(left, up, forward);
    obj.quaternion.setFromRotationMatrix(tmpBasis);
  };

  let prevHeadU = 0.84;
  let lastLapElapsed = -999;
  let finaleOverrideActive = false;

  const updateBodyFromCurve = (
    activeCurve: THREE.CatmullRomCurve3,
    activeLen: number,
    headU: number,
    closed: boolean,
    elapsed: number,
    waveScale = 1.0,
  ) => {
    for (let i = 0; i <= spineSegs; i++) {
      const s = i / spineSegs;
      const distBack = s * dragonLength;
      const rawU = headU - distBack / activeLen;
      const u = closed ? ((rawU % 1.0) + 1.0) % 1.0 : THREE.MathUtils.clamp(rawU, 0.0, 1.0);
      activeCurve.getPointAt(u, spineCenters[i]);
      activeCurve.getTangentAt(u, spineTangents[i]).normalize();

      spineRights[i].crossVectors(spineTangents[i], worldUp);
      if (spineRights[i].lengthSq() < 1e-5) spineRights[i].set(1, 0, 0);
      spineRights[i].normalize();
      spineUps[i].crossVectors(spineRights[i], spineTangents[i]).normalize();

      const waveWeight = THREE.MathUtils.smoothstep(s, 0.0, 0.16) * waveScale;
      const latWave = Math.sin(elapsed * 2.15 - s * 10.5) * 1.45 * waveWeight;
      const vertWave = Math.cos(elapsed * 1.75 - s * 8.2) * 0.68 * waveWeight;
      spineCenters[i].addScaledVector(spineRights[i], latWave);
      spineCenters[i].addScaledVector(spineUps[i], vertWave);

      const { rx, ry } = sampleBodyRadius(s);
      for (let j = 0; j <= radialSegs; j++) {
        const angle = (j / radialSegs) * Math.PI * 2;
        const sinA = Math.sin(angle) * rx;
        const cosA = Math.cos(angle) * ry;
        const idx = (i * ringVerts + j) * 3;
        posArr[idx] = spineCenters[i].x + spineRights[i].x * sinA + spineUps[i].x * cosA;
        posArr[idx + 1] = spineCenters[i].y + spineRights[i].y * sinA + spineUps[i].y * cosA;
        posArr[idx + 2] = spineCenters[i].z + spineRights[i].z * sinA + spineUps[i].z * cosA;
      }
    }
    posAttr.needsUpdate = true;
    bodyGeo.computeVertexNormals();

    placeAttachment(headGroup, spineCenters[0], spineRights[0], spineUps[0], spineTangents[0]);
    whiskers.forEach((w, idx) => {
      w.rotation.x = Math.sin(elapsed * 4.2 + idx * 1.4) * 0.08;
      w.rotation.y = Math.cos(elapsed * 3.1 + idx * 2.0) * 0.06;
    });

    for (let f = 0; f < finCount; f++) {
      const s = 0.04 + (f / (finCount - 1)) * 0.88;
      const fi = Math.min(spineSegs, Math.round(s * spineSegs));
      const { ry } = sampleBodyRadius(s);
      tmpPt.copy(spineCenters[fi]).addScaledVector(spineUps[fi], ry * 0.86);
      dummy.position.copy(tmpPt);
      tmpTan.copy(spineRights[fi]).negate();
      tmpBasis.makeBasis(tmpTan, spineUps[fi], spineTangents[fi]);
      dummy.quaternion.setFromRotationMatrix(tmpBasis);
      const scaleH = Math.max(0.4, (1.15 - Math.abs(s - 0.25) * 0.65) * (1 - s * 0.48));
      dummy.scale.set(0.85 * scaleH, 1.15 * scaleH, 1.0 * scaleH);
      dummy.updateMatrix();
      finInst.setMatrixAt(f, dummy.matrix);
    }
    finInst.instanceMatrix.needsUpdate = true;

    const iFront = Math.round(0.16 * spineSegs);
    const iRear = Math.round(0.56 * spineSegs);
    placeAttachment(legFrontL, spineCenters[iFront], spineRights[iFront], spineUps[iFront], spineTangents[iFront]);
    placeAttachment(legFrontR, spineCenters[iFront], spineRights[iFront], spineUps[iFront], spineTangents[iFront]);
    placeAttachment(legRearL, spineCenters[iRear], spineRights[iRear], spineUps[iRear], spineTangents[iRear]);
    placeAttachment(legRearR, spineCenters[iRear], spineRights[iRear], spineUps[iRear], spineTangents[iRear]);
    placeAttachment(tailFan, spineCenters[spineSegs], spineRights[spineSegs], spineUps[spineSegs], spineTangents[spineSegs]);
  };

  const update = (elapsed: number) => {
    if (finaleOverrideActive) return;
    const headU = ((0.84 + (elapsed * speedMps) / routeLength) % 1.0 + 1.0) % 1.0;
    // Trigger dragon roar whenever the dragon completes a full orbit around the islands
    if (elapsed > 1.0 && prevHeadU > 0.85 && headU < 0.15 && elapsed - lastLapElapsed > 6.0) {
      lastLapElapsed = elapsed;
      onLapComplete?.();
    }
    prevHeadU = headU;
    updateBodyFromCurve(curve, routeLength, headU, true, elapsed, 1.0);
  };

  const setFinaleSpline = (customCurve: THREE.CatmullRomCurve3, progress: number, elapsed: number) => {
    finaleOverrideActive = true;
    const len = Math.max(10, customCurve.getLength());
    updateBodyFromCurve(customCurve, len, progress, customCurve.closed, elapsed, 0.85);
  };

  const clearFinaleOverride = () => {
    finaleOverrideActive = false;
  };

  // Evaluate initial pose immediately so frame 0 renders perfectly
  update(0);

  return {
    group,
    routePoints,
    curve,
    setFinaleSpline,
    clearFinaleOverride,
    update,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      scaleTex.dispose();
      eyeTex.dispose();
    },
  };
}
