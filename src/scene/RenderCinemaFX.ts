import * as THREE from 'three';
import { createSparkleSpriteTexture } from './ProceduralTextures';

/**
 * Render-only Cinema visual upgrades (100% disposed immediately on finish/cancel):
 * - 3-point cinema accent rig (dynamic emerald meadow bounce, warm star hair-light, violet rim accent)
 * - Dual counter-rotating volumetric star god-ray light shafts
 * - 220 layered 35mm optical bokeh orbs (foreground + background)
 * - 220 rising emerald-gold firefly motes drifting up from the glowing grass
 * - +3400 extra ultra-lush hero grass blades around the pedestal & foreground
 * - Rotating starlight flare aura
 */
export class RenderCinemaFX {
  public readonly group = new THREE.Group();
  public readonly fxGroup = new THREE.Group();

  private readonly bokehUniforms: {
    uTime: { value: number };
    uTexture: { value: THREE.Texture };
  };

  private readonly fireflyUniforms: {
    uTime: { value: number };
    uTexture: { value: THREE.Texture };
    uPulseStrength: { value: number };
  };

  private readonly volumetricRayUniforms: {
    uTime: { value: number };
    uPulseStrength: { value: number };
  };

  private readonly extraGrassUniforms: {
    uTime: { value: number };
    uPulseProgress: { value: number };
    uPulseStrength: { value: number };
    uFogColor: { value: THREE.Color };
    uFogDensitySq: { value: number };
  };

  private readonly meadowBounceLight: THREE.PointLight;
  private readonly starBackLight: THREE.PointLight;
  private readonly violetAccentLight: THREE.PointLight;
  private readonly bokehTex: THREE.Texture;
  private readonly sparkleTex: THREE.Texture;
  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private readonly disposableMats: THREE.Material[] = [];

  private pulseActive = false;
  private pulseProgress = -0.1;

  constructor(fogColor: THREE.Color, fogDensity: number) {
    this.bokehTex = this.createSoftBokehTexture();
    this.sparkleTex = createSparkleSpriteTexture(128);

    this.bokehUniforms = {
      uTime: { value: 0 },
      uTexture: { value: this.bokehTex }
    };

    this.fireflyUniforms = {
      uTime: { value: 0 },
      uTexture: { value: this.sparkleTex },
      uPulseStrength: { value: 0 }
    };

    this.volumetricRayUniforms = {
      uTime: { value: 0 },
      uPulseStrength: { value: 0 }
    };

    this.extraGrassUniforms = {
      uTime: { value: 0 },
      uPulseProgress: { value: -0.2 },
      uPulseStrength: { value: 0 },
      uFogColor: { value: fogColor.clone() },
      uFogDensitySq: { value: fogDensity * fogDensity }
    };

    // 1. Dynamic emerald meadow bounce light kissing the pedestal bevel, gifts, and bottom skirt
    this.meadowBounceLight = new THREE.PointLight(0x38ff8c, 1.85, 6.2, 1.8);
    this.meadowBounceLight.position.set(0, 0.28, 2.5);
    this.group.add(this.meadowBounceLight);

    // 2. Warm champagne-gold hair-light behind the crystal star carving specular edges
    this.starBackLight = new THREE.PointLight(0xffe5b0, 2.8, 8.5, 1.65);
    this.starBackLight.position.set(-1.5, 5.45, -2.5);
    this.group.add(this.starBackLight);

    // 3. Sculpting royal-violet rim accent light for deeper 3D separation
    this.violetAccentLight = new THREE.PointLight(0xd46bff, 1.9, 8.0, 1.75);
    this.violetAccentLight.position.set(2.8, 3.2, -2.4);
    this.group.add(this.violetAccentLight);

    this.buildCinemaBokeh();
    this.buildMeadowFireflyMotes();
    this.buildVolumetricStarShafts();
    this.buildExtraHeroGrass();
    this.buildStarFlareAura();
  }

  public triggerMagicPulse(): void {
    this.pulseActive = true;
    this.pulseProgress = -0.05;
  }

