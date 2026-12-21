import * as THREE from 'three';
import {
  HUMAN_EYE_HEIGHT,
  ISLANDS,
  SPAWN_CONFIG,
  type IslandId,
  type Vec3Tuple,
} from '../world/worldLayout';

export type PlayerAnimState = 'idle' | 'walk' | 'sprint' | 'jump' | 'fall' | 'tumble';

export interface SurfaceSupport {
  y: number;
  islandId: IslandId | 'base' | 'slab';
}

export interface VoxelPlayerOptions {
  /** Returns ground support elevation directly below (x, z) if standing above terrain, an island, or a stepping slab. */
  sampleSupport: (x: number, y: number, z: number) => SurfaceSupport | null;
  /** Optional collision callback for solid obstacle circles (e.g. thick pillars/altar). Returns pushed XZ. */
  resolveHorizontalObstacles?: (x: number, y: number, z: number, radius: number) => { x: number; z: number };
  /** Fired whenever the player reaches a new island checkpoint (or base). */
  onCheckpoint?: (id: IslandId | 'base', pos: THREE.Vector3) => void;
  /** Fired if player falls into the mist before the finale and triggers silent respawn fade. */
  onRespawnFade?: (opacity: number) => void;
}

export interface VoxelPlayerController {
  root: THREE.Group;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  cameraPitch: number;
  grounded: boolean;
  animState: PlayerAnimState;
  activeIsland: IslandId | 'base';
  /** Read current world camera forward direction (flattened or 3D) for progressive culling. */
  getCameraForward: (out: THREE.Vector3) => THREE.Vector3;
  /** Read current player torso world center for magnetic relic pulls. */
  getTorsoWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  /** Enable/disable live keyboard & pointer-look controls (disabled during modal or finale). */
  setControlsEnabled: (enabled: boolean) => void;
  setAudioMuted: (muted: boolean) => void;
  unlockAudio: () => void;
  /** Force player into tumble launch (used by Summit Dragon Finale strike). */
  launchForFinale: (velocity: THREE.Vector3) => void;
  /** Reset player back to Base spawn facing north through the Origin Arch. */
  resetToSpawn: () => void;
  /** Teleport smoothly onto an island viewpoint/checkpoint when Inspector preset is used. */
  teleportTo: (pos: Vec3Tuple, facingYaw?: number, islandId?: IslandId | 'base') => void;
  /** Step physics, limb animation, and third-person chase camera. */
  update: (
    dt: number,
    elapsed: number,
    camera: THREE.PerspectiveCamera,
    options?: {
      driveCamera?: boolean;
      finaleOverride?: boolean;
      extraShake?: THREE.Vector3;
      snapCamera?: boolean;
    },
  ) => void;
  dispose: () => void;
}

/**
 * Generates crisp procedural pixel-canvas fabric/skin textures (`NearestFilter`)
 * matching the muted charcoal-slate / weathered olive Deccan explorer aesthetic.
 */
function createPixelTexture(
  w: number,
  h: number,
  painter: (x: number, y: number) => string,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      ctx.fillStyle = painter(x, y);
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** Subtle procedural stone/gravel footstep synth (Web Audio API, no external files). */
function createFootstepAudio() {
  let ctx: AudioContext | null = null;
  let noiseBuf: AudioBuffer | null = null;
  let muted = false;

  const ensure = () => {
    if (!ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        const len = Math.floor(ctx.sampleRate * 0.14);
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
        }
      } catch {
        return null;
      }
    }
    return ctx;
  };

  return {
    unlock: () => {
      const c = ensure();
      if (c && c.state === 'suspended') {
        void c.resume().catch(() => {
          /* ignore */
        });
      }
    },
    setMuted: (m: boolean) => {
      muted = m;
    },
    playStep: (sprinting: boolean, isLanding = false) => {
      if (muted) return;
      const c = ctx;
      if (!c || !noiseBuf || c.state !== 'running') return;
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      const filter = c.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = (isLanding ? 210 : sprinting ? 380 : 300) + Math.random() * 95;
      filter.Q.value = 1.25;
      const gain = c.createGain();
      const vol = isLanding ? 0.16 : sprinting ? 0.085 : 0.055;
      gain.gain.setValueAtTime(vol, c.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.12);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(c.destination);
      src.start();
    },
    dispose: () => {
      if (ctx) {
        void ctx.close().catch(() => {
          /* ignore */
        });
        ctx = null;
      }
    },
  };
}

