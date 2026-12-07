import * as THREE from 'three';
import type { Palette } from './palette';

export type TreeSpecies = 'birch' | 'willow' | 'pine' | 'oak';
export type TreeQuality = 'high' | 'low';

export interface BuildTreeOptions {
  species: TreeSpecies;
  season: Palette;
  seed: number;
  /** Platform side in world units. */
  size: number;
  quality: TreeQuality;
}

export interface TreeBuild {
  group: THREE.Group;
  setSeason: (palette: Palette) => void;
  update: (dt: number, t: number) => void;
  dispose: () => void;
  /** Sampled canopy points used as the starting positions for the QR morph. */
  samplePoints: THREE.Vector3[];
  /** Random point inside the generated species crown, for silhouette ray checks. */
  sampleCoveragePoint: (random: () => number) => THREE.Vector3;
  /** Development preview metrics. */
  stats: { triangles: number; instances: number; leaves: number; floatingLeaves: number; averageLeafLength: number; buildMs: number; width: number; height: number; branchGaps: number; uncoveredTips: number; clumpRadius: number };
  clumps: THREE.InstancedMesh;
  leaves: THREE.InstancedMesh;
  coverMeshes: THREE.InstancedMesh[];
  coreMeshes: THREE.InstancedMesh[];
  foliageMeshes: THREE.InstancedMesh[];
}

interface BranchPath {
  points: THREE.Vector3[];
  startRadius: number;
  endRadius: number;
  strand?: boolean;
  phase?: number;
}

interface Crown {
  center: THREE.Vector3;
  rx: number;
  ry: number;
  rz: number;
  kind: 'egg' | 'dome' | 'cone' | 'oak';
}

interface Clump {
  position: THREE.Vector3;
  scale: THREE.Vector3;
  zone: number;
  seed: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const FACE = new THREE.Vector3(0, 0, 1);
const WHITE = new THREE.Color('#ffffff');
const TREE_SCALE = 1.45;
const FOLIAGE_LIGHTNESS_FLOOR = 0.18;
const PINE_LEAF_STYLE: 'leaf' | 'needle' = 'leaf';

/** Small deterministic Mulberry32 generator. */
function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(x: number) { return Math.max(0, Math.min(1, x)); }
function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }
function samplePath(path: BranchPath, t: number) {
  const at = clamp01(t) * (path.points.length - 1);
  const i = Math.min(path.points.length - 2, Math.floor(at));
  return path.points[i]!.clone().lerp(path.points[i + 1]!, at - i);
}
function samplePathAtY(path: BranchPath, y: number) {
  let best = path.points[0]!.clone();
  let error = Infinity;
  for (let i = 0; i < path.points.length - 1; i += 1) {
    const a = path.points[i]!;
    const b = path.points[i + 1]!;
    const dy = b.y - a.y;
    const t = Math.abs(dy) < 1e-6 ? 0 : clamp01((y - a.y) / dy);
    const candidate = a.clone().lerp(b, t);
    const e = Math.abs(candidate.y - y);
    if (e < error) { error = e; best = candidate; }
  }
  return best;
}
function distanceToSegment(point: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) {
  const ab = b.clone().sub(a);
  const t = clamp01(point.clone().sub(a).dot(ab) / Math.max(ab.lengthSq(), 1e-8));
  return point.distanceTo(a.clone().addScaledVector(ab, t));
}

/**
 * Builds one species-specific low-poly tree. Geometry is merged by material;
 * branch tubes are merged; foliage is a dark instanced core and one instanced leaf layer.
 */
