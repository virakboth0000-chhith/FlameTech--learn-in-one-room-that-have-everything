import * as THREE from 'three';
import { makeRng, lerp, clamp01, type Rng } from './rng';
import type { Species } from './species';

export interface Branch {
  start: THREE.Vector3;
  end: THREE.Vector3;
  /** Radius at `start` and `end`; adjacent segments share the exact joint radius. */
  radiusStart: number;
  radiusEnd: number;
  /** Retained for existing callers that need a representative segment radius. */
  radius: number;
  depth: number;
  /** Fraction of this segment used by the root flare, from its bottom. */
  rootFlare: number;
}

export interface TreeModel {
  branches: Branch[];
  /** Resting positions of every leaf while the canopy is grown. */
  leaves: THREE.Vector3[];
  /** Per-leaf size, so each species keeps its own foliage texture. */
  leafScales: number[];
  /** Height of the woody skeleton. */
  height: number;
  /** Top of the foliage, which sits above the branch tips. */
  canopyTop: number;
  /** Furthest leaf from the trunk axis. */
  canopyRadius: number;
}

export interface GrowOptions {
  height: number;
  leafCount: number;
  species: Species;
}

/**
 * Grows a branch skeleton, then scatters leaves around the terminal tips.
 * Everything is driven by `rng`, so the same URL always yields the same tree.
 */
