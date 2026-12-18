import * as THREE from 'three';
import { createSparkleSpriteTexture } from './ProceduralTextures';
import { MOODS, MoodId } from './Moods';
import type { QualityProfile } from './Quality';

const PULSE_ORIGIN_MID = new THREE.Vector3(0, 2.3, 0);
const PULSE_ORIGIN_STAR = new THREE.Vector3(0, 4.65, 0);

const BURST_COLORS = [
  new THREE.Color(0xffeaad),
  new THREE.Color(0xd194ff),
  new THREE.Color(0xff78e4),
  new THREE.Color(0x6dffaa)
];

interface BurstParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  color: THREE.Color;
}

export class AtmosphereAndParticles {
  public readonly fxGroup = new THREE.Group();

  private readonly skyUniforms: {
    uTime: { value: number };
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uAuroraA: { value: THREE.Color };
    uAuroraB: { value: THREE.Color };
  };

  private readonly mistUniforms: {
    uTime: { value: number };
    uColorA: { value: THREE.Color };
    uColorB: { value: THREE.Color };
    uOpacity: { value: number };
  };

  private readonly godRayUniforms: {
    uTime: { value: number };
    uColor: { value: THREE.Color };
    uOpacity: { value: number };
  };

  private readonly particleUniforms: {
    uTime: { value: number };
    uPixelRatio: { value: number };
    uTexture: { value: THREE.Texture };
    uPulseStrength: { value: number };
  };

  private readonly ribbonUniforms: {
    uTime: { value: number };
    uColorA: { value: THREE.Color };
    uColorB: { value: THREE.Color };
    uPulseStrength: { value: number };
  };

  private readonly particleGroup = new THREE.Group();
  private readonly ribbonGroup = new THREE.Group();
  private readonly mistGroup = new THREE.Group();
  private readonly godRayMesh: THREE.Mesh;

  // Interactive burst pool
  private readonly burstPool: BurstParticle[] = [];
  private readonly burstCount: number;
  private readonly burstGeo: THREE.BufferGeometry;
  private readonly burstPosAttr: THREE.BufferAttribute;
  private readonly burstSizeAttr: THREE.BufferAttribute;
  private readonly burstColorAttr: THREE.BufferAttribute;
  private readonly quality: QualityProfile;
  private burstCursor = 0;
  private hasActiveBurst = false;

  private fogOpacityScale = 1.8;
  private pulseTimer = 0;

  constructor(pixelRatio: number, quality: QualityProfile) {
    this.quality = quality;
    this.burstCount = quality.burstCount;
    const sparkleTex = createSparkleSpriteTexture(quality.sparkleSize);

    this.skyUniforms = {
      uTime: { value: 0 },
      uTopColor: { value: MOODS.amatista.skyTop.clone() },
      uHorizonColor: { value: MOODS.amatista.skyHorizon.clone() },
      uAuroraA: { value: MOODS.amatista.auroraA.clone() },
      uAuroraB: { value: MOODS.amatista.auroraB.clone() }
    };

    this.mistUniforms = {
      uTime: { value: 0 },
      uColorA: { value: MOODS.amatista.mistColorA.clone() },
      uColorB: { value: MOODS.amatista.mistColorB.clone() },
      uOpacity: { value: this.fogOpacityScale }
    };

    this.godRayUniforms = {
      uTime: { value: 0 },
      uColor: { value: MOODS.amatista.godRayColor.clone() },
      uOpacity: { value: this.fogOpacityScale }
    };

    this.particleUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uTexture: { value: sparkleTex },
      uPulseStrength: { value: 0 }
    };

    this.ribbonUniforms = {
      uTime: { value: 0 },
      uColorA: { value: MOODS.amatista.auroraA.clone() },
      uColorB: { value: MOODS.amatista.auroraB.clone() },
      uPulseStrength: { value: 0 }
    };