export function buildTree(options: BuildTreeOptions): TreeBuild {
  const buildStarted = performance.now();
  const { species, season, quality } = options;
  const S = Math.max(12, options.size) * TREE_SCALE;
  const seed = options.seed >>> 0;
  const rng = mulberry32(seed);
  const low = quality === 'low';
  const sides = low ? 6 : 8;
  const H = S * ({ birch: 0.58, willow: 0.46, pine: 0.62, oak: 0.46 }[species]);
  const width = S * ({ birch: 0.26, willow: 0.5, pine: 0.3, oak: 0.48 }[species]);
  const crown: Crown = species === 'birch'
    ? { center: new THREE.Vector3(0, H * 0.7, 0), rx: S * 0.07, ry: H * 0.29, rz: S * 0.07, kind: 'egg' }
    : species === 'willow'
      ? { center: new THREE.Vector3(0, H * 0.75, 0), rx: S * 0.18, ry: H * 0.3, rz: S * 0.18, kind: 'dome' }
      : species === 'pine'
        ? { center: new THREE.Vector3(0, H * 0.625, 0), rx: S * 0.11, ry: H * 0.61, rz: S * 0.11, kind: 'cone' }
        : { center: new THREE.Vector3(0, H * 0.69, 0), rx: S * 0.18, ry: H * 0.31, rz: S * 0.18, kind: 'oak' };

  const paths: BranchPath[] = [];
  const strandPaths: BranchPath[] = [];
  const tips: THREE.Vector3[] = [];
  const padPoints: Array<{ position: THREE.Vector3; direction: THREE.Vector3; scale: THREE.Vector3 }> = [];
  const leafAnchors: Array<{ position: THREE.Vector3; outward: THREE.Vector3 }> = [];
  const strandRoots: THREE.Vector3[] = [];
  const curve = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, r0: number, r1: number, segments = 5, strand = false, phase = 0) => {
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const u = 1 - t;
      points.push(a.clone().multiplyScalar(u ** 3)
        .addScaledVector(b, 3 * u * u * t)
        .addScaledVector(c, 3 * u * t * t)
        .addScaledVector(d, t ** 3));
    }
    const path = { points, startRadius: r0, endRadius: r1, strand, phase };
    (strand ? strandPaths : paths).push(path);
    tips.push(d.clone());
    return path;
  };
  const addStem = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, radius: number, depth = 0) => {
    const endRadius = Math.max(radius * (depth > 1 ? 0.42 : 0.56), S * 0.00065);
    return curve(a, b, c, d, radius, endRadius, low ? 3 : 5);
  };

  // ----- species skeletons ------------------------------------------------
  if (species === 'birch') {
    const lean = (rng() - 0.5) * S * 0.025;
    const trunkTop = H * 0.68;
    const trunk = (t: number) => new THREE.Vector3(lean * t + Math.sin(t * Math.PI) * S * 0.008, trunkTop * t, 0);
    const trunkPath = addStem(trunk(0), trunk(0.2).add(new THREE.Vector3(0, H * 0.08, 0)), trunk(0.65), trunk(1), S * 0.014);
    // Two fine companion leaders split low on the trunk, a characteristic birch clump.
    for (const sign of [-1, 1]) {
      const start = trunk(0.2);
      const end = new THREE.Vector3(lean + sign * S * 0.045, H * 0.9, sign * S * 0.018);
      curve(start, start.clone().add(new THREE.Vector3(sign * S * 0.015, H * 0.15, 0)), end.clone().add(new THREE.Vector3(-sign * S * 0.025, -H * 0.15, 0)), end, S * 0.0065, S * 0.001, low ? 3 : 5);
    }
    for (let i = 0; i < 14; i += 1) {
      const y = H * (0.4 + i * 0.038);
      const az = (i / 14) * Math.PI * 2 + (rng() - 0.5) * 0.55;
      const start = samplePathAtY(trunkPath, y);
      const len = S * (0.075 + rng() * 0.035) * (1 - i * 0.018);
      const end = start.clone().add(new THREE.Vector3(Math.cos(az) * len, H * (0.06 + rng() * 0.08), Math.sin(az) * len));
      addStem(start, start.clone().add(new THREE.Vector3(Math.cos(az) * len * 0.3, H * 0.075, Math.sin(az) * len * 0.3)), end.clone().add(new THREE.Vector3(0, H * 0.035, 0)), end, S * 0.0032, 1);
      if (i % 2 === 0) leafAnchors.push({ position: end, outward: end.clone().setY(0).normalize() });
    }
  } else if (species === 'willow') {
    const trunkEnd = new THREE.Vector3(S * 0.008, H * 0.34, -S * 0.006);
    curve(new THREE.Vector3(0, 0, 0), new THREE.Vector3(-S * 0.02, H * 0.15, 0), new THREE.Vector3(S * 0.025, H * 0.26, 0), trunkEnd, S * 0.022, S * 0.013, 6);
    // Four arching scaffold limbs make the dome and give each curtain a parent.
    const scaffold: BranchPath[] = [];
    for (let i = 0; i < 4; i += 1) {
      const az = i * Math.PI / 2 + (rng() - 0.5) * 0.28;
      const start = trunkEnd.clone();
      const dir = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
      const end = dir.clone().multiplyScalar(S * (0.16 + rng() * 0.025)).add(new THREE.Vector3(0, H * (0.72 + rng() * 0.08), 0));
      const limbPath = curve(start, start.clone().add(dir.clone().multiplyScalar(S * 0.07)).add(new THREE.Vector3(0, H * 0.12, 0)), end.clone().add(dir.clone().multiplyScalar(-S * 0.015)).add(new THREE.Vector3(0, H * 0.12, 0)), end, S * 0.012, S * 0.0025, 7);
      scaffold.push(limbPath);
      for (let j = 0; j < 4; j += 1) {
        const t = 0.4 + j * 0.13;
        const anchor = samplePath(limbPath, t);
        const tip = anchor.clone().add(dir.clone().multiplyScalar(S * (0.065 + rng() * 0.035))).add(new THREE.Vector3(0, H * (0.04 + rng() * 0.07), 0));
        const tipRadius = Math.hypot(tip.x, tip.z);
        const willowCrownRadius = S * 0.21;
        if (tipRadius > willowCrownRadius) {
          tip.x *= willowCrownRadius / tipRadius;
          tip.z *= willowCrownRadius / tipRadius;
        }
        const secondary = curve(anchor, anchor.clone().add(dir.clone().multiplyScalar(S * 0.025)).add(new THREE.Vector3(0, H * 0.05, 0)), tip.clone().add(new THREE.Vector3(0, H * 0.03, 0)), tip, S * 0.0045, S * 0.0012, 4, false);
        strandRoots.push(secondary.points[secondary.points.length - 1]!.clone());
        leafAnchors.push({ position: tip, outward: dir.clone() });
      }
    }
    // A dense perimeter of individually phased, tapered curtain strands.
    const strandCount = low ? 60 : 78;
    for (let i = 0; i < strandCount; i += 1) {
      const az = (i / strandCount) * Math.PI * 2 + (rng() - 0.5) * 0.11;
      const support = strandRoots[i % strandRoots.length] ?? new THREE.Vector3(Math.cos(az) * S * 0.16, H * 0.74, Math.sin(az) * S * 0.16);
      const radius = Math.min(S * 0.21, Math.hypot(support.x, support.z) + S * 0.008);
      const start = support.clone().add(new THREE.Vector3(Math.cos(az) * S * 0.004, rng() * H * 0.012, Math.sin(az) * S * 0.004));
      const endY = H * (0.12 + rng() * 0.04);
      const swing = (rng() - 0.5) * S * 0.035;
      const end = new THREE.Vector3(Math.cos(az) * (radius + swing), endY, Math.sin(az) * (radius + swing));
      curve(start,
        start.clone().add(new THREE.Vector3(Math.cos(az) * S * 0.018, -H * 0.08, Math.sin(az) * S * 0.018)),
        end.clone().add(new THREE.Vector3(-Math.cos(az) * S * 0.012, H * 0.15, -Math.sin(az) * S * 0.012)),
        end, S * 0.0018, S * 0.00055, 5, true, rng() * Math.PI * 2);
      for (let j = 1; j <= 6; j += 1) {
        const t = j / 6;
        const pos = start.clone().lerp(end, t);
        const outward = new THREE.Vector3(Math.cos(az), -0.35, Math.sin(az)).normalize();
        leafAnchors.push({ position: pos, outward });
        if (low) padPoints.push({ position: pos, direction: outward, scale: new THREE.Vector3(S * 0.012, S * 0.004, S * 0.028) });
      }
    }
  } else if (species === 'pine') {
    const trunkEnd = new THREE.Vector3(0, H, 0);
    addStem(new THREE.Vector3(0, 0, 0), new THREE.Vector3(S * 0.002, H * 0.34, 0), new THREE.Vector3(-S * 0.002, H * 0.72, 0), trunkEnd, S * 0.013);
    const tiers = 15;
    for (let tier = 0; tier < tiers; tier += 1) {
      const t = 0.27 + tier * 0.05;
      const y = H * t;
      const radius = S * 0.1 * Math.pow((1 - t) / 0.73, 0.82) + S * 0.003;
      const count = 5 + Math.floor(rng() * 3);
      const rotation = rng() * Math.PI * 2;
      for (let i = 0; i < count; i += 1) {
        const az = rotation + (i / count) * Math.PI * 2;
        const length = radius * (0.9 + rng() * 0.18);
        const start = new THREE.Vector3(0, y, 0);
        const dir = new THREE.Vector3(Math.cos(az), -0.12 - rng() * 0.08, Math.sin(az)).normalize();
        const end = start.clone().addScaledVector(dir, length);
        curve(start, start.clone().lerp(end, 0.33).add(new THREE.Vector3(0, -S * 0.002, 0)), start.clone().lerp(end, 0.72).add(new THREE.Vector3(0, -S * 0.004, 0)), end, S * 0.0025, S * 0.0008, 3);
        for (const u of [0.18, 0.36, 0.54, 0.72, 0.9]) {
          const position = start.clone().lerp(end, u);
        const padSize = S * (0.029 + (1 - t) * 0.016);
        padPoints.push({ position, direction: dir.clone(), scale: new THREE.Vector3(padSize * 1.28, padSize * 0.48, padSize * 1.08) });
        }
      }
    }
    // Small top tuft covers the narrow spire tip.
    for (let i = 0; i < 7; i += 1) {
      const az = (i / 7) * Math.PI * 2;
      padPoints.push({ position: new THREE.Vector3(Math.cos(az) * S * 0.006, H * 0.985, Math.sin(az) * S * 0.006), direction: UP.clone(), scale: new THREE.Vector3(S * 0.016, S * 0.024, S * 0.016) });
    }
  } else {
    const trunkEnd = new THREE.Vector3(S * 0.004, H * 0.37, -S * 0.004);
    curve(new THREE.Vector3(0, 0, 0), new THREE.Vector3(-S * 0.01, H * 0.14, 0), new THREE.Vector3(S * 0.015, H * 0.25, -S * 0.008), trunkEnd, S * 0.02, S * 0.013, 6);
    // Five broad buttress roots, sunk slightly into the top-center tile.
    for (let i = 0; i < 5; i += 1) {
      const az = (i / 5) * Math.PI * 2;
      const end = new THREE.Vector3(Math.cos(az) * S * 0.06, -0.045, Math.sin(az) * S * 0.06);
      curve(new THREE.Vector3(0, 0, 0), new THREE.Vector3(Math.cos(az) * S * 0.018, H * 0.035, Math.sin(az) * S * 0.018), new THREE.Vector3(Math.cos(az) * S * 0.04, H * 0.015, Math.sin(az) * S * 0.04), end, S * 0.009, S * 0.0012, 3);
    }
    for (let i = 0; i < 4; i += 1) {
      const az = i * Math.PI / 2 + (rng() - 0.5) * 0.38;
      const dir = new THREE.Vector3(Math.cos(az) * 0.77, 0.64, Math.sin(az) * 0.77).normalize();
      const end = trunkEnd.clone().addScaledVector(dir, S * (0.19 + rng() * 0.015));
      const limbPath = curve(trunkEnd, trunkEnd.clone().addScaledVector(dir, S * 0.06).add(new THREE.Vector3(0, H * 0.05, 0)), end.clone().add(new THREE.Vector3(0, H * 0.06, 0)), end, S * 0.012, S * 0.003, 6);
      for (let j = 0; j < 3; j += 1) {
        const anchor = samplePath(limbPath, 0.5 + j * 0.13);
        const forkAz = az + (j % 2 ? 0.55 : -0.55);
        const forkDir = new THREE.Vector3(Math.cos(forkAz) * 0.78, 0.62, Math.sin(forkAz) * 0.78).normalize();
        const forkEnd = anchor.clone().addScaledVector(forkDir, S * (0.075 - j * 0.008));
        curve(anchor, anchor.clone().addScaledVector(forkDir, S * 0.025), forkEnd.clone().add(new THREE.Vector3(0, H * 0.035, 0)), forkEnd, S * 0.004, S * 0.001, 4);
        leafAnchors.push({ position: forkEnd, outward: forkDir });
      }
    }
  }

  const inside = (point: THREE.Vector3) => {
    const yNorm = (point.y - crown.center.y) / crown.ry;
    if (crown.kind === 'cone') {
      const t = clamp01((point.y - H * 0.25) / (H * 0.75));
      const allowed = crown.rx * Math.pow(1 - t, 0.9) + S * 0.012;
      return point.y >= H * 0.24 && point.y <= H * 1.02 && Math.hypot(point.x, point.z) <= allowed;
    }
    const xNorm = point.x / crown.rx;
    const zNorm = point.z / crown.rz;
    const verticalBias = crown.kind === 'dome' ? yNorm * 0.3 : crown.kind === 'egg' ? yNorm * 0.12 : 0;
    let value = xNorm * xNorm + zNorm * zNorm + yNorm * yNorm + verticalBias;
    if (crown.kind === 'oak') value += 0.06 * Math.sin(Math.atan2(point.z, point.x) * 5 + point.y * 13 / S);
    return value <= 1.08 && point.y >= H * 0.35;
  };

  // Trim any woody endpoint to the crown boundary before constructing tubes.
  // The buttress roots intentionally finish on the platform, and willow
  // curtain strands intentionally finish below the crown.
  for (const path of paths) {
    const end = path.points[path.points.length - 1]!;
    const isRoot = end.y < S * 0.003 && path.points[0]!.y < S * 0.003;
    if (isRoot || inside(end)) continue;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 18; i += 1) {
      const mid = (lo + hi) / 2;
      if (inside(crown.center.clone().lerp(end, mid))) lo = mid;
      else hi = mid;
    }
    const original = end.clone();
    end.copy(crown.center).lerp(original, Math.max(0, lo - 0.012));
  }
  tips.length = 0;
  for (const path of [...paths, ...strandPaths]) tips.push(path.points[path.points.length - 1]!.clone());

  const group = new THREE.Group();
  const foliageGroup = new THREE.Group();
  group.add(foliageGroup);
  const tubeGeometry = buildTubeGeometry([...paths, ...strandPaths], sides, species, seed, S);
  const barkMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const bark = new THREE.Mesh(tubeGeometry.geometry, barkMaterial);
  bark.castShadow = true;
  bark.receiveShadow = true;
  group.add(bark);

  const strandMaterial = makeStrandMaterial();
  const strands = new THREE.Mesh(tubeGeometry.strandGeometry, strandMaterial);
  strands.castShadow = false;
  strands.receiveShadow = false;
  if (strandPaths.length) group.add(strands);

  const clusters = scatterClumps({ species, quality, S, H, crown, inside, tips: paths.map((path) => path.points[path.points.length - 1]!).filter(inside), rng });
  const clumpGeometry = noisyIcosphere(seed);
  const foliageMaterials: THREE.MeshStandardMaterial[] = [];
  const makeFoliageMaterial = () => {
    const material = new THREE.MeshStandardMaterial({
      color: WHITE.clone(),
      roughness: 0.9,
      metalness: 0,
      flatShading: true,
      emissive: new THREE.Color(speciesColors(species, season.id)[0]!).multiplyScalar(0.06),
    });
    foliageMaterials.push(material);
    return material;
  };
  const clumpMaterial = makeFoliageMaterial();
  const clumps = new THREE.InstancedMesh(clumpGeometry, clumpMaterial, clusters.length);
  clumps.castShadow = true;
  clumps.receiveShadow = false;
  clumps.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  const dummy = new THREE.Object3D();
  const clumpZones = new Float32Array(clusters.length);
  const clumpRandom = new Float32Array(clusters.length);
  clusters.forEach((clump, i) => {
    dummy.position.copy(clump.position);
    dummy.scale.copy(clump.scale).multiplyScalar(0.75);
    dummy.rotation.set((rng() - 0.5) * 0.45, rng() * Math.PI * 2, (rng() - 0.5) * 0.45);
    dummy.updateMatrix();
    clumps.setMatrixAt(i, dummy.matrix);
    clumpZones[i] = clump.zone;
    clumpRandom[i] = clump.seed;
  });
  clumps.instanceMatrix.needsUpdate = true;
  foliageGroup.add(clumps);

  let pads: THREE.InstancedMesh | undefined;
  let padsGeo: THREE.BufferGeometry | undefined;
  let padsMat: THREE.Material | undefined;
  let padZones: Float32Array | undefined;
  if (species === 'pine' && PINE_LEAF_STYLE === 'needle') {
    padsGeo = clumpGeometry;
    padsMat = makeFoliageMaterial();
    pads = new THREE.InstancedMesh(padsGeo, padsMat, padPoints.length);
    pads.castShadow = quality === 'high';
    pads.receiveShadow = false;
    padZones = new Float32Array(padPoints.length);
    padPoints.forEach((pad, i) => {
      dummy.position.copy(pad.position);
      dummy.quaternion.setFromUnitVectors(UP, pad.direction);
      dummy.scale.copy(pad.scale);
      dummy.updateMatrix();
      pads!.setMatrixAt(i, dummy.matrix);
      padZones![i] = clamp01(pad.position.y / H);
    });
    pads.instanceMatrix.needsUpdate = true;
    foliageGroup.add(pads);
  }

  const leafMaterial = makeFoliageMaterial();
  leafMaterial.side = THREE.DoubleSide;
  leafMaterial.roughness = 0.85;
  const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const leafData = scatterLeaves({ species, quality, S, H, seed, clusters, padPoints, strandPaths, crown, material: leafMaterial, flutter: quality === 'high' && !reducedMotion });
  const leaves = leafData.mesh;
  foliageGroup.add(leaves);

  const setSeason = (palette: Palette) => {
    const baseColors = speciesColors(species, palette.id).map((hex) => new THREE.Color(hex));
    const emissive = baseColors[0]!.clone().multiplyScalar(0.06);
    for (const material of foliageMaterials) material.emissive.copy(emissive);
    paintInstances(clumps, clumpZones, clumpRandom, species, palette, false, true);
    if (pads && padZones) paintInstances(pads, padZones, new Float32Array(padZones.length), species, palette, true);
    paintLeafInstances(leafData, species, palette);
  };
  setSeason(season);

  const samplePoints = clusters.map((c) => c.position.clone());
  const sampleCoveragePoint = (random: () => number) => {
    if (species === 'pine') {
      const y = H * (0.27 + random() * 0.7);
      const t = y / H;
      const radius = (S * 0.1 * Math.pow(Math.max(0, (1 - t) / 0.73), 0.82) + S * 0.003) * Math.sqrt(random());
      const angle = random() * Math.PI * 2;
      return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    }
    for (let attempt = 0; attempt < 64; attempt += 1) {
      const point = new THREE.Vector3(
        (random() * 2 - 1) * crown.rx,
        crown.center.y + (random() * 2 - 1) * crown.ry,
        (random() * 2 - 1) * crown.rz,
      );
      if (inside(point)) return point;
    }
    return crown.center.clone();
  };
  let maxExtent = clusters.reduce((max, c) => Math.max(max, Math.hypot(c.position.x, c.position.z) + Math.max(c.scale.x, c.scale.z)), width * 0.5);
  maxExtent = Math.max(maxExtent, leafData.maxExtent);
  for (const path of [...paths, ...strandPaths]) {
    for (const point of path.points) maxExtent = Math.max(maxExtent, Math.hypot(point.x, point.z) + path.startRadius);
  }
  for (const pad of padPoints) maxExtent = Math.max(maxExtent, Math.hypot(pad.position.x, pad.position.z) + pad.scale.x);
  const actualHeight = H;
  const clumpTriangles = (clumpGeometry.index?.count ?? clumpGeometry.getAttribute('position').count) / 3;
  const leafTriangles = (leafData.geometry.index?.count ?? leafData.geometry.getAttribute('position').count) / 3;
  const triangleCount = tubeGeometry.triangles + clusters.length * clumpTriangles + (pads ? pads.count * clumpTriangles : 0) + leaves.count * leafTriangles;
  const allPaths = [...paths, ...strandPaths];
  const branchGaps = allPaths.reduce((maxGap, path, pathIndex) => {
    const start = path.points[0]!;
    if (Math.hypot(start.x, start.z) < S * 0.002 && start.y < S * 0.006) return maxGap;
    let nearest = Infinity;
    for (let i = 0; i < allPaths.length; i += 1) {
      if (i === pathIndex) continue;
      const parent = allPaths[i]!;
      for (let j = 0; j < parent.points.length - 1; j += 1) nearest = Math.min(nearest, distanceToSegment(start, parent.points[j]!, parent.points[j + 1]!));
    }
    return Math.max(maxGap, Number.isFinite(nearest) ? nearest : 0);
  }, 0);
  const foliageTips = [...clusters.map((c) => c.position), ...leafAnchors.map((a) => a.position)];
  const clumpRadius = S * 0.055;
  const uncovered = tips.filter((tip) => tip.y > H * 0.1 && foliageTips.every((point) => point.distanceTo(tip) > clumpRadius));
  const uncoveredTips = uncovered.length;
  const stats = {
    triangles: Math.ceil(triangleCount),
    instances: clusters.length + (pads?.count ?? 0) + leaves.count,
    leaves: leaves.count,
    floatingLeaves: leafData.floatingLeaves,
    averageLeafLength: leafData.averageLength,
    buildMs: performance.now() - buildStarted,
    width: maxExtent * 2,
    height: actualHeight,
    branchGaps,
    uncoveredTips,
    clumpRadius,
  };

  let time = 0;
  const update = (dt: number, t: number) => {
    time += dt;
    const sway = t < 0.6 && !reducedMotion ? 1 : 0;
    foliageGroup.rotation.z = Math.sin(time * 0.72) * 0.012 * sway;
    foliageGroup.rotation.x = Math.cos(time * 0.58) * 0.009 * sway;
    const uniforms = strandMaterial.userData.strandUniforms as { uTime?: { value: number } } | undefined;
    if (uniforms?.uTime) uniforms.uTime.value = time;
    const leafUniforms = leafMaterial.userData.leafUniforms as { uTime?: { value: number } } | undefined;
    if (leafUniforms?.uTime) leafUniforms.uTime.value = time;
  };
  const dispose = () => {
    clumps.dispose();
    pads?.dispose();
    leaves.dispose();
    tubeGeometry.geometry.dispose();
    tubeGeometry.strandGeometry.dispose();
    barkMaterial.dispose();
    strandMaterial.dispose();
    clumpGeometry.dispose();
    leafData.geometry.dispose();
    foliageMaterials.forEach((material) => material.dispose());
  };
  const coreMeshes = [clumps, ...(pads ? [pads] : [])];
  return { group, setSeason, update, dispose, samplePoints, sampleCoveragePoint, stats, clumps, leaves, coverMeshes: [...coreMeshes, leaves], coreMeshes, foliageMeshes: [...coreMeshes, leaves] };
}

