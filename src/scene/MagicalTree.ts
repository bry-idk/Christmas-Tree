import * as THREE from 'three';
import { createBarkTextures, createSparkleSpriteTexture } from './ProceduralTextures';
import { MOODS, MoodId } from './Moods';
import type { QualityProfile } from './Quality';

interface TierSpec {
  yBottom: number;
  yTop: number;
  rBottom: number;
  rTop: number;
  flutes: number;
  phaseOffset: number;
}

interface OrnamentAnchor {
  pivot: THREE.Group;
  phase: number;
  speed: number;
  amp: number;
  anchorMatrix: THREE.Matrix4;
}

const TIER_SPECS: TierSpec[] = [
  { yBottom: 0.72, yTop: 1.44, rBottom: 1.72, rTop: 1.14, flutes: 16, phaseOffset: 0.0 },
  { yBottom: 1.24, yTop: 1.94, rBottom: 1.46, rTop: 0.96, flutes: 14, phaseOffset: 0.22 },
  { yBottom: 1.74, yTop: 2.42, rBottom: 1.24, rTop: 0.80, flutes: 14, phaseOffset: 0.48 },
  { yBottom: 2.22, yTop: 2.88, rBottom: 1.03, rTop: 0.65, flutes: 12, phaseOffset: 0.12 },
  { yBottom: 2.70, yTop: 3.34, rBottom: 0.83, rTop: 0.50, flutes: 12, phaseOffset: 0.36 },
  { yBottom: 3.16, yTop: 3.78, rBottom: 0.64, rTop: 0.36, flutes: 10, phaseOffset: 0.55 },
  { yBottom: 3.60, yTop: 4.30, rBottom: 0.46, rTop: 0.15, flutes: 10, phaseOffset: 0.20 }
];

export const TREE_TOP_Y = 4.30;
export const STAR_CENTER_Y = 4.66;

export class MagicalTree {
  public readonly group = new THREE.Group();
  public readonly fxGroup = new THREE.Group();

  private readonly foliageUniforms: {
    uTime: { value: number };
    uPulseProgress: { value: number };
    uPulseStrength: { value: number };
    uRenderDetail: { value: number };
    uBaseDeep: { value: THREE.Color };
    uBaseMid: { value: THREE.Color };
    uRimColor: { value: THREE.Color };
    uGlowColor: { value: THREE.Color };
  };

  private readonly bulbUniforms: {
    uTime: { value: number };
    uPulseProgress: { value: number };
    uPulseStrength: { value: number };
  };

  private readonly starHaloUniforms: {
    uTime: { value: number };
    uTexture: { value: THREE.Texture };
    uColor: { value: THREE.Color };
    uPulseStrength: { value: number };
  };

  private readonly starGroup = new THREE.Group();
  private readonly astrolabeRingA: THREE.Mesh;
  private readonly astrolabeRingB: THREE.Mesh;
  private readonly ornamentPivots: OrnamentAnchor[] = [];
  private hookInstancedMesh!: THREE.InstancedMesh;
  private capInstancedMesh!: THREE.InstancedMesh;
  private readonly tmpMatA = new THREE.Matrix4();
  private readonly tmpMatB = new THREE.Matrix4();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpZeroVec = new THREE.Vector3(0, 0, 0);
  private readonly tmpOneScale = new THREE.Vector3(1, 1, 1);
  private readonly hookOffsetMat = new THREE.Matrix4().makeTranslation(0, -0.01, 0);
  private readonly capOffsetMat = new THREE.Matrix4().makeTranslation(0, -0.032, 0);
  private readonly barkMaterial: THREE.MeshStandardMaterial;
  private foliageMaterial!: THREE.MeshPhysicalMaterial;
  private readonly ornamentBodyMeshes: THREE.Mesh[] = [];
  private readonly quality: QualityProfile;

  private pulseActive = false;
  private pulseProgress = -0.25;

  constructor(quality: QualityProfile) {
    this.quality = quality;
    this.foliageUniforms = {
      uTime: { value: 0 },
      uPulseProgress: { value: -0.3 },
      uPulseStrength: { value: 0 },
      uRenderDetail: { value: 0 },
      uBaseDeep: { value: MOODS.amatista.treeDeep.clone() },
      uBaseMid: { value: MOODS.amatista.treeMid.clone() },
      uRimColor: { value: MOODS.amatista.treeRim.clone() },
      uGlowColor: { value: MOODS.amatista.treeGlow.clone() }
    };

    this.bulbUniforms = {
      uTime: { value: 0 },
      uPulseProgress: { value: -0.3 },
      uPulseStrength: { value: 0 }
    };

    this.starHaloUniforms = {
      uTime: { value: 0 },
      uTexture: { value: createSparkleSpriteTexture(quality.sparkleSize) },
      uColor: { value: new THREE.Color(0xffe1a8) },
      uPulseStrength: { value: 0 }
    };

    this.barkMaterial = this.buildTrunk();
    this.buildTiers();
    const { ringA, ringB } = this.buildStarAndAstrolabe();
    this.astrolabeRingA = ringA;
    this.astrolabeRingB = ringB;
    this.buildStarHalo();
    this.buildGarlandAndFairyLights();
    this.buildOrnaments();
  }

  public triggerMagicPulse(): void {
    this.pulseActive = true;
    this.pulseProgress = -0.15;
  }