/**
 * Crisp articulated Minecraft-proportioned voxel explorer (`height = 1.8m`, exact real-world scale):
 * `root -> bodyPivot -> torso -> head`, `leftArm`, `rightArm`, `leftLeg`, `rightLeg`
 * with coyote time (0.14s), jump buffering (0.12s), landing dip, and third-person chase camera.
 */
export function buildVoxelPlayer(
  canvasEl: HTMLElement,
  options: VoxelPlayerOptions,
): VoxelPlayerController {
  const root = new THREE.Group();
  root.name = 'voxel_explorer_player';

  // Inner pivot lets us apply subtle landing dip and finale tumble without shifting collision base
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'player_body_pivot';
  root.add(bodyPivot);

  const texs: THREE.Texture[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const jacketTex = createPixelTexture(16, 16, (x, y) => {
    const n = hash2(x, y) * 14 - 7;
    const isTrim = y >= 13 || x === 7 || x === 8;
    const base = isTrim ? [58, 66, 74] : [39, 44, 50];
    return `rgb(${Math.max(18, base[0] + n)},${Math.max(20, base[1] + n)},${Math.max(24, base[2] + n)})`;
  });
  const jacketChestTex = createPixelTexture(16, 16, (x, y) => {
    const n = hash2(x + 2, y) * 12 - 6;
    if (x >= 7 && x <= 8 && y >= 2) return 'rgb(76,82,88)'; // weathered zipper seam
    if (y <= 2 && x >= 5 && x <= 10) return 'rgb(168,142,96)'; // subtle bronze-tan scarf collar
    if ((x === 3 || x === 12) && y >= 9 && y <= 11) return 'rgb(64,70,76)'; // pocket flap
    const base = [42, 48, 55];
    return `rgb(${Math.max(18, base[0] + n)},${Math.max(20, base[1] + n)},${Math.max(24, base[2] + n)})`;
  });
  const pantsTex = createPixelTexture(8, 12, (x, y) => {
    const n = hash2(x + 9, y + 3) * 12 - 6;
    if (y >= 9) return `rgb(${36 + n * 0.4},${30 + n * 0.4},${26 + n * 0.4})`; // dark leather boots
    const isPocket = y >= 3 && y <= 5 && (x === 0 || x === 7);
    const base = isPocket ? [66, 70, 50] : [76, 80, 58]; // weathered olive cargo pants
    return `rgb(${base[0] + n},${base[1] + n},${base[2] + n})`;
  });
  const faceTex = createPixelTexture(8, 8, (x, y) => {
    if (y <= 1 || (y === 2 && (x <= 1 || x >= 6))) return 'rgb(30,27,26)'; // dark hair
    if (y === 3 && (x === 2 || x === 5)) return 'rgb(28,31,34)'; // eyes
    if (y === 4 && (x === 2 || x === 5)) return 'rgb(186,148,120)'; // under-eye cheek
    if (y === 5 && x >= 3 && x <= 4) return 'rgb(154,116,92)'; // mouth shade
    const n = hash2(x + 17, y) * 10 - 5;
    return `rgb(${198 + n},${158 + n},${126 + n})`; // matte explorer skin tone
  });
  const hairTex = createPixelTexture(8, 8, (x, y) => {
    const n = hash2(x + 4, y + 11) * 10 - 5;
    return `rgb(${28 + n},${26 + n},${25 + n})`;
  });
  const sleeveTex = createPixelTexture(8, 12, (x, y) => {
    const n = hash2(x + 22, y + 5) * 12 - 6;
    if (y >= 10) return `rgb(${190 + n * 0.5},${150 + n * 0.5},${120 + n * 0.5})`; // hand
    const base = [41, 47, 54];
    return `rgb(${base[0] + n},${base[1] + n},${base[2] + n})`;
  });
  const packTex = createPixelTexture(8, 10, (x, y) => {
    const n = hash2(x + 5, y + 19) * 12 - 6;
    if (y === 3 || y === 7) return 'rgb(138,108,68)'; // leather strap buckles
    return `rgb(${58 + n},${52 + n},${42 + n})`; // canvas field pack
  });
  texs.push(jacketTex, jacketChestTex, pantsTex, faceTex, hairTex, sleeveTex, packTex);

  const mkMat = (map: THREE.Texture, roughness = 0.88) => {
    const m = new THREE.MeshStandardMaterial({ map, roughness, metalness: 0.04 });
    mats.push(m);
    return m;
  };
  const jacketMat = mkMat(jacketTex, 0.88);
  const chestMat = mkMat(jacketChestTex, 0.86);
  const pantsMat = mkMat(pantsTex, 0.9);
  const faceMat = mkMat(faceTex, 0.82);
  const hairMat = mkMat(hairTex, 0.9);
  const sleeveMat = mkMat(sleeveTex, 0.86);
  const packMat = mkMat(packTex, 0.9);

  // Exact Minecraft proportions scaled to 1.80m total height:
  // legs: 0.675m | torso: 0.675m | head: 0.45m => total = 1.80m
  const legH = 0.675;
  const torsoH = 0.675;
  const torsoW = 0.45;
  const torsoD = 0.225;
  const armW = 0.225;
  const headS = 0.45;

  // Torso anchored at hip height (y = 0.675m)
  const torso = new THREE.Group();
  torso.position.y = legH + torsoH * 0.5;
  bodyPivot.add(torso);

  const torsoGeo = new THREE.BoxGeometry(torsoW, torsoH, torsoD);
  geos.push(torsoGeo);
  const torsoMesh = new THREE.Mesh(torsoGeo, [
    jacketMat, // +x
    jacketMat, // -x
    jacketMat, // +y
    jacketMat, // -y
    jacketMat, // +z (back)
    chestMat, // -z (front facing player's -Z forward)
  ]);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torso.add(torsoMesh);

  // Compact weathered canvas field pack on back (+Z)
  const packGeo = new THREE.BoxGeometry(0.32, 0.42, 0.13);
  geos.push(packGeo);
  const packMesh = new THREE.Mesh(packGeo, packMat);
  packMesh.position.set(0, 0.04, torsoD * 0.5 + 0.065);
  packMesh.castShadow = true;
  torso.add(packMesh);

  // Head pivot at neck top of torso
  const headPivot = new THREE.Group();
  headPivot.position.set(0, torsoH * 0.5, 0);
  torso.add(headPivot);

  const headGeo = new THREE.BoxGeometry(headS, headS, headS);
  geos.push(headGeo);
  const headMesh = new THREE.Mesh(headGeo, [
    hairMat,
    hairMat,
    hairMat,
    faceMat,
    hairMat, // +z back of head
    faceMat, // -z front face looking forward
  ]);
  headMesh.position.y = headS * 0.5;
  headMesh.castShadow = true;
  headPivot.add(headMesh);

  // Articulated arms pivoting at shoulders
  const armGeo = new THREE.BoxGeometry(armW, torsoH, armW);
  geos.push(armGeo);

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-(torsoW * 0.5 + armW * 0.5), torsoH * 0.5 - 0.08, 0);
  torso.add(leftArmPivot);
  const leftArmMesh = new THREE.Mesh(armGeo, sleeveMat);
  leftArmMesh.position.y = -torsoH * 0.5 + 0.08;
  leftArmMesh.castShadow = true;
  leftArmPivot.add(leftArmMesh);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(torsoW * 0.5 + armW * 0.5, torsoH * 0.5 - 0.08, 0);
  torso.add(rightArmPivot);
  const rightArmMesh = new THREE.Mesh(armGeo, sleeveMat);
  rightArmMesh.position.y = -torsoH * 0.5 + 0.08;
  rightArmMesh.castShadow = true;
  rightArmPivot.add(rightArmMesh);

  // Articulated legs pivoting at hips (y = legH)
  const legGeo = new THREE.BoxGeometry(armW, legH, armW);
  geos.push(legGeo);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-armW * 0.5, legH, 0);
  bodyPivot.add(leftLegPivot);
  const leftLegMesh = new THREE.Mesh(legGeo, pantsMat);
  leftLegMesh.position.y = -legH * 0.5;
  leftLegMesh.castShadow = true;
  leftLegPivot.add(leftLegMesh);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(armW * 0.5, legH, 0);
  bodyPivot.add(rightLegPivot);
  const rightLegMesh = new THREE.Mesh(legGeo, pantsMat);
  rightLegMesh.position.y = -legH * 0.5;
  rightLegMesh.castShadow = true;
  rightLegPivot.add(rightLegMesh);

  // Subtle grounded contact shadow blob beneath boots
  const shadowGeo = new THREE.CircleGeometry(0.42, 18);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: '#0a0d10',
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  geos.push(shadowGeo);
  mats.push(shadowMat);
  const contactBlob = new THREE.Mesh(shadowGeo, shadowMat);
  contactBlob.position.y = 0.03;
  root.add(contactBlob);

  // Physics & animation state
  const position = new THREE.Vector3(...SPAWN_CONFIG.position);
  const velocity = new THREE.Vector3();
  let yaw = 0; // 0 = facing North (-Z) straight through Origin Arch
  let cameraYaw = 0;
  let cameraPitch = 0.24; // slight downward chase pitch showing both explorer & ahead path
  let grounded = true;
  let coyoteTimer = 0;
  let jumpBufferTimer = 0;
  let landingDip = 0;
  let walkPhase = 0;
  let stepAccum = 0;
  let animState: PlayerAnimState = 'idle';
  let activeIsland: IslandId | 'base' = 'base';
  let checkpointPos = new THREE.Vector3(...SPAWN_CONFIG.position);
  let checkpointIsland: IslandId | 'base' = 'base';
  let respawning = false;
  let respawnTimer = 0;
  let controlsEnabled = false;
  let finaleTumble = false;

  const footAudio = createFootstepAudio();

  // Input listeners
  const keys = new Set<string>();
  let isDragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'Space' && controlsEnabled) {
      jumpBufferTimer = 0.12;
      e.preventDefault();
    }
    keys.add(e.code);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };
  const onBlur = () => {
    keys.clear();
    isDragging = false;
  };
  const onMouseMove = (e: MouseEvent) => {
    if (!controlsEnabled) return;
    if (document.pointerLockElement === canvasEl) {
      cameraYaw -= e.movementX * 0.0024;
      cameraPitch = THREE.MathUtils.clamp(cameraPitch + e.movementY * 0.0022, -0.58, 1.05);
    } else if (isDragging) {
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      cameraYaw -= dx * 0.0046;
      cameraPitch = THREE.MathUtils.clamp(cameraPitch + dy * 0.004, -0.58, 1.05);
    }
  };
  const onPointerDown = (e: PointerEvent) => {
    if (!controlsEnabled || e.button !== 0) return;
    isDragging = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  };
  const onPointerUp = () => {
    isDragging = false;
  };
  const onDoubleClick = () => {
    if (!controlsEnabled) return;
    // Pointer lock is optional; gracefully ignore if rejected inside iframe
    try {
      void canvasEl.requestPointerLock?.();
    } catch {
      /* drag fallback stays active */
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('mousemove', onMouseMove);
  canvasEl.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  canvasEl.addEventListener('dblclick', onDoubleClick);

  const forwardVec = new THREE.Vector3();
  const rightVec = new THREE.Vector3();
  const moveDir = new THREE.Vector3();
  const desiredCamPos = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  const camFwd = new THREE.Vector3();

  const playerRadius = 0.34;
  const gravity = 23.0;
  const jumpVelocity = 9.9; // clears maxVerticalRise 2.1m comfortably (~2.13m apex + extra coyote forgiveness)
  const walkSpeed = 5.4;
  const sprintSpeed = 8.4;

  const resetToSpawn = () => {
    position.set(...SPAWN_CONFIG.position);
    velocity.set(0, 0, 0);
    yaw = 0;
    cameraYaw = 0;
    cameraPitch = 0.22;
    grounded = true;
    coyoteTimer = 0.14;
    jumpBufferTimer = 0;
    landingDip = 0;
    finaleTumble = false;
    animState = 'idle';
    activeIsland = 'base';
    checkpointIsland = 'base';
    checkpointPos.copy(position);
    respawning = false;
    respawnTimer = 0;
    options.onRespawnFade?.(0);
    bodyPivot.rotation.set(0, 0, 0);
    bodyPivot.position.set(0, 0, 0);
    root.position.copy(position);
    root.rotation.set(0, yaw, 0);
  };

  resetToSpawn();

  return {
    root,
    position,
    velocity,
    get yaw() {
      return yaw;
    },
    get cameraPitch() {
      return cameraPitch;
    },
    get grounded() {
      return grounded;
    },
    get animState() {
      return animState;
    },
    get activeIsland() {
      return activeIsland;
    },
    getCameraForward: (out: THREE.Vector3) => out.copy(camFwd),
    getTorsoWorldPosition: (out: THREE.Vector3) => out.set(position.x, position.y + 1.05, position.z),
    setControlsEnabled: (enabled: boolean) => {
      controlsEnabled = enabled;
      if (!enabled) {
        keys.clear();
        isDragging = false;
        if (document.pointerLockElement === canvasEl) {
          document.exitPointerLock?.();
        }
      }
    },
    setAudioMuted: (muted: boolean) => footAudio.setMuted(muted),
    unlockAudio: () => footAudio.unlock(),
    launchForFinale: (launchVel: THREE.Vector3) => {
      finaleTumble = true;
      controlsEnabled = false;
      grounded = false;
      velocity.copy(launchVel);
      animState = 'tumble';
    },
    resetToSpawn,
    teleportTo: (pos: Vec3Tuple, facingYaw = 0, islandId?: IslandId | 'base') => {
      position.set(pos[0], pos[1], pos[2]);
      velocity.set(0, 0, 0);
      yaw = facingYaw;
      cameraYaw = facingYaw;
      grounded = true;
      finaleTumble = false;
      respawning = false;
      checkpointPos.set(pos[0], pos[1] + 0.1, pos[2]);
      if (islandId) {
        activeIsland = islandId;
        checkpointIsland = islandId;
      }
      bodyPivot.rotation.set(0, 0, 0);
      root.position.copy(position);
      root.rotation.set(0, yaw, 0);
      options.onRespawnFade?.(0);
    },
    update: (dt, elapsed, camera, opts) => {
      const driveCamera = opts?.driveCamera ?? true;
      const finaleOverride = opts?.finaleOverride ?? false;

      // Silent mist respawn fade when falling prior to finale
      if (respawning && !finaleTumble) {
        respawnTimer += dt;
        const fade = respawnTimer < 0.35 ? respawnTimer / 0.35 : Math.max(0, 1 - (respawnTimer - 0.5) / 0.35);
        options.onRespawnFade?.(THREE.MathUtils.clamp(fade, 0, 1));
        if (respawnTimer >= 0.36 && respawnTimer - dt < 0.36) {
          position.copy(checkpointPos);
          position.y += 0.3;
          velocity.set(0, 0, 0);
          grounded = false;
        }
        if (respawnTimer >= 0.85) {
          respawning = false;
          options.onRespawnFade?.(0);
        }
      }

      if (finaleTumble) {
        // Gravity-accelerated dramatic tumbling fall during Summit Dragon Finale
        velocity.y -= 17.5 * dt;
        position.addScaledVector(velocity, dt);
        bodyPivot.rotation.x += dt * 3.1;
        bodyPivot.rotation.z += dt * 1.9;
        bodyPivot.rotation.y += dt * 1.4;
        leftArmPivot.rotation.x = -2.4 + Math.sin(elapsed * 9) * 0.45;
        rightArmPivot.rotation.x = -2.1 + Math.cos(elapsed * 8.4) * 0.45;
        leftLegPivot.rotation.x = 0.55 + Math.sin(elapsed * 7.5) * 0.4;
        rightLegPivot.rotation.x = -0.5 + Math.cos(elapsed * 7.1) * 0.4;
        contactBlob.visible = false;
        root.position.copy(position);
        return;
      }

      contactBlob.visible = true;

      // Gather camera-relative WASD input
      moveDir.set(0, 0, 0);
      let sprinting = false;
      if (controlsEnabled) {
        forwardVec.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
        rightVec.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
        if (keys.has('KeyW') || keys.has('ArrowUp')) moveDir.add(forwardVec);
        if (keys.has('KeyS') || keys.has('ArrowDown')) moveDir.sub(forwardVec);
        if (keys.has('KeyD') || keys.has('ArrowRight')) moveDir.add(rightVec);
        if (keys.has('KeyA') || keys.has('ArrowLeft')) moveDir.sub(rightVec);
        sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
      }

      const hasMove = moveDir.lengthSq() > 0.001;
      if (hasMove) moveDir.normalize();

      const targetSpeed = hasMove ? (sprinting ? sprintSpeed : walkSpeed) : 0;
      const accel = grounded ? 14.5 : 6.2;
      velocity.x = THREE.MathUtils.lerp(velocity.x, moveDir.x * targetSpeed, Math.min(1, accel * dt));
      velocity.z = THREE.MathUtils.lerp(velocity.z, moveDir.z * targetSpeed, Math.min(1, accel * dt));

      // Coyote time & jump buffering
      if (grounded) coyoteTimer = 0.14;
      else coyoteTimer = Math.max(0, coyoteTimer - dt);
      if (jumpBufferTimer > 0) jumpBufferTimer = Math.max(0, jumpBufferTimer - dt);

      if (jumpBufferTimer > 0 && coyoteTimer > 0 && controlsEnabled) {
        velocity.y = jumpVelocity;
        grounded = false;
        coyoteTimer = 0;
        jumpBufferTimer = 0;
        footAudio.playStep(true, false);
      }

      // Gravity & integrate
      const wasGrounded = grounded;
      const prevFallSpeed = velocity.y;
      velocity.y -= gravity * dt;
      position.x += velocity.x * dt;
      position.z += velocity.z * dt;
      position.y += velocity.y * dt;

      // Push out of solid obstacles (pillars, altar)
      if (options.resolveHorizontalObstacles) {
        const resolved = options.resolveHorizontalObstacles(position.x, position.y, position.z, playerRadius);
        position.x = resolved.x;
        position.z = resolved.z;
      }

      // Ground / island / slab raycast support check
      const support = options.sampleSupport(position.x, position.y, position.z);
      if (support && position.y <= support.y + 0.08 && velocity.y <= 0.15 && position.y >= support.y - 1.45) {
        position.y = support.y;
        velocity.y = 0;
        grounded = true;
        if (!wasGrounded && prevFallSpeed < -3.5) {
          landingDip = Math.min(0.18, Math.abs(prevFallSpeed) * 0.012);
          footAudio.playStep(false, true);
        }

        // Update active island & silent checkpoint
        if (support.islandId !== 'slab') {
          if (support.islandId !== activeIsland) {
            activeIsland = support.islandId;
          }
          if (support.islandId !== checkpointIsland) {
            checkpointIsland = support.islandId;
            if (support.islandId === 'base') {
              checkpointPos.set(...SPAWN_CONFIG.position);
            } else {
              const isl = ISLANDS.find((i) => i.id === support.islandId);
              if (isl) {
                checkpointPos.set(position.x, support.y + 0.1, position.z);
              }
            }
            options.onCheckpoint?.(support.islandId, checkpointPos.clone());
          }
        }
      } else {
        grounded = false;
      }

      // Check fall below mist deck (prior to finale) -> silent respawn
      const fallThreshold = checkpointPos.y > 16 ? Math.max(-6, checkpointPos.y - 26) : -8;
      if (position.y < fallThreshold && !respawning && !finaleOverride) {
        respawning = true;
        respawnTimer = 0;
      }

      // Turn character smoothly toward movement direction
      const horizSpeed = Math.hypot(velocity.x, velocity.z);
      if (horizSpeed > 0.25 && hasMove) {
        const targetYaw = Math.atan2(-moveDir.x, -moveDir.z);
        let diff = targetYaw - yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        yaw += diff * Math.min(1, 13.5 * dt);
      }

      // Update animation state machine
      landingDip = Math.max(0, landingDip - dt * 0.85);
      if (!grounded) {
        animState = velocity.y > 0.4 ? 'jump' : 'fall';
      } else if (horizSpeed > 6.4) {
        animState = 'sprint';
      } else if (horizSpeed > 0.35) {
        animState = 'walk';
      } else {
        animState = 'idle';
      }

      bodyPivot.position.y = -landingDip;
      bodyPivot.rotation.z = 0;

      if (animState === 'idle') {
        const breath = Math.sin(elapsed * 2.1);
        torso.rotation.x = 0.02 + breath * 0.015;
        bodyPivot.rotation.x = 0;
        leftArmPivot.rotation.x = breath * 0.04;
        rightArmPivot.rotation.x = -breath * 0.04;
        leftArmPivot.rotation.z = 0.06;
        rightArmPivot.rotation.z = -0.06;
        leftLegPivot.rotation.x = 0;
        rightLegPivot.rotation.x = 0;
        headPivot.rotation.x = Math.sin(elapsed * 1.4) * 0.03;
      } else if (animState === 'walk' || animState === 'sprint') {
        const isSp = animState === 'sprint';
        const rate = isSp ? 11.2 : 7.6;
        const swing = isSp ? 0.92 : 0.62;
        walkPhase += dt * rate;
        stepAccum += dt * (isSp ? 3.2 : 2.1);
        if (stepAccum >= 1.0) {
          stepAccum -= 1.0;
          footAudio.playStep(isSp, false);
        }
        const s = Math.sin(walkPhase);
        torso.rotation.x = isSp ? -0.18 : -0.04;
        bodyPivot.position.y += Math.abs(Math.cos(walkPhase)) * (isSp ? 0.065 : 0.035);
        leftLegPivot.rotation.x = s * swing;
        rightLegPivot.rotation.x = -s * swing;
        leftArmPivot.rotation.x = -s * swing * 0.95;
        rightArmPivot.rotation.x = s * swing * 0.95;
        leftArmPivot.rotation.z = 0.08;
        rightArmPivot.rotation.z = -0.08;
        headPivot.rotation.x = isSp ? 0.14 : 0.02;
      } else if (animState === 'jump') {
        torso.rotation.x = -0.08;
        leftArmPivot.rotation.x = -0.78;
        rightArmPivot.rotation.x = -0.58;
        leftLegPivot.rotation.x = 0.35;
        rightLegPivot.rotation.x = -0.45;
        headPivot.rotation.x = -0.1;
      } else if (animState === 'fall') {
        torso.rotation.x = -0.12;
        leftArmPivot.rotation.x = -1.25 + Math.sin(elapsed * 7) * 0.14;
        rightArmPivot.rotation.x = -1.15 + Math.cos(elapsed * 6.4) * 0.14;
        leftLegPivot.rotation.x = 0.25;
        rightLegPivot.rotation.x = -0.32;
        headPivot.rotation.x = 0.08;
      }

      // Ground contact blob scales down softly when jumping high
      const distAboveGround = support ? Math.max(0, position.y - support.y) : 5;
      shadowMat.opacity = Math.max(0, 0.36 * (1 - distAboveGround / 3.5));
      contactBlob.scale.setScalar(1 + Math.min(0.45, distAboveGround * 0.14));

      root.position.copy(position);
      root.rotation.set(0, yaw, 0);

      // Third-person chase camera with smooth collision-clamped pull-in
      if (driveCamera && !finaleOverride) {
        const dist = 5.4;
        const shoulderY = HUMAN_EYE_HEIGHT + 0.38;
        const sinP = Math.sin(cameraPitch);
        const cosP = Math.cos(cameraPitch);
        const offX = Math.sin(cameraYaw) * cosP * dist;
        const offY = sinP * dist + 0.6;
        const offZ = Math.cos(cameraYaw) * cosP * dist;

        desiredCamPos.set(position.x + offX, position.y + shoulderY + offY * 0.75, position.z + offZ);
        // Clamp above base terrain so camera never clips underground
        const camGround = options.sampleSupport(desiredCamPos.x, desiredCamPos.y + 2, desiredCamPos.z);
        if (camGround && desiredCamPos.y < camGround.y + 0.75) {
          desiredCamPos.y = camGround.y + 0.75;
        }
        lookTarget.set(position.x, position.y + shoulderY - 0.15, position.z);

        const lerpAlpha = opts?.snapCamera ? 1 : 1 - Math.exp(-12.5 * dt);
        camera.position.lerp(desiredCamPos, lerpAlpha);
        if (opts?.extraShake) {
          camera.position.add(opts.extraShake);
        }
        camera.lookAt(lookTarget);
      }

      camera.getWorldDirection(camFwd);
    },
    dispose: () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('mousemove', onMouseMove);
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      canvasEl.removeEventListener('dblclick', onDoubleClick);
      footAudio.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
