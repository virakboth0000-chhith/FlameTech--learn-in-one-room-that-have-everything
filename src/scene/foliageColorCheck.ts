import * as THREE from 'three';
import type { TreeBuild } from './treeModel';

export interface FoliagePixelReport {
  pass: boolean;
  foregroundPixels: number;
  darkFraction: number;
  medianLuminance: number;
  coreExposureFraction: number;
}

/** Renders just the tree with the supplied scene lights, then checks sRGB pixels. */
export function checkFoliagePixels(
  renderer: THREE.WebGLRenderer,
  tree: TreeBuild,
  lights: THREE.Object3D[],
  resolution = 128,
): FoliagePixelReport {
  const size = Math.max(64, resolution);
  const target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, stencilBuffer: false });
  target.texture.colorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const background = new THREE.Color('#808080');
  scene.background = background;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, Math.max(200, tree.stats.height * 12));
  const center = tree.group.position.clone().add(new THREE.Vector3(0, tree.stats.height * 0.52, 0));
  const viewHalf = Math.max(tree.stats.height * 0.72, tree.stats.width * 0.66, 1);
  camera.left = -viewHalf;
  camera.right = viewHalf;
  camera.top = viewHalf;
  camera.bottom = -viewHalf;
  camera.position.copy(center).add(new THREE.Vector3(1, 0.88, 1).normalize().multiplyScalar(viewHalf * 7));
  camera.lookAt(center);
  camera.updateProjectionMatrix();

  const objects = [tree.group, ...lights];
  const parents = objects.map((object) => object.parent);
  const oldTarget = renderer.getRenderTarget();
  const oldViewport = renderer.getViewport(new THREE.Vector4());
  const oldScissor = renderer.getScissor(new THREE.Vector4());
  const oldScissorTest = renderer.getScissorTest();
  const oldClear = renderer.getClearColor(new THREE.Color()).clone();
  const oldAlpha = renderer.getClearAlpha();
  const oldAutoClear = renderer.autoClear;
  let foliageVisibility: boolean[] = [];

  try {
    scene.add(...objects);
    renderer.setRenderTarget(target);
    renderer.setViewport(0, 0, size, size);
    renderer.setScissorTest(false);
    renderer.setClearColor(background, 1);
    renderer.autoClear = true;
    renderer.clear(true, true, true);
    foliageVisibility = tree.foliageMeshes.map((mesh) => mesh.visible);
    const coreSet = new Set(tree.coreMeshes);
    tree.foliageMeshes.forEach((mesh) => { mesh.visible = coreSet.has(mesh); });
    renderer.render(scene, camera);
    const corePixels = new Uint8Array(size * size * 4);
    renderer.readRenderTargetPixels(target, 0, 0, size, size, corePixels);
    tree.foliageMeshes.forEach((mesh, i) => { mesh.visible = foliageVisibility[i]!; });
    renderer.clear(true, true, true);
    renderer.render(scene, camera);
    const pixels = new Uint8Array(size * size * 4);
    renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
    const bg: [number, number, number] = [pixels[0]!, pixels[1]!, pixels[2]!];
    const luminance: number[] = [];
    let coreSurfacePixels = 0, exposedCorePixels = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i]!;
      const g = pixels[i + 1]!;
      const b = pixels[i + 2]!;
      if (Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]) <= 12) continue;
      const sr = srgbToLinear(r / 255);
      const sg = srgbToLinear(g / 255);
      const sb = srgbToLinear(b / 255);
      luminance.push(0.2126 * sr + 0.7152 * sg + 0.0722 * sb);
      const cr = corePixels[i]!, cg = corePixels[i + 1]!, cb = corePixels[i + 2]!;
      const coreIsGeometry = Math.abs(cr - bg[0]) + Math.abs(cg - bg[1]) + Math.abs(cb - bg[2]) > 12;
      if (coreIsGeometry) {
        coreSurfacePixels += 1;
        if (Math.abs(r - cr) + Math.abs(g - cg) + Math.abs(b - cb) <= 18) exposedCorePixels += 1;
      }
    }
    luminance.sort((a, b) => a - b);
    const darkCount = luminance.filter((value) => value < 0.06).length;
    const darkFraction = luminance.length ? darkCount / luminance.length : 1;
    const medianLuminance = luminance.length ? luminance[Math.floor(luminance.length / 2)]! : 0;
    const coreExposureFraction = coreSurfacePixels ? exposedCorePixels / coreSurfacePixels : 1;
    return {
      pass: luminance.length > 0 && darkFraction <= 0.1 && medianLuminance >= 0.18 && coreExposureFraction <= 0.05,
      foregroundPixels: luminance.length,
      darkFraction,
      medianLuminance,
      coreExposureFraction,
    };
  } finally {
    tree.foliageMeshes.forEach((mesh, i) => { if (foliageVisibility[i] !== undefined) mesh.visible = foliageVisibility[i]!; });
    for (let i = 0; i < objects.length; i += 1) {
      const parent = parents[i];
      if (parent) parent.add(objects[i]!);
      else scene.remove(objects[i]!);
    }
    renderer.setRenderTarget(oldTarget);
    renderer.setViewport(oldViewport);
    renderer.setScissor(oldScissor);
    renderer.setScissorTest(oldScissorTest);
    renderer.setClearColor(oldClear, oldAlpha);
    renderer.autoClear = oldAutoClear;
    target.dispose();
  }
}

function srgbToLinear(value: number) {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}