interface LeafScatterData {
  mesh: THREE.InstancedMesh;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  zones: Float32Array;
  tones: Float32Array;
  hueJitter: Float32Array;
  saturationJitter: Float32Array;
  lightnessJitter: Float32Array;
  sunlight: Float32Array;
  floatingLeaves: number;
  averageLength: number;
  maxExtent: number;
}

function scatterLeaves(args: {
  species: TreeSpecies; quality: TreeQuality; S: number; H: number; seed: number;
  clusters: Clump[]; padPoints: Array<{ position: THREE.Vector3; direction: THREE.Vector3; scale: THREE.Vector3 }>;
  strandPaths: BranchPath[]; crown: Crown; material: THREE.MeshStandardMaterial; flutter: boolean;
}): LeafScatterData {
  const { species, quality, S, H, seed, clusters, padPoints, strandPaths, crown, material, flutter } = args;
  const highCounts = { birch: 4800, willow: 4500, pine: 4500, oak: 3500 };
  const lowCounts = { birch: 1800, willow: 1800, pine: 1700, oak: 1650 };
  const count = species === 'pine' && PINE_LEAF_STYLE === 'needle' ? 0 : (quality === 'high' ? highCounts : lowCounts)[species];
  const geometry = createLeafGeometry(species);
  const random = mulberry32(seed ^ 0x51f15e);
  const phases = new Float32Array(count);
  geometry.setAttribute('aLeafPhase', new THREE.InstancedBufferAttribute(phases, 1));
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.castShadow = quality === 'high';
  mesh.receiveShadow = false;
  mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  const zones = new Float32Array(count), tones = new Float32Array(count);
  const hueJitter = new Float32Array(count), saturationJitter = new Float32Array(count);
  const lightnessJitter = new Float32Array(count), sunlight = new Float32Array(count);
  const prefix = new Float64Array(Math.max(1, clusters.length));
  let weightTotal = 0;
  for (let i = 0; i < clusters.length; i += 1) {
    const cluster = clusters[i]!;
    const radius = Math.max(cluster.scale.x, cluster.scale.y, cluster.scale.z) * 0.75;
    let weight = radius * radius * (cluster.position.y > crown.center.y ? 1.5 : 1);
    if (species === 'pine') {
      const tier = Math.round((cluster.position.y / H - 0.27) / 0.05);
      const tierY = H * (0.27 + Math.max(0, Math.min(14, tier)) * 0.05);
      if (Math.abs(cluster.position.y - tierY) < H * 0.025) weight *= 2.1;
      let nearestPadSq = Infinity;
      for (let p = 0; p < padPoints.length; p += 1) {
        const pad = padPoints[p]!;
        const dx = cluster.position.x - pad.position.x;
        const dy = cluster.position.y - pad.position.y;
        const dz = cluster.position.z - pad.position.z;
        nearestPadSq = Math.min(nearestPadSq, dx * dx + dy * dy + dz * dz);
      }
      if (nearestPadSq < radius * radius * 4) weight *= 1.75;
    }
    weightTotal += weight;
    prefix[i] = weightTotal;
  }
  if (!clusters.length) { prefix[0] = 1; weightTotal = 1; }

  const object = new THREE.Object3D(), basis = new THREE.Matrix4(), rotation = new THREE.Quaternion();
  const normal = new THREE.Vector3(), radial = new THREE.Vector3(), helper = new THREE.Vector3();
  const tangentA = new THREE.Vector3(), tangentB = new THREE.Vector3(), tangent = new THREE.Vector3();
  const axis = new THREE.Vector3(), side = new THREE.Vector3(), leafNormal = new THREE.Vector3();
  const base = new THREE.Vector3(), sunDirection = new THREE.Vector3(-60, 120, 70).normalize();
  const strandPoint = new THREE.Vector3(), strandBefore = new THREE.Vector3(), strandAfter = new THREE.Vector3(), strandAxis = new THREE.Vector3();
  let next = 0, floatingLeaves = 0, maxExtent = 0, lengthTotal = 0;

  const writeLeaf = (index: number, bx: number, by: number, bz: number, nx: number, ny: number, nz: number, radius: number, directAxis?: THREE.Vector3, anchor?: Clump) => {
    normal.set(nx, ny, nz).normalize();
    radial.set(bx - crown.center.x, by - crown.center.y, bz - crown.center.z).normalize();
    normal.add(radial).normalize();
    helper.copy(Math.abs(normal.y) < 0.9 ? UP : FACE);
    tangentA.crossVectors(normal, helper).normalize();
    tangentB.crossVectors(normal, tangentA).normalize();
    if (directAxis) {
      axis.copy(directAxis);
      if (axis.y > 0) axis.negate();
      axis.multiplyScalar(0.82).addScaledVector(normal, 0.18).normalize();
    } else {
      const yaw = random() * Math.PI * 2 + (random() - 0.5) * (70 * Math.PI / 180);
      tangent.copy(tangentA).multiplyScalar(Math.cos(yaw)).addScaledVector(tangentB, Math.sin(yaw));
      const tilt = (15 + random() * 25) * Math.PI / 180;
      axis.copy(tangent).multiplyScalar(Math.cos(tilt)).addScaledVector(normal, Math.sin(tilt)).normalize();
    }
    side.crossVectors(axis, normal).normalize();
    leafNormal.crossVectors(side, axis).normalize();
    if (leafNormal.dot(normal) < 0) leafNormal.negate();
    rotation.setFromAxisAngle(axis, random() * Math.PI * 2);
    side.applyQuaternion(rotation); leafNormal.applyQuaternion(rotation);
    basis.makeBasis(side, axis, leafNormal);
    object.quaternion.setFromRotationMatrix(basis);
    const sink = radius * 0.035;
    base.set(bx - normal.x * sink, by - normal.y * sink, bz - normal.z * sink);
    const lengthFactor = 0.55 + random() * 0.45;
    const scaleFactor = 0.8 + random() * 0.45;
    let speciesScale = species === 'birch' ? 0.88 : species === 'oak' ? 1.08 : species === 'willow' ? 0.9 : 0.86;
    if (quality === 'low') speciesScale *= 1.12;
    const zone = clamp01(by / H);
    if (species === 'pine' && zone > 0.8) speciesScale *= 0.8;
    let length = radius * lengthFactor * scaleFactor * speciesScale;
    const allowedRadius = (S / TREE_SCALE) * 0.375;
    const horizontalScale = axis.x * axis.x + axis.z * axis.z;
    const b = 2 * (bx * axis.x + bz * axis.z);
    const c = bx * bx + bz * bz - allowedRadius * allowedRadius;
    if (horizontalScale > 1e-8 && c <= 0) {
      const discriminant = Math.max(0, b * b - 4 * horizontalScale * c);
      const maxLength = Math.max(0, (-b + Math.sqrt(discriminant)) / (2 * horizontalScale));
      length = Math.min(length, maxLength);
    }
    lengthTotal += length;
    object.position.copy(base); object.scale.setScalar(length); object.updateMatrix();
    mesh.setMatrixAt(index, object.matrix);
    phases[index] = random() * Math.PI * 2;
    zones[index] = zone; tones[index] = random();
    hueJitter[index] = (random() * 2 - 1) * 0.03;
    saturationJitter[index] = (random() * 2 - 1) * 0.08;
    lightnessJitter[index] = (random() * 2 - 1) * 0.07;
    sunlight[index] = Math.max(0, normal.dot(sunDirection));
    if (anchor) {
      const dx = bx - anchor.position.x, dy = by - anchor.position.y, dz = bz - anchor.position.z;
      const anchorRadius = Math.max(anchor.scale.x, anchor.scale.y, anchor.scale.z) * 0.75;
      if (dx * dx + dy * dy + dz * dz > (anchorRadius * 1.15) ** 2) floatingLeaves += 1;
    }
    maxExtent = Math.max(maxExtent, Math.hypot(bx + axis.x * length, bz + axis.z * length));
  };

  const strandCounts = new Int8Array(strandPaths.length);
  let strandLeaves = 0;
  if (species === 'willow') {
    for (let i = 0; i < strandPaths.length; i += 1) { strandCounts[i] = 8 + Math.floor(random() * 7); strandLeaves += strandCounts[i]!; }
    strandLeaves = Math.min(strandLeaves, count);
    for (let p = 0; p < strandPaths.length && next < strandLeaves; p += 1) {
      const path = strandPaths[p]!, number = strandCounts[p]!;
      for (let j = 0; j < number && next < strandLeaves; j += 1) {
        const t = (j + 0.35) / number;
        samplePathInto(path, t, strandPoint);
        samplePathInto(path, Math.max(0, t - 0.025), strandBefore);
        samplePathInto(path, Math.min(1, t + 0.025), strandAfter);
        strandAxis.subVectors(strandAfter, strandBefore).normalize();
        const outX = strandPoint.x - crown.center.x, outZ = strandPoint.z - crown.center.z;
        const outLength = Math.max(0.0001, Math.hypot(outX, outZ));
        normal.set(outX / outLength, 0.1, outZ / outLength).normalize();
        const radius = Math.max(S * 0.012, path.startRadius * 0.75);
        base.copy(strandPoint).addScaledVector(normal, radius * 0.18);
        let nearest: Clump | undefined, nearestDistance = Infinity;
        for (let c = 0; c < clusters.length; c += 1) {
          const clump = clusters[c]!, dx = strandPoint.x - clump.position.x;
          const dy = strandPoint.y - clump.position.y, dz = strandPoint.z - clump.position.z;
          const distance = dx * dx + dy * dy + dz * dz;
          if (distance < nearestDistance) { nearestDistance = distance; nearest = clump; }
        }
        const leafRadius = nearest ? Math.max(nearest.scale.x, nearest.scale.y, nearest.scale.z) * 0.75 : radius * 3;
        writeLeaf(next++, base.x, base.y, base.z, normal.x, normal.y, normal.z, leafRadius, strandAxis);
      }
    }
  }

  for (; next < count; next += 1) {
    let sourceIndex = 0, bx = 0, by = 0, bz = 0, nx = 0, ny = 1, nz = 0;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const pick = random() * weightTotal;
      let lo = 0, hi = Math.max(0, clusters.length - 1);
      while (lo < hi) { const mid = (lo + hi) >>> 1; if (pick <= prefix[mid]!) hi = mid; else lo = mid + 1; }
      sourceIndex = lo;
      const cluster = clusters[sourceIndex];
      if (!cluster) break;
      const u = random() * 2 - 1, angle = random() * Math.PI * 2;
      const circle = Math.sqrt(Math.max(0, 1 - u * u));
      const sx = circle * Math.cos(angle), sy = u, sz = circle * Math.sin(angle);
      bx = cluster.position.x + sx * cluster.scale.x * 0.75;
      by = cluster.position.y + sy * cluster.scale.y * 0.75;
      bz = cluster.position.z + sz * cluster.scale.z * 0.75;
      nx = sx / Math.max(cluster.scale.x, 0.0001); ny = sy / Math.max(cluster.scale.y, 0.0001); nz = sz / Math.max(cluster.scale.z, 0.0001);
      const nl = Math.max(0.0001, Math.hypot(nx, ny, nz)); nx /= nl; ny /= nl; nz /= nl;
      let covered = false;
      for (let other = 0; other < clusters.length; other += 1) {
        if (other === sourceIndex) continue;
        const nearby = clusters[other]!, neighborRadius = Math.max(nearby.scale.x, nearby.scale.y, nearby.scale.z) * 0.75 * 0.88;
        const dx = bx - nearby.position.x, dy = by - nearby.position.y, dz = bz - nearby.position.z;
        if (dx * dx + dy * dy + dz * dz < neighborRadius * neighborRadius) { covered = true; break; }
      }
      if (!covered) break;
    }
    const source = clusters[sourceIndex];
    if (source) writeLeaf(next, bx, by, bz, nx, ny, nz, Math.max(source.scale.x, source.scale.y, source.scale.z) * 0.75, undefined, source);
  }
  mesh.instanceMatrix.needsUpdate = true;
  geometry.attributes.aLeafPhase!.needsUpdate = true;
  if (flutter) {
    const m = material as THREE.MeshStandardMaterial & { customProgramCacheKey: () => string };
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uLeafTime = { value: 0 };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uLeafTime;\nattribute float aLeafPhase;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          transformed.z += sin(uLeafTime * 1.5 + aLeafPhase) * 0.02 * position.y;`);
      material.userData.leafUniforms = shader.uniforms;
    };
    m.customProgramCacheKey = () => 'magic-tree-leaf-flutter-v1';
  }
  return { mesh, geometry, material, zones, tones, hueJitter, saturationJitter, lightnessJitter, sunlight, floatingLeaves, averageLength: count ? lengthTotal / count : 0, maxExtent };
}

function samplePathInto(path: BranchPath, t: number, target: THREE.Vector3) {
  const at = clamp01(t) * (path.points.length - 1);
  const index = Math.min(path.points.length - 2, Math.floor(at));
  target.lerpVectors(path.points[index]!, path.points[index + 1]!, at - index);
}

function createLeafGeometry(species: TreeSpecies) {
  const ratios: Record<TreeSpecies, number> = { birch: 1.4, willow: 4, oak: 1.6, pine: 2.6 };
  const halfWidth = 0.5 / ratios[species];
  const fold = halfWidth * Math.tan(20 * Math.PI / 180);
  const positions: number[] = [], indices: number[] = [];
  if (species === 'oak') {
    const outline = [
      [0, 0, 0], [-halfWidth * 0.72, 0.31, 0], [-halfWidth, 0.43, 0], [-halfWidth * 0.88, 0.69, 0],
      [0, 1, 0], [halfWidth * 0.88, 0.69, 0], [halfWidth, 0.43, 0], [halfWidth * 0.72, 0.31, 0],
    ];
    positions.push(0, 0.5, -fold, 0, 0.5, fold);
    for (const v of outline) positions.push(v[0]!, v[1]!, v[2]!);
    const leftRing = [0, 1, 2, 3, 4], rightRing = [0, 7, 6, 5, 4];
    for (let i = 0; i < leftRing.length - 1; i += 1) indices.push(0, 2 + leftRing[i]!, 2 + leftRing[i + 1]!);
    for (let i = 0; i < rightRing.length - 1; i += 1) indices.push(1, 2 + rightRing[i]!, 2 + rightRing[i + 1]!);
  } else {
    positions.push(0, 0, 0, -halfWidth, 0.48, 0, 0, 0.48, -fold, 0, 1, 0, halfWidth, 0.48, 0, 0, 0.48, fold);
    indices.push(0, 1, 2, 1, 3, 2, 0, 5, 4, 5, 3, 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function paintLeafInstances(data: LeafScatterData, species: TreeSpecies, palette: Palette) {
  const base = speciesColors(species, palette.id).map((hex) => new THREE.Color(hex));
  const color = new THREE.Color(), hsl = { h: 0, s: 0, l: 0 };
  for (let i = 0; i < data.mesh.count; i += 1) {
    const zone = data.zones[i]!;
    const tone = data.tones[i]!;
    if (palette.id === 'spring' && species !== 'pine' && tone < 0.1) {
      color.set(palette.leaf[Math.min(palette.leaf.length - 1, Math.floor(tone * 10 * palette.leaf.length))]!);
    } else if (palette.id === 'winter' && species === 'pine' && zone > 0.78 && tone < 0.22) {
      color.set('#f1f6f8');
    } else {
      color.copy(base[Math.min(base.length - 1, Math.floor(tone * base.length))]!);
    }
    color.getHSL(hsl);
    hsl.h = (hsl.h + data.hueJitter[i]! + 1) % 1;
    hsl.s = clamp01(hsl.s + data.saturationJitter[i]!);
    hsl.l = clamp01(hsl.l + data.lightnessJitter[i]!);
    if (zone > 0.5) hsl.l = clamp01(hsl.l * (1 + 0.15 * ((zone - 0.5) * 2)));
    else hsl.l *= 1 - 0.2 * ((0.5 - zone) * 2);
    hsl.l = clamp01(hsl.l * (1 + data.sunlight[i]! * 0.08));
    color.setHSL(hsl.h, hsl.s, hsl.l);
    clampFoliageColor(color, species);
    data.mesh.setColorAt(i, color);
  }
  if (data.mesh.instanceColor) data.mesh.instanceColor.needsUpdate = true;
}

function scatterClumps(args: { species: TreeSpecies; quality: TreeQuality; S: number; H: number; crown: Crown; inside: (point: THREE.Vector3) => boolean; tips: THREE.Vector3[]; rng: () => number }) {
  const { species, quality, S, H, crown, inside, tips, rng } = args;
  const densityScale = quality === 'high' ? TREE_SCALE : 1;
  const spacing = S * (quality === 'high' ? species === 'birch' || species === 'pine' ? 0.045 : 0.07 : species === 'birch' ? 0.052 : 0.085) / densityScale;
  const points: Clump[] = [];
  const add = (position: THREE.Vector3, big = false, force = false) => {
    if (!inside(position) || (!force && points.some((p) => p.position.distanceToSquared(position) < spacing * spacing * 0.48))) return;
    const normalizedY = (position.y - crown.center.y) / Math.max(crown.ry, 0.001);
    const boundary = crown.kind === 'cone'
      ? clamp01(Math.hypot(position.x, position.z) / Math.max(crown.rx * (1 - clamp01((position.y - H * 0.25) / (H * 0.75))) + S * 0.012, 0.001))
      : clamp01(Math.sqrt((position.x / crown.rx) ** 2 + normalizedY ** 2 + (position.z / crown.rz) ** 2));
    let radius = S * (big && species === 'oak' ? 0.047 : species === 'birch' ? 0.04 : species === 'pine' ? 0.032 : species === 'willow' ? 0.043 : 0.048);
    if (quality === 'low') radius *= 1.25;
    radius *= 0.83 + rng() * 0.34;
    const scale = new THREE.Vector3(radius * (0.9 + rng() * 0.38), radius * (0.72 + rng() * 0.34), radius * (0.9 + rng() * 0.38));
    points.push({ position: position.clone(), scale, zone: boundary, seed: rng() });
  };

  tips.forEach((tip, i) => add(tip, species === 'oak' && i % 3 === 0, true));

  let minX = -crown.rx, maxX = crown.rx, minY = Math.max(H * 0.25, crown.center.y - crown.ry), maxY = Math.min(H, crown.center.y + crown.ry);
  if (crown.kind === 'cone') { minX = -crown.rx; maxX = crown.rx; minY = H * 0.25; maxY = H; }
  const step = spacing * 0.92;
  for (let y = minY; y <= maxY; y += step) {
    for (let x = minX; x <= maxX; x += step) {
      for (let z = -crown.rz; z <= crown.rz; z += step) {
        const point = new THREE.Vector3(x + (rng() - 0.5) * step * 0.48, y + (rng() - 0.5) * step * 0.36, z + (rng() - 0.5) * step * 0.48);
        if (inside(point)) add(point, species === 'oak' && rng() < 0.12);
        if (points.length >= (quality === 'high' ? 740 : 460)) return points;
      }
    }
  }
  return points;
}

function buildTubeGeometry(paths: BranchPath[], sides: number, species: TreeSpecies, seed: number, S: number) {
  const barkPositions: number[] = [];
  const barkColors: number[] = [];
  const barkIndices: number[] = [];
  const strandPositions: number[] = [];
  const strandColors: number[] = [];
  const strandIndices: number[] = [];
  const phases: number[] = [];
  const weights: number[] = [];
  const rng = mulberry32(seed ^ 0x39f02a17);
  const baseColor = species === 'birch' ? new THREE.Color('#ece8dc') : species === 'willow' ? new THREE.Color('#6e5f52') : species === 'pine' ? new THREE.Color('#6b4a3a') : new THREE.Color('#5a4030');
  let barkTriangles = 0;
  let strandTriangles = 0;

  for (const path of paths) {
    const isStrand = !!path.strand;
    const positions = isStrand ? strandPositions : barkPositions;
    const colors = isStrand ? strandColors : barkColors;
    const indices = isStrand ? strandIndices : barkIndices;
    const phaseAttr = isStrand ? phases : undefined;
    const weightAttr = isStrand ? weights : undefined;
    const pathBase = positions.length / 3;
    const n = path.points.length;
    for (let i = 0; i < n; i += 1) {
      const point = path.points[i]!;
      const tangent = (i === 0 ? path.points[1]!.clone().sub(point) : i === n - 1 ? point.clone().sub(path.points[i - 1]!) : path.points[i + 1]!.clone().sub(path.points[i - 1]!)).normalize();
      let axisX = new THREE.Vector3().crossVectors(tangent, UP);
      if (axisX.lengthSq() < 1e-5) axisX.set(1, 0, 0);
      axisX.normalize();
      const axisZ = new THREE.Vector3().crossVectors(tangent, axisX).normalize();
      const t = i / (n - 1);
      let radius = lerp(path.startRadius, path.endRadius, t);
      // A modest lower flare keeps the tree grounded without creating a cone base.
      if (!isStrand && point.y < S * 0.025) radius *= 1 + 0.3 * (1 - point.y / (S * 0.025));
      for (let side = 0; side < sides; side += 1) {
        const a = (side / sides) * Math.PI * 2;
        const normal = axisX.clone().multiplyScalar(Math.cos(a)).addScaledVector(axisZ, Math.sin(a));
        const radialNoise = 1 + (rng() - 0.5) * (species === 'birch' ? 0.08 : 0.13);
        const v = point.clone().addScaledVector(normal, radius * radialNoise);
        positions.push(v.x, v.y, v.z);
        const band = species === 'birch' && !isStrand && rng() < 0.08 && point.y > S * 0.04;
        const factor = band ? 0.16 : 0.84 + rng() * 0.32;
        const color = baseColor.clone().multiplyScalar(factor);
        colors.push(color.r, color.g, color.b);
        if (phaseAttr && weightAttr) { phaseAttr.push(path.phase ?? 0); weightAttr.push(t * t); }
      }
    }
    for (let i = 0; i < n - 1; i += 1) {
      for (let side = 0; side < sides; side += 1) {
        const a = pathBase + i * sides + side;
        const b = pathBase + i * sides + (side + 1) % sides;
        const c = pathBase + (i + 1) * sides + (side + 1) % sides;
        const d = pathBase + (i + 1) * sides + side;
        indices.push(a, b, d, b, c, d);
      }
    }
    const tris = (n - 1) * sides * 2;
    if (isStrand) strandTriangles += tris; else barkTriangles += tris;
  }
  const makeGeometry = (positions: number[], colors: number[], indices: number[], phase?: number[], weight?: number[]) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    if (phase && weight) {
      geometry.setAttribute('aSwayPhase', new THREE.Float32BufferAttribute(phase, 1));
      geometry.setAttribute('aSwayWeight', new THREE.Float32BufferAttribute(weight, 1));
    }
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  };
  return {
    geometry: makeGeometry(barkPositions, barkColors, barkIndices),
    strandGeometry: makeGeometry(strandPositions, strandColors, strandIndices, phases, weights),
    triangles: barkTriangles + strandTriangles,
  };
}

function noisyIcosphere(seed: number) {
  const indexedGeometry = new THREE.IcosahedronGeometry(1, 0);
  const geometry = indexedGeometry.index ? indexedGeometry.toNonIndexed() : indexedGeometry;
  if (geometry !== indexedGeometry) indexedGeometry.dispose();
  const position = geometry.getAttribute('position');
  const rng = mulberry32(seed ^ 0xa17c9e31);
  for (let i = 0; i < position.count; i += 1) {
    const scale = 0.9 + rng() * 0.2;
    position.setXYZ(i, position.getX(i) * scale, position.getY(i) * scale, position.getZ(i) * scale);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function makeStrandMaterial() {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const m = material as THREE.MeshLambertMaterial & { onBeforeCompile: (shader: THREE.WebGLProgramParametersWithUniforms) => void; customProgramCacheKey: () => string };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aSwayPhase;\nattribute float aSwayWeight;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float sway = sin(uTime * 1.1 + aSwayPhase) * aSwayWeight * 0.035;
        transformed.x += sway;
        transformed.z += cos(uTime * 0.9 + aSwayPhase) * aSwayWeight * 0.025;`);
    material.userData.strandUniforms = shader.uniforms;
  };
  m.customProgramCacheKey = () => 'magic-tree-willow-strand-sway-v1';
  return material;
}

