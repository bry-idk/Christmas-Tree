import * as THREE from 'three';
import { createSparkleSpriteTexture } from './ProceduralTextures';

/**
 * Render-only cinematic visual upgrades:
 * - Soft out-of-focus foreground & background cinema bokeh orbs
 * - Real dynamic emerald meadow bounce light + warm star hair-light
 * - Extra foreground lush emerald grass micro-tufts
 * Created ONLY while rendering the 2K video and completely disposed on finish/cancel
 * so live interactive performance is 100% untouched.
 */
export class RenderCinemaFX {
  public readonly group = new THREE.Group();
  public readonly fxGroup = new THREE.Group();

  private readonly bokehUniforms: {
    uTime: { value: number };
    uTexture: { value: THREE.Texture };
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
  private readonly bokehTex: THREE.Texture;
  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private readonly disposableMats: THREE.Material[] = [];

  private pulseActive = false;
  private pulseProgress = -0.1;

  constructor(fogColor: THREE.Color, fogDensity: number) {
    this.bokehTex = this.createSoftBokehTexture();

    this.bokehUniforms = {
      uTime: { value: 0 },
      uTexture: { value: this.bokehTex }
    };

    this.extraGrassUniforms = {
      uTime: { value: 0 },
      uPulseProgress: { value: -0.2 },
      uPulseStrength: { value: 0 },
      uFogColor: { value: fogColor.clone() },
      uFogDensitySq: { value: fogDensity * fogDensity }
    };

    // Real emerald up-light reflecting from the glowing meadow onto pedestal rim & lowest boughs
    this.meadowBounceLight = new THREE.PointLight(0x36ff8c, 1.45, 5.6, 1.85);
    this.meadowBounceLight.position.set(0, 0.25, 2.35);
    this.group.add(this.meadowBounceLight);

    // Warm golden-champagne backlight behind the star topper for cinema rim sparkle
    this.starBackLight = new THREE.PointLight(0xffe7b8, 2.2, 7.5, 1.7);
    this.starBackLight.position.set(-1.4, 5.4, -2.4);
    this.group.add(this.starBackLight);

    this.buildCinemaBokeh();
    this.buildExtraHeroGrass();
    this.buildStarFlareAura();
  }

  public triggerMagicPulse(): void {
    this.pulseActive = true;
    this.pulseProgress = -0.05;
  }

  public update(elapsed: number, delta: number): void {
    this.bokehUniforms.uTime.value = elapsed;
    this.extraGrassUniforms.uTime.value = elapsed;

    this.meadowBounceLight.intensity = 1.35 + Math.sin(elapsed * 1.4) * 0.22;
    this.starBackLight.intensity = 2.1 + Math.sin(elapsed * 2.1) * 0.28;

    if (this.pulseActive) {
      this.pulseProgress += delta * 0.78;
      const bell = Math.sin(Math.min(1, Math.max(0, this.pulseProgress)) * Math.PI);
      this.extraGrassUniforms.uPulseProgress.value = this.pulseProgress;
      this.extraGrassUniforms.uPulseStrength.value = bell;
      this.meadowBounceLight.intensity += bell * 1.1;

      if (this.pulseProgress > 1.25) {
        this.pulseActive = false;
        this.extraGrassUniforms.uPulseStrength.value = 0;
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

    // Creamy 35mm lens bokeh disc with subtle luminous outer ring
    const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.55)');
    grad.addColorStop(0.58, 'rgba(255, 248, 255, 0.42)');
    grad.addColorStop(0.78, 'rgba(255, 255, 255, 0.72)');
    grad.addColorStop(0.90, 'rgba(235, 210, 255, 0.18)');
    grad.addColorStop(1.0, 'rgba(200, 160, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildCinemaBokeh(): void {
    const count = 170;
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
      // Split between atmospheric background bokeh and delicate foreground depth-of-field bokeh
      const isForeground = i < 48;
      const radius = isForeground ? 5.2 + rand() * 3.8 : 4.2 + rand() * 8.5;
      const angle = rand() * Math.PI * 2;
      const y = isForeground ? 0.3 + rand() * 5.2 : 0.4 + rand() * 7.6;

      seeds[i * 4] = angle;
      seeds[i * 4 + 1] = y;
      seeds[i * 4 + 2] = radius;
      seeds[i * 4 + 3] = isForeground ? 1.15 + rand() * 0.95 : 0.45 + rand() * 0.85;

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
        attribute vec4 aSeed; // x: angle, y: y0, z: radius, w: sizeWeight
        attribute vec3 aColor;
        uniform float uTime;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          float ang = aSeed.x + uTime * (0.045 + fract(aSeed.x) * 0.04);
          float y = mod(aSeed.y + uTime * (0.09 + fract(aSeed.z) * 0.07), 7.8);
          float r = aSeed.z + sin(uTime * 0.35 + aSeed.x) * 0.28;

          vec3 p = vec3(cos(ang) * r, y, sin(ang) * r);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float depth = max(1.5, -mv.z);

          float breathe = 0.55 + 0.45 * sin(uTime * (1.1 + fract(aSeed.x) * 1.4) + aSeed.z * 3.0);
          float yFade = smoothstep(0.0, 0.9, y) * (1.0 - smoothstep(6.2, 7.8, y));
          // Larger bokeh discs stay ultra-soft and translucent like real 35mm optical defocus
          vAlpha = breathe * yFade * mix(0.24, 0.14, clamp((aSeed.w - 0.5) / 1.5, 0.0, 1.0));
          vColor = aColor * 1.25;

          gl_PointSize = clamp(aSeed.w * (460.0 / depth), 10.0, 145.0);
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

  private buildStarFlareAura(): void {
    const tex = createSparkleSpriteTexture(128);
    const geo = new THREE.PlaneGeometry(2.6, 2.6);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.bokehUniforms.uTime,
        uTexture: { value: tex }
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
          float ang = uTime * 0.25;
          mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
          vec2 rUv = rot * c + 0.5;
          vec4 tex = texture2D(uTexture, rUv);
          float shimmer = 0.72 + 0.28 * sin(uTime * 2.8);
          vec3 col = vec3(1.0, 0.90, 0.72);
          gl_FragColor = vec4(col * tex.rgb * shimmer * 0.55, tex.a * 0.42 * shimmer);
        }
      `
    });

    const aura = new THREE.Mesh(geo, mat);
    aura.position.set(0, 4.66, 0);
    this.disposableGeos.push(geo);
    this.disposableMats.push(mat);
    this.fxGroup.add(aura);
    // Clean up texture when material disposes
    const origDispose = mat.dispose.bind(mat);
    mat.dispose = () => {
      tex.dispose();
      origDispose();
    };
  }

  private buildExtraHeroGrass(): void {
    const count = 2600;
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
          vGlow = (0.38 + 0.62 * bioWave) * aSeed.y * edgeFade + pulse * 1.2;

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
          vec3 rootCol = vec3(0.012, 0.08, 0.035);
          vec3 midCol  = vec3(0.06, 0.54, 0.24);
          vec3 tipCol  = vec3(0.36, 1.0, 0.54);

          vec3 base = mix(rootCol, midCol, smoothstep(0.08, 0.62, vTip));
          base = mix(base, tipCol, smoothstep(0.48, 1.0, vTip));

          float glowMask = smoothstep(0.34, 1.0, vTip);
          vec3 emissive = vec3(0.12, 1.05, 0.44) * glowMask * (0.45 + 0.72 * vGlow);
          emissive += vec3(0.28, 1.32, 0.68) * glowMask * vPulse * 0.68;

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
    const rMin = 2.78;
    const rMax = 8.4;

    let s = 6151;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    for (let i = 0; i < count; i++) {
      const u = Math.pow(rand(), 1.45);
      const radius = rMin + u * (rMax - rMin);
      const angle = rand() * Math.PI * 2;
      const nearFactor = 1 - u;

      const height = (0.14 + rand() * 0.34) * (0.65 + nearFactor * 0.6);
      const width = (0.042 + rand() * 0.048) * (0.8 + nearFactor * 0.35);

      dummy.position.set(Math.cos(angle) * radius, -0.065, Math.sin(angle) * radius);
      dummy.rotation.set((rand() - 0.5) * 0.26, rand() * Math.PI * 2, (rand() - 0.5) * 0.26);
      dummy.scale.set(width, height, height * 0.72);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      const phase = rand() * 10.0;
      const shimmer = 0.85 + 0.15 * Math.sin(phase * 19.0);
      seeds[i * 4] = phase;
      seeds[i * 4 + 1] = (0.7 + rand() * 0.55) * shimmer;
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
    for (const g of this.disposableGeos) g.dispose();
    for (const m of this.disposableMats) m.dispose();
    this.disposableGeos.length = 0;
    this.disposableMats.length = 0;
  }
}
