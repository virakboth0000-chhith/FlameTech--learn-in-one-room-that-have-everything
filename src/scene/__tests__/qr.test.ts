import { describe, it, expect } from 'vitest';
import { buildQr, moduleToWorld, QUIET_ZONE } from '../qr';
import { leafTarget, leafCountFor } from '../moduleLayout';
import { LEAVES_PER_MODULE } from '../constants';
import { growTree } from '../tree';
import { buildTree } from '../treeModel';
import { SPECIES, SPECIES_ORDER } from '../species';
import { hashString, makeRng } from '../rng';
import { BLOSSOM_SWATCHES, SEASONS, SEASON_ORDER } from '../palette';
import { buildCanopy } from '../canopy';
import jsQR from 'jsqr';
import * as THREE from 'three';
import { buildPlot } from '../plot';

const SAMPLES = [
  'hi',
  'Magic Tree',
  'hello world',
  'https://example.com',
  'https://github.com/anthropics',
  'https://a-much-longer-example-domain.co.uk/path/to/page?ref=magic-tree',
];

describe('buildQr', () => {
  it('produces a square matrix of a valid QR version size', () => {
    for (const text of SAMPLES) {
      const qr = buildQr(text);
      expect(qr.size).toBeGreaterThanOrEqual(21);
      expect((qr.size - 21) % 4).toBe(0);
      expect(qr.dark).toHaveLength(qr.size * qr.size);
      expect(qr.plot).toBe(qr.size + QUIET_ZONE * 2);
    }
  });

  it('keeps darkCells in sync with the matrix', () => {
    for (const text of SAMPLES) {
      const qr = buildQr(text);
      const fromMatrix = qr.dark.filter(Boolean).length;
      expect(qr.darkCells).toHaveLength(fromMatrix);
      for (const c of qr.darkCells) expect(qr.dark[c.y * qr.size + c.x]).toBe(true);
    }
  });

  it('places the three finder patterns', () => {
    const qr = buildQr('https://example.com');
    const at = (x: number, y: number) => qr.dark[y * qr.size + x];
    const corners: Array<[number, number]> = [
      [0, 0],
      [qr.size - 7, 0],
      [0, qr.size - 7],
    ];
    for (const [ox, oy] of corners) {
      // Outer ring dark, inner ring light, 3x3 core dark.
      expect(at(ox + 0, oy + 0)).toBe(true);
      expect(at(ox + 1, oy + 1)).toBe(false);
      expect(at(ox + 3, oy + 3)).toBe(true);
      expect(qr.reserved[oy * qr.size + ox]).toBe(true);
    }
  });

  it('is deterministic for the same input', () => {
    const a = buildQr('https://example.com');
    const b = buildQr('https://example.com');
    expect(a.dark).toEqual(b.dark);
  });
});