  /**
   * Render-only cinema enhancement: enables full iridescence, velvety sheen,
   * ultra-fine 3rd prismatic diamond sparkle layer, and ornament shadows strictly during 2K video render.
   */
  public setRenderCinemaMode(enabled: boolean): void {
    this.foliageUniforms.uRenderDetail.value = enabled ? 1.0 : 0.0;
    if (this.foliageMaterial) {
      if (enabled) {
        this.foliageMaterial.iridescence = 0.92;
        this.foliageMaterial.sheen = 0.82;
        this.foliageMaterial.clearcoat = 0.80;
        this.foliageMaterial.clearcoatRoughness = 0.16;
      } else {
        this.foliageMaterial.iridescence = this.quality.enableTreeIridescence ? 0.72 : 0.0;
        this.foliageMaterial.sheen = this.quality.enableTreeSheen ? 0.62 : 0.0;
        this.foliageMaterial.clearcoat = 0.62;
        this.foliageMaterial.clearcoatRoughness = 0.22;
      }
      this.foliageMaterial.needsUpdate = true;
    }
    const castOrnaments = enabled ? true : this.quality.enableOrnamentShadows;
    for (const m of this.ornamentBodyMeshes) {
      m.castShadow = castOrnaments;
      m.receiveShadow = castOrnaments;
    }
  }

  public setMood(moodId: MoodId): void {
    const mood = MOODS[moodId];
    this.foliageUniforms.uBaseDeep.value.copy(mood.treeDeep);
    this.foliageUniforms.uBaseMid.value.copy(mood.treeMid);
    this.foliageUniforms.uRimColor.value.copy(mood.treeRim);
    this.foliageUniforms.uGlowColor.value.copy(mood.treeGlow);
  }

  public update(elapsed: number, delta: number): void {
    this.foliageUniforms.uTime.value = elapsed;
    this.bulbUniforms.uTime.value = elapsed;
    this.starHaloUniforms.uTime.value = elapsed;

    if (this.pulseActive) {
      this.pulseProgress += delta * 0.72;
      const bell = Math.sin(Math.min(1, Math.max(0, this.pulseProgress)) * Math.PI);
      this.foliageUniforms.uPulseProgress.value = this.pulseProgress;
      this.foliageUniforms.uPulseStrength.value = bell;
      this.bulbUniforms.uPulseProgress.value = this.pulseProgress;
      this.bulbUniforms.uPulseStrength.value = bell;
      this.starHaloUniforms.uPulseStrength.value = bell;

      if (this.pulseProgress > 1.25) {
        this.pulseActive = false;
        this.foliageUniforms.uPulseStrength.value = 0;
        this.bulbUniforms.uPulseStrength.value = 0;
        this.starHaloUniforms.uPulseStrength.value = 0;
      }
    }

    // Subtle breathing glow on bark amethyst veins
    this.barkMaterial.emissiveIntensity = 0.55 + Math.sin(elapsed * 1.4) * 0.16 + this.foliageUniforms.uPulseStrength.value * 0.7;

    // Gentle star levitation & astrolabe precession
    this.starGroup.position.y = STAR_CENTER_Y + Math.sin(elapsed * 1.35) * 0.025;
    this.starGroup.rotation.y = elapsed * 0.22;
    this.astrolabeRingA.rotation.z = elapsed * 0.55;
    this.astrolabeRingA.rotation.x = Math.PI * 0.34 + Math.sin(elapsed * 0.4) * 0.12;
    this.astrolabeRingB.rotation.y = -elapsed * 0.48;
    this.astrolabeRingB.rotation.z = -Math.PI * 0.28 + Math.cos(elapsed * 0.35) * 0.1;

    // Gentle ornament sway + batched instanced hooks/caps (cuts 80 draw calls down to 2!)
    for (let i = 0; i < this.ornamentPivots.length; i++) {
      const item = this.ornamentPivots[i];
      const rz = Math.sin(elapsed * item.speed + item.phase) * item.amp;
      const rx = Math.cos(elapsed * item.speed * 0.8 + item.phase) * (item.amp * 0.65);
      item.pivot.rotation.z = rz;
      item.pivot.rotation.x = rx;

      this.tmpEuler.set(rx, 0, rz);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpMatA.compose(this.tmpZeroVec, this.tmpQuat, this.tmpOneScale);
      this.tmpMatA.premultiply(item.anchorMatrix);

      this.tmpMatB.multiplyMatrices(this.tmpMatA, this.hookOffsetMat);
      this.hookInstancedMesh.setMatrixAt(i, this.tmpMatB);

      this.tmpMatB.multiplyMatrices(this.tmpMatA, this.capOffsetMat);
      this.capInstancedMesh.setMatrixAt(i, this.tmpMatB);
    }
    this.hookInstancedMesh.instanceMatrix.needsUpdate = true;
    this.capInstancedMesh.instanceMatrix.needsUpdate = true;
  }

