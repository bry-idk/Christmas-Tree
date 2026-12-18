import * as THREE from 'three';
import type { QualityProfile } from './Quality';

export class GlowingGrass {
  public readonly fxGroup = new THREE.Group();

  private readonly uniforms: {
    uTime: { value: number };
    uPulseProgress: { value: number };
    uPulseStrength: { value: number };
    uFogColor: { value: THREE.Color };
    uFogDensitySq: { value: number };
  };

  private readonly glowDiscUniforms: {
    uTime: { value: number };
    uPulseProgress: { value: number };
    uPulseStrength: { value: number };
  };

  private pulseActive = false;
  private pulseProgress = -0.15;

  constructor(quality: QualityProfile, fogColor: THREE.Color, fogDensity: number) {
    this.uniforms = {
      uTime: { value: 0 },
      uPulseProgress: { value: -0.2 },
      uPulseStrength: { value: 0 },
      uFogColor: { value: fogColor.clone() },
      uFogDensitySq: { value: fogDensity * fogDensity }
    };

    this.glowDiscUniforms = {
      uTime: { value: 0 },
      uPulseProgress: { value: -0.2 },
      uPulseStrength: { value: 0 }
    };

    this.buildFloorGlowDisc(quality.isMobile ? 36 : 56);
    this.buildGrassBlades(quality.grassCount);
  }

  public setFog(color: THREE.Color, density: number): void {
    this.uniforms.uFogColor.value.copy(color);
    this.uniforms.uFogDensitySq.value = density * density;
  }

  public setVisible(enabled: boolean): void {
    this.fxGroup.visible = enabled;
  }

  public triggerMagicPulse(): void {
    this.pulseActive = true;
    this.pulseProgress = -0.05;
  }

  public update(elapsed: number, delta: number): void {
    this.uniforms.uTime.value = elapsed;
    this.glowDiscUniforms.uTime.value = elapsed;

    if (this.pulseActive) {
      this.pulseProgress += delta * 0.78;
      const bell = Math.sin(Math.min(1, Math.max(0, this.pulseProgress)) * Math.PI);
      this.uniforms.uPulseProgress.value = this.pulseProgress;
      this.uniforms.uPulseStrength.value = bell;
      this.glowDiscUniforms.uPulseProgress.value = this.pulseProgress;
      this.glowDiscUniforms.uPulseStrength.value = bell;

      if (this.pulseProgress > 1.25) {
        this.pulseActive = false;
        this.uniforms.uPulseStrength.value = 0;
        this.glowDiscUniforms.uPulseStrength.value = 0;
      }
    }
  }