describe('leaf targets', () => {
  it('gives every dark module exactly LEAVES_PER_MODULE leaves', () => {
    for (const text of SAMPLES) {
      const qr = buildQr(text);
      const perCell = new Map<string, number>();

      for (let i = 0; i < leafCountFor(qr); i++) {
        const t = leafTarget(qr, i);
        // Recover the module this leaf landed on from its world position.
        const mx = Math.floor((t.x + qr.plot / 2) / 1);
        const mz = Math.floor((t.z + qr.plot / 2) / 1);
        const key = `${mx},${mz}`;
        perCell.set(key, (perCell.get(key) ?? 0) + 1);
      }

      expect(perCell.size).toBe(qr.darkCells.length);
      for (const count of perCell.values()) expect(count).toBe(LEAVES_PER_MODULE);
    }
  });

  it('only ever lands leaves on dark modules, never the quiet zone', () => {
    for (const text of SAMPLES) {
      const qr = buildQr(text);
      for (let i = 0; i < leafCountFor(qr); i++) {
        const t = leafTarget(qr, i);
        const mx = Math.floor(t.x + qr.plot / 2);
        const mz = Math.floor(t.z + qr.plot / 2);

        expect(mx).toBeGreaterThanOrEqual(QUIET_ZONE);
        expect(mz).toBeGreaterThanOrEqual(QUIET_ZONE);
        expect(mx).toBeLessThan(qr.plot - QUIET_ZONE);
        expect(mz).toBeLessThan(qr.plot - QUIET_ZONE);

        const qx = mx - QUIET_ZONE;
        const qz = mz - QUIET_ZONE;
        expect(qr.dark[qz * qr.size + qx]).toBe(true);
      }
    }
  });

  it('keeps a module block inside its own cell (no bleed past ~5%)', () => {
    const qr = buildQr('https://example.com');
    for (let i = 0; i < leafCountFor(qr); i++) {
      const t = leafTarget(qr, i);
      const cx = Math.floor(t.x + qr.plot / 2) - qr.plot / 2 + 0.5;
      const cz = Math.floor(t.z + qr.plot / 2) - qr.plot / 2 + 0.5;
      expect(Math.abs(t.x - cx) + t.sx / 2).toBeLessThanOrEqual(0.55);
      expect(Math.abs(t.z - cz) + t.sz / 2).toBeLessThanOrEqual(0.55);
    }
  });

  it('gives every module block the same height, so all top faces light equally', () => {
    const qr = buildQr('Magic Tree');
    const ys = new Set<number>();
    const heights = new Set<number>();
    for (let i = 0; i < leafCountFor(qr); i++) {
      const t = leafTarget(qr, i);
      ys.add(t.y);
      heights.add(t.sy);
    }
    expect(ys.size).toBe(1);
    expect(heights.size).toBe(1);
  });
});

describe('moduleToWorld', () => {
  it('centres the plot on the origin', () => {
    const size = 10;
    const first = moduleToWorld(0, 0, size, 1);
    const last = moduleToWorld(size - 1, size - 1, size, 1);
    expect(first.x).toBeCloseTo(-(size / 2) + 0.5);
    expect(last.x).toBeCloseTo(size / 2 - 0.5);
    expect(first.x).toBeCloseTo(-last.x);
  });
});

describe('tree growth', () => {
  it('is deterministic for a given seed', () => {
    const opts = { height: 30, leafCount: 240, species: SPECIES.oak };
    const a = growTree(hashString('https://example.com'), opts);
    const b = growTree(hashString('https://example.com'), opts);
    expect(a.leaves.map((v) => v.toArray())).toEqual(b.leaves.map((v) => v.toArray()));
  });

  it('differs between seeds', () => {
    const opts = { height: 30, leafCount: 240, species: SPECIES.oak };
    const a = growTree(hashString('one'), opts);
    const b = growTree(hashString('two'), opts);
    expect(a.leaves[0].toArray()).not.toEqual(b.leaves[0].toArray());
  });

  it('produces exactly the requested number of leaves and grows upward', () => {
    const tree = growTree(1234, { height: 30, leafCount: 500, species: SPECIES.oak });
    expect(tree.leaves).toHaveLength(500);
    expect(tree.height).toBeGreaterThan(10);
    expect(tree.branches.length).toBeGreaterThan(50);
  });
});

describe('rng', () => {
  it('stays in [0, 1) and is reproducible', () => {
    const a = makeRng(42);
    const b = makeRng(42);
    for (let i = 0; i < 500; i++) {
      const v = a();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      expect(v).toBe(b());
    }
  });
});