  private buildTrunk(): THREE.MeshStandardMaterial {
    const barkTex = createBarkTextures(this.quality.barkSize, this.quality.textureOctaves);
    const trunkGeo = new THREE.CylinderGeometry(
      0.13,
      0.215,
      0.62,
      this.quality.isMobile ? 22 : 36,
      this.quality.isMobile ? 6 : 12
    );
    const pos = trunkGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const angle = Math.atan2(z, x);
      const r = Math.hypot(x, z);
      if (r > 0.01) {
        const flute = Math.sin(angle * 10 + y * 2.2) * 0.01;
        const flareBottom = Math.pow(Math.max(0, 0.31 - y) / 0.62, 2.0) * 0.05;
        const scale = (r + flute + flareBottom) / r;
        pos.setX(i, x * scale);
        pos.setZ(i, z * scale);
      }
    }
    trunkGeo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: barkTex.map,
      bumpMap: barkTex.bumpMap,
      bumpScale: 0.035,
      emissive: new THREE.Color(0xb26bff),
      emissiveMap: barkTex.emissiveMap,
      emissiveIntensity: 0.55,
      roughness: 0.68,
      metalness: 0.08
    });

    const trunk = new THREE.Mesh(trunkGeo, mat);
    trunk.position.y = 0.52;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    trunk.matrixAutoUpdate = false;
    trunk.updateMatrix();
    this.group.add(trunk);
    return mat;
  }

  private createFoliageMaterial(): THREE.MeshPhysicalMaterial {
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.32,
      metalness: 0.08,
      clearcoat: 0.62,
      clearcoatRoughness: 0.22,
      transparent: true,
      opacity: 0.74,
      depthWrite: true,
      iridescence: this.quality.enableTreeIridescence ? 0.72 : 0.0,
      iridescenceIOR: 1.38,
      iridescenceThicknessRange: [180, 480],
      sheen: this.quality.enableTreeSheen ? 0.62 : 0.0,
      sheenRoughness: 0.44,
      sheenColor: new THREE.Color(0xd5a8ff)
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.foliageUniforms.uTime;
      shader.uniforms.uPulseProgress = this.foliageUniforms.uPulseProgress;
      shader.uniforms.uPulseStrength = this.foliageUniforms.uPulseStrength;
      shader.uniforms.uRenderDetail = this.foliageUniforms.uRenderDetail;
      shader.uniforms.uBaseDeep = this.foliageUniforms.uBaseDeep;
      shader.uniforms.uBaseMid = this.foliageUniforms.uBaseMid;
      shader.uniforms.uRimColor = this.foliageUniforms.uRimColor;
      shader.uniforms.uGlowColor = this.foliageUniforms.uGlowColor;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          attribute vec3 aTierData;
          varying vec3 vTierData;
          varying vec3 vWorldPos;
          `
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          vTierData = aTierData;
          vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform float uTime;
          uniform float uPulseProgress;
          uniform float uPulseStrength;
          uniform float uRenderDetail;
          uniform vec3 uBaseDeep;
          uniform vec3 uBaseMid;
          uniform vec3 uRimColor;
          uniform vec3 uGlowColor;
          varying vec3 vTierData;
          varying vec3 vWorldPos;

          float hash31(vec3 p) {
            p = fract(p * 0.1031);
            p += dot(p, p.yzx + 33.33);
            return fract((p.x + p.y) * p.z);
          }
          `
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>
          float localY = clamp(vTierData.x, 0.0, 1.0);
          float globalY = clamp(vTierData.y, 0.0, 1.0);
          float fluteCrease = vTierData.z;

          // Rich royal-violet gradient: deep plum in overhangs -> amethyst mid -> luminous lilac rim
          vec3 tierColor = mix(uBaseDeep, uBaseMid, smoothstep(0.12, 0.7, localY));
          float rimHighlightBand = smoothstep(0.12, 0.24, localY) * (1.0 - smoothstep(0.24, 0.62, localY));
          tierColor = mix(tierColor, uRimColor, rimHighlightBand * 0.32 + globalY * 0.24);

          // Analytical overhang + flute crevice ambient occlusion boost (deeper contrast)
          float analyticalAO = mix(0.22, 1.0, smoothstep(0.03, 0.30, localY));
          analyticalAO *= mix(0.76, 1.0, fluteCrease * 0.5 + 0.5);
          diffuseColor.rgb *= tierColor * analyticalAO;
          `
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
          #include <emissivemap_fragment>
          vec3 viewDirW = normalize(vViewPosition);
          float ndotv = clamp(dot(normalize(vNormal), viewDirW), 0.0, 1.0);
          float fresnel = pow(1.0 - ndotv, 2.75);

          // Subtle subsurface-like enchanted violet rim glow + delicate translucent edge lift
          vec3 sssGlow = uGlowColor * fresnel * (0.48 + 0.14 * sin(uTime * 1.2 + vTierData.y * 5.0));

          // Layered enchanted micro frost-diamond sparkle glints (branch-skipped for ~84-90% of pixels!)
          vec3 fineGrid = vWorldPos * 36.0;
          vec3 fineCell = floor(fineGrid);
          float rnd1 = hash31(fineCell);
          float fineSparkle = 0.0;
          if (rnd1 > 0.84) {
            vec3 fineLocal = fract(fineGrid) - 0.5;
            float pin1 = smoothstep(0.28, 0.02, length(fineLocal));
            float twinkle1 = 0.32 + 0.68 * (sin(uTime * (2.2 + rnd1 * 4.5) + rnd1 * 42.0) * 0.5 + 0.5);
            float view1 = 0.55 + 0.85 * pow(max(0.0, sin(dot(vWorldPos, viewDirW) * 11.0 + rnd1 * 23.0)), 4.0);
            fineSparkle = pin1 * twinkle1 * view1;
          }

          vec3 starGrid = vWorldPos * 18.5 + vec3(4.1, 2.7, 8.3);
          vec3 starCell = floor(starGrid);
          float rnd2 = hash31(starCell);
          float starSparkle = 0.0;
          if (rnd2 > 0.905) {
            vec3 starLocal = fract(starGrid) - 0.5;
            float dStar = abs(starLocal.x) + abs(starLocal.y) + abs(starLocal.z);
            float pin2 = smoothstep(0.26, 0.0, dStar);
            float twinkle2 = 0.25 + 0.75 * (sin(uTime * (1.9 + rnd2 * 3.8) + rnd2 * 31.0) * 0.5 + 0.5);
            starSparkle = pin2 * twinkle2;
          }

          vec3 sparkleColor1 = mix(vec3(1.0, 0.94, 1.0), vec3(0.88, 0.78, 1.0), fract(rnd1 * 5.7));
          vec3 sparkleColor2 = mix(vec3(1.0, 0.95, 1.0), vec3(1.0, 0.90, 0.68), fract(rnd2 * 7.3));

          // Render-only 3rd & 4th ultra-fine prismatic diamond dust layers + carved backlit crystal glow
          vec3 cinemaExtra = vec3(0.0);
          if (uRenderDetail > 0.5) {
            vec3 microGrid = vWorldPos * 58.0 + vec3(11.3, 6.1, 3.7);
            vec3 microCell = floor(microGrid);
            float rnd3 = hash31(microCell);
            if (rnd3 > 0.85) {
              vec3 microLocal = fract(microGrid) - 0.5;
              float pin3 = smoothstep(0.30, 0.02, length(microLocal));
              float tw3 = 0.25 + 0.75 * (sin(uTime * (3.1 + rnd3 * 4.5) + rnd3 * 55.0) * 0.5 + 0.5);
              vec3 prismCol = 0.72 + 0.28 * cos(6.28318 * (fract(rnd3 * 9.3 + uTime * 0.12) + vec3(0.0, 0.33, 0.67)));
              cinemaExtra += prismCol * pin3 * tw3 * 2.15;
            }
            vec3 dustGrid = vWorldPos * 86.0 + vec3(3.1, 17.4, 9.2);
            vec3 dustCell = floor(dustGrid);
            float rnd4 = hash31(dustCell);
            if (rnd4 > 0.88) {
              vec3 dustLocal = fract(dustGrid) - 0.5;
              float pin4 = smoothstep(0.28, 0.0, length(dustLocal));
              float viewGlint = pow(max(0.0, sin(dot(vWorldPos, viewDirW) * 18.0 + rnd4 * 37.0)), 4.0);
              cinemaExtra += vec3(1.0, 0.96, 1.0) * pin4 * (0.35 + 0.95 * viewGlint) * 1.95;
            }
            // Internal backlit amethyst caustic rim glow
            cinemaExtra += uGlowColor * pow(1.0 - ndotv, 3.5) * 0.46;
            cinemaExtra += vec3(0.85, 0.58, 1.0) * smoothstep(0.08, 0.22, localY) * (1.0 - smoothstep(0.22, 0.45, localY)) * 0.14;
          }

          // Idle subtle ascending aurora shimmer + interactive Magic Pulse wave
          float idleWave = exp(-pow(fract(vTierData.y - uTime * 0.11) - 0.5, 2.0) * 32.0) * 0.18;
          float pulseWave = exp(-pow(vTierData.y - uPulseProgress, 2.0) * 36.0) * uPulseStrength * 1.45;

          totalEmissiveRadiance += sssGlow
            + sparkleColor1 * fineSparkle * 1.65
            + sparkleColor2 * starSparkle * 2.25
            + cinemaExtra
            + uGlowColor * (idleWave + pulseWave);
          `
        );
    };

    return mat;
  }

  private buildTiers(): void {
    const foliageMat = this.createFoliageMaterial();
    this.foliageMaterial = foliageMat;

    TIER_SPECS.forEach((tier, tierIdx) => {
      const radialSegs = this.quality.tierRadialSegs;
      const heightSegs = this.quality.tierHeightSegs;
      const geo = new THREE.BufferGeometry();

      const positions: number[] = [];
      const uvs: number[] = [];
      const tierData: number[] = [];
      const indices: number[] = [];

      for (let iy = 0; iy <= heightSegs; iy++) {
        const v = iy / heightSegs; // 0 = bottom inner tuck, 1 = top tuck
        for (let ix = 0; ix <= radialSegs; ix++) {
          const u = ix / radialSegs;
          const theta = u * Math.PI * 2;
          const { y, r, localRimY, flute } = this.evaluateTierVertex(tier, v, theta);

          positions.push(Math.cos(theta) * r, y, Math.sin(theta) * r);
          uvs.push(u, v);

          const globalNormY = THREE.MathUtils.clamp((y - 0.72) / (TREE_TOP_Y - 0.72), 0, 1);
          tierData.push(localRimY, globalNormY, flute);
        }
      }

      const rowStride = radialSegs + 1;
      for (let iy = 0; iy < heightSegs; iy++) {
        for (let ix = 0; ix < radialSegs; ix++) {
          const a = iy * rowStride + ix;
          const b = a + 1;
          const c = (iy + 1) * rowStride + ix;
          const d = c + 1;
          // Outward-facing CCW winding (a->d->b and a->c->d)
          indices.push(a, d, b);
          indices.push(a, c, d);
        }
      }

      geo.setIndex(indices);
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setAttribute('aTierData', new THREE.Float32BufferAttribute(tierData, 3));
      geo.computeVertexNormals();

      const mesh = new THREE.Mesh(geo, foliageMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.renderOrder = 2;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      mesh.name = `tree-tier-${tierIdx}`;
      this.group.add(mesh);
    });
  }

  private evaluateTierVertex(
    tier: TierSpec,
    v: number,
    theta: number
  ): { y: number; r: number; localRimY: number; flute: number } {
    const height = tier.yTop - tier.yBottom;
    const fluteWave = Math.cos(theta * tier.flutes + tier.phaseOffset * Math.PI * 2);
    const secondaryWave = Math.sin(theta * (tier.flutes * 2) + 0.7) * 0.18;
    const flute = fluteWave * 0.85 + secondaryWave;

    // Profile curve:
    // v in [0, 0.14]: rounded underside tucked inward into the previous tier (for clean overhang shadow)
    // v in [0.14, 0.24]: rounded beveled rim lip
    // v in [0.24, 0.94]: graceful concave flared conical skirt
    // v in [0.94, 1.0]: top rounded collar tucking under the next tier (or rounded tip for top tier)
    let y: number;
    let r: number;
    let localRimY: number;

    if (v < 0.15) {
      const t = v / 0.15; // 0 -> inner underside, 1 -> outer rim bottom
      const angle = (1 - t) * (Math.PI * 0.5);
      const tuckR = tier.rBottom * 0.62;
      const rimThickness = height * 0.085;
      r = THREE.MathUtils.lerp(tuckR, tier.rBottom, Math.sin(t * Math.PI * 0.5));
      y = tier.yBottom + rimThickness * (1 - Math.cos(angle)) * 0.55;
      localRimY = t * 0.14;
    } else if (v < 0.26) {
      const t = (v - 0.15) / 0.11;
      const rimThickness = height * 0.085;
      const bevelBulge = Math.sin(t * Math.PI) * 0.028 * tier.rBottom;
      r = tier.rBottom + bevelBulge - t * 0.02 * tier.rBottom;
      y = tier.yBottom + rimThickness * (0.55 + t * 0.65);
      localRimY = 0.14 + t * 0.12;
    } else if (v < 0.93) {
      const t = (v - 0.26) / 0.67;
      // Subtle concave flare like porcelain/sculpted Abeto pine
      const eased = Math.pow(t, 0.92);
      const sag = Math.sin(t * Math.PI) * 0.042 * tier.rBottom;
      r = THREE.MathUtils.lerp(tier.rBottom * 0.98, tier.rTop, eased) - sag * 0.5;
      y = THREE.MathUtils.lerp(tier.yBottom + height * 0.102, tier.yTop - height * 0.03, t);
      localRimY = 0.26 + t * 0.68;
    } else {
      const t = (v - 0.93) / 0.07;
      const isTopTier = tier.yTop >= TREE_TOP_Y - 0.02;
      const targetR = isTopTier ? 0.0 : tier.rTop * 0.72;
      r = THREE.MathUtils.lerp(tier.rTop, targetR, Math.sin(t * Math.PI * 0.5));
      y = THREE.MathUtils.lerp(tier.yTop - height * 0.03, tier.yTop + (isTopTier ? 0.04 : 0.0), t);
      localRimY = 0.94 + t * 0.06;
    }

    // Apply scalloped flute relief strongest near the lower rim, tapering smoothly toward the top collar
    const fluteStrength = (1 - Math.pow(THREE.MathUtils.clamp((v - 0.16) / 0.84, 0, 1), 1.3)) * 0.048 * tier.rBottom;
    const scallopDrop = flute * 0.018 * (1 - v);
    r += flute * fluteStrength;
    y -= scallopDrop;

    return { y, r, localRimY, flute };
  }

  /**
   * Approximate outer surface radius at any height y along the tree silhouette,
   * used to wrap the garland, fairy lights, and ornaments cleanly with zero clipping.
   */
  public getEnvelopeRadiusAt(y: number): number {
    let bestR = 0.18;
    for (const tier of TIER_SPECS) {
      if (y >= tier.yBottom && y <= tier.yTop) {
        const t = THREE.MathUtils.clamp((y - tier.yBottom) / (tier.yTop - tier.yBottom), 0, 1);
        const r = THREE.MathUtils.lerp(tier.rBottom * 1.03, tier.rTop * 1.02, t);
        if (r > bestR) bestR = r;
      }
    }
    return bestR;
  }

  private createFacetedStarGeometry(outerR: number, innerR: number, depth: number): THREE.BufferGeometry {
    const points = 5;
    const ringVerts: THREE.Vector2[] = [];
    for (let i = 0; i < points * 2; i++) {
      const ang = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
      const r = i % 2 === 0 ? outerR : innerR;
      ringVerts.push(new THREE.Vector2(Math.cos(ang) * r, Math.sin(ang) * r));
    }

    const positions: number[] = [];
    const frontApex = [0, 0, depth];
    const backApex = [0, 0, -depth];

    for (let i = 0; i < ringVerts.length; i++) {
      const a = ringVerts[i];
      const b = ringVerts[(i + 1) % ringVerts.length];
      // Front pyramid face
      positions.push(frontApex[0], frontApex[1], frontApex[2], a.x, a.y, 0, b.x, b.y, 0);
      // Back pyramid face
      positions.push(backApex[0], backApex[1], backApex[2], b.x, b.y, 0, a.x, a.y, 0);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    return geo;
  }

  private buildStarAndAstrolabe(): { ringA: THREE.Mesh; ringB: THREE.Mesh } {
    this.starGroup.position.set(0, STAR_CENTER_Y, 0);

    // Pedestal pin connecting top tier to star
    const spireMat = new THREE.MeshStandardMaterial({
      color: 0xf4cf8a,
      metalness: 0.88,
      roughness: 0.22
    });
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.032, 0.34, 16), spireMat);
    spire.position.y = -0.25;
    this.starGroup.add(spire);

    // Faceted crystal star topper
    const starGeo = this.createFacetedStarGeometry(0.32, 0.135, 0.095);
    const starMat = new THREE.MeshPhysicalMaterial({
      color: 0xffe4a8,
      metalness: 0.22,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      iridescence: this.quality.enableTreeIridescence ? 1.0 : 0.0,
      iridescenceIOR: 1.5,
      emissive: new THREE.Color(0xffbe63),
      emissiveIntensity: 1.15
    });
    const starMesh = new THREE.Mesh(starGeo, starMat);
    starMesh.castShadow = true;
    this.starGroup.add(starMesh);

    // Inner bright HDR crystal core for luxury bloom
    const coreGeo = new THREE.OctahedronGeometry(0.095, 0);
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xfff1c9).multiplyScalar(2.6)
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    this.starGroup.add(core);

    // Two delicate golden celestial astrolabe rings
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xf7d694,
      metalness: 0.92,
      roughness: 0.18,
      emissive: new THREE.Color(0x8853d6),
      emissiveIntensity: 0.35
    });

    const ringSegs = this.quality.isMobile ? 42 : 72;
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.0085, this.quality.isMobile ? 8 : 12, ringSegs), ringMat);
    ringA.rotation.x = Math.PI * 0.34;
    // Tiny orbiting pearl bead on Ring A
    const beadGeo = new THREE.SphereGeometry(0.024, this.quality.isMobile ? 8 : 14, this.quality.isMobile ? 8 : 14);
    const beadMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf6dcff).multiplyScalar(2.2) });
    const beadA = new THREE.Mesh(beadGeo, beadMat);
    beadA.position.set(0.41, 0, 0);
    ringA.add(beadA);
    this.starGroup.add(ringA);

    const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.007, this.quality.isMobile ? 8 : 12, ringSegs), ringMat);
    ringB.rotation.z = -Math.PI * 0.28;
    const beadB = new THREE.Mesh(beadGeo, beadMat);
    beadB.position.set(0, 0.48, 0);
    ringB.add(beadB);
    this.starGroup.add(ringB);

    this.group.add(this.starGroup);
    return { ringA, ringB };
  }

  private buildStarHalo(): void {
    const haloGeo = new THREE.PlaneGeometry(1.75, 1.75);
    const haloMat = new THREE.ShaderMaterial({
      uniforms: this.starHaloUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          // Billboard plane to always face camera
          vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          mvCenter.xy += position.xy;
          gl_Position = projectionMatrix * mvCenter;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uTexture;
        uniform vec3 uColor;
        uniform float uPulseStrength;
        varying vec2 vUv;
        void main() {
          vec4 tex = texture2D(uTexture, vUv);
          float breathe = 0.78 + 0.22 * sin(uTime * 2.2) + uPulseStrength * 0.65;
          vec3 col = mix(uColor, vec3(0.84, 0.62, 1.0), 0.28);
          gl_FragColor = vec4(col * tex.rgb * breathe * 0.95, tex.a * 0.72 * breathe);
        }
      `
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.set(0, STAR_CENTER_Y, 0);
    this.fxGroup.add(halo);
  }

  private getGarlandPoint(t: number): THREE.Vector3 {
    const yStart = 4.18;
    const yEnd = 0.84;
    const turns = 5.4;
    const yBase = THREE.MathUtils.lerp(yStart, yEnd, t);
    const theta = t * Math.PI * 2 * turns;
    // Gentle catenary sag between tier anchor points
    const sag = Math.abs(Math.sin(t * Math.PI * turns * 2)) * 0.045;
    const y = yBase - sag;
    const r = this.getEnvelopeRadiusAt(y) + 0.052;
    return new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r);
  }

  private buildGarlandAndFairyLights(): void {
    const curvePoints: THREE.Vector3[] = [];
    const samples = this.quality.isMobile ? 96 : 180;
    for (let i = 0; i <= samples; i++) {
      curvePoints.push(this.getGarlandPoint(i / samples));
    }
    const curve = new THREE.CatmullRomCurve3(curvePoints);
    const wireGeo = new THREE.TubeGeometry(
      curve,
      this.quality.isMobile ? 120 : 240,
      0.011,
      this.quality.isMobile ? 5 : 8,
      false
    );
    const wireMat = new THREE.MeshStandardMaterial({
      color: 0xd4b178,
      metalness: 0.85,
      roughness: 0.28
    });
    const wire = new THREE.Mesh(wireGeo, wireMat);
    wire.castShadow = !this.quality.isMobile;
    wire.matrixAutoUpdate = false;
    wire.updateMatrix();
    this.group.add(wire);

    // Chasing Fairy Light Bulbs
    const bulbCount = this.quality.isMobile ? 54 : 76;
    const bulbGeo = new THREE.SphereGeometry(0.036, this.quality.isMobile ? 8 : 14, this.quality.isMobile ? 8 : 14);
    const phases = new Float32Array(bulbCount);
    const paletteColors = new Float32Array(bulbCount * 3);

    const bulbPalette = [
      new THREE.Color(0xffeaad), // starlight gold
      new THREE.Color(0xc993ff), // electric lavender
      new THREE.Color(0xff7ce3), // enchanted rose-magenta
      new THREE.Color(0xfff4d6)  // warm champagne white
    ];

    const bulbMat = new THREE.ShaderMaterial({
      uniforms: this.bulbUniforms,
      vertexShader: /* glsl */ `
        attribute float aPhase;
        attribute vec3 aBulbColor;
        varying float vPhase;
        varying vec3 vBulbColor;
        varying vec3 vNormalV;
        void main() {
          vPhase = aPhase;
          vBulbColor = aBulbColor;
          vNormalV = normalize(normalMatrix * mat3(instanceMatrix) * normal);
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uPulseProgress;
        uniform float uPulseStrength;
        varying float vPhase;
        varying vec3 vBulbColor;
        varying vec3 vNormalV;

        void main() {
          // Smooth multi-harmonic chasing waves down the spiral
          float w1 = sin(vPhase * 22.0 - uTime * 2.7) * 0.5 + 0.5;
          float w2 = sin(vPhase * 11.0 + uTime * 1.4) * 0.5 + 0.5;
          float chase = smoothstep(0.22, 0.92, w1 * 0.7 + w2 * 0.3);

          // Magic pulse synchronization
          float pulse = exp(-pow((1.0 - vPhase) - uPulseProgress, 2.0) * 28.0) * uPulseStrength;
          float glow = clamp(chase + pulse * 1.4, 0.08, 1.75);

          vec3 unlitCrystal = vec3(0.18, 0.09, 0.30);
          float core = 0.55 + 0.45 * abs(vNormalV.z);
          vec3 hdrColor = mix(unlitCrystal, vBulbColor * (1.25 + glow * 1.15), glow) * core;
          gl_FragColor = vec4(hdrColor, 1.0);
        }
      `
    });

    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbCount);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < bulbCount; i++) {
      const t = (i + 0.5) / bulbCount;
      const p = curve.getPointAt(t);
      // Slight drop beneath the wire
      dummy.position.set(p.x, p.y - 0.022, p.z);
      dummy.scale.setScalar(0.9 + (i % 3) * 0.12);
      dummy.updateMatrix();
      bulbs.setMatrixAt(i, dummy.matrix);

      phases[i] = t;
      const c = bulbPalette[i % bulbPalette.length];
      paletteColors[i * 3] = c.r;
      paletteColors[i * 3 + 1] = c.g;
      paletteColors[i * 3 + 2] = c.b;
    }

    bulbGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    bulbGeo.setAttribute('aBulbColor', new THREE.InstancedBufferAttribute(paletteColors, 3));
    bulbs.instanceMatrix.needsUpdate = true;
    bulbs.matrixAutoUpdate = false;
    bulbs.updateMatrix();
    this.group.add(bulbs);
  }

  private createCrescentMoonGeometry(): THREE.BufferGeometry {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, 0.095, -Math.PI * 0.55, Math.PI * 0.55, false);
    shape.absarc(0.042, 0, 0.072, Math.PI * 0.48, -Math.PI * 0.48, true);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 3,
      curveSegments: 20
    });
    geo.center();
    return geo;
  }

  private createTeardropGeometry(): THREE.BufferGeometry {
    const pts: THREE.Vector2[] = [];
    const steps = 18;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps; // 0 = bottom tip, 1 = top neck
      const y = (t - 0.5) * 0.22;
      const r = Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.068 * (1 - t * 0.15);
      pts.push(new THREE.Vector2(Math.max(0.001, r), y));
    }
    return new THREE.LatheGeometry(pts, 20);
  }

  private buildOrnaments(): void {
    const mob = this.quality.isMobile;
    const sphereGeo = new THREE.SphereGeometry(0.078, mob ? 12 : 22, mob ? 10 : 22);
    const flutedSphereGeo = new THREE.SphereGeometry(0.08, mob ? 14 : 24, mob ? 10 : 18);
    {
      const pos = flutedSphereGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const ang = Math.atan2(z, x);
        const flute = 1 + Math.cos(ang * 10) * 0.075 * (1 - Math.abs(y / 0.08));
        pos.setXYZ(i, x * flute, y * 0.96, z * flute);
      }
      flutedSphereGeo.computeVertexNormals();
    }
    const teardropGeo = this.createTeardropGeometry();
    const crescentGeo = this.createCrescentMoonGeometry();

    const capGeo = new THREE.CylinderGeometry(0.018, 0.024, 0.028, mob ? 8 : 12);
    const hookGeo = new THREE.TorusGeometry(0.014, 0.0035, mob ? 6 : 8, mob ? 10 : 16);

    const capMat = new THREE.MeshStandardMaterial({
      color: 0xf4cf84,
      metalness: 0.92,
      roughness: 0.18
    });

    const useRichOrnament = this.quality.enableTreeIridescence;
    const ornamentMaterials: THREE.Material[] = useRichOrnament
      ? [
          // Iridescent amethyst glass
          new THREE.MeshPhysicalMaterial({
            color: 0x8b46d9,
            metalness: 0.15,
            roughness: 0.1,
            clearcoat: 1.0,
            iridescence: 0.95,
            iridescenceIOR: 1.45,
            emissive: 0x3b126b,
            emissiveIntensity: 0.35
          }),
          // Brushed champagne gold
          new THREE.MeshPhysicalMaterial({
            color: 0xf0c97d,
            metalness: 0.92,
            roughness: 0.18,
            clearcoat: 0.5
          }),
          // Opalescent lilac pearl
          new THREE.MeshPhysicalMaterial({
            color: 0xedd9ff,
            metalness: 0.1,
            roughness: 0.14,
            clearcoat: 1.0,
            iridescence: 0.85,
            sheen: 0.6
          }),
          // Holographic rose-quartz
          new THREE.MeshPhysicalMaterial({
            color: 0xe873c8,
            metalness: 0.32,
            roughness: 0.12,
            clearcoat: 1.0,
            iridescence: 0.9,
            emissive: 0x4f1242,
            emissiveIntensity: 0.25
          }),
          // Deep midnight-violet chrome
          new THREE.MeshPhysicalMaterial({
            color: 0x3d2278,
            metalness: 0.88,
            roughness: 0.12,
            clearcoat: 0.85,
            iridescence: 0.75
          })
        ]
      : [
          new THREE.MeshStandardMaterial({
            color: 0x8b46d9,
            metalness: 0.35,
            roughness: 0.14,
            emissive: 0x3b126b,
            emissiveIntensity: 0.38
          }),
          new THREE.MeshStandardMaterial({
            color: 0xf0c97d,
            metalness: 0.92,
            roughness: 0.2
          }),
          new THREE.MeshStandardMaterial({
            color: 0xedd9ff,
            metalness: 0.22,
            roughness: 0.16
          }),
          new THREE.MeshStandardMaterial({
            color: 0xe873c8,
            metalness: 0.4,
            roughness: 0.16,
            emissive: 0x4f1242,
            emissiveIntensity: 0.28
          }),
          new THREE.MeshStandardMaterial({
            color: 0x3d2278,
            metalness: 0.86,
            roughness: 0.16
          })
        ];

    const count = mob ? 30 : 40;
    this.hookInstancedMesh = new THREE.InstancedMesh(hookGeo, capMat, count);
    this.capInstancedMesh = new THREE.InstancedMesh(capGeo, capMat, count);
    this.hookInstancedMesh.frustumCulled = false;
    this.capInstancedMesh.frustumCulled = false;
    this.group.add(this.hookInstancedMesh, this.capInstancedMesh);

    for (let i = 0; i < count; i++) {
      // Distribute cleanly from bottom tier up to 6th tier avoiding exact overlap
      const t = 0.08 + (i / count) * 0.86;
      const y = THREE.MathUtils.lerp(4.02, 0.86, t);
      const angle = i * 2.3999632 + 0.4; // golden angle spacing around tree!
      const envR = this.getEnvelopeRadiusAt(y);
      const clearance = 0.105;
      const r = envR + clearance;

      const anchor = new THREE.Group();
      anchor.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      anchor.rotation.y = -angle;
      anchor.updateMatrix();
      const anchorMatrix = anchor.matrix.clone();
      anchor.matrixAutoUpdate = false;

      const pivot = new THREE.Group();
      anchor.add(pivot);

      const shapeIdx = i % 4;
      const mat = ornamentMaterials[i % ornamentMaterials.length];
      let body: THREE.Mesh;

      if (shapeIdx === 0) {
        body = new THREE.Mesh(sphereGeo, mat);
        body.position.y = -0.105;
      } else if (shapeIdx === 1) {
        body = new THREE.Mesh(flutedSphereGeo, mat);
        body.position.y = -0.105;
      } else if (shapeIdx === 2) {
        body = new THREE.Mesh(teardropGeo, mat);
        body.position.y = -0.135;
      } else {
        body = new THREE.Mesh(crescentGeo, ornamentMaterials[1]); // golden/lilac crescent moons
        body.position.y = -0.115;
        body.rotation.y = Math.PI * 0.5;
      }

      body.castShadow = this.quality.enableOrnamentShadows;
      body.receiveShadow = this.quality.enableOrnamentShadows;
      body.matrixAutoUpdate = false;
      body.updateMatrix();
      this.ornamentBodyMeshes.push(body);
      pivot.add(body);

      this.group.add(anchor);
      this.ornamentPivots.push({
        pivot,
        phase: i * 0.77,
        speed: 1.05 + (i % 5) * 0.16,
        amp: 0.032 + (i % 3) * 0.01,
        anchorMatrix
      });
    }
  }
}