    this.buildSkyDome();
    this.buildVolumetricMist();
    this.godRayMesh = this.buildGodRays();
    this.buildFireflies();
    this.buildStardust();
    this.buildMagicRibbons();

    // Initialize interactive burst pool
    const burstPos = new Float32Array(this.burstCount * 3);
    const burstSizes = new Float32Array(this.burstCount);
    const burstColors = new Float32Array(this.burstCount * 3);
    this.burstGeo = new THREE.BufferGeometry();
    this.burstPosAttr = new THREE.BufferAttribute(burstPos, 3);
    this.burstSizeAttr = new THREE.BufferAttribute(burstSizes, 1);
    this.burstColorAttr = new THREE.BufferAttribute(burstColors, 3);
    this.burstGeo.setAttribute('position', this.burstPosAttr);
    this.burstGeo.setAttribute('aSize', this.burstSizeAttr);
    this.burstGeo.setAttribute('aColor', this.burstColorAttr);

    for (let i = 0; i < this.burstCount; i++) {
      this.burstPool.push({
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        age: 10,
        life: 1,
        color: new THREE.Color(0xffe8b0)
      });
    }

    const burstMat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: this.particleUniforms.uPixelRatio,
        uTexture: this.particleUniforms.uTexture
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute vec3 aColor;
        uniform float uPixelRatio;
        varying vec3 vColor;
        void main() {
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = min(56.0, aSize * uPixelRatio * (180.0 / max(1.0, -mv.z)));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTexture;
        varying vec3 vColor;
        void main() {
          vec4 tex = texture2D(uTexture, gl_PointCoord);
          if (tex.a < 0.02) discard;
          gl_FragColor = vec4(vColor * tex.rgb * 1.65, tex.a);
        }
      `
    });

    const burstPoints = new THREE.Points(this.burstGeo, burstMat);
    burstPoints.frustumCulled = false;
    this.particleGroup.add(burstPoints);

    this.fxGroup.add(this.mistGroup);
    this.fxGroup.add(this.godRayMesh);
    this.fxGroup.add(this.particleGroup);
    this.fxGroup.add(this.ribbonGroup);
  }

  public setMood(moodId: MoodId): void {
    const mood = MOODS[moodId];
    this.skyUniforms.uTopColor.value.copy(mood.skyTop);
    this.skyUniforms.uHorizonColor.value.copy(mood.skyHorizon);
    this.skyUniforms.uAuroraA.value.copy(mood.auroraA);
    this.skyUniforms.uAuroraB.value.copy(mood.auroraB);

    this.mistUniforms.uColorA.value.copy(mood.mistColorA);
    this.mistUniforms.uColorB.value.copy(mood.mistColorB);
    this.godRayUniforms.uColor.value.copy(mood.godRayColor);
    this.ribbonUniforms.uColorA.value.copy(mood.auroraA);
    this.ribbonUniforms.uColorB.value.copy(mood.auroraB);
  }

  public setFogDensityScale(scale: number): void {
    this.fogOpacityScale = scale;
    this.mistUniforms.uOpacity.value = scale;
    this.godRayUniforms.uOpacity.value = scale;
  }

  public setParticlesEnabled(enabled: boolean): void {
    this.particleGroup.visible = enabled;
    this.ribbonGroup.visible = enabled;
  }

  public setPixelRatio(pr: number): void {
    this.particleUniforms.uPixelRatio.value = pr;
  }

  public triggerMagicPulse(): void {
    this.pulseTimer = 1.0;
    this.emitBurst(PULSE_ORIGIN_MID, 90, 2.2);
    this.emitBurst(PULSE_ORIGIN_STAR, 50, 1.6);
  }

  public emitBurst(origin: THREE.Vector3, count = 64, speedScale = 1.3): void {
    this.hasActiveBurst = true;

    for (let i = 0; i < count; i++) {
      const p = this.burstPool[this.burstCursor];
      this.burstCursor = (this.burstCursor + 1) % this.burstCount;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = (0.45 + Math.random() * 1.45) * speedScale;

      p.pos.copy(origin);
      p.vel.set(
        Math.sin(phi) * Math.cos(theta) * speed,
        Math.abs(Math.cos(phi)) * speed * 0.95 + 0.55,
        Math.sin(phi) * Math.sin(theta) * speed
      );
      p.age = 0;
      p.life = 1.0 + Math.random() * 1.1;
      p.color.copy(BURST_COLORS[i % BURST_COLORS.length]);
    }
  }

  public update(elapsed: number, delta: number): void {
    this.skyUniforms.uTime.value = elapsed;
    this.mistUniforms.uTime.value = elapsed;
    this.godRayUniforms.uTime.value = elapsed;
    this.particleUniforms.uTime.value = elapsed;
    this.ribbonUniforms.uTime.value = elapsed;

    if (this.pulseTimer > 0) {
      this.pulseTimer = Math.max(0, this.pulseTimer - delta * 0.72);
      const bell = Math.sin(this.pulseTimer * Math.PI);
      this.particleUniforms.uPulseStrength.value = bell;
      this.ribbonUniforms.uPulseStrength.value = bell;
      this.godRayUniforms.uOpacity.value = this.fogOpacityScale * (1.0 + bell * 0.65);
    } else {
      this.particleUniforms.uPulseStrength.value = 0;
      this.ribbonUniforms.uPulseStrength.value = 0;
      this.godRayUniforms.uOpacity.value = this.fogOpacityScale;
    }

    // Update interactive sparkle burst pool (skipped when idle)
    if (this.hasActiveBurst) {
      let needsUpload = false;
      let stillActive = false;
      for (let i = 0; i < this.burstCount; i++) {
        const p = this.burstPool[i];
        if (p.age < p.life) {
          stillActive = true;
          p.age += delta;
          p.vel.multiplyScalar(1 - Math.min(0.9, delta * 1.6));
          p.vel.y += delta * 0.25;
          p.pos.addScaledVector(p.vel, delta);

          const norm = Math.min(1, p.age / p.life);
          const fade = Math.sin(norm * Math.PI) * (1 - norm * 0.35);

          this.burstPosAttr.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
          this.burstSizeAttr.setX(i, fade * 0.42);
          this.burstColorAttr.setXYZ(i, p.color.r * fade, p.color.g * fade, p.color.b * fade);
          needsUpload = true;
        } else if (this.burstSizeAttr.getX(i) > 0) {
          this.burstSizeAttr.setX(i, 0);
          needsUpload = true;
        }
      }

      if (needsUpload) {
        this.burstPosAttr.needsUpdate = true;
        this.burstSizeAttr.needsUpdate = true;
        this.burstColorAttr.needsUpdate = true;
      }
      this.hasActiveBurst = stillActive;
    }
  }

  private buildSkyDome(): void {
    const geo = new THREE.SphereGeometry(46, this.quality.skySegmentsW, this.quality.skySegmentsH);
    const skyOctaves = this.quality.skyFbmOctaves;
    const mat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uAuroraA;
        uniform vec3 uAuroraB;
        varying vec3 vDir;

        float hash31(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }

        float noise3(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          vec3 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(
              mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), u.x),
              mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), u.x),
              u.y
            ),
            mix(
              mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), u.x),
              mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), u.x),
              u.y
            ),
            u.z
          );
        }

        float fbm3(vec3 p) {
          float s = 0.0;
          float a = 0.5;
          for (int i = 0; i < ${skyOctaves}; i++) {
            s += a * noise3(p);
            p = p * 2.03 + vec3(7.1, 13.7, 5.3);
            a *= 0.5;
          }
          return s * ${skyOctaves === 2 ? '1.333' : skyOctaves === 3 ? '1.143' : '1.0'};
        }

        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          float horizonBand = smoothstep(0.02, 0.68, h);
          vec3 sky = mix(uHorizonColor, uTopColor, horizonBand);

          // Seamless 3D aurora ribbons (skip both 3D FBM calls outside aurora elevation band!)
          float upperMask = smoothstep(0.06, 0.36, d.y) * (1.0 - smoothstep(0.68, 0.98, d.y));
          if (upperMask > 0.001) {
            vec3 flowA = vec3(d.x * 2.4 + uTime * 0.028, d.y * 3.6 - uTime * 0.015, d.z * 2.4);
            vec3 flowB = vec3(d.x * 3.6 - uTime * 0.022, d.y * 4.8, d.z * 3.6 + uTime * 0.018);
            float n1 = fbm3(flowA);
            float n2 = fbm3(flowB + n1 * 1.25);
            float curtain = pow(smoothstep(0.45, 0.85, n2), 1.8) * upperMask;
            vec3 auroraCol = mix(uAuroraA, uAuroraB, smoothstep(0.32, 0.74, n1));
            sky += auroraCol * curtain * 0.48;
          }

          // Seamless 3D pinpoint starfield
          vec3 starGrid = d * 52.0;
          vec3 cell = floor(starGrid);
          vec3 local = fract(starGrid) - 0.5;
          float sr = hash31(cell);
          if (sr > 0.968 && d.y > 0.04) {
            float dist = length(local);
            float twinkle = 0.55 + 0.45 * sin(uTime * (2.0 + sr * 5.0) + sr * 60.0);
            float star = smoothstep(0.18, 0.0, dist) * twinkle * smoothstep(0.04, 0.24, d.y);
            sky += vec3(0.95, 0.88, 1.0) * star * 0.95;
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `
    });
    const dome = new THREE.Mesh(geo, mat);
    dome.matrixAutoUpdate = false;
    dome.updateMatrix();
    this.fxGroup.add(dome);
  }

  private buildVolumetricMist(): void {
    const heightsAll = [-0.03, 0.05, 0.13, 0.22];
    const radiiAll = [12.5, 10.5, 8.6, 6.8];
    const layerCount = Math.min(heightsAll.length, Math.max(1, this.quality.mistLayers));
    const mistOctaves = this.quality.mistFbmOctaves;
    const opacityBoost = heightsAll.length / layerCount;

    const mistMat = new THREE.ShaderMaterial({
      uniforms: this.mistUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform float uOpacity;
        varying vec3 vWorld;
        varying vec2 vUv;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          for (int i = 0; i < ${mistOctaves}; i++) {
            s += a * noise(p);
            p = p * 2.05 + vec2(4.2, 9.1);
            a *= 0.5;
          }
          return s * ${mistOctaves === 2 ? '1.333' : mistOctaves === 3 ? '1.143' : '1.0'};
        }

        void main() {
          float r = length(vWorld.xz);
          // Fade around pedestal edge & fade smoothly far out (skip both FBMs when fully transparent!)
          float innerFade = smoothstep(2.15, 3.8, r);
          float outerFade = 1.0 - smoothstep(5.5, 12.2, r);
          float radialMask = innerFade * outerFade;
          if (radialMask < 0.002) discard;

          vec2 p = vWorld.xz * 0.28;
          float n1 = fbm(p + vec2(uTime * 0.045, -uTime * 0.032));
          float n2 = fbm(p * 1.45 - vec2(uTime * 0.035, uTime * 0.048) + n1 * 0.65);
          float cloud = smoothstep(0.32, 0.78, n2);

          vec3 col = mix(uColorA, uColorB, n1);
          float alpha = cloud * radialMask * ${Math.min(0.45, 0.28 * opacityBoost).toFixed(3)} * uOpacity;
          gl_FragColor = vec4(col, alpha);
        }
      `
    });

    for (let i = 0; i < layerCount; i++) {
      const geo = new THREE.RingGeometry(2.1, radiiAll[i], this.quality.mistSegments, 1);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, mistMat);
      mesh.position.y = heightsAll[i];
      mesh.rotation.y = i * 0.9;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.mistGroup.add(mesh);
    }
  }

  private buildGodRays(): THREE.Mesh {
    const geo = new THREE.CylinderGeometry(0.45, 3.35, 7.6, this.quality.isMobile ? 28 : 44, 1, true);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.godRayUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalV;
        varying vec3 vViewPos;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mv.xyz;
          vNormalV = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vNormalV;
        varying vec3 vViewPos;

        void main() {
          vec3 N = normalize(vNormalV);
          vec3 V = normalize(vViewPos);
          // Soft Fresnel fade at cone silhouette so there are zero hard edges
          float edgeSoft = pow(abs(dot(N, V)), 1.9);

          // Vertical fade top & bottom
          float vFade = smoothstep(0.0, 0.3, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));

          // Animated volumetric light streaks
          float streak1 = sin(vUv.x * 6.28318 * 6.0 + uTime * 0.35) * 0.5 + 0.5;
          float streak2 = sin(vUv.x * 6.28318 * 11.0 - uTime * 0.24) * 0.5 + 0.5;
          float beams = 0.45 + 0.55 * (streak1 * 0.6 + streak2 * 0.4);

          float intensity = edgeSoft * vFade * beams * 0.14 * uOpacity;
          gl_FragColor = vec4(uColor * intensity * 1.4, intensity);
        }
      `
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 4.05;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    return mesh;
  }

  private buildFireflies(): void {
    const count = this.quality.fireflyCount;
    const baseData = new Float32Array(count * 4); // radius, y0, angle0, speed
    const colors = new Float32Array(count * 3);
    const dummyPos = new Float32Array(count * 3);

    const palette = [
      new THREE.Color(0xffeaad),
      new THREE.Color(0xd29bff),
      new THREE.Color(0xff7ee4),
      new THREE.Color(0xf7e4ff)
    ];

    for (let i = 0; i < count; i++) {
      const y0 = Math.random() * 5.2;
      const coneScale = THREE.MathUtils.lerp(2.7, 0.8, y0 / 5.2);
      baseData[i * 4] = coneScale * (0.65 + Math.random() * 0.85);
      baseData[i * 4 + 1] = y0;
      baseData[i * 4 + 2] = Math.random() * Math.PI * 2;
      baseData[i * 4 + 3] = 0.4 + Math.random() * 0.85;

      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
    geo.setAttribute('aOrbit', new THREE.BufferAttribute(baseData, 4));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.ShaderMaterial({
      uniforms: this.particleUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 aOrbit;
        attribute vec3 aColor;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uPulseStrength;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          float rBase = aOrbit.x;
          float y0 = aOrbit.y;
          float ang0 = aOrbit.z;
          float spd = aOrbit.w;

          float y = mod(y0 + uTime * (0.22 * spd), 5.4);
          float normY = y / 5.4;
          float ang = ang0 + uTime * (0.26 * spd) + sin(uTime * 0.6 + ang0) * 0.25;
          float r = rBase * mix(1.08, 0.55, normY) + sin(uTime * 1.1 + y0) * 0.14;

          vec3 p = vec3(cos(ang) * r, y + 0.12, sin(ang) * r);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);

          float twinkle = 0.45 + 0.55 * sin(uTime * (2.2 + spd * 2.0) + ang0 * 5.0);
          float edgeFade = smoothstep(0.0, 0.12, normY) * (1.0 - smoothstep(0.84, 1.0, normY));
          vAlpha = twinkle * edgeFade * (0.85 + uPulseStrength * 0.6);
          vColor = aColor * (1.2 + uPulseStrength * 0.8);

          gl_PointSize = min(48.0, (0.19 + 0.18 * twinkle) * uPixelRatio * (175.0 / max(1.0, -mv.z)));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTexture;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uTexture, gl_PointCoord);
          if (tex.a < 0.02) discard;
          gl_FragColor = vec4(vColor * tex.rgb, tex.a * vAlpha);
        }
      `
    });

    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.particleGroup.add(pts);
  }

  private buildStardust(): void {
    const count = this.quality.stardustCount;
    const seeds = new Float32Array(count * 4);
    const positions = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      seeds[i * 4] = (Math.random() - 0.5) * 16.0; // x
      seeds[i * 4 + 1] = Math.random() * 8.5; // y
      seeds[i * 4 + 2] = (Math.random() - 0.5) * 16.0; // z
      seeds[i * 4 + 3] = 0.35 + Math.random() * 0.85; // speed/phase
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));

    const mat = new THREE.ShaderMaterial({
      uniforms: this.particleUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          float spd = aSeed.w;
          float y = mod(aSeed.y - uTime * (0.28 * spd), 8.5);
          float driftX = sin(uTime * 0.55 + aSeed.z) * 0.35;
          float driftZ = cos(uTime * 0.45 + aSeed.x) * 0.35;

          vec3 p = vec3(aSeed.x + driftX, y - 0.1, aSeed.z + driftZ);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);

          float twinkle = 0.4 + 0.6 * sin(uTime * 2.8 + aSeed.x * 3.1);
          float fadeY = smoothstep(0.0, 0.8, y) * (1.0 - smoothstep(6.8, 8.5, y));
          vAlpha = twinkle * fadeY * 0.65;

          gl_PointSize = min(32.0, (0.11 + 0.08 * twinkle) * uPixelRatio * (165.0 / max(1.0, -mv.z)));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTexture;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uTexture, gl_PointCoord);
          if (tex.a < 0.02) discard;
          gl_FragColor = vec4(vec3(0.86, 0.72, 1.0) * tex.rgb, tex.a * vAlpha);
        }
      `
    });

    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.particleGroup.add(pts);
  }

  private buildMagicRibbons(): void {
    const createRibbon = (phaseOffset: number, turns: number, yMin: number, yMax: number) => {
      const pts: THREE.Vector3[] = [];
      const steps = this.quality.ribbonSteps;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const y = THREE.MathUtils.lerp(yMin, yMax, t);
        const r = THREE.MathUtils.lerp(2.15, 0.36, Math.pow(t, 0.92)) + Math.sin(t * Math.PI * 3) * 0.1;
        const ang = t * Math.PI * 2 * turns + phaseOffset;
        pts.push(new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const geo = new THREE.TubeGeometry(curve, this.quality.ribbonTubeSegs, 0.013, this.quality.isMobile ? 5 : 6, false);

      const mat = new THREE.ShaderMaterial({
        uniforms: {
          ...this.ribbonUniforms,
          uOffset: { value: phaseOffset }
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          uniform float uPulseStrength;
          uniform float uOffset;
          varying vec2 vUv;

          void main() {
            // Traveling luminous wisp packets along the spiral ribbon
            float head = fract(vUv.x * 1.4 - uTime * 0.24 + uOffset * 0.2);
            float streak = smoothstep(0.0, 0.18, head) * (1.0 - smoothstep(0.18, 0.62, head));
            float endFade = smoothstep(0.0, 0.12, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));

            vec3 col = mix(uColorA, uColorB, sin(vUv.x * 6.0 - uTime) * 0.5 + 0.5);
            float alpha = streak * endFade * (0.55 + uPulseStrength * 0.65);
            gl_FragColor = vec4(col * (1.45 + uPulseStrength * 1.1) * alpha, alpha);
          }
        `
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.ribbonGroup.add(mesh);
    };

    createRibbon(0, 3.2, 0.55, 4.45);
    createRibbon(Math.PI, 3.2, 0.65, 4.35);
  }
}