function paintInstances(mesh: THREE.InstancedMesh, zones: Float32Array, random: Float32Array, species: TreeSpecies, palette: Palette, pads = false, core = false) {
  const base = speciesColors(species, palette.id);
  const colors = base.map((hex) => new THREE.Color(hex));
  const color = new THREE.Color();
  const count = mesh.count;
  for (let i = 0; i < count; i += 1) {
    const zone = zones[i] ?? 0.5;
    const noise = random[i] ?? ((i * 0.6180339887) % 1);
    if (palette.id === 'winter' && species === 'pine' && pads && zone > 0.78 && noise < 0.32) {
      color.set('#f1f6f8');
    } else if (palette.id === 'winter' && species !== 'pine' && !pads && noise < 0.15) {
      color.set('#8a7a6c');
    } else if (palette.id === 'spring' && species !== 'pine' && !pads && noise < 0.08) {
      color.set('#f4a8c0');
    } else {
      const idx = Math.min(colors.length - 1, Math.floor((noise * 0.62 + zone * 0.38) * colors.length));
      color.copy(colors[idx]!);
      if (zone > 0.7) color.lerp(new THREE.Color('#ffffff'), (zone - 0.7) * 0.18);
      if (palette.id === 'winter' && species === 'pine' && pads && zone > 0.9) color.lerp(new THREE.Color('#f1f6f8'), 0.08);
      if (zone < 0.35) color.multiplyScalar(0.7 + zone * 0.25);
    }
    if (core) color.multiplyScalar(0.55);
    clampFoliageColor(color, species);
    mesh.setColorAt(i, color);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

function clampFoliageColor(color: THREE.Color, species: TreeSpecies) {
  const fallback = new THREE.Color(species === 'pine' ? '#4f8f3a' : '#78b94b');
  if (![color.r, color.g, color.b].every(Number.isFinite) || Math.max(color.r, color.g, color.b) <= 1e-6) {
    color.copy(fallback);
    if (import.meta.env.DEV) console.warn(`[Magic Tree] Invalid foliage color for ${species}; using its mid-green fallback.`);
  }
  const hsl = color.getHSL({ h: 0, s: 0, l: 0 });
  if (hsl.l < FOLIAGE_LIGHTNESS_FLOOR) color.setHSL(hsl.h, hsl.s, FOLIAGE_LIGHTNESS_FLOOR);
}

function speciesColors(species: TreeSpecies, season: Palette['id']) {
  if (species === 'pine') return ['#2f5f3a', '#3b7347', '#264f31', ...(season === 'spring' ? ['#6fae5a'] : [])];
  if (season === 'winter') return ['#f5f8fb', '#dfe9f2', '#edf2f2'];
  if (season === 'spring') return species === 'oak'
    ? ['#8fcf6a', '#9fd675', '#a8d77e']
    : ['#8fcf6a', '#9fd356', '#b5e06a'];
  if (season === 'autumn') {
    if (species === 'oak') return ['#c8702a', '#a8501f', '#d9962f'];
    if (species === 'birch') return ['#d7ad36', '#edc84e', '#c99828'];
    if (species === 'willow') return ['#a8c957', '#8fb84a', '#bfd76a'];
  }
  if (species === 'birch') return ['#9fd356', '#7fc241', '#b5e06a'];
  if (species === 'willow') return ['#a8c957', '#8fb84a', '#bfd76a'];
  return ['#4f8f3a', '#3f7a2f', '#66a84a', '#7fbf55'];
}