export function growTree(seed: number, opts: GrowOptions): TreeModel {
  if (opts.species.leader) return growConifer(seed, opts);
  const sp = opts.species;
  const rng = makeRng(seed);
  const branches: Branch[] = [];
  const trunkLen = opts.height * sp.trunkFraction;
  const trunkRadius = opts.height * sp.trunkRadius;

  // A gently wandering central leader gives the crown one readable backbone.
  // Its short overlapping segments preserve a continuous taper and slight bend.
  const trunkPoints: THREE.Vector3[] = [];
  const trunkSegments = 5;
  const leanX = (rng() - 0.5) * opts.height * 0.018;
  const leanZ = (rng() - 0.5) * opts.height * 0.018;
  for (let i = 0; i <= trunkSegments; i += 1) {
    const t = i / trunkSegments;
    trunkPoints.push(new THREE.Vector3(
      leanX * t * t + Math.sin(t * Math.PI) * leanX * 0.28,
      trunkLen * t,
      leanZ * t * t + Math.sin(t * Math.PI) * leanZ * 0.28,
    ));
  }
  for (let i = 0; i < trunkSegments; i += 1) {
    const r0 = trunkRadius * (1 - 0.58 * i / trunkSegments);
    const r1 = trunkRadius * (1 - 0.58 * (i + 1) / trunkSegments);
    const flare = i === 0 ? trunkPoints[i]!.distanceTo(trunkPoints[i + 1]!) * 0.12 : 0;
    appendCurvedBranch(branches, trunkPoints[i]!, trunkPoints[i + 1]!,
      trunkPoints[i + 1]!.clone().sub(trunkPoints[i]!).normalize(),
      trunkPoints[i + 1]!.clone().sub(trunkPoints[i]!).normalize(), r0, r1, 0, flare, -0.25, rng);
  }

  const primaryCount = sp.id === 'birch' ? 6 : sp.id === 'willow' ? 5 : 5;
  const growLimb = (start: THREE.Vector3, dir: THREE.Vector3, length: number, radiusStart: number, depth: number) => {
    const unit = dir.clone().normalize();
    const end = start.clone().addScaledVector(unit, length);
    const tip = depth >= sp.maxDepth || length < opts.height * 0.018;
    const radiusEnd = radiusStart * (tip ? 0.52 : sp.radiusDecay);
    appendCurvedBranch(branches, start, end, unit, unit, radiusStart, radiusEnd, depth, 0,
      sp.id === 'willow' ? -1 : -0.25, rng);
    if (tip) return;

    // Fork near the outer half, leaving a clear continuation to each tip.
    const forkT = 0.64 + rng() * 0.08;
    const fork = start.clone().lerp(end, forkT);
    const forkRadius = lerp(radiusStart, radiusEnd, forkT);
    const parentAzimuth = Math.atan2(unit.z, unit.x);
    const childCount = rng() < sp.forkChance ? 3 : 2;
    for (let i = 0; i < childCount; i += 1) {
      const side = i === 0 ? -1 : i === 1 ? 1 : 0;
      const azimuth = parentAzimuth + side * lerp(0.42, 0.78, rng()) + (rng() - 0.5) * 0.22;
      const elevation = lerp(0.28, 0.7, rng());
      const horizontal = Math.sqrt(1 - elevation * elevation);
      const next = new THREE.Vector3(Math.cos(azimuth) * horizontal, elevation, Math.sin(azimuth) * horizontal);
      // Avoid horizontal or downward forks in non-willow crowns.
      next.y = Math.max(next.y, sp.id === 'willow' ? -0.15 : 0.24);
      next.normalize();
      const decay = lerp(sp.lengthDecay[0], sp.lengthDecay[1], rng()) * (i === 2 ? 0.82 : 1);
      growLimb(fork, next, length * decay, forkRadius, depth + 1);
    }
  };

  // Major limbs are distributed along the upper trunk, not crowded onto its
  // tip. Their azimuths nearly cancel, while their elevations create a dome.
  const phase = rng() * Math.PI * 2;
  for (let i = 0; i < primaryCount; i += 1) {
    const t = 0.32 + 0.62 * ((i + 0.35 + rng() * 0.3) / primaryCount);
    const start = trunkPoints[0]!.clone().lerp(trunkPoints[trunkSegments]!, t);
    const azimuth = phase + (i / primaryCount) * Math.PI * 2;
    const elevation = THREE.MathUtils.degToRad(lerp(34, 56, rng()));
    const dir = new THREE.Vector3(Math.cos(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.sin(azimuth) * Math.cos(elevation));
    const mainLength = opts.height * lerp(0.25, 0.34, rng()) * (1 - t * 0.12);
    const r = trunkRadius * lerp(0.3, 0.42, rng()) * (1 - t * 0.18);
    growLimb(start, dir, mainLength, r, 1);
  }

  const height = branches.reduce((m, b) => Math.max(m, b.end.y), 0);
  const { leaves, leafScales } = scatterLeaves(branches, opts.leafCount, height, sp, rng, trunkLen * 0.55);
  recenterCrown(branches, leaves, trunkLen * 0.55);

  return { branches, leaves, leafScales, height, ...canopyBounds(leaves, leafScales, height) };
}

/**
 * A conifer is a straight leader hung with whorls of side branches that shorten
 * toward the top. Modelling that directly gives far better control of the cone
 * than tuning the broadleaf recursion into submission.
 */
function growConifer(seed: number, opts: GrowOptions): TreeModel {
  const sp = opts.species;
  const rng = makeRng(seed);
  const branches: Branch[] = [];

  const height = opts.height;
  const trunkR = opts.height * sp.trunkRadius;
  const whorls = 11;
  const canopyBase = height * 0.16;
  const baseSpan = height * 0.34;

  // Trunk, in segments with shared radii so the joints stay continuous.
  const segs = whorls + 1;
  let flareRemaining = height * sp.trunkFraction * 0.12;
  for (let i = 0; i < segs; i++) {
    const y0 = (height * i) / segs;
    const y1 = (height * (i + 1)) / segs;
    const lean = 0.04 * height;
    const radiusStart = trunkR * (1 - (i / segs) * 0.75);
    const radiusEnd = i + 1 < segs ? trunkR * (1 - ((i + 1) / segs) * 0.75) : radiusStart * 0.55;
    const start = new THREE.Vector3(Math.sin(i * 0.7) * lean * 0.06, y0, 0);
    const end = new THREE.Vector3(Math.sin((i + 1) * 0.7) * lean * 0.06, y1, 0);
    const segmentLength = start.distanceTo(end);
    const flareLength = Math.min(flareRemaining, segmentLength);
    appendCurvedBranch(branches, start, end, end.clone().sub(start).normalize(), end.clone().sub(start).normalize(), radiusStart, radiusEnd, i === 0 ? 0 : 1, flareLength, -0.25, rng);
    flareRemaining = Math.max(0, flareRemaining - segmentLength);
  }

  for (let w = 0; w < whorls; w++) {
    const f = w / (whorls - 1);
    const y = canopyBase + (height - canopyBase) * f;
    // Span shrinks toward the tip; that ratio is the cone.
    const span = baseSpan * (1 - f * 0.92) + 0.4;
    const arms = 5 + Math.floor(rng() * 3);
    const twist = rng() * Math.PI * 2;

    for (let a = 0; a < arms; a++) {
      const az = twist + (a / arms) * Math.PI * 2 + (rng() - 0.5) * 0.35;
      const len = span * lerp(0.8, 1.15, rng());
      const droop = len * lerp(0.1, 0.3, rng());
      const start = new THREE.Vector3(0, y, 0);
      const end = new THREE.Vector3(
        Math.cos(az) * len,
        y - droop,
        Math.sin(az) * len,
      );
      const armRadius = trunkR * 0.3 * (1 - f * 0.6);
      addCurvedBranch(branches, start, end, new THREE.Vector3(0, 1, 0), armRadius, armRadius * 0.55, 2, -0.25, rng);

      // One short forward fork keeps the whorl from looking like spokes.
      if (rng() < 0.75) {
        const mid = start.clone().lerp(end, 0.55);
        const tip = end
          .clone()
          .add(new THREE.Vector3(Math.cos(az + 0.5) * len * 0.4, -droop * 0.4, Math.sin(az + 0.5) * len * 0.4));
        const forkRadius = lerp(armRadius, armRadius * 0.55, 0.55);
        addCurvedBranch(branches, mid, tip, end.clone().sub(start).normalize(), forkRadius, forkRadius * 0.55, 3, -0.25, rng);
      }
    }
  }

  const treeHeight = branches.reduce((m, b) => Math.max(m, b.end.y), 0);
  const { leaves, leafScales } = scatterLeaves(branches, opts.leafCount, treeHeight, sp, rng, height * sp.trunkFraction * 0.55);
  recenterCrown(branches, leaves, height * sp.trunkFraction * 0.55);
  return {
    branches,
    leaves,
    leafScales,
    height: treeHeight,
    ...canopyBounds(leaves, leafScales, treeHeight),
  };
}

function recenterCrown(branches: Branch[], leaves: THREE.Vector3[], canopyBase: number) {
  if (leaves.length === 0) return;
  let x = 0;
  let z = 0;
  for (const leaf of leaves) { x += leaf.x; z += leaf.z; }
  const shiftX = (x / leaves.length) * 0.7;
  const shiftZ = (z / leaves.length) * 0.7;
  const shifted = new Set<THREE.Vector3>();
  const shiftPoint = (point: THREE.Vector3) => {
    if (shifted.has(point)) return;
    shifted.add(point);
    const amount = clamp01(point.y / Math.max(canopyBase, 0.001));
    point.x -= shiftX * amount;
    point.z -= shiftZ * amount;
  };
  leaves.forEach(shiftPoint);
  branches.forEach((branch) => { shiftPoint(branch.start); shiftPoint(branch.end); });
}

function addCurvedBranch(branches: Branch[], start: THREE.Vector3, end: THREE.Vector3, parentDir: THREE.Vector3, radiusStart: number, radiusEnd: number, depth: number, minDirectionY: number, rng: Rng) {
  appendCurvedBranch(branches, start, end, parentDir, end.clone().sub(start).normalize(), radiusStart, radiusEnd, depth, 0, minDirectionY, rng);
}

function appendCurvedBranch(
  branches: Branch[], start: THREE.Vector3, end: THREE.Vector3,
  parentDir: THREE.Vector3, childDir: THREE.Vector3,
  radiusStart: number, radiusEnd: number, depth: number, rootFlareLength: number, minDirectionY: number, rng: Rng,
) {
  const length = start.distanceTo(end);
  const segmentCount = length > 1.5 ? 3 : 1;
  const p0 = start.clone();
  const p3 = end.clone();
  const tangentA = parentDir.clone().normalize();
  const tangentB = childDir.clone().normalize();
  const c1 = p0.clone().addScaledVector(tangentA, length / 3);
  const c2 = p3.clone().addScaledVector(tangentB, -length / 3);
  const points = [p0];
  const side = new THREE.Vector3().crossVectors(tangentA, new THREE.Vector3(0, 1, 0));
  if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
  side.normalize();
  const maxOffset = Math.tan(THREE.MathUtils.degToRad(6)) * (length / segmentCount);
  for (let i = 1; i < segmentCount; i += 1) {
    const t = i / segmentCount;
    const u = 1 - t;
    const point = p0.clone().multiplyScalar(u ** 3)
      .addScaledVector(c1, 3 * u * u * t)
      .addScaledVector(c2, 3 * u * t * t)
      .addScaledVector(p3, t ** 3);
    point.addScaledVector(side, (rng() - 0.5) * 2 * maxOffset);
    points.push(point);
  }
  points.push(p3);
  if (minDirectionY > -1) {
    const maxDropRatio = -minDirectionY / Math.sqrt(1 - minDirectionY * minDirectionY);
    for (let i = 0; i < points.length - 1; i += 1) {
      const a = points[i]!;
      const b = points[i + 1]!;
      const horizontal = Math.hypot(b.x - a.x, b.z - a.z);
      const maxDrop = horizontal * maxDropRatio;
      if (b.y < a.y - maxDrop) b.y = a.y - maxDrop;
    }
    end.y = p3.y;
  }
  let flareLeft = rootFlareLength;
  let prior = radiusStart;
  for (let i = 0; i < segmentCount; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const pieceLength = a.distanceTo(b);
    const next = i === segmentCount - 1 ? radiusEnd : lerp(radiusStart, radiusEnd, (i + 1) / segmentCount);
    const flare = pieceLength > 0 && flareLeft > 0 ? Math.min(1, flareLeft / pieceLength) : 0;
    branches.push({ start: a, end: b, radius: prior, radiusStart: prior, radiusEnd: next, depth, rootFlare: flare });
    prior = next;
    flareLeft = Math.max(0, flareLeft - pieceLength);
  }
}

/**
 * Scatters leaves along the outer branches, then forces the result into the
 * species silhouette.
 *
 * Sampling along whole branches rather than only at their tips is what keeps a
 * canopy looking full: tip-only clustering leaves visible gaps once the branch
 * structure gets sparse, as it does on a conifer or a birch.
 */
function scatterLeaves(
  branches: Branch[],
  count: number,
  height: number,
  sp: Species,
  rng: Rng,
  canopyBase: number,
) {
  const minDepth = sp.leafFromDepth;
  const outer = branches.filter((b) => b.depth >= minDepth);
  const pool = outer.length > 0 ? outer : branches;

  const leaves: THREE.Vector3[] = [];
  const leafScales: number[] = [];

  for (let i = 0; i < count; i++) {
    const branch = pool[Math.floor(rng() * pool.length)];
    // Conifer arms need cover right back to the trunk, or the whorls read as
    // bare spokes; broadleaves keep their inner branches showing.
    const along = lerp(sp.leafAlong[0], sp.leafAlong[1], rng());
    const bx = branch.start.x + (branch.end.x - branch.start.x) * along;
    const by = branch.start.y + (branch.end.y - branch.start.y) * along;
    const bz = branch.start.z + (branch.end.z - branch.start.z) * along;

    const r = lerp(sp.cluster[0], sp.cluster[1], rng());
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    const sinPhi = Math.sin(phi);

    // Willows hang: the vertical offset is stretched and pulled downward.
    const vertical = r * Math.cos(phi) * sp.clusterYScale;
    const drop = sp.clusterYScale > 1 ? -Math.abs(vertical) * 0.55 : 0;

    const leaf = new THREE.Vector3(
        bx + r * sinPhi * Math.cos(theta),
        by + vertical + drop,
        bz + r * sinPhi * Math.sin(theta),
    );
    if (sp.id !== 'willow') leaf.y = Math.max(leaf.y, canopyBase);
    leaves.push(leaf);
    leafScales.push(lerp(sp.leafSize[0], sp.leafSize[1], rng()));
  }

  applyTaper(leaves, sp.taper, height);
  return { leaves, leafScales };
}

/**
 * Pulls the canopy in toward its axis with height, so `taper` alone decides the
 * silhouette: 0 leaves a broad crown, 1 gives a conifer's cone. Doing this as a
 * post-pass means the branch structure stays organic but the outline is exact.
 */
function applyTaper(leaves: THREE.Vector3[], taper: number, height: number) {
  if (taper <= 0.001 || leaves.length === 0) return;

  let base = Infinity;
  let maxR = 0;
  for (const l of leaves) {
    base = Math.min(base, l.y);
    maxR = Math.max(maxR, Math.hypot(l.x, l.z));
  }
  const span = Math.max(height - base, 0.001);
  if (maxR < 0.001) return;

  for (const l of leaves) {
    const ratio = clamp01((l.y - base) / span);
    const limit = maxR * (1 - taper * ratio);
    const radial = Math.hypot(l.x, l.z);
    if (radial > limit && radial > 0.001) {
      const k = limit / radial;
      l.x *= k;
      l.z *= k;
    }
  }
}

/** Extent of the foliage itself, which the camera has to frame — not the branches. */
function canopyBounds(leaves: THREE.Vector3[], leafScales: number[], fallback: number) {
  let canopyTop = fallback;
  let canopyRadius = 0;
  for (let i = 0; i < leaves.length; i++) {
    const half = (leafScales[i] ?? 0.5) * 0.5;
    canopyTop = Math.max(canopyTop, leaves[i].y + half);
    canopyRadius = Math.max(canopyRadius, Math.hypot(leaves[i].x, leaves[i].z) + half);
  }
  return { canopyTop, canopyRadius };
}

/** A horizontal axis at `azimuth`, for tilting a near-vertical branch evenly. */
function tiltAxis(azimuth: number) {
  return new THREE.Vector3(Math.cos(azimuth), 0, Math.sin(azimuth));
}

/** Builds the per-branch instance matrix for a unit-height cylinder on +Y. */
const UP = new THREE.Vector3(0, 1, 0);
export function branchMatrix(branch: Branch, out: THREE.Matrix4): THREE.Matrix4 {
  const dir = branch.end.clone().sub(branch.start);
  const len = dir.length();
  const mid = branch.start.clone().addScaledVector(dir, 0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());

  return out.compose(mid, quat, new THREE.Vector3(1, len, 1));
}