describe('species', () => {
  const opts = { height: 32, leafCount: 600 };

  it('every species grows a usable tree', () => {
    for (const id of SPECIES_ORDER) {
      const tree = growTree(hashString(id), { ...opts, species: SPECIES[id] });
      expect(tree.leaves).toHaveLength(opts.leafCount);
      expect(tree.leafScales).toHaveLength(opts.leafCount);
      expect(tree.branches.length).toBeGreaterThan(20);
      expect(tree.height).toBeGreaterThan(opts.height * 0.3);
      for (const leaf of tree.leaves) expect(Number.isFinite(leaf.y)).toBe(true);
    }
  });

  it('gives each species a distinct silhouette', () => {
    // Match how the canopy actually calls it: plot width scaled by heightFactor.
    const shape = (id: (typeof SPECIES_ORDER)[number]) => {
      const sp = SPECIES[id];
      const tree = growTree(99, { ...opts, height: 37 * sp.heightFactor, species: sp });
      let maxR = 0;
      for (const l of tree.leaves) maxR = Math.max(maxR, Math.hypot(l.x, l.z));
      return { ratio: maxR / tree.height, height: tree.height };
    };
    const oak = shape('oak');
    const pine = shape('pine');
    const birch = shape('birch');

    // A conifer is markedly narrower for its height than a broadleaf.
    expect(pine.ratio).toBeLessThan(oak.ratio);
    expect(birch.ratio).toBeLessThan(oak.ratio);
    expect(pine.height).toBeGreaterThan(oak.height);
  });

  it('tapers the crown of a conifer', () => {
    const tree = growTree(7, { ...opts, species: SPECIES.pine });
    const spreadAt = (lo: number, hi: number) => {
      const band = tree.leaves.filter((l) => l.y >= tree.height * lo && l.y < tree.height * hi);
      if (!band.length) return 0;
      return Math.max(...band.map((l) => Math.hypot(l.x, l.z)));
    };
    expect(spreadAt(0.75, 1.0)).toBeLessThan(spreadAt(0.25, 0.5));
  });

  it('keeps the rebuilt species within the platform and geometry budgets', () => {
    for (const species of ['birch', 'willow', 'pine', 'oak'] as const) {
      const tree = buildTree({ species, season: SEASONS.summer, seed: hashString(`https://example.com/${species}`), size: 32, quality: 'high' });
      expect(tree.stats.height / 32, `${species} height ratio`).toBeCloseTo(({ birch: 0.84, willow: 0.67, pine: 0.9, oak: 0.67 } as const)[species], 2);
      expect(tree.stats.width, `${species} width`).toBeLessThanOrEqual(32 * 0.75 + 0.01);
      expect(tree.stats.triangles, `${species} triangle budget`).toBeLessThan(40000);
      expect(tree.stats.instances, `${species} instance budget`).toBeLessThan(7000);
      expect(tree.stats.leaves).toBeGreaterThanOrEqual(3500);
      expect(tree.stats.leaves).toBeLessThanOrEqual(5500);
      expect(tree.stats.floatingLeaves).toBe(0);
      expect(tree.stats.branchGaps, `${species} branch gaps`).toBeLessThanOrEqual(32 * 0.01);
      expect(tree.stats.uncoveredTips, `${species} exposed tips`).toBe(0);
      tree.group.position.y = -0.05;
      tree.group.updateMatrixWorld(true);
      tree.coverMeshes.forEach((mesh) => mesh.updateMatrixWorld(true));
      const target = tree.group.localToWorld(new THREE.Vector3(0, tree.stats.height * 0.7, 0));
      const camera = new THREE.OrthographicCamera(-40, 40, 32, -32, 0.1, 300);
      camera.position.set(72, 70, 72);
      camera.lookAt(target);
      camera.updateMatrixWorld(true);
      const viewDirection = new THREE.Vector3();
      camera.getWorldDirection(viewDirection);
      const right = new THREE.Vector3().crossVectors(viewDirection, new THREE.Vector3(0, 1, 0)).normalize();
      const up = new THREE.Vector3().crossVectors(right, viewDirection).normalize();
      const centerOffset = target.clone().sub(new THREE.Vector3(0, tree.stats.height * 0.7, 0));
      const centerX = centerOffset.dot(right);
      const centerY = centerOffset.dot(up);
      const rng = makeRng(hashString(`ray:${species}`));
      const raycaster = new THREE.Raycaster();
      let hits = 0;
      let rays = 0;
      for (let i = 0; i < 200; i += 1) {
        const theta = rng() * Math.PI * 2;
        const radius = Math.sqrt(rng());
        const origin = camera.position.clone()
          .addScaledVector(right, centerX + Math.cos(theta) * radius * tree.stats.width * 0.24)
          .addScaledVector(up, centerY + Math.sin(theta) * radius * tree.stats.height * 0.1);
        raycaster.set(origin, viewDirection);
        const intersections = tree.coverMeshes.flatMap((mesh) => raycaster.intersectObject(mesh, false));
        rays += 1;
        if (intersections.length) hits += 1;
      }
      expect(hits / rays, `${species} canopy ray coverage`).toBeGreaterThanOrEqual(0.98);
      tree.dispose();
    }
  });

  it('paints all sixteen species and season foliage combinations with safe instance colors', () => {
    for (const species of ['birch', 'willow', 'pine', 'oak'] as const) {
      for (const season of Object.values(SEASONS)) {
        const tree = buildTree({ species, season, seed: hashString(`${species}:${season.id}:color`), size: 28, quality: 'high' });
        expect(tree.stats.height / 28).toBeCloseTo(({ birch: 0.84, willow: 0.67, pine: 0.9, oak: 0.67 } as const)[species], 2);
        expect(tree.stats.width).toBeLessThanOrEqual(28 * 0.75 + 0.01);
        expect(tree.stats.triangles).toBeLessThan(40000);
        expect(tree.stats.instances).toBeLessThan(7000);
        expect(tree.stats.leaves).toBeGreaterThanOrEqual(3500);
        expect(tree.stats.leaves).toBeLessThanOrEqual(5500);
        expect(tree.stats.floatingLeaves).toBe(0);
        expect(tree.stats.branchGaps).toBeLessThanOrEqual(28 * 0.01);
        expect(tree.stats.uncoveredTips).toBe(0);
        tree.group.position.y = -0.05;
        tree.group.updateMatrixWorld(true);
        tree.coverMeshes.forEach((mesh) => mesh.updateMatrixWorld(true));
        const target = tree.group.localToWorld(new THREE.Vector3(0, tree.stats.height * 0.7, 0));
        const camera = new THREE.OrthographicCamera(-40, 40, 32, -32, 0.1, 300);
        camera.position.set(72, 70, 72);
        camera.lookAt(target);
        camera.updateMatrixWorld(true);
        const direction = new THREE.Vector3();
        camera.getWorldDirection(direction);
        const rayRng = makeRng(hashString(`${species}:${season.id}:color-rays`));
        const raycaster = new THREE.Raycaster();
        let hits = 0;
        for (let i = 0; i < 200; i += 1) {
          const targetPoint = tree.group.localToWorld(tree.sampleCoveragePoint(rayRng));
          const origin = targetPoint.clone().addScaledVector(direction, -Math.max(100, tree.stats.height * 5));
          raycaster.set(origin, direction);
          if (tree.coverMeshes.some((mesh) => raycaster.intersectObject(mesh, false).length > 0)) hits += 1;
        }
        expect(hits / 200, `${species}/${season.id} crown ray coverage`).toBeGreaterThanOrEqual(0.98);
        for (const mesh of tree.foliageMeshes) {
          const material = mesh.material as THREE.MeshStandardMaterial;
          expect(material.vertexColors, `${species}/${season.id} has no vertex-color dependency`).toBe(false);
          expect(material.color.getHex(), `${species}/${season.id} material tint`).toBe(0xffffff);
          expect(material.emissive.getHex(), `${species}/${season.id} emissive fill`).not.toBe(0x000000);
          expect(mesh.receiveShadow, `${species}/${season.id} foliage receives no shadows`).toBe(false);
          expect(mesh.instanceColor).not.toBeNull();
          expect(mesh.instanceColor!.version).toBeGreaterThan(0);
          const color = new THREE.Color();
          for (let i = 0; i < mesh.count; i += 1) {
            mesh.getColorAt(i, color);
            expect([color.r, color.g, color.b].every(Number.isFinite)).toBe(true);
            expect(Math.max(color.r, color.g, color.b)).toBeGreaterThan(0);
            expect(color.getHSL({ h: 0, s: 0, l: 0 }).l).toBeGreaterThanOrEqual(0.18 - 1e-5);
          }
        }
        tree.dispose();
      }
    }
  });

  it('uses larger low-quality leaves and keeps the phone budgets', () => {
    for (const species of ['birch', 'willow', 'pine', 'oak'] as const) {
      const tree = buildTree({ species, season: SEASONS.summer, seed: hashString(`low:${species}`), size: 28, quality: 'low' });
      expect(tree.stats.leaves, `${species} low leaf count`).toBeGreaterThanOrEqual(1500);
      expect(tree.stats.leaves, `${species} low leaf count`).toBeLessThanOrEqual(2200);
      expect(tree.stats.triangles, `${species} low triangle budget`).toBeLessThan(40000);
      expect(tree.stats.instances, `${species} low instance budget`).toBeLessThan(7000);
      expect(tree.leaves.castShadow).toBe(false);
      expect(tree.clumps.castShadow).toBe(true);
      tree.dispose();
    }
  });
});

