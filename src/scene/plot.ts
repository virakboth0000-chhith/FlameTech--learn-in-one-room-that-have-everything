import * as THREE from 'three';
import { buildQr, moduleToWorld, QUIET_ZONE, type QrMatrix } from './qr';
import { CELL, HEDGE_RING } from './constants';
import { makeRng } from './rng';
import { addWindShader, updateWind } from './leafGeometry';
import type { Palette } from './palette';

export interface PlotMeshes {
  group: THREE.Group;
  tiles: THREE.InstancedMesh;
  hedge: THREE.InstancedMesh;
  moduleGrass: THREE.InstancedMesh;
  moduleFlowers: THREE.InstancedMesh;
  slab: THREE.Mesh;
  decorations: THREE.InstancedMesh[];
  applyPalette: (p: Palette) => void;
  setGrassDetail: (detail: GrassDetail) => void;
  updateWind: (time: number, morph: number) => void;
}

export type GrassDetail = 'low' | 'medium' | 'high';
const GRASS_BLADES_PER_MODULE: Record<GrassDetail, number> = { high: 36, medium: 22, low: 9 };
const GRASS_HEIGHT: [number, number] = [0.504, 1.08];
const GRASS_FINDER_HEIGHT: [number, number] = [0.36, 0.648];
const GRASS_WIDTH = 0.1;
const GRASS_MAX_INSTANCES: Record<GrassDetail, number> = { high: 36000, medium: 15000, low: 9500 };
const GRASS_UNDERGROWTH_RATIO = 0.4;
// DEV ONLY, remove before release: set ?grassdebug=1 to show magenta module blades.
const GRASS_DEBUG = import.meta.env.DEV && new URLSearchParams(window.location.search).has('grassdebug');