  public update(elapsed: number, delta: number): void {
    this.bokehUniforms.uTime.value = elapsed;
    this.fireflyUniforms.uTime.value = elapsed;
    this.volumetricRayUniforms.uTime.value = elapsed;
    this.extraGrassUniforms.uTime.value = elapsed;

    // Gentle living orbit on emerald bounce light so reflections shimmer across the pedestal rim
    const bounceAng = elapsed * 0.22;
    this.meadowBounceLight.position.set(Math.sin(bounceAng) * 2.55, 0.28, Math.cos(bounceAng) * 2.55);
    this.meadowBounceLight.intensity = 1.75 + Math.sin(elapsed * 1.5) * 0.28;
    this.starBackLight.intensity = 2.7 + Math.sin(elapsed * 2.2) * 0.35;
    this.violetAccentLight.intensity = 1.8 + Math.cos(elapsed * 1.6) * 0.28;

    if (this.pulseActive) {
      this.pulseProgress += delta * 0.78;
      const bell = Math.sin(Math.min(1, Math.max(0, this.pulseProgress)) * Math.PI);
      this.extraGrassUniforms.uPulseProgress.value = this.pulseProgress;
      this.extraGrassUniforms.uPulseStrength.value = bell;
      this.fireflyUniforms.uPulseStrength.value = bell;
      this.volumetricRayUniforms.uPulseStrength.value = bell;
      this.meadowBounceLight.intensity += bell * 1.35;

      if (this.pulseProgress > 1.25) {
        this.pulseActive = false;
        this.extraGrassUniforms.uPulseStrength.value = 0;
        this.fireflyUniforms.uPulseStrength.value = 0;
        this.volumetricRayUniforms.uPulseStrength.value = 0;
      }
    }
  }

  private createSoftBokehTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const c = size / 2;

