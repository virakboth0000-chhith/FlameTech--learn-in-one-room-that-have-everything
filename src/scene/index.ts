/*
 * Magic Tree scene engine — MIT License
 * Copyright (c) 2026 Magic Tree contributors
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to
 * deal in the Software without restriction, including without limitation the
 * rights to use, copy, modify, merge, publish, distribute, sublicense, and/or
 * sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 * THE SOFTWARE.
 */
import * as THREE from 'three';
import { buildQr, type QrMatrix } from './qr';
import { buildPlot, type PlotMeshes, type GrassDetail } from './plot';
import { buildCanopy, type Canopy } from './canopy';
import { buildMotes, type Motes } from './motes';
import { CELL, HEDGE_RING, ISO_AZIMUTH, ISO_ELEVATION, TOP_ELEVATION } from './constants';
import { clamp01, lerp, easeInOutCubic, smoothstep } from './rng';
import type { Palette } from './palette';
import { SPECIES, type Species, type SpeciesId } from './species';
import { checkFoliagePixels } from './foliageColorCheck';

export type ViewMode = 'tree' | 'code';
export type SceneQuality = 'low' | 'high';
export interface MagicTreeOptions { quality?: SceneQuality; grassDetail?: GrassDetail; errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H' }

/** Seconds for a full canopy <-> code transition. */
const MORPH_SECONDS = 0.95;
const QUIET_FLAT = 6;
const GRASS_DEBUG = import.meta.env.DEV && new URLSearchParams(window.location.search).has('grassdebug');

export class MagicTreeScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
  private key: THREE.DirectionalLight;
  private ambient: THREE.AmbientLight;
  private hemi: THREE.HemisphereLight;

  private plot!: PlotMeshes;
  private canopy!: Canopy;
  private motes!: Motes;
  private qr!: QrMatrix;
  private world = new THREE.Group();
  private target = new THREE.Vector3();
  private offset = new THREE.Vector3();
  private forward = new THREE.Vector3();
  private screenUp = new THREE.Vector3();

  private palette: Palette;
  private species: Species;
  private morph = 0;
  private morphTarget = 0;
  private lastTime = 0;
  private elapsed = 0;
  private raf = 0;
  private frame = 0;
  private disposed = false;
  private quality: SceneQuality;
  private grassDetail: GrassDetail;
  private errorCorrectionLevel: 'L' | 'M' | 'Q' | 'H';
  private treeSeedOffset = 0;
  private treeSwap?: { old?: Canopy; phase: 'shrink' | 'grow'; elapsed: number };
  private foliageColorCheckDone = false;
  private flatCanvas?: HTMLCanvasElement;
  private flatTexture?: THREE.CanvasTexture;
  private flatPlane?: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private flatFallback = false;
  private gardenShadows = true;
  private flatFitInset = 0.94;
  private isLightTheme = false;

  private isoHalfW = 20;
  private isoHalfV = 20;
  private isoCenter = new THREE.Vector3();
  private rimUnits = 40;
  /** Height of the control dock in CSS px, reported by the UI. */
  private dockPx = 200;

  onMorphChange?: (t: number) => void;

  private canvas: HTMLCanvasElement;

  constructor(
    canvas: HTMLCanvasElement,
    text: string,
    palette: Palette,
    species: Species = SPECIES.oak,
    options: MagicTreeOptions = {},
  ) {
    this.canvas = canvas;
    this.palette = palette;
    this.species = species;
    this.quality = options.quality ?? ((navigator.hardwareConcurrency || 8) <= 4 || Math.min(window.innerWidth, window.innerHeight) < 600 ? 'low' : 'high');
    this.grassDetail = options.grassDetail ?? (this.quality === 'low' ? 'low' : 'high');
    this.errorCorrectionLevel = options.errorCorrectionLevel ?? 'H';

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.background = new THREE.Color(palette.ground);

    this.ambient = new THREE.AmbientLight(0xffffff, 0.62);
    this.hemi = new THREE.HemisphereLight('#cfe8ff', '#4a5a3a', 0.5);
    this.key = new THREE.DirectionalLight(0xfff6e6, 1.15);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    const shadowSize = this.quality === 'low' ? 1024 : 2048;
    this.key.shadow.mapSize.set(shadowSize, shadowSize);
    this.key.shadow.radius = 3;
    this.key.shadow.bias = -0.0006;
    this.scene.add(this.ambient, this.hemi, this.key, this.key.target);

    this.applyTheme(document.body.classList.contains('light-mode'), false);

    this.scene.add(this.world);
    this.build(text);
    this.resize();
    this.lastTime = performance.now();
    this.loop();

    if (import.meta.env.DEV) {
      (window as unknown as { __magicTree?: MagicTreeScene }).__magicTree = this;
    }
  }