describe('foliage scan safety', () => {
  const luminance = (hex: string) => {
    const [r, g, b] = hex.match(/[a-f\d]{2}/gi)!.map((part) => parseInt(part, 16) / 255)
      .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };

  it('keeps settled module colors and QR matrices unchanged across every species and palette', () => {
    const text = 'https://example.com/';
    const reference = buildQr(text);
    const palettes = [...Object.values(SEASONS), ...BLOSSOM_SWATCHES.map((swatch) => ({
      ...SEASONS.spring, leaf: [...swatch.leaf], qrLeaf: [...swatch.qr],
    }))];
    for (const speciesId of SPECIES_ORDER) {
      for (const palette of palettes) {
        const qr = buildQr(text);
        expect(qr.dark).toEqual(reference.dark);
        expect(leafCountFor(qr)).toBe(qr.darkCells.length * LEAVES_PER_MODULE);
        expect(palette.moduleDark).toBe('#111c2d');
        expect(palette.moduleLight).toBe('#fdfbf6');
        expect(contrast(palette.moduleLight, palette.moduleDark)).toBeGreaterThanOrEqual(4.5);
        for (const tone of palette.qrLeaf) expect(contrast('#fdfbf6', tone)).toBeGreaterThanOrEqual(4.5);
        expect(decodePaletteRaster(qr, palette)).toBe(text);
        expect(SPECIES[speciesId]).toBeDefined();
      }
    }
  });

  it('keeps blossom swatch QR colors at accessible contrast', () => {
    for (const swatch of BLOSSOM_SWATCHES) {
      for (const tone of swatch.qr) expect(contrast('#fdfbf6', tone)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('scales the species tree away in code mode while retaining six code blocks per dark module', () => {
    const qr = buildQr('https://example.com/');
    const canopy = buildCanopy(qr, SEASONS.summer, SPECIES.oak, 'low');
    expect(canopy.leafCount).toBe(qr.darkCells.length * LEAVES_PER_MODULE);
    expect(canopy.tree.stats.triangles).toBeLessThan(40000);
    expect(canopy.tree.stats.instances).toBeLessThan(7000);
    expect(canopy.tree.stats.width).toBeLessThanOrEqual(qr.plot * 0.75 + 0.01);
    canopy.setMorph(0, 0);
    expect(canopy.leaves.visible).toBe(false);
    expect(canopy.tree.group.visible).toBe(true);
    canopy.setMorph(0.5, 0.5);
    expect(canopy.tree.group.scale.x).toBeGreaterThan(0);
    expect(canopy.tree.group.scale.x).toBeLessThan(1);
    canopy.setMorph(1, 1);
    expect(canopy.tree.group.visible).toBe(false);
    expect(canopy.leaves.visible).toBe(true);
    canopy.dispose();
  });

  it('keeps non-willow branches and leaf clusters above the droop limit', () => {
    for (const speciesId of SPECIES_ORDER) {
      if (speciesId === 'willow') continue;
      const species = SPECIES[speciesId];
      const trunkLen = 30 * species.trunkFraction;
      const tree = growTree(812, { height: 30, leafCount: 420, species });
      const endpointRadii = new Map<string, number[]>();
      const pointKey = (point: THREE.Vector3) => `${point.x.toFixed(3)}:${point.y.toFixed(3)}:${point.z.toFixed(3)}`;
      for (const branch of tree.branches) {
        const key = pointKey(branch.end);
        endpointRadii.set(key, [...(endpointRadii.get(key) ?? []), branch.radiusEnd]);
      }
      for (const branch of tree.branches) {
        const direction = branch.end.clone().sub(branch.start).normalize();
        expect(direction.y, `${speciesId} branch direction`).toBeGreaterThanOrEqual(-0.36);
        expect(branch.radiusStart).toBeGreaterThan(0);
        expect(branch.radiusEnd).toBeGreaterThan(0);
        expect(branch.radiusEnd).toBeLessThanOrEqual(branch.radiusStart);
        for (const radius of endpointRadii.get(pointKey(branch.start)) ?? []) {
          expect(branch.radiusStart).toBeCloseTo(radius, 4);
        }
      }
      expect(Math.min(...tree.leaves.map((leaf) => leaf.y))).toBeGreaterThanOrEqual(trunkLen * 0.55);
    }
  });

  it('keeps instanced grass outside the QR plate and removes the garden in code mode', () => {
    const qr = buildQr('https://example.com/');
    const plot = buildPlot(qr, SEASONS.summer, 'low');
    expect(plot.hedge.count).toBe(8000);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    for (let i = 0; i < plot.hedge.count; i += 1) {
      plot.hedge.getMatrixAt(i, matrix);
      position.setFromMatrixPosition(matrix);
      expect(Math.max(Math.abs(position.x), Math.abs(position.z))).toBeGreaterThan(qr.plot / 2);
    }
    plot.updateWind(1, 1);
    expect(plot.hedge.visible).toBe(false);
    expect(plot.decorations.every((mesh) => !mesh.visible)).toBe(true);
    plot.group.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.InstancedMesh) {
        object.geometry.dispose();
        const material = object.material;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material.dispose();
      }
    });
  });
});

function decodePaletteRaster(qr: ReturnType<typeof buildQr>, palette: (typeof SEASONS)[SeasonIdForTest]) {
  const scale = 8;
  const size = qr.plot * scale;
  const data = new Uint8ClampedArray(size * size * 4);
  const light = rgb(palette.moduleLight);
  const darkColors = palette.qrLeaf.map(rgb);
  for (let my = 0; my < qr.plot; my += 1) {
    for (let mx = 0; mx < qr.plot; mx += 1) {
      const qx = mx - QUIET_ZONE;
      const qy = my - QUIET_ZONE;
      const dark = qx >= 0 && qy >= 0 && qx < qr.size && qy < qr.size && qr.dark[qy * qr.size + qx];
      const color = dark ? darkColors[(mx * 17 + my * 31) % darkColors.length]! : light;
      for (let py = my * scale; py < (my + 1) * scale; py += 1) {
        for (let px = mx * scale; px < (mx + 1) * scale; px += 1) {
          const i = (py * size + px) * 4;
          data[i] = color[0]; data[i + 1] = color[1]; data[i + 2] = color[2]; data[i + 3] = 255;
        }
      }
    }
  }
  return jsQR(data, size, size)?.data;
}

type SeasonIdForTest = keyof typeof SEASONS;
function rgb(hex: string): [number, number, number] {
  return [Number.parseInt(hex.slice(1, 3), 16), Number.parseInt(hex.slice(3, 5), 16), Number.parseInt(hex.slice(5, 7), 16)];
}
