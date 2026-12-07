import * as THREE from 'three';
import { type QrMatrix } from './qr';
import { leafTarget, leafCountFor } from './moduleLayout';
import { LEAVES_PER_MODULE } from './constants';
import { hashString, makeRng, clamp01, smoothstep } from './rng';
import { buildTree, type TreeBuild } from './treeModel';
import type { Palette } from './palette';
import type { Species, SpeciesId } from './species';

export interface Canopy {
  group: THREE.Group;
  tree: TreeBuild;
  leaves: THREE.InstancedMesh;
  model: { canopyTop: number; canopyRadius: number };
  leafCount: number;
  setMorph: (t: number, time: number) => void;
  setTreeScale: (scale: number) => void;
  applyPalette: (p: Palette) => void;
  dispose: () => void;
  updateWind: (dt: number, morph: number) => void;
  updateContactShadow: (morph: number) => void;
}

/** Builds the species tree and retains the existing, scannable QR leaf morph. */
export function buildCanopy(
  qr: QrMatrix,
  palette: Palette,
  species: Species,
  quality: 'low' | 'high' = 'high',
  seedOffset = 0,
): Canopy {
  const seed = hashString(`${qr.text}:${species.id}:${seedOffset}`);
  const rng = makeRng(seed ^ 0x9e3779b9);
  const leafCount = leafCountFor(qr);
  const size = qr.plot;
  const tree = buildTree({
    species: species.id as SpeciesId,
    season: palette,
    seed,
    size,
    quality,
  });
  const centerModule = Math.floor(qr.size / 2);
  const centerIsDark = qr.dark[centerModule * qr.size + centerModule] ?? false;
  tree.group.position.y = (centerIsDark ? 0.09 : 0.01) - 0.05;
  const group = new THREE.Group();
  group.add(tree.group);

  const leafGeo = new THREE.BoxGeometry(1, 1, 1);
  const leafMat = new THREE.MeshLambertMaterial();
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
  leaves.castShadow = false;
  leaves.visible = false;
  leaves.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(leaves);

  const treePos = new Float32Array(leafCount * 3);
  const qrPos = new Float32Array(leafCount * 3);
  const qrScale = new Float32Array(leafCount * 3);
  const phase = new Float32Array(leafCount);
  const delay = new Float32Array(leafCount);
  const spin = new Float32Array(leafCount * 3);
  const qrColors = new Float32Array(leafCount * 3);
  const treeColors = new Float32Array(leafCount * 3);

  for (let i = 0; i < leafCount; i += 1) {
    const source = tree.samplePoints[i % tree.samplePoints.length] ?? new THREE.Vector3(0, size * 0.4, 0);
    const jitter = 0.35;
    treePos[i * 3] = source.x + (rng() - 0.5) * jitter;
    treePos[i * 3 + 1] = source.y + (rng() - 0.5) * jitter;
    treePos[i * 3 + 2] = source.z + (rng() - 0.5) * jitter;
    phase[i] = rng() * Math.PI * 2;
    spin[i * 3] = rng() * Math.PI;
    spin[i * 3 + 1] = rng() * Math.PI;
    spin[i * 3 + 2] = rng() * Math.PI;
    const target = leafTarget(qr, i);
    qrPos[i * 3] = target.x;
    qrPos[i * 3 + 1] = target.y;
    qrPos[i * 3 + 2] = target.z;
    qrScale[i * 3] = target.sx;
    qrScale[i * 3 + 1] = target.sy;
    qrScale[i * 3 + 2] = target.sz;
    delay[i] = clamp01(0.0001 + rng() * 0.18);
  }

  const matrix = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const color = new THREE.Color();
  const rootShadowMat = new THREE.MeshBasicMaterial({ color: '#070b0a', transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false });
  const rootShadow = new THREE.Mesh(new THREE.CircleGeometry(size * 0.08, 32), rootShadowMat);
  rootShadow.rotation.x = -Math.PI / 2;
  rootShadow.position.y = 0.03;
  group.add(rootShadow);

  let paintedFor = -1;
  let treeGrowth = 1;
  let morphValue = 0;
  const applyPalette = (p: Palette) => {
    tree.setSeason(p);
    const qrPool = p.qrLeaf.map((c) => new THREE.Color(c));
    const moduleRng = makeRng(seed ^ 0x77aa33);
    const foliageRng = makeRng(seed ^ 0x2136ab91);
    const moduleTone = Array.from({ length: qr.darkCells.length }, () => qrPool[Math.floor(moduleRng() * qrPool.length)]!);
    for (let i = 0; i < leafCount; i += 1) {
      const tone = moduleTone[Math.floor(i / LEAVES_PER_MODULE)]!;
      qrColors.set([tone.r, tone.g, tone.b], i * 3);
      const foliage = p.leaf[Math.floor(foliageRng() * p.leaf.length)]!;
      const treeColor = new THREE.Color(foliage);
      treeColors.set([treeColor.r, treeColor.g, treeColor.b], i * 3);
    }
    paintedFor = -1;
  };

  const setMorph = (t: number, time: number) => {
    morphValue = t;
    const treeScale = (1 - smoothstep(clamp01(t))) * treeGrowth;
    tree.group.visible = treeScale > 0.005;
    tree.group.scale.setScalar(treeScale);
    rootShadow.visible = treeScale > 0.01;
    leaves.visible = t > 0.001;
    leaves.castShadow = false;
    for (let i = 0; i < leafCount; i += 1) {
      const local = clamp01((t - delay[i]!) / (1 - delay[i]!));
      const e = local < 0.5 ? 4 * local ** 3 : 1 - (-2 * local + 2) ** 3 / 2;
      const sway = (1 - e) * 0.045 * Math.sin(time * 0.9 + phase[i]!);
      const lift = Math.sin(e * Math.PI) * 0.8;
      pos.set(
        treePos[i * 3]! + (qrPos[i * 3]! - treePos[i * 3]!) * e + sway,
        treePos[i * 3 + 1]! + (qrPos[i * 3 + 1]! - treePos[i * 3 + 1]!) * e + lift,
        treePos[i * 3 + 2]! + (qrPos[i * 3 + 2]! - treePos[i * 3 + 2]!) * e + sway * 0.6,
      );
      scale.set(qrScale[i * 3]! * e, qrScale[i * 3 + 1]! * e, qrScale[i * 3 + 2]! * e);
      const spinAmt = Math.sin(e * Math.PI) * 1.2;
      euler.set(spin[i * 3]! * (1 - e) + spinAmt, spin[i * 3 + 1]! * (1 - e) + spinAmt, spin[i * 3 + 2]! * (1 - e));
      quat.setFromEuler(euler);
      matrix.compose(pos, quat, scale);
      leaves.setMatrixAt(i, matrix);
      if (paintedFor !== t) {
        color.setRGB(
          treeColors[i * 3]! + (qrColors[i * 3]! - treeColors[i * 3]!) * e,
          treeColors[i * 3 + 1]! + (qrColors[i * 3 + 1]! - treeColors[i * 3 + 1]!) * e,
          treeColors[i * 3 + 2]! + (qrColors[i * 3 + 2]! - treeColors[i * 3 + 2]!) * e,
        );
        leaves.setColorAt(i, color);
      }
    }
    leaves.instanceMatrix.needsUpdate = true;
    if (paintedFor !== t && leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    paintedFor = t;
  };

  const setTreeScale = (value: number) => {
    treeGrowth = Math.max(0, value);
    const s = treeGrowth * (1 - smoothstep(clamp01(morphValue)));
    tree.group.visible = s > 0.005;
    tree.group.scale.setScalar(s);
  };
  const updateContactShadow = (morph: number) => {
    const opacity = 1 - smoothstep(clamp01(morph / 0.6));
    rootShadowMat.opacity = opacity * 0.22;
    rootShadow.visible = opacity > 0.01;
  };
  const dispose = () => {
    tree.dispose();
    leafGeo.dispose();
    leafMat.dispose();
    rootShadow.geometry.dispose();
    rootShadowMat.dispose();
  };
  applyPalette(palette);
  setMorph(0, 0);
  const updateWind = (dt: number, morph: number) => tree.update(dt, morph);
  return {
    group,
    tree,
    leaves,
    model: { canopyTop: tree.stats.height, canopyRadius: tree.stats.width / 2 },
    leafCount,
    setMorph,
    setTreeScale,
    applyPalette,
    dispose,
    updateWind,
    updateContactShadow,
  };
}