  private buildFloorGlowDisc(segments: number): void {
    const geo = new THREE.RingGeometry(2.65, 9.6, segments, 1);
    geo.rotateX(-Math.PI / 2);

    const mat = new THREE.ShaderMaterial({
      uniforms: this.glowDiscUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec3 vLocal;
        void main() {
          vLocal = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uPulseProgress;
        uniform float uPulseStrength;
        varying vec3 vLocal;

        void main() {
          float r = length(vLocal.xz);
          float inner = smoothstep(2.65, 3.35, r);
          float outer = 1.0 - smoothstep(4.6, 9.4, r);
          float mask = inner * outer;

          float wave = 0.72 + 0.28 * sin(r * 1.15 - uTime * 1.1 + atan(vLocal.z, vLocal.x) * 2.0);
          float normR = clamp((r - 2.7) / 6.8, 0.0, 1.0);
          float pulse = exp(-pow(normR - uPulseProgress, 2.0) * 22.0) * uPulseStrength * 0.9;

          vec3 col = mix(vec3(0.06, 0.58, 0.28), vec3(0.28, 1.0, 0.54), wave * 0.5 + pulse * 0.5);
          float alpha = mask * (0.22 * wave + pulse * 0.28);
          gl_FragColor = vec4(col * alpha * 1.35, alpha);
        }
      `
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = -0.056;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.fxGroup.add(mesh);
  }

  private createBladeGeometry(): THREE.BufferGeometry {
    // Stylized curved tapered grass blade (3 vertical segments, 5 triangles)
    const positions = new Float32Array([
      // seg 0 (base)
      -0.5, 0.0, 0.0,
       0.5, 0.0, 0.0,
      // seg 1
      -0.4, 0.36, 0.03,
       0.4, 0.36, 0.03,
      // seg 2
      -0.22, 0.72, 0.11,
       0.22, 0.72, 0.11,
      // tip
       0.0, 1.0, 0.24
    ]);

    const uvs = new Float32Array([
      0.0, 0.0,
      1.0, 0.0,
      0.08, 0.36,
      0.92, 0.36,
      0.24, 0.72,
      0.76, 0.72,
      0.5, 1.0
    ]);

    const indices = [
      0, 1, 2,
      1, 3, 2,
      2, 3, 4,
      3, 5, 4,
      4, 5, 6
    ];

    const geo = new THREE.BufferGeometry();
    geo.setIndex(indices);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    return geo;
  }

  private buildGrassBlades(count: number): void {
    const bladeGeo = this.createBladeGeometry();

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; // x: phase, y: heightGlow, z: bendScale, w: radiusNorm
        uniform float uTime;
        uniform float uPulseProgress;
        uniform float uPulseStrength;

        varying float vTip;
        varying float vGlow;
        varying float vDepthSq;
        varying float vPulse;

        void main() {
          vTip = uv.y;
          float bendFactor = uv.y * uv.y;

          // Read world translation column directly (skips full 4x4 matrix-vector multiply!)
          vec3 instCenter = instanceMatrix[3].xyz;

          // Travelling organic wind waves
          float gust = sin(instCenter.x * 0.55 + uTime * 1.45 + aSeed.x * 0.45)
                     + cos(instCenter.z * 0.48 + uTime * 1.12) * 0.7;
          float flutter = sin(uTime * (2.2 + fract(aSeed.x) * 1.8) + aSeed.x * 6.28318) * 0.35;

          float pulse = exp(-pow(aSeed.w - uPulseProgress, 2.0) * 18.0) * uPulseStrength;
          vPulse = pulse;

          vec3 pos = position;
          pos.x += (gust * 0.14 + flutter * 0.05) * bendFactor * aSeed.z;
          pos.z += (gust * 0.09 + pulse * 0.18) * bendFactor * aSeed.z;
          pos.y *= 1.0 - abs(gust) * 0.04 * bendFactor;

          // Subtle traveling bioluminescent wave across the meadow (shimmer pre-multiplied on CPU!)
          float bioWave = sin(instCenter.x * 0.65 - instCenter.z * 0.5 - uTime * 1.25 + aSeed.x * 1.2) * 0.5 + 0.5;
          float edgeFade = 1.0 - smoothstep(0.68, 1.0, aSeed.w);
          vGlow = (0.35 + 0.65 * bioWave) * aSeed.y * edgeFade + pulse * 1.2;

          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
          vDepthSq = mvPosition.z * mvPosition.z;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uFogColor;
        uniform float uFogDensitySq;

        varying float vTip;
        varying float vGlow;
        varying float vDepthSq;
        varying float vPulse;

        void main() {
          vec3 rootCol = vec3(0.015, 0.09, 0.04);
          vec3 midCol  = vec3(0.06, 0.50, 0.22);
          vec3 tipCol  = vec3(0.30, 0.96, 0.48);

          vec3 base = mix(rootCol, midCol, smoothstep(0.08, 0.62, vTip));
          base = mix(base, tipCol, smoothstep(0.50, 1.0, vTip));

          // Bioluminescent green tip illumination (rich emerald contrast, subtle HDR bloom)
          float glowMask = smoothstep(0.36, 1.0, vTip);
          vec3 emissive = vec3(0.10, 0.95, 0.38) * glowMask * (0.42 + 0.68 * vGlow);
          emissive += vec3(0.24, 1.25, 0.62) * glowMask * vPulse * 0.65;

          vec3 col = base * (0.58 + 0.52 * vTip) + emissive;

          // Match scene exponential fog cleanly (pre-squared density & depth!)
          float fogFactor = 1.0 - exp(-uFogDensitySq * vDepthSq);
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
        }
      `
    });

    const mesh = new THREE.InstancedMesh(bladeGeo, mat, count);
    mesh.frustumCulled = false;

    const seeds = new Float32Array(count * 4);
    const dummy = new THREE.Object3D();

    const rMin = 2.80;
    const rMax = 10.4;

    // Deterministic pseudo-random helper so meadow looks curated every reload
    let s = 9187;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    for (let i = 0; i < count; i++) {
      // Bias denser right around the pedestal edge for a lush enchanted meadow ring
      const u = Math.pow(rand(), 1.25);
      const radius = rMin + u * (rMax - rMin);
      const angle = rand() * Math.PI * 2;

      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      // Taller and slightly lusher closer to pedestal, tapering naturally into fog
      const nearFactor = 1 - u;
      const height = (0.20 + rand() * 0.42) * (0.68 + nearFactor * 0.65);
      const width = (0.056 + rand() * 0.062) * (0.8 + nearFactor * 0.35);

      dummy.position.set(x, -0.065, z);
      dummy.rotation.set(
        (rand() - 0.5) * 0.22,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 0.22
      );
      dummy.scale.set(width, height, height * 0.72);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      const phase = rand() * 10.0;
      const shimmer = 0.85 + 0.15 * Math.sin(phase * 19.0);
      seeds[i * 4] = phase; // phase
      seeds[i * 4 + 1] = (0.65 + rand() * 0.55) * shimmer; // glow strength + precomputed shimmer
      seeds[i * 4 + 2] = 0.7 + rand() * 0.7; // bend factor
      seeds[i * 4 + 3] = u; // normalized radial distance
    }

    bladeGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();

    this.fxGroup.add(mesh);
  }
}
