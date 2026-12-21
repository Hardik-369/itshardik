import * as THREE from 'three';
import { ISLANDS, type IslandId } from './worldLayout';

export interface ProgressiveCullingResult {
  /** True if the given island should render & update this frame. */
  isIslandVisible: (id: IslandId) => boolean;
  /** Override all culling and reveal Base + Islands 1–4 + Summit + all slabs + dragon simultaneously. */
  revealEntireWorldForFinale: () => void;
  /** Return to progressive ahead-of-player cone culling after Replay Climb. */
  resetToExploration: () => void;
  /** Toggle override when user inspects the full world via Inspector Overview camera. */
  setOverviewBypass: (bypass: boolean) => void;
  update: (
    cameraPos: THREE.Vector3,
    cameraForward: THREE.Vector3,
    activeIsland: IslandId | 'base',
    islandGroups: Map<IslandId, THREE.Group>,
    steppingSlabMeshes: Array<{ obj: THREE.Object3D; pos: THREE.Vector3 }>,
    dragonGroup: THREE.Group,
    dragonFinaleActive: boolean,
  ) => void;
}

const ISLAND_ORDER: Array<IslandId | 'base'> = [
  'base',
  'research_runway',
  'signal_spire',
  'archive_terrace',
  'foundry_shelf',
  'summit_stone',
];

/**
 * Progressive forward rendering controller:
 * - During normal exploration, keeps active island + immediately connected slabs visible,
 *   and reveals upcoming islands/slabs only within `renderRadius (~48m)` and inside the
 *   forward look cone (`dot(cameraForward, dirToTarget) > -0.15`).
 * - Distant islands stay `visible = false` (skipping draw calls, shadows, and animation updates).
 * - `revealEntireWorldForFinale()` forces Base + Islands 1–4 + Summit + all slabs + dragon visible.
 */
export function createProgressiveRenderer(): ProgressiveCullingResult {
  let finaleRevealed = false;
  let overviewBypass = false;
  const visibilityMap = new Map<IslandId, boolean>();
  for (const isl of ISLANDS) {
    visibilityMap.set(isl.id, isl.id === 'research_runway');
  }

  const dirTmp = new THREE.Vector3();
  const targetTmp = new THREE.Vector3();
  const renderRadius = 52; // slight buffer over ~48m so islands materialize smoothly from mist
  const slabRadius = 46;

  return {
    isIslandVisible: (id: IslandId) => {
      if (finaleRevealed || overviewBypass) return true;
      return visibilityMap.get(id) ?? false;
    },
    revealEntireWorldForFinale: () => {
      finaleRevealed = true;
      for (const isl of ISLANDS) visibilityMap.set(isl.id, true);
    },
    resetToExploration: () => {
      finaleRevealed = false;
      overviewBypass = false;
    },
    setOverviewBypass: (bypass: boolean) => {
      overviewBypass = bypass;
    },
    update: (
      cameraPos,
      cameraForward,
      activeIsland,
      islandGroups,
      steppingSlabMeshes,
      dragonGroup,
      dragonFinaleActive,
    ) => {
      if (finaleRevealed || overviewBypass) {
        for (const [, g] of islandGroups) g.visible = true;
        for (const s of steppingSlabMeshes) s.obj.visible = true;
        dragonGroup.visible = true;
        for (const isl of ISLANDS) visibilityMap.set(isl.id, true);
        return;
      }

      const activeIdx = ISLAND_ORDER.indexOf(activeIsland);

      for (const isl of ISLANDS) {
        const g = islandGroups.get(isl.id);
        if (!g) continue;

        const islIdx = ISLAND_ORDER.indexOf(isl.id);
        const isCurrent = isl.id === activeIsland;
        const isAdjacent = Math.abs(islIdx - activeIdx) === 1;

        targetTmp.set(isl.center[0], isl.center[1], isl.center[2]);
        const dist = cameraPos.distanceTo(targetTmp);
        dirTmp.copy(targetTmp).sub(cameraPos).normalize();
        const dot = cameraForward.dot(dirTmp);

        // Always keep current island and nearby next island in view; cull distant/behind islands
        const shouldShow =
          isCurrent ||
          (isAdjacent && dist < 64 && dot > -0.25) ||
          (dist < renderRadius && dot > -0.15);

        visibilityMap.set(isl.id, shouldShow);
        g.visible = shouldShow;
      }

      // Cull distant stepping slabs outside the forward cone
      for (const s of steppingSlabMeshes) {
        const dist = cameraPos.distanceTo(s.pos);
        if (dist < 14) {
          s.obj.visible = true;
        } else if (dist > slabRadius) {
          s.obj.visible = false;
        } else {
          dirTmp.copy(s.pos).sub(cameraPos).normalize();
          s.obj.visible = cameraForward.dot(dirTmp) > -0.18;
        }
      }

      // Dragon visible only during finale or when inside the forward view cone within sight range
      if (dragonFinaleActive) {
        dragonGroup.visible = true;
      } else {
        const dragonHead = dragonGroup.children.find(
          (c) => c.name === 'dragon_head_red_white' || c.name === 'dragon_head',
        );
        if (dragonHead) {
          const dist = cameraPos.distanceTo(dragonHead.position);
          dirTmp.copy(dragonHead.position).sub(cameraPos).normalize();
          dragonGroup.visible = dist < 95 && cameraForward.dot(dirTmp) > -0.15;
        } else {
          dragonGroup.visible = true;
        }
      }
    },
  };
}