  // ---------------------------------------------------------------- build

  private build(text: string) {
    this.qr = buildQr(text, this.errorCorrectionLevel);
    this.plot = buildPlot(this.qr, this.palette, this.grassDetail, text);
    this.canopy = buildCanopy(this.qr, this.palette, this.species, this.quality, this.treeSeedOffset);
    this.motes = buildMotes(this.qr, this.palette);
    this.world.add(this.plot.group, this.canopy.group, this.motes.points);

    this.flatPlane = new THREE.Mesh(
      new THREE.PlaneGeometry((this.qr.size + QUIET_FLAT * 2) * CELL, (this.qr.size + QUIET_FLAT * 2) * CELL),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1 }),
    );
    this.flatPlane.rotation.x = -Math.PI / 2;
    this.flatPlane.position.y = 0.101;
    this.flatPlane.renderOrder = 10;
    this.scene.add(this.flatPlane);
    if (this.flatCanvas) this.setFlatQrCanvas(this.flatCanvas);

    const rim = (this.qr.plot + HEDGE_RING * 2) * CELL;
    this.rimUnits = rim;
    this.measureIsoFraming(rim);

    const shadowExtent = Math.max(rim * 0.8, this.canopy.model.canopyTop * 1.3, this.canopy.model.canopyRadius * 1.7);
    const cam = this.key.shadow.camera;
    cam.left = -shadowExtent;
    cam.right = shadowExtent;
    cam.top = shadowExtent;
    cam.bottom = -shadowExtent;
    cam.near = 1;
    cam.far = 400;
    cam.updateProjectionMatrix();
    this.key.shadow.bias = -0.0005;
    this.key.shadow.normalBias = 0.02;

    this.canopy.setMorph(this.morph, 0);
    this.canopy.updateContactShadow(this.morph);
  }

  /**
   * Measures the scene's screen-space extent at the isometric angle by
   * projecting the plot corners and the canopy's bounding box onto the camera's
   * own screen axes.
   *
   * It records the content's midpoint as well as its size. Sizing around an
   * assumed target instead leaves an asymmetric canopy visibly off-centre.
   */
  private measureIsoFraming(rim: number) {
    const { canopyTop, canopyRadius } = this.canopy.model;

    const dir = new THREE.Vector3(
      Math.cos(ISO_ELEVATION) * Math.sin(ISO_AZIMUTH),
      Math.sin(ISO_ELEVATION),
      Math.cos(ISO_ELEVATION) * Math.cos(ISO_AZIMUTH),
    ).normalize();
    const forward = dir.clone().negate();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();

    const half = rim / 2;
    const points: THREE.Vector3[] = [
      new THREE.Vector3(-half, 0, -half),
      new THREE.Vector3(half, 0, -half),
      new THREE.Vector3(-half, 0, half),
      new THREE.Vector3(half, 0, half),
    ];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        points.push(new THREE.Vector3(sx * canopyRadius, 0, sz * canopyRadius));
        points.push(new THREE.Vector3(sx * canopyRadius, canopyTop, sz * canopyRadius));
      }
    }

    let wMin = Infinity;
    let wMax = -Infinity;
    let vMin = Infinity;
    let vMax = -Infinity;
    for (const pt of points) {
      const w = pt.dot(right);
      const v = pt.dot(up);
      wMin = Math.min(wMin, w);
      wMax = Math.max(wMax, w);
      vMin = Math.min(vMin, v);
      vMax = Math.max(vMax, v);
    }

    this.isoHalfW = (wMax - wMin) / 2;
    const centerW = (wMin + wMax) / 2;
    const shiftedCenterV = (vMin + vMax) / 2 + canopyTop * 0.25;
    this.isoHalfV = Math.max(vMax - shiftedCenterV, shiftedCenterV - vMin);
    // A world point that projects to the middle of the content.
    this.isoCenter
      .set(0, 0, 0)
      .addScaledVector(right, centerW)
      .addScaledVector(up, shiftedCenterV);
  }

  private teardown() {
    if (GRASS_DEBUG && this.plot?.moduleGrass) console.info(`[grass] dispose count=${this.plot.moduleGrass.count} during plot teardown`);
    if (this.flatPlane) {
      this.scene.remove(this.flatPlane);
      this.flatPlane.geometry.dispose();
      this.flatPlane.material.dispose();
      this.flatPlane = undefined;
    }
    this.flatTexture?.dispose();
    this.flatTexture = undefined;
    if (this.treeSwap) {
      if (this.treeSwap.old) {
        this.world.remove(this.treeSwap.old.group);
        this.treeSwap.old.dispose();
      }
      this.treeSwap = undefined;
    }
    this.world.remove(this.plot.group, this.canopy.group, this.motes.points);
    this.canopy.dispose();
    this.motes.dispose();
    this.plot.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      const mat = mesh.material as THREE.Material | undefined;
      mat?.dispose();
    });
  }

  // ----------------------------------------------------------------- api

  setText(text: string, level = this.errorCorrectionLevel) {
    if (text === this.qr.text && level === this.errorCorrectionLevel) return;
    this.errorCorrectionLevel = level;
    this.flatFitInset = 0.94;
    this.teardown();
    this.build(text);
  }

  setFlatQrCanvas(canvas: HTMLCanvasElement) {
    this.flatCanvas = canvas;
    this.flatTexture?.dispose();
    this.flatTexture = new THREE.CanvasTexture(canvas);
    this.flatTexture.magFilter = THREE.NearestFilter;
    this.flatTexture.minFilter = THREE.NearestFilter;
    this.flatTexture.generateMipmaps = false;
    this.flatTexture.colorSpace = THREE.SRGBColorSpace;
    this.flatTexture.flipY = true;
    this.flatTexture.needsUpdate = true;
    if (this.flatPlane) {
      this.flatPlane.material.map = this.flatTexture;
      this.flatPlane.material.needsUpdate = true;
    }
  }

  useFlatFallback(enabled: boolean) {
    this.flatFallback = enabled;
    if (enabled) this.morphTarget = 1;
  }

  setSpecies(species: SpeciesId | Species) {
    const next = typeof species === 'string' ? SPECIES[species] : species;
    if (next.id === this.species.id) return;
    this.species = next;
    this.treeSeedOffset = 0;
    this.replaceCanopy(this.morph < 0.5);
  }

  /** Rebuild the current species with a caller-provided shuffle seed. */
  shuffleTree(seedOffset: number) {
    this.treeSeedOffset = seedOffset >>> 0;
    this.replaceCanopy(this.morph < 0.5);
  }

  private replaceCanopy(animate: boolean) {
    if (this.treeSwap) {
      if (this.treeSwap.old) {
        this.world.remove(this.treeSwap.old.group);
        this.treeSwap.old.dispose();
      }
      this.treeSwap = undefined;
    }
    const previous = this.canopy;
    const next = buildCanopy(this.qr, this.palette, this.species, this.quality, this.treeSeedOffset);
    this.world.add(next.group);
    this.canopy = next;
    next.setMorph(this.morph, this.elapsed);
    if (animate) {
      previous.setMorph(0, this.elapsed);
      previous.setTreeScale(1);
      next.setMorph(0, this.elapsed);
      next.setTreeScale(0);
      this.treeSwap = { old: previous, phase: 'shrink', elapsed: 0 };
    } else {
      this.world.remove(previous.group);
      previous.dispose();
      next.setMorph(this.morph, this.elapsed);
    }
    this.measureIsoFraming(this.rimUnits);
  }

  private updateTreeSwap(dt: number) {
    if (!this.treeSwap) return;
    this.treeSwap.elapsed += dt;
    if (this.treeSwap.phase === 'shrink') {
      const t = clamp01(this.treeSwap.elapsed / 0.25);
      this.treeSwap.old?.setTreeScale(1 - easeInOutCubic(t));
      if (t >= 1) {
        if (this.treeSwap.old) {
          this.world.remove(this.treeSwap.old.group);
          this.treeSwap.old.dispose();
        }
        this.treeSwap = { phase: 'grow', elapsed: 0 };
      }
    } else {
      const t = clamp01(this.treeSwap.elapsed / 0.42);
      this.canopy.setTreeScale(easeInOutCubic(t));
      if (t >= 1) this.treeSwap = undefined;
    }
  }

  /** The UI measures its own dock so the code is always framed clear of it. */
  setDockHeight(px: number) {
    const next = Math.max(0, px);
    if (Math.abs(next - this.dockPx) < 1) return;
    this.dockPx = next;
    this.updateCamera(true);
  }

  setPalette(palette: Palette) {
    this.palette = palette;
    (this.scene.background as THREE.Color).set(this.isLightTheme ? '#e6f0ea' : '#0b1220');
    this.plot.applyPalette(palette);
    this.canopy.applyPalette(palette);
    this.motes.applyPalette(palette);
  }

  applyTheme(isLight: boolean, render = true) {
    this.isLightTheme = isLight;
    const background = isLight ? '#e6f0ea' : '#0b1220';
    (this.scene.background as THREE.Color).set(background);
    this.renderer.setClearColor(background, 1);
    this.hemi.intensity = isLight ? 1.0 : 1.1;
    this.key.intensity = isLight ? 1.8 : 2.0;
    this.key.shadow.intensity = isLight ? 0.55 : 0.7;
    if (render && !this.disposed) {
      this.updateCamera(true);
      this.renderer.render(this.scene, this.camera);
    }
  }

  setGrassDetail(detail: GrassDetail) {
    if (detail === this.grassDetail) return;
    this.grassDetail = detail;
    this.plot.setGrassDetail(detail);
    this.plot.updateWind(this.elapsed, this.morph);
  }

  setMode(mode: ViewMode) {
    this.morphTarget = mode === 'code' ? 1 : 0;
    if (mode === 'tree') this.flatFitInset = 0.94;
  }

  toggleMode() {
    this.morphTarget = this.morphTarget > 0.5 ? 0 : 1;
    if (this.morphTarget === 0) this.flatFitInset = 0.94;
    return this.morphTarget > 0.5 ? 'code' : 'tree';
  }

  get mode(): ViewMode {
    return this.morphTarget > 0.5 ? 'code' : 'tree';
  }

  get flatAmount() { return this.morph; }

  /** Projects the quiet-zone plate and code corners through the current camera. */
  checkFlatContent(width?: number, height?: number) {
    this.updateCamera(true, width, height);
    const n = this.qr.size;
    const p = n + QUIET_FLAT * 2;
    const margin = 0.96; // NDC bounds leave at least 2% visible margin.
    const points = [
      [-p / 2, -p / 2], [p / 2, -p / 2], [-p / 2, p / 2], [p / 2, p / 2],
      [-n / 2, -n / 2], [n / 2, -n / 2], [-n / 2, n / 2], [n / 2, n / 2],
    ];
    const visible = points.every(([x, z]) => {
      const projected = new THREE.Vector3(x!, 0.101, z!).project(this.camera);
      return Math.abs(projected.x) <= margin && Math.abs(projected.y) <= margin;
    });
    const drawingBuffer = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const modulePixels = drawingBuffer.x / (this.camera.right - this.camera.left);
    return { visible, points, modulePixels };
  }

  /** Refit with extra margin and render synchronously for the scan retry. */
  refitFlatForScan(width?: number, height?: number) {
    this.flatFitInset = 0.90;
    this.updateCamera(true, width, height);
    this.renderer.render(this.scene, this.camera);
  }

  renderFlatAtSize(width: number, height: number) {
    const ratio = this.renderer.getPixelRatio();
    const cssWidth = width / ratio;
    const cssHeight = height / ratio;
    this.renderer.setSize(cssWidth, cssHeight, false);
    this.updateCamera(true, cssWidth, cssHeight);
    this.renderer.render(this.scene, this.camera);
  }

  restoreCanvasSize() { this.resize(); }

  getCanvasMetrics() {
    const size = this.renderer.getSize(new THREE.Vector2());
    const buffer = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const card = this.canvas.parentElement?.getBoundingClientRect();
    return {
      canvasClient: { width: this.canvas.clientWidth, height: this.canvas.clientHeight },
      rendererCss: { width: size.x, height: size.y },
      drawingBuffer: { width: buffer.x, height: buffer.y },
      visibleCard: { width: card?.width ?? 0, height: card?.height ?? 0 },
    };
  }

  /** PNG of the current framing, for download/share. */
  snapshot(width?: number, height?: number): string {
    const restoreSize = width !== undefined && height !== undefined;
    const oldSize = restoreSize ? this.renderer.getSize(new THREE.Vector2()) : undefined;
    const oldRatio = restoreSize ? this.renderer.getPixelRatio() : undefined;
    if (restoreSize) {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(Math.max(1, width), Math.max(1, height), false);
      this.updateCamera(true, width, height);
    }
    this.renderer.render(this.scene, this.camera);
    const dataUrl = this.canvas.toDataURL('image/png');
    if (restoreSize && oldSize && oldRatio !== undefined) {
      this.renderer.setPixelRatio(oldRatio);
      this.renderer.setSize(oldSize.x, oldSize.y, false);
      this.updateCamera(true);
      this.renderer.render(this.scene, this.camera);
    }
    return dataUrl;
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.updateCamera(true);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.teardown();
    this.renderer.dispose();
  }

  // -------------------------------------------------------------- camera

  /**
   * Frames the crown in the iso view and, in the top-down view, fits the whole
   * plot into the area *above* the control dock so no UI ever covers a module.
   */
  private updateCamera(force = false, widthOverride?: number, heightOverride?: number) {
    // The camera runs on an eased copy of the morph so the swing eases in and
    // out instead of starting and stopping dead.
    const t = this.morph >= 0.999 ? 1 : easeInOutCubic(this.morph);
    const w = (widthOverride ?? this.canvas.clientWidth) || 1;
    const h = (heightOverride ?? this.canvas.clientHeight) || 1;
    const aspect = w / h;

    const margin = 1.08;
    const dockPx = Math.min(this.dockPx + 18, h * 0.5);
    const usable = Math.max(h - dockPx, h * 0.4);

    // Both framings use one fit: size the content to the strip *above* the dock,
    // then shift the camera so that strip — not the whole viewport — is what
    // ends up centred. Fitting to the full height and nudging afterwards is what
    // left the scene low with a void above it on tall, narrow screens.
    const fit = (halfW: number, halfV: number, fitMargin = margin) => {
      const half = Math.max(halfV * (h / usable), halfW / aspect) * fitMargin;
      return { half, shift: (half * dockPx) / h };
    };

    const isoFit = fit(this.isoHalfW, this.isoHalfV, 1.08);
    const halfRim = this.rimUnits / 2;
    const flatSide = this.qr.size + QUIET_FLAT * 2;
    const ratio = this.renderer.getPixelRatio();
    const cw = w * ratio;
    const ch = h * ratio;
    const usablePixels = Math.min(cw, ch) * this.flatFitInset;
    const exactModulePx = usablePixels / flatSide;
    const modulePx = exactModulePx >= 6 ? Math.floor(exactModulePx) : exactModulePx;
    const flatHalfW = cw / (2 * modulePx);
    const flatHalfH = ch / (2 * modulePx);
    const half = lerp(isoFit.half, flatHalfH, t);
    const halfW = lerp(isoFit.half * aspect, flatHalfW, t);
    const shift = isoFit.shift * (1 - t);

    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = half;
    this.camera.bottom = -half;
    this.camera.near = -600;
    this.camera.far = 600;
    this.camera.updateProjectionMatrix();

    const azimuth = lerp(ISO_AZIMUTH, 0, t);
    const elevation = lerp(ISO_ELEVATION, Math.PI / 2, t);
    const r = 220;

    this.offset.set(
      r * Math.cos(elevation) * Math.sin(azimuth),
      r * Math.sin(elevation),
      r * Math.cos(elevation) * Math.cos(azimuth),
    );

    // Screen-up in world space, so the dock shift works at any camera angle.
    this.forward.copy(this.offset).normalize().negate();
    this.screenUp
      .set(0, 1, 0)
      .addScaledVector(this.forward, -this.forward.y)
      .normalize();

    // Aim at the content's midpoint, easing to the plot centre for the code
    // view, then slide up by the dock offset.
    this.target.copy(this.isoCenter).multiplyScalar(1 - t).addScaledVector(this.screenUp, -shift);
    this.camera.position.copy(this.target).add(this.offset);
    this.camera.up.set(0, 1 - t, -t).normalize();
    this.camera.lookAt(this.target);

    const flatOpacity = this.flatFallback ? 0 : THREE.MathUtils.smoothstep(this.morph, 0.3, 0.48);
    if (this.flatPlane) this.flatPlane.material.opacity = flatOpacity;
    const flatComplete = this.morph === 1;
    this.world.visible = !flatComplete;
    if (this.flatPlane) this.flatPlane.visible = flatOpacity > 0;
    this.renderer.shadowMap.enabled = !flatComplete && this.gardenShadows;

    if (force) this.camera.updateMatrixWorld();

    // Flatten the lighting as the code resolves so no shadow crosses a module.
    // Blown-out light modules and near-black dark ones is exactly what a
    // scanner's binariser wants, so push the ambient hard at the end.
    this.key.intensity = lerp(this.isLightTheme ? 1.8 : 2.0, 0.14, t);
    this.ambient.intensity = lerp(0.62, 2.45, t);
    this.hemi.intensity = lerp(this.isLightTheme ? 1.0 : 1.1, 0.18, t);
    this.key.castShadow = t < 0.6;
    this.key.position.set(-60, 120, 70).add(this.target);
    this.key.target.position.copy(this.target);
    this.key.target.updateMatrixWorld();
  }

  // ---------------------------------------------------------------- loop

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);

    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.elapsed += dt;
    const time = this.elapsed;

    if (this.morph !== this.morphTarget) {
      const step = dt / MORPH_SECONDS;
      const dir = Math.sign(this.morphTarget - this.morph);
      this.morph = clamp01(
        dir > 0 ? Math.min(this.morph + step, this.morphTarget)
                : Math.max(this.morph - step, this.morphTarget),
      );
      if (Math.abs(this.morphTarget - this.morph) <= 0.001) this.morph = this.morphTarget;
      this.onMorphChange?.(this.morph);
    }
    this.updateTreeSwap(dt);

    // Idle sway only matters while the canopy is up; skip work once settled.
    const idle = this.morph < 0.999;
    if (idle || this.frame < 2) this.canopy.setMorph(this.morph, time);
    this.canopy.updateWind(dt, this.morph);
    this.canopy.updateContactShadow(this.morph);
    this.plot.updateWind(time, this.morph);
    this.motes.update(dt, time, 1 - smoothstep(clamp01(this.morph / 0.3)));

    this.updateCamera();
    this.renderer.render(this.scene, this.camera);
    if (import.meta.env.DEV && !this.foliageColorCheckDone) {
      this.foliageColorCheckDone = true;
      requestAnimationFrame(() => {
        if (this.disposed) return;
        const report = checkFoliagePixels(this.renderer, this.canopy.tree, [this.ambient, this.hemi, this.key, this.key.target], 96);
        console.assert(report.pass, '[Magic Tree] Foliage pixel check failed after first render.', report);
      });
    }
    this.frame++;
  };
}
