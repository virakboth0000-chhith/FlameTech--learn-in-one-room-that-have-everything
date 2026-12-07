import * as THREE from 'three';
import { SEASON_ORDER, SEASONS } from './palette';
import { SPECIES, SPECIES_ORDER } from './species';
import { buildTree } from './treeModel';
import { checkFoliagePixels } from './foliageColorCheck';

// DEV ONLY, remove before release: visual and geometry QA for all 16 tree palettes.
export function showTreePreview() {
  document.querySelector<HTMLElement>('.wrap')!.hidden = true;
  const host = document.createElement('main');
  host.id = 'treePreview';
  host.style.cssText = 'position:fixed;inset:0;background:#0b1220;color:#e8eef7;font:12px ui-monospace,monospace;overflow:hidden';
  host.innerHTML = '<header style="height:42px;padding:10px 14px;display:flex;justify-content:space-between"><b>DEV ONLY - procedural tree preview</b><span id="treePreviewSummary">Building 16 species/season combinations...</span></header><div id="treePreviewCells" style="position:absolute;inset:42px 8px 8px;display:grid;grid-template-columns:repeat(4,1fr);grid-template-rows:repeat(4,1fr);gap:4px"></div><canvas id="treePreviewCanvas" style="position:absolute;left:8px;right:8px;top:42px;width:calc(100% - 16px);height:calc(100% - 50px)"></canvas>';
  document.body.append(host);

  const canvas = host.querySelector<HTMLCanvasElement>('#treePreviewCanvas')!;
  const grid = host.querySelector<HTMLElement>('#treePreviewCells')!;
  const summary = host.querySelector<HTMLElement>('#treePreviewSummary')!;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const S = 28;
  const camera = new THREE.OrthographicCamera(-S * 1.3, S * 1.3, S * 1.3, -S * 1.3, 0.1, 400);
  const target = new THREE.Vector3(0, S * 0.45, 0);
  const offset = new THREE.Vector3(68, 68 * Math.sin(0.58), 68).normalize().multiplyScalar(130);
  camera.position.copy(target).add(offset);
  camera.lookAt(target);

  const scenes: THREE.Scene[] = [];
  const trees: ReturnType<typeof buildTree>[] = [];
  const reports: Array<{ pass: boolean; checks: string[] }> = [];
  const colorLights: THREE.Object3D[][] = [];
  const quality = (navigator.hardwareConcurrency || 8) <= 4 ? 'low' : 'high';

  for (let row = 0; row < SPECIES_ORDER.length; row += 1) {
    const species = SPECIES_ORDER[row]!;
    for (let col = 0; col < SEASON_ORDER.length; col += 1) {
      const seasonId = SEASON_ORDER[col]!;
      const palette = SEASONS[seasonId];
      const cellScene = new THREE.Scene();
      cellScene.background = new THREE.Color('#0b1220');
      const ambient = new THREE.AmbientLight(0xffffff, 1.35);
      const light = new THREE.DirectionalLight(0xfff4df, 1.4);
      light.position.set(-36, 50, 44);
      light.castShadow = true;
      const shadowMapSize = quality === 'low' ? 1024 : 2048;
      light.shadow.mapSize.set(shadowMapSize, shadowMapSize);
      light.shadow.bias = -0.0005;
      light.shadow.normalBias = 0.02;
      cellScene.add(ambient, light, light.target);
      const platform = new THREE.Mesh(new THREE.BoxGeometry(S + 3, 0.55, S + 3), new THREE.MeshLambertMaterial({ color: palette.slab }));
      platform.position.y = -0.34;
      platform.receiveShadow = true;
      cellScene.add(platform);

      const tree = buildTree({ species, season: palette, size: S, quality, seed: hash(`${species}:${seasonId}:preview`) });
      cellScene.add(tree.group);
      tree.group.position.y = -0.05;
      tree.group.updateMatrixWorld(true);
      tree.clumps.updateMatrixWorld(true);
      scenes.push(cellScene);
      trees.push(tree);
      reports.push({ pass: false, checks: [] });
      colorLights.push([ambient, light, light.target]);

      const cell = document.createElement('div');
      cell.style.cssText = 'position:relative;border:1px solid #9aabc044;border-radius:7px;background:#111c2d55;pointer-events:none;padding:5px 7px;display:flex;align-items:flex-start;justify-content:space-between;z-index:1;font-size:10px';
      cell.dataset.index = String(row * SEASON_ORDER.length + col);
      cell.innerHTML = `<span>${SPECIES[species].label}  -  ${palette.label}</span><b>CHECKING</b>`;
      grid.append(cell);
    }
  }

  const checkCells = () => {
    const cells = [...grid.children] as HTMLElement[];
    for (let i = 0; i < trees.length; i += 1) {
      const tree = trees[i]!;
      const stats = tree.stats;
      const pixelReport = checkFoliagePixels(renderer, tree, colorLights[i]!, 112);
      const leafCountPass = quality === 'high' ? stats.leaves >= 3500 && stats.leaves <= 5500 : stats.leaves >= 1500 && stats.leaves <= 2200;
      const luminancePass = pixelReport.foregroundPixels > 0 && pixelReport.darkFraction <= 0.1 && pixelReport.medianLuminance >= 0.18;
      const pass = [
        stats.width <= S * 0.75 + 0.01,
        stats.branchGaps <= S * 0.01,
        stats.uncoveredTips === 0,
        rayCoverage(tree, camera) >= 0.98,
        leafCountPass,
        stats.floatingLeaves === 0,
        stats.triangles < 40000,
        stats.instances < 7000,
        stats.buildMs < 150,
        frameFits(tree),
        luminancePass,
        pixelReport.coreExposureFraction <= 0.05,
      ];
      const names = ['base/width', 'branch joins', 'tips covered', 'crown rays', 'leaf count', 'floating leaves', 'triangle budget', 'instance budget', 'build time', 'camera fit', 'foliage luminance', 'core coverage'];
      const failed = names.filter((_, j) => !pass[j]);
      const cell = cells[i]!;
      const badge = cell.querySelector('b')!;
      badge.textContent = failed.length ? `FAIL  -  ${failed.join(', ')}` : 'PASS';
      badge.style.color = failed.length ? '#ff9b88' : '#69e5a9';
      cell.title = `height ${stats.height.toFixed(2)}  -  width ${stats.width.toFixed(2)}/${(S * 0.75).toFixed(2)}  -  ${stats.leaves} leaves  -  ${stats.triangles} triangles  -  ${stats.instances} instances  -  build ${stats.buildMs.toFixed(1)} ms  -  branch gap ${stats.branchGaps.toFixed(3)}  -  uncovered tips ${stats.uncoveredTips}  -  floating leaves ${stats.floatingLeaves}  -  exposed core ${(pixelReport.coreExposureFraction * 100).toFixed(1)}%  -  dark ${(pixelReport.darkFraction * 100).toFixed(1)}%  -  median Y ${pixelReport.medianLuminance.toFixed(3)}`;
      reports[i] = { pass: failed.length === 0, checks: failed };
    }
  };

  const resize = () => {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight - 42;
    renderer.setSize(width, height, false);
    const aspect = width / height;
    const viewHalfH = S * 1.3;
    camera.left = -viewHalfH * aspect;
    camera.right = viewHalfH * aspect;
    camera.top = viewHalfH;
    camera.bottom = -viewHalfH;
    camera.updateProjectionMatrix();
    render();
  };

  function frameFits(tree: ReturnType<typeof buildTree>) {
    camera.updateMatrixWorld(true);
    tree.group.updateMatrixWorld(true);
    const points: THREE.Vector3[] = [];
    const halfPlatform = (S + 3) / 2;
    for (const x of [-halfPlatform, halfPlatform]) {
      for (const z of [-halfPlatform, halfPlatform]) {
        points.push(new THREE.Vector3(x, -0.62, z), new THREE.Vector3(x, 0, z));
      }
    }
    const halfTree = tree.stats.width / 2;
    for (const x of [-halfTree, halfTree]) {
      for (const y of [0, tree.stats.height]) {
        for (const z of [-halfTree, halfTree]) {
          points.push(new THREE.Vector3(x, y, z).applyMatrix4(tree.group.matrixWorld));
        }
      }
    }
    return points.every((point) => {
      const projected = point.project(camera);
      return projected.x >= -0.92 && projected.x <= 0.92 && projected.y >= -0.92 && projected.y <= 0.92;
    });
  }
  const render = () => {
    const w = renderer.domElement.width;
    const h = renderer.domElement.height;
    renderer.setScissorTest(true);
    renderer.setClearColor('#0b1220', 1);
    const cols = SEASON_ORDER.length;
    const rows = SPECIES_ORDER.length;
    for (let i = 0; i < scenes.length; i += 1) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = Math.floor((col * w) / cols);
      const y = Math.floor(((rows - row - 1) * h) / rows);
      const cellW = Math.ceil(w / cols);
      const cellH = Math.ceil(h / rows);
      renderer.setViewport(x, y, cellW, cellH);
      renderer.setScissor(x, y, cellW, cellH);
      renderer.render(scenes[i]!, camera);
    }
    renderer.setScissorTest(false);
  };
  window.addEventListener('resize', resize);
  resize();
  checkCells();

  const disposeCheck = () => {
    const baseline = renderer.info.memory.geometries;
    const tempScene = new THREE.Scene();
    for (let i = 0; i < 20; i += 1) {
      const tree = buildTree({ species: SPECIES_ORDER[i % 4]!, season: SEASONS.summer, size: S, quality: 'low', seed: hash(`dispose:${i}`) });
      tempScene.add(tree.group);
      renderer.render(tempScene, camera);
      tempScene.remove(tree.group);
      tree.dispose();
      renderer.render(tempScene, camera);
    }
    const after = renderer.info.memory.geometries;
    const report = reports.every((r) => r.pass) ? 'all 16 PASS' : `${reports.filter((r) => r.pass).length}/16 PASS`;
    summary.textContent = `${report}  -  ${baseline === after ? '20-build dispose PASS' : `dispose FAIL ${baseline}→${after}`}  -  ${quality} quality`;
    summary.style.color = reports.every((r) => r.pass) && baseline === after ? '#69e5a9' : '#ff9b88';
    render();
  };
  requestAnimationFrame(disposeCheck);

  function rayCoverage(tree: ReturnType<typeof buildTree>, cam: THREE.Camera) {
    tree.group.updateMatrixWorld(true);
    const direction = new THREE.Vector3();
    cam.getWorldDirection(direction);
    const rng = mulberry32(hash(`rays:${tree.stats.height}:${tree.stats.width}`));
    const raycaster = new THREE.Raycaster();
    let hits = 0;
    const intersects: THREE.Intersection[] = [];
    for (let i = 0; i < 200; i += 1) {
      const targetPoint = tree.group.localToWorld(tree.sampleCoveragePoint(rng));
      const origin = targetPoint.clone().addScaledVector(direction, -Math.max(100, tree.stats.height * 5));
      raycaster.set(origin, direction);
      intersects.length = 0;
      tree.coverMeshes.forEach((mesh) => mesh.raycast(raycaster, intersects));
      if (intersects.length > 0) hits += 1;
    }
    return hits / 200;
  }
}

function hash(value: string) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
