import * as THREE from 'three';
import type { GapValidationEntry } from './worldLayout';

export interface DebugVisualsResult {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Toggleable jump-gap debug overlay:
 * - Connects consecutive stepping anchors with color-coded arcs (green = within Phase 4 limits, red = violation)
 * - Shows vertical rise ticks and subtle ring markers on each stepping stone center
 */
export function buildJumpGapDebugLines(entries: GapValidationEntry[]): DebugVisualsResult {
  const group = new THREE.Group();
  group.name = 'jump_gap_debug_lines';
  group.visible = false;

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const matPrimary = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92 });
  const matCross = new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.88 });
  const matWarn = new THREE.LineBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.95 });
  const matTick = new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.48 });
  const matNode = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const matNodeCross = new THREE.MeshBasicMaterial({ color: 0x34d399 });
  const matNodeWarn = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  mats.push(matPrimary, matCross, matWarn, matTick, matNode, matNodeCross, matNodeWarn);

  const primaryPoints: THREE.Vector3[] = [];
  const crossPoints: THREE.Vector3[] = [];
  const warnPoints: THREE.Vector3[] = [];
  const tickPoints: THREE.Vector3[] = [];

  const ringGeo = new THREE.RingGeometry(0.18, 0.28, 16);
  ringGeo.rotateX(-Math.PI / 2);
  geos.push(ringGeo);

  const seenNodes = new Set<string>();

  for (const e of entries) {
    const a = new THREE.Vector3(e.from[0], e.from[1] + 0.08, e.from[2]);
    const b = new THREE.Vector3(e.to[0], e.to[1] + 0.08, e.to[2]);

    // Low parabolic jump arc between stepping slabs
    const mid = new THREE.Vector3((a.x + b.x) * 0.5, Math.max(a.y, b.y) + 0.95, (a.z + b.z) * 0.5);
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const pts = curve.getPoints(12);
    const targetArr = !e.ok ? warnPoints : e.tier === 'cross' ? crossPoints : primaryPoints;
    for (let i = 0; i < pts.length - 1; i++) {
      targetArr.push(pts[i], pts[i + 1]);
    }

    // L-shaped horizontal / vertical rise measurement ticks
    const corner = new THREE.Vector3(b.x, a.y, b.z);
    tickPoints.push(a, corner, corner, b);

    const keyB = `${e.to[0].toFixed(2)},${e.to[1].toFixed(2)},${e.to[2].toFixed(2)}`;
    if (!seenNodes.has(keyB)) {
      seenNodes.add(keyB);
      const markerMat = !e.ok ? matNodeWarn : e.tier === 'cross' ? matNodeCross : matNode;
      const marker = new THREE.Mesh(ringGeo, markerMat);
      marker.position.copy(b);
      group.add(marker);
    }
  }

  if (primaryPoints.length > 0) {
    const okGeo = new THREE.BufferGeometry().setFromPoints(primaryPoints);
    geos.push(okGeo);
    group.add(new THREE.LineSegments(okGeo, matPrimary));
  }

  if (crossPoints.length > 0) {
    const crossGeo = new THREE.BufferGeometry().setFromPoints(crossPoints);
    geos.push(crossGeo);
    group.add(new THREE.LineSegments(crossGeo, matCross));
  }

  if (warnPoints.length > 0) {
    const warnGeo = new THREE.BufferGeometry().setFromPoints(warnPoints);
    geos.push(warnGeo);
    group.add(new THREE.LineSegments(warnGeo, matWarn));
  }

  if (tickPoints.length > 0) {
    const tickGeo = new THREE.BufferGeometry().setFromPoints(tickPoints);
    geos.push(tickGeo);
    group.add(new THREE.LineSegments(tickGeo, matTick));
  }

  return {
    group,
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