    // Creamy 35mm optical bokeh disc with delicate spherical-aberration outer rim
    const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.58)');
    grad.addColorStop(0.55, 'rgba(255, 248, 255, 0.44)');
    grad.addColorStop(0.78, 'rgba(255, 255, 255, 0.76)');
    grad.addColorStop(0.91, 'rgba(235, 210, 255, 0.20)');
    grad.addColorStop(1.0, 'rgba(200, 160, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildCinemaBokeh(): void {
    const count = 220;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 4);
    const colors = new Float32Array(count * 3);

    const palette = [
      new THREE.Color(0xffe7ad), // warm gold bokeh
      new THREE.Color(0xd194ff), // royal lilac bokeh
      new THREE.Color(0x5dffab), // meadow emerald bokeh
      new THREE.Color(0xff92e8)  // rose quartz bokeh
    ];

    let s = 3371;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    for (let i = 0; i < count; i++) {
      const isForeground = i < 64;
      const radius = isForeground ? 5.0 + rand() * 4.0 : 4.2 + rand() * 8.8;
      const angle = rand() * Math.PI * 2;
      const y = isForeground ? 0.2 + rand() * 5.6 : 0.4 + rand() * 7.8;

      seeds[i * 4] = angle;
      seeds[i * 4 + 1] = y;
      seeds[i * 4 + 2] = radius;
      seeds[i * 4 + 3] = isForeground ? 1.15 + rand() * 1.05 : 0.45 + rand() * 0.9;

      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.ShaderMaterial({
      uniforms: this.bokehUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        attribute vec3 aColor;
        uniform float uTime;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          float ang = aSeed.x + uTime * (0.042 + fract(aSeed.x) * 0.038);
          float y = mod(aSeed.y + uTime * (0.085 + fract(aSeed.z) * 0.065), 8.0);
          float r = aSeed.z + sin(uTime * 0.35 + aSeed.x) * 0.28;

          vec3 p = vec3(cos(ang) * r, y, sin(ang) * r);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float depth = max(1.5, -mv.z);

          float breathe = 0.55 + 0.45 * sin(uTime * (1.1 + fract(aSeed.x) * 1.4) + aSeed.z * 3.0);
          float yFade = smoothstep(0.0, 0.9, y) * (1.0 - smoothstep(6.4, 8.0, y));
          vAlpha = breathe * yFade * mix(0.25, 0.14, clamp((aSeed.w - 0.5) / 1.5, 0.0, 1.0));
          vColor = aColor * 1.3;

          gl_PointSize = clamp(aSeed.w * (480.0 / depth), 10.0, 155.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTexture;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uTexture, gl_PointCoord);
          if (tex.a < 0.01) discard;
          gl_FragColor = vec4(vColor * tex.rgb, tex.a * vAlpha);
        }
      `
    });

    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.disposableGeos.push(geo);
    this.disposableMats.push(mat);
    this.fxGroup.add(pts);
  }

  private buildMeadowFireflyMotes(): void {
    const count = 220;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 4);
    const colors = new Float32Array(count * 3);

    const palette = [
      new THREE.Color(0x5dffab), // vivid emerald firefly
      new THREE.Color(0x9effc8), // mint luminescence
      new THREE.Color(0xffeaa8), // warm gold spore
      new THREE.Color(0x42ff8e)  // deep bioluminescent green
    ];

    let s = 7919;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    for (let i = 0; i < count; i++) {
      const r = 2.75 + Math.pow(rand(), 1.25) * 6.4;
      const ang = rand() * Math.PI * 2;
      seeds[i * 4] = ang;
      seeds[i * 4 + 1] = rand() * 2.1; // low rising height above grass
      seeds[i * 4 + 2] = r;
      seeds[i * 4 + 3] = 0.5 + rand() * 0.9;

      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.ShaderMaterial({
      uniforms: this.fireflyUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        attribute vec3 aColor;
        uniform float uTime;
        uniform float uPulseStrength;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          float y = mod(aSeed.y + uTime * (0.16 * aSeed.w), 2.3);
          float ang = aSeed.x + sin(uTime * 0.55 + aSeed.z) * 0.16;
          float r = aSeed.z + cos(uTime * 0.45 + aSeed.x * 3.0) * 0.18;

          vec3 p = vec3(cos(ang) * r, y + 0.04, sin(ang) * r);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float depth = max(1.5, -mv.z);

          float twinkle = 0.4 + 0.6 * sin(uTime * (2.6 + aSeed.w * 2.2) + aSeed.x * 7.0);
          float fade = smoothstep(0.0, 0.35, y) * (1.0 - smoothstep(1.5, 2.3, y));
          vAlpha = twinkle * fade * (0.85 + uPulseStrength * 0.7);
          vColor = aColor * (1.45 + uPulseStrength * 0.85);

          gl_PointSize = clamp((0.24 + 0.22 * twinkle) * (240.0 / depth), 5.0, 42.0);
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
    this.disposableGeos.push(geo);
    this.disposableMats.push(mat);
    this.fxGroup.add(pts);
  }

  private buildVolumetricStarShafts(): void {
    const createShaft = (topR: number, botR: number, h: number, speed: number, colHex: number) => {
      const geo = new THREE.CylinderGeometry(topR, botR, h, 48, 1, true);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: this.volumetricRayUniforms.uTime,
          uPulseStrength: this.volumetricRayUniforms.uPulseStrength,
          uColor: { value: new THREE.Color(colHex) },
          uSpeed: { value: speed }
        },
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
          uniform float uPulseStrength;
          uniform vec3 uColor;
          uniform float uSpeed;
          varying vec2 vUv;
          varying vec3 vNormalV;
          varying vec3 vViewPos;

          void main() {
            float edge = pow(abs(dot(normalize(vNormalV), normalize(vViewPos))), 2.2);
            float vFade = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.72, 1.0, vUv.y));
            float r1 = sin(vUv.x * 6.28318 * 8.0 + uTime * uSpeed) * 0.5 + 0.5;
            float r2 = sin(vUv.x * 6.28318 * 15.0 - uTime * uSpeed * 0.7) * 0.5 + 0.5;
            float rays = pow(r1 * 0.6 + r2 * 0.4, 1.6);
            float intensity = edge * vFade * rays * (0.14 + uPulseStrength * 0.12);
            if (intensity < 0.002) discard;
            gl_FragColor = vec4(uColor * intensity * 1.6, intensity);
          }
        `
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = 3.8;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.disposableGeos.push(geo);
      this.disposableMats.push(mat);
      this.fxGroup.add(mesh);
    };

    // Inner warm champagne crown beam + wider lavender celestial aura beam
    createShaft(0.24, 2.35, 6.2, 0.28, 0xffe4b2);
    createShaft(0.55, 4.10, 7.8, -0.18, 0xc388ff);
  }

  private buildStarFlareAura(): void {
    const geo = new THREE.PlaneGeometry(2.8, 2.8);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.bokehUniforms.uTime,
        uTexture: { value: this.sparkleTex }
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          mvCenter.xy += position.xy;
          gl_Position = projectionMatrix * mvCenter;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uTexture;
        varying vec2 vUv;
        void main() {
          vec2 c = vUv - 0.5;
          float ang = uTime * 0.22;
          mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
          vec2 rUv = rot * c + 0.5;
          vec4 tex = texture2D(uTexture, rUv);
          float shimmer = 0.72 + 0.28 * sin(uTime * 2.8);
          vec3 col = vec3(1.0, 0.91, 0.74);
          gl_FragColor = vec4(col * tex.rgb * shimmer * 0.62, tex.a * 0.48 * shimmer);
        }
      `
    });

    const aura = new THREE.Mesh(geo, mat);
    aura.position.set(0, 4.66, 0);
    this.disposableGeos.push(geo);
    this.disposableMats.push(mat);
    this.fxGroup.add(aura);
  }

  private buildExtraHeroGrass(): void {
    const count = 3400;
    const positions = new Float32Array([
      -0.5, 0.0, 0.0,
       0.5, 0.0, 0.0,
      -0.4, 0.36, 0.03,
       0.4, 0.36, 0.03,
      -0.22, 0.72, 0.11,
       0.22, 0.72, 0.11,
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
    const indices = [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6];

    const geo = new THREE.BufferGeometry();
    geo.setIndex(indices);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.computeVertexNormals();

    const mat = new THREE.ShaderMaterial({
      uniforms: this.extraGrassUniforms,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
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
          vec3 instCenter = instanceMatrix[3].xyz;

          float gust = sin(instCenter.x * 0.55 + uTime * 1.45 + aSeed.x * 0.45)
                     + cos(instCenter.z * 0.48 + uTime * 1.12) * 0.7;
          float flutter = sin(uTime * (2.2 + fract(aSeed.x) * 1.8) + aSeed.x * 6.28318) * 0.35;
          float pulse = exp(-pow(aSeed.w - uPulseProgress, 2.0) * 18.0) * uPulseStrength;
          vPulse = pulse;

          vec3 pos = position;
          pos.x += (gust * 0.14 + flutter * 0.05) * bendFactor * aSeed.z;
          pos.z += (gust * 0.09 + pulse * 0.18) * bendFactor * aSeed.z;
          pos.y *= 1.0 - abs(gust) * 0.04 * bendFactor;

          float bioWave = sin(instCenter.x * 0.65 - instCenter.z * 0.5 - uTime * 1.25 + aSeed.x * 1.2) * 0.5 + 0.5;
          float edgeFade = 1.0 - smoothstep(0.68, 1.0, aSeed.w);
          vGlow = (0.40 + 0.60 * bioWave) * aSeed.y * edgeFade + pulse * 1.25;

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
          vec3 rootCol = vec3(0.010, 0.075, 0.032);
          vec3 midCol  = vec3(0.06, 0.56, 0.25);
          vec3 tipCol  = vec3(0.38, 1.0, 0.56);

          vec3 base = mix(rootCol, midCol, smoothstep(0.08, 0.62, vTip));
          base = mix(base, tipCol, smoothstep(0.46, 1.0, vTip));

          float glowMask = smoothstep(0.32, 1.0, vTip);
          float dewTip = smoothstep(0.86, 1.0, vTip);
          vec3 emissive = vec3(0.14, 1.12, 0.46) * glowMask * (0.46 + 0.76 * vGlow);
          emissive += vec3(0.75, 1.25, 0.92) * dewTip * 0.35 * vGlow;
          emissive += vec3(0.28, 1.38, 0.70) * glowMask * vPulse * 0.72;

          vec3 col = base * (0.58 + 0.52 * vTip) + emissive;
          float fogFactor = 1.0 - exp(-uFogDensitySq * vDepthSq);
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });

    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;

    const seeds = new Float32Array(count * 4);
    const dummy = new THREE.Object3D();
    const rMin = 2.76;
    const rMax = 8.8;

    let s = 6151;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    for (let i = 0; i < count; i++) {
      const u = Math.pow(rand(), 1.42);
      const radius = rMin + u * (rMax - rMin);
      const angle = rand() * Math.PI * 2;
      const nearFactor = 1 - u;

      const height = (0.14 + rand() * 0.36) * (0.65 + nearFactor * 0.62);
      const width = (0.042 + rand() * 0.05) * (0.8 + nearFactor * 0.35);

      dummy.position.set(Math.cos(angle) * radius, -0.065, Math.sin(angle) * radius);
      dummy.rotation.set((rand() - 0.5) * 0.28, rand() * Math.PI * 2, (rand() - 0.5) * 0.28);
      dummy.scale.set(width, height, height * 0.72);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      const phase = rand() * 10.0;
      const shimmer = 0.85 + 0.15 * Math.sin(phase * 19.0);
      seeds[i * 4] = phase;
      seeds[i * 4 + 1] = (0.72 + rand() * 0.55) * shimmer;
      seeds[i * 4 + 2] = 0.7 + rand() * 0.7;
      seeds[i * 4 + 3] = u;
    }

    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();

    this.disposableGeos.push(geo);
    this.disposableMats.push(mat);
    this.fxGroup.add(mesh);
  }

  public dispose(): void {
    this.bokehTex.dispose();
    this.sparkleTex.dispose();
    for (const g of this.disposableGeos) g.dispose();
    for (const m of this.disposableMats) m.dispose();
    this.disposableGeos.length = 0;
    this.disposableMats.length = 0;
  }
}
