import * as THREE from 'three';

/** A folded, pointed leaf card with a soft procedural vein texture. */
export function createLeafGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const stations = [
    { y: -0.75, half: 0.025 },
    { y: -0.51, half: 0.4 },
    { y: -0.18, half: 0.5 },
    { y: 0.18, half: 0.445 },
    { y: 0.51, half: 0.29 },
    { y: 0.75, half: 0.015 },
  ];
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  stations.forEach((station, row) => {
    const fold = station.half * 0.16 + Math.sin((row / (stations.length - 1)) * Math.PI) * 0.025;
    positions.push(-station.half, station.y, 0, 0, station.y, fold, station.half, station.y, 0);
    const v = row / (stations.length - 1);
    uvs.push(0, v, 0.5, v, 1, v);
    if (row < stations.length - 1) {
      const a = row * 3;
      const b = a + 3;
      indices.push(a, a + 1, b, a + 1, b + 1, b, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
    }
  });
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createLeafTexture(): THREE.Texture {
  if (typeof document === 'undefined') {
    const data = new Uint8Array([255, 255, 255, 255]);
    const fallback = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    fallback.needsUpdate = true;
    return fallback;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);
  ctx.clearRect(0, 0, 128, 128);
  ctx.save();
  ctx.translate(64, 64);
  ctx.beginPath();
  ctx.moveTo(0, -57);
  ctx.bezierCurveTo(40, -35, 54, 10, 0, 58);
  ctx.bezierCurveTo(-54, 10, -40, -35, 0, -57);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,1)';
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = 'rgba(70,75,63,0.78)';
  ctx.lineWidth = 2.3;
  ctx.beginPath();
  ctx.moveTo(0, 53);
  ctx.quadraticCurveTo(3, 0, 0, -52);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 6; i += 1) {
    const y = -35 + i * 12;
    const side = i % 2 ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(0, y + 8);
    ctx.quadraticCurveTo(side * 18, y + 1, side * (30 - i * 1.2), y - 7);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, y + 7);
    ctx.quadraticCurveTo(-side * 18, y + 1, -side * (30 - i * 1.2), y - 7);
    ctx.stroke();
  }
  ctx.restore();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function addWindShader(material: THREE.Material, shrinkWithMorph = true, amplitude = 0.16, hideWithMorph = false) {
  const wind = { time: 0, morph: 0 };
  material.userData.wind = wind;
  const shaderMaterial = material as THREE.Material & { onBeforeCompile: (shader: THREE.WebGLProgramParametersWithUniforms) => void; customProgramCacheKey: () => string };
  shaderMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = { value: wind.time };
    shader.uniforms.uMorph = { value: wind.morph };
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      '#include <common>\nuniform float uWindTime;\nuniform float uMorph;',
    ).replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 windOrigin = instanceMatrix[3].xyz;
        float leafHeight = position.y * position.y;
        float windGate = 1.0 - smoothstep(0.0, 0.55, uMorph);
        float broadSway = sin(uWindTime * 1.15 + windOrigin.x * 0.24 + windOrigin.z * 0.19);
        float flutter = sin(uWindTime * 5.1 + windOrigin.x * 2.3 + windOrigin.z * 1.7);
        float invInstanceWidth = 1.0 / max(length(instanceMatrix[0].xyz), 0.2);
        transformed.x += (broadSway * ${amplitude.toFixed(3)} + flutter * 0.025) * leafHeight * windGate * invInstanceWidth;
        transformed.z += cos(uWindTime * 0.9 + windOrigin.x * 0.18 + windOrigin.z * 0.22) * ${ (amplitude * 0.7).toFixed(3) } * leafHeight * windGate * invInstanceWidth;
        ${shrinkWithMorph ? 'transformed *= 1.0 - smoothstep(0.0, 0.5, uMorph);' : ''}
        ${hideWithMorph ? 'transformed *= 1.0 - smoothstep(0.0, 0.6, uMorph);' : ''}
      #endif`,
    );
    material.userData.windUniforms = shader.uniforms;
  };
  shaderMaterial.customProgramCacheKey = () => `magictree-instanced-wind-v1-${shrinkWithMorph}-${amplitude}-${hideWithMorph}`;
}

export function updateWind(material: THREE.Material, time: number, morph: number) {
  const state = material.userData.wind as { time: number; morph: number } | undefined;
  if (state) { state.time = time; state.morph = morph; }
  const uniforms = material.userData.windUniforms as { uWindTime?: { value: number }; uMorph?: { value: number } } | undefined;
  if (uniforms?.uWindTime) uniforms.uWindTime.value = time;
  if (uniforms?.uMorph) uniforms.uMorph.value = morph;
}