export function buildPlot(qr: QrMatrix, palette: Palette, quality: GrassDetail = 'high', textSeed = qr.text): PlotMeshes {
  const group = new THREE.Group();
  const plotUnits = qr.plot * CELL;
  const rimUnits = plotUnits + HEDGE_RING * 2 * CELL;

  const slabGeo = chamferedSlab(rimUnits);
  const slabMat = new THREE.MeshLambertMaterial({ color: palette.slab });
  const slab = new THREE.Mesh(slabGeo, slabMat);
  slab.position.y = -0.81;
  slab.receiveShadow = true;
  group.add(slab);

  const tileGeo = new THREE.BoxGeometry(CELL, 0.3, CELL);
  const tileMat = new THREE.MeshLambertMaterial();
  const total = qr.plot * qr.plot;
  const tiles = new THREE.InstancedMesh(tileGeo, tileMat, total);
  tiles.receiveShadow = true;
  tiles.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  const matrix = new THREE.Matrix4();
  const darkFlags: boolean[] = new Array(total);
  let idx = 0;
  for (let py = 0; py < qr.plot; py += 1) {
    for (let px = 0; px < qr.plot; px += 1) {
      const qx = px - QUIET_ZONE;
      const qy = py - QUIET_ZONE;
      const inside = qx >= 0 && qy >= 0 && qx < qr.size && qy < qr.size;
      const dark = inside ? qr.dark[qy * qr.size + qx] : false;
      darkFlags[idx] = dark;
      const { x, z } = moduleToWorld(px, py, qr.plot, CELL);
      matrix.makeTranslation(x, dark ? -0.06 : -0.14, z);
      tiles.setMatrixAt(idx++, matrix);
    }
  }
  tiles.instanceMatrix.needsUpdate = true;
  group.add(tiles);

  const ringQuality = quality === 'low' ? 'low' : 'high';
  const grassMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  const grassWindEnabled = quality !== 'low' && !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  if (grassWindEnabled) addWindShader(grassMaterial, false, 0.13, true);
  let moduleGrass: THREE.InstancedMesh;

  const soilRim = new THREE.Mesh(rimRingGeometry(plotUnits, rimUnits), new THREE.MeshLambertMaterial({ color: palette.barkDark }));
  soilRim.position.y = 0.006;
  soilRim.receiveShadow = true;
  group.add(soilRim);

  const hedge = buildHedge(plotUnits, rimUnits, palette, ringQuality, grassMaterial);
  group.add(hedge);
  const ringDensity = hedge.count / Math.max(1, rimUnits * rimUnits - plotUnits * plotUnits);
  moduleGrass = buildModuleGrass(qr, palette, quality, textSeed, grassMaterial, ringDensity);
  group.add(moduleGrass);
  let moduleFlowers = buildModuleFlowers(qr, palette, textSeed);
  group.add(moduleFlowers);
  let currentMorph = 0;
  if (GRASS_DEBUG) {
    console.info(`[grass] ring ${hedge.count} blades, modules ${moduleGrass.count} blades, count=${moduleGrass.count}, visible=${moduleGrass.visible}, scale=(${moduleGrass.scale.x}, ${moduleGrass.scale.y}, ${moduleGrass.scale.z}), frustumCulled=${moduleGrass.frustumCulled}`);
    console.info(`[grass] ring density=${ringDensity.toFixed(2)} blades/unit²; module density=${(moduleGrass.count / Math.max(1, qr.darkCells.length)).toFixed(2)} blades/dark-module`);
  }
  const decorations = buildRimDecor(plotUnits, rimUnits, palette, ringQuality);
  decorations.forEach((mesh) => group.add(mesh));

  const applyPalette = (p: Palette) => {
    slabMat.color.set(p.slab);
    const light = new THREE.Color(p.moduleLight);
    const soilColors: Record<string, string> = { spring: '#1c3f1c', summer: '#204820', autumn: '#36421a', winter: '#1d3a36' };
    const dark = new THREE.Color(soilColors[p.id] ?? soilColors.summer!);
    const soilRng = seeded(hashText(`${textSeed}:${p.id}:soil`));
    for (let k = 0; k < total; k += 1) {
      if (darkFlags[k]) tiles.setColorAt(k, dark.clone().offsetHSL(0, 0, (soilRng() - 0.5) * 0.06));
      else tiles.setColorAt(k, light);
    }
    if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
    soilRim.material.color.set(p.barkDark);
    paintGrass(hedge, p);
    paintGroundDecor(decorations, p);
    (moduleGrass.geometry.getAttribute('color') as THREE.BufferAttribute).array.set(grassVertexColors(p));
    (moduleGrass.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    paintModuleGrass(moduleGrass, textSeed);
    group.remove(moduleFlowers);
    moduleFlowers.geometry.dispose(); (moduleFlowers.material as THREE.Material).dispose();
    moduleFlowers = buildModuleFlowers(qr, p, textSeed);
    const decorScale = 1 - THREE.MathUtils.smoothstep(currentMorph, 0.15, 0.3);
    moduleFlowers.visible = currentMorph < 0.3; moduleFlowers.scale.setScalar(decorScale);
    group.add(moduleFlowers);
  };
  applyPalette(palette);
  const updatePlotWind = (time: number, morph: number) => {
    currentMorph = morph;
    updateWind(grassMaterial, time, morph);
    if (moduleGrass.material !== grassMaterial) updateWind(moduleGrass.material as THREE.Material, time, morph);
    const decorScale = 1 - THREE.MathUtils.smoothstep(morph, 0.15, 0.3);
    hedge.scale.setScalar(decorScale);
    hedge.visible = morph < 0.3;
    decorations.forEach((mesh) => {
      mesh.scale.setScalar(decorScale);
      mesh.visible = morph < 0.3;
    });
    moduleGrass.scale.setScalar(decorScale);
    moduleGrass.visible = morph < 0.3;
    moduleFlowers.scale.setScalar(decorScale);
    moduleFlowers.visible = morph < 0.3;
  };
  const setGrassDetail = (detail: GrassDetail) => {
    const wasVisible = moduleGrass.visible;
    if (GRASS_DEBUG) console.info(`[grass] dispose count=${moduleGrass.count} before rebuild`);
    group.remove(moduleGrass);
    moduleGrass.geometry.dispose();
    if (moduleGrass.material !== grassMaterial) (moduleGrass.material as THREE.Material).dispose();
    moduleGrass = buildModuleGrass(qr, palette, detail, textSeed, grassMaterial, ringDensity); moduleGrass.visible = wasVisible;
    paintModuleGrass(moduleGrass, textSeed);
    group.add(moduleGrass);
  };
  return { group, tiles, hedge, get moduleGrass() { return moduleGrass; }, get moduleFlowers() { return moduleFlowers; }, slab, decorations, applyPalette, setGrassDetail, updateWind: updatePlotWind };
}

function hashText(text: string) { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h >>> 0; }
function seeded(seed: number) { let a = seed || 1; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function buildBladeGeometry() {
  const positions = new Float32Array([-0.035,0,0, 0.035,0,0, -0.027,0.34,0.035, 0.027,0.34,0.035, -0.015,0.68,0.10, 0.015,0.68,0.10, 0,1,0.15, 0,1,0.15]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('height', new THREE.Float32BufferAttribute([0,0,0.34,0.34,0.68,0.68,1,1], 1));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute([
    .55,.55,.55,.55,.55,.55, .72,.72,.72,.72,.72,.72, .88,.88,.88,.88,.88,.88, 1,1,1,1,1,1,
  ], 3));
  geometry.setIndex([0,1,2, 1,3,2, 2,3,4, 3,5,4, 4,5,6, 5,7,6]);
  geometry.computeVertexNormals();
  return geometry;
}
const SHARED_BLADE_GEOMETRY = buildBladeGeometry();
function paletteGrass(p: Palette) {
  const colors: Record<string, [string,string]> = { spring:['#2b612f','#83b95c'], summer:['#285b23','#609b43'], autumn:['#48521d','#89782b'], winter:['#244a43','#c5dce3'] };
  return colors[p.id] ?? colors.summer!;
}
function buildModuleGrass(qr: QrMatrix, palette: Palette, detail: GrassDetail, text: string, material: THREE.Material, ringDensity: number) {
  const requested = GRASS_BLADES_PER_MODULE[detail];
  const budgetPerModule = Math.floor(GRASS_MAX_INSTANCES[detail] / Math.max(1, qr.darkCells.length * (1 + GRASS_UNDERGROWTH_RATIO)));
  let actualDensity = Math.max(1, Math.min(requested, budgetPerModule));
  let undergrowthDensity = Math.round(actualDensity * GRASS_UNDERGROWTH_RATIO);
  while (qr.darkCells.length * (actualDensity + undergrowthDensity) > GRASS_MAX_INSTANCES[detail] && actualDensity > 1) {
    actualDensity -= 1;
    undergrowthDensity = Math.round(actualDensity * GRASS_UNDERGROWTH_RATIO);
  }
  const count = qr.darkCells.length * (actualDensity + undergrowthDensity);
  const moduleMaterial = GRASS_DEBUG ? material.clone() : material;
  if (GRASS_DEBUG) {
    const debugMaterial = moduleMaterial as THREE.MeshStandardMaterial;
    debugMaterial.color.set('#ff00ff'); debugMaterial.vertexColors = false; debugMaterial.needsUpdate = true;
  }
  const geometry = SHARED_BLADE_GEOMETRY.clone();
  const bladePositions = geometry.getAttribute('position') as THREE.BufferAttribute;
  const baseWidthScale = GRASS_WIDTH / 0.07;
  for (let v = 0; v < bladePositions.count; v++) bladePositions.setX(v, bladePositions.getX(v) * baseWidthScale);
  bladePositions.needsUpdate = true;
  const colors = grassVertexColors(palette);
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mesh = new THREE.InstancedMesh(geometry, moduleMaterial, Math.max(1,count));
  mesh.count = count; mesh.castShadow = false; mesh.receiveShadow = true; mesh.frustumCulled = false;
  const rng = seeded(hashText(text)); const matrix = new THREE.Matrix4(); const pos = new THREE.Vector3(); const scale = new THREE.Vector3(); const q = new THREE.Quaternion(); const e = new THREE.Euler();
  let i=0;
  for (const cell of qr.darkCells) {
    const finder = (cell.x<7&&cell.y<7)||(cell.x>=qr.size-7&&cell.y<7)||(cell.x<7&&cell.y>=qr.size-7);
    const center=moduleToWorld(cell.x+QUIET_ZONE,cell.y+QUIET_ZONE,qr.plot,CELL);
    for(let j=0;j<actualDensity + undergrowthDensity;j++) {
      const undergrowth = j >= actualDensity;
      const x=(rng()-.5)*.36, z=(rng()-.5)*.36;
      const layer = j / Math.max(1, actualDensity);
      const heightRange: [number, number] = finder ? GRASS_FINDER_HEIGHT
        : layer < 0.35 ? [GRASS_HEIGHT[0], 0.648] : layer < 0.75 ? [0.648, 0.864] : [0.864, GRASS_HEIGHT[1]];
      const centerRatio = 1 - Math.min(1, Math.hypot(x, z) / 0.36) * 0.25;
      const h = undergrowth ? 0.18 + rng() * 0.18 : (heightRange[0] + rng() * (heightRange[1] - heightRange[0])) * centerRatio;
      if (Math.hypot(center.x+x,center.z+z)<.7) continue;
      // Dark tile top: center y=-0.06 plus half of tile height (0.3).
      pos.set(center.x+x,0.091,center.z+z);
      const sharedWind = Math.sin(center.x * 0.25 + center.z * 0.18 + rng() * 0.18);
      const lean = (sharedWind * 0.7 + (rng() - 0.5) * 0.3) * 0.15;
      e.set(lean, rng() * Math.PI * 2, -lean); q.setFromEuler(e);
      const bladeWidth = 0.8 + rng() * 0.2;
      scale.set(bladeWidth,h,bladeWidth); matrix.compose(pos,q,scale); mesh.setMatrixAt(i++,matrix);
    }
  }
  mesh.count=i;
  mesh.instanceMatrix.needsUpdate=true;
  paintModuleGrass(mesh, text);
  if (GRASS_DEBUG) {
    const white = new THREE.Color('#ffffff');
    for (let colorIndex = 0; colorIndex < mesh.count; colorIndex++) mesh.setColorAt(colorIndex, white);
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    console.info(`[grass] built ${i} blades, count=${mesh.count}, visible=${mesh.visible}, scale=(${mesh.scale.x}, ${mesh.scale.y}, ${mesh.scale.z}), frustumCulled=${mesh.frustumCulled}`);
  }
  return mesh;
}

function paintModuleGrass(mesh: THREE.InstancedMesh, seed: string) {
  const rng = seeded(hashText(`${seed}:module-tints`));
  const tint = new THREE.Color(0xffffff);
  for (let i = 0; i < mesh.count; i++) {
    tint.set('#ffffff').offsetHSL((rng() - 0.5) * 0.06, (rng() - 0.5) * 0.16, (rng() - 0.5) * 0.1);
    mesh.setColorAt(i, tint);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

function grassVertexColors(palette: Palette) {
  const ramps: Record<string, [string,string,string]> = {
    summer: ['#1f4d1c','#2f6b26','#5fa347'], spring: ['#25562a','#38752f','#7fbf55'],
    autumn: ['#3b4a1c','#55601f','#9a8a2e'], winter: ['#1f3f3a','#2b524a','#cfe3ea'],
  };
  const [baseHex, midHex, tipHex] = ramps[palette.id] ?? ramps.summer!;
  const base = new THREE.Color(baseHex).multiplyScalar(0.55);
  const mid = new THREE.Color(midHex);
  const tip = new THREE.Color(tipHex);
  const rows = [base, base.clone().lerp(mid, 0.5), mid.clone().lerp(tip, 0.35), tip];
  const values: number[] = [];
  for (const c of rows) for (let side = 0; side < 2; side++) values.push(c.r, c.g, c.b);
  return values;
}

function buildModuleFlowers(qr: QrMatrix, palette: Palette, text: string) {
  const rng = seeded(hashText(`${text}:flowers`));
  const candidates = palette.id === 'spring' || palette.id === 'summer'
    ? qr.darkCells.filter((cell) => !((cell.x < 7 && cell.y < 7) || (cell.x >= qr.size - 7 && cell.y < 7) || (cell.x < 7 && cell.y >= qr.size - 7)) && rng() < 0.06)
    : [];
  const geometry = new THREE.CircleGeometry(0.05, 5); geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, candidates.length));
  mesh.count = candidates.length; mesh.castShadow = false; mesh.receiveShadow = true; mesh.frustumCulled = false;
  const colors = ['#ffffff', '#f5df8a', '#f4a8c0'];
  const matrix = new THREE.Matrix4(); const position = new THREE.Vector3(); const rotation = new THREE.Quaternion(); const scale = new THREE.Vector3(1,1,1);
  candidates.forEach((cell, i) => {
    const center = moduleToWorld(cell.x + QUIET_ZONE, cell.y + QUIET_ZONE, qr.plot, CELL);
    position.set(center.x, 0.34, center.z); rotation.setFromAxisAngle(new THREE.Vector3(0,1,0), rng() * Math.PI * 2);
    matrix.compose(position, rotation, scale); mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, new THREE.Color(colors[Math.floor(rng() * colors.length)]!));
  });
  mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function chamferedSlab(size: number) {
  const shape = new THREE.Shape();
  const half = size / 2;
  shape.moveTo(-half, -half);
  shape.lineTo(half, -half);
  shape.lineTo(half, half);
  shape.lineTo(-half, half);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.72, steps: 1, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

function rimRingGeometry(inner: number, outer: number) {
  const geometry = new THREE.BufferGeometry();
  const a = inner / 2;
  const b = outer / 2;
  const pts = [
    [-b, -b, b, -b, b, -a, -b, -a],
    [-b, a, b, a, b, b, -b, b],
    [-b, -a, -a, -a, -a, a, -b, a],
    [a, -a, b, -a, b, a, a, a],
  ];
  const positions: number[] = [];
  for (const [x1, z1, x2, z2, x3, z3, x4, z4] of pts) {
    positions.push(x1!, 0, z1!, x3!, 0, z3!, x2!, 0, z2!, x1!, 0, z1!, x4!, 0, z4!, x3!, 0, z3!);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const GRASS_HIGH = 16000;
const GRASS_LOW = 8000;
const TUFTS = 900;

function createGrassGeometry() {
  return SHARED_BLADE_GEOMETRY;
  /* Legacy geometry recipe retained below for reference while the shared blade
     shape is used by both the module lawn and the border ring. */
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const widths = [1, 0.78, 0.42, 0.015];
  const ys = [0, 0.33, 0.68, 1];
  const bends = [0, 0.035, 0.20, 0.47];
  const base = new THREE.Color('#244c27');
  const middle = new THREE.Color('#51a83e');
  const tip = new THREE.Color('#a8c94d');
  for (let row = 0; row < ys.length; row += 1) {
    for (const side of [-1, 1]) {
      positions.push(side * 0.06 * widths[row] + bends[row], ys[row], 0);
      const c = row < 2 ? base.clone().lerp(middle, row / 2) : middle.clone().lerp(tip, (row - 2) / 1.5);
      colors.push(c.r, c.g, c.b);
      uvs.push(side < 0 ? 0 : 1, ys[row]!);
    }
  }
  const indices: number[] = [];
  for (let row = 0; row < ys.length - 1; row += 1) {
    const a = row * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildHedge(plotUnits: number, rimUnits: number, palette: Palette, quality: 'low' | 'high', material: THREE.Material) {
  const rng = makeRng(0x5eed1eaf);
  const count = quality === 'low' ? GRASS_LOW : GRASS_HIGH;
  const geo = createGrassGeometry();
  const mesh = new THREE.InstancedMesh(geo, material, count);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const inner = plotUnits / 2;
  const outer = rimUnits / 2;
  const roots: THREE.Vector3[] = [];
  const rootMargin = 1.05;
  for (let i = 0; i < TUFTS; i += 1) {
    for (let tries = 0; tries < 200; tries += 1) {
      const x = (rng() * 2 - 1) * (outer - 0.35);
      const z = (rng() * 2 - 1) * (outer - 0.35);
      if (Math.max(Math.abs(x), Math.abs(z)) >= inner + rootMargin) {
        roots.push(new THREE.Vector3(x, -0.02, z));
        break;
      }
    }
  }
  const colors = palette.hedge.map((color) => new THREE.Color(color));
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const color = new THREE.Color();
  let index = 0;
  for (const root of roots) {
    const clusterColor = colors[Math.floor(rng() * colors.length)]!;
    const bladesInTuft = 16 + Math.floor(rng() * 7);
    for (let j = 0; j < bladesInTuft && index < count; j += 1) {
      const radius = 0.12 + rng() * 0.18;
      const theta = rng() * Math.PI * 2;
      const x = root.x + Math.cos(theta) * radius;
      const z = root.z + Math.sin(theta) * radius;
      if (Math.max(Math.abs(x), Math.abs(z)) < inner + 1.05) continue;
      position.set(x, root.y, z);
      const yaw = rng() * Math.PI * 2;
      const lean = (rng() - 0.5) * 0.22;
      euler.set(lean, yaw, -lean * (rng() > 0.5 ? 1 : -1));
      quaternion.setFromEuler(euler);
      const edgeRatio = THREE.MathUtils.clamp((Math.max(Math.abs(x), Math.abs(z)) - inner) / (outer - inner), 0, 1);
      const height = (0.52 + edgeRatio * 0.76) * (0.83 + rng() * 0.34);
      const width = 0.78 + rng() * 0.45;
      scale.set(width, Math.min(1.5, height), width);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(index, matrix);
      color.copy(clusterColor).offsetHSL((rng() - 0.5) * 0.035, (rng() - 0.5) * 0.14, (rng() - 0.5) * 0.14);
      if (rng() < 0.06) color.set('#c6ae50');
      else if (rng() < 0.06) color.multiplyScalar(0.58);
      mesh.setColorAt(index, color);
      index += 1;
    }
  }
  mesh.count = index;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  paintGrass(mesh, palette);
  return mesh;
}

function paintGrass(mesh: THREE.InstancedMesh, palette: Palette, brightness = 1) {
  if (!mesh.instanceColor) return;
  const rng = makeRng(0xc0ffee);
  const colors = palette.hedge.map((hex) => new THREE.Color(hex));
  const color = new THREE.Color();
  for (let i = 0; i < mesh.count; i += 1) {
    color.copy(colors[Math.floor(rng() * colors.length)]!).offsetHSL((rng() - 0.5) * 0.03, 0, (rng() - 0.5) * 0.12);
    if (palette.id === 'autumn' && rng() < 0.06) color.set('#c8a749');
    else if (rng() < 0.06) color.multiplyScalar(0.58);
    if (palette.id === 'winter') color.lerp(new THREE.Color('#eef4e9'), 0.52);
    color.multiplyScalar(brightness);
    mesh.setColorAt(i, color);
  }
  mesh.instanceColor.needsUpdate = true;
}

function buildRimDecor(plotUnits: number, rimUnits: number, palette: Palette, quality: 'low' | 'high') {
  const rng = makeRng(0xdecafbad);
  const inner = plotUnits / 2 + 0.52;
  const outer = rimUnits / 2 - 0.2;
  const positions: THREE.Vector3[] = [];
  const randomRimPosition = () => {
    for (let tries = 0; tries < 300; tries += 1) {
      const x = (rng() * 2 - 1) * outer;
      const z = (rng() * 2 - 1) * outer;
      if (Math.max(Math.abs(x), Math.abs(z)) > inner) return new THREE.Vector3(x, -0.2, z);
    }
    return new THREE.Vector3(outer, -0.2, 0);
  };
  const flowerCount = quality === 'high' ? 120 : 0;
  const pebbleCount = quality === 'high' ? 40 : 0;
  for (let i = 0; i < flowerCount; i += 1) positions.push(randomRimPosition());
  const flowerGeo = new THREE.IcosahedronGeometry(0.075, 0);
  const flowerMat = new THREE.MeshLambertMaterial();
  const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, Math.max(1, flowerCount));
  flowers.count = flowerCount;
  const flowerColors = palette.id === 'spring' ? ['#fff3dc', '#f3a6c0', '#f2ca60'] : palette.hedge;
  const matrix = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  for (let i = 0; i < flowerCount; i += 1) {
    pos.copy(positions[i]!);
    pos.y = 0.04;
    euler.set(0, rng() * Math.PI * 2, 0);
    quat.setFromEuler(euler);
    scl.setScalar(0.42 + rng() * 0.35);
    matrix.compose(pos, quat, scl);
    flowers.setMatrixAt(i, matrix);
    flowers.setColorAt(i, new THREE.Color(flowerColors[Math.floor(rng() * flowerColors.length)]!));
  }
  const pebbleGeo = new THREE.DodecahedronGeometry(0.09, 0);
  const pebbleMat = new THREE.MeshLambertMaterial({ color: '#81888b' });
  const pebbles = new THREE.InstancedMesh(pebbleGeo, pebbleMat, Math.max(1, pebbleCount));
  pebbles.count = pebbleCount;
  for (let i = 0; i < pebbleCount; i += 1) {
    pos.copy(randomRimPosition());
    pos.y = 0.045;
    euler.set(rng() * 0.3, rng() * Math.PI, rng() * 0.3);
    quat.setFromEuler(euler);
    scl.set(0.65 + rng() * 0.7, 0.35 + rng() * 0.4, 0.55 + rng() * 0.6);
    matrix.compose(pos, quat, scl);
    pebbles.setMatrixAt(i, matrix);
  }
  const patchCount = quality === 'high' ? 80 : 0;
  const patchGeo = new THREE.CircleGeometry(0.32, 8);
  const patchMat = new THREE.MeshBasicMaterial({ color: '#19291d', transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  const patches = new THREE.InstancedMesh(patchGeo, patchMat, Math.max(1, patchCount));
  patches.count = patchCount;
  for (let i = 0; i < patchCount; i += 1) {
    pos.copy(randomRimPosition());
    pos.y = 0.015;
    euler.set(-Math.PI / 2, 0, rng() * Math.PI * 2);
    quat.setFromEuler(euler);
    scl.set(0.6 + rng() * 0.8, 0.6 + rng() * 0.8, 1);
    matrix.compose(pos, quat, scl);
    patches.setMatrixAt(i, matrix);
  }
  return [flowers, pebbles, patches];
}

function paintGroundDecor(meshes: THREE.InstancedMesh[], palette: Palette) {
  const flower = meshes[0];
  if (!flower) return;
  const colors = palette.id === 'spring' ? ['#fff3dc', '#f3a6c0', '#f2ca60'] : palette.hedge;
  const rng = makeRng(0xdecafbad);
  for (let i = 0; i < flower.count; i += 1) flower.setColorAt(i, new THREE.Color(colors[Math.floor(rng() * colors.length)]!));
  if (flower.instanceColor) flower.instanceColor.needsUpdate = true;
}

export { buildQr };
