import * as THREE from 'three';
import { createMoonstoneTextures } from './ProceduralTextures';
import { MOODS, MoodId } from './Moods';
import type { QualityProfile } from './Quality';

export const PEDESTAL_TOP_Y = 0.24;

export type GiftStyleId = 'amatista' | 'oro' | 'medianoche' | 'rosa';

export interface GiftData {
  id: string;
  sender: string;
  message: string;
  style: GiftStyleId;
}

interface AnimatedGift {
  group: THREE.Group;
  data: GiftData;
  slotIndex: number;
  baseY: number;
  animAge: number;
  animDuration: number;
  isDropping: boolean;
}

interface GiftPalette {
  boxColor: number;
  ribbonColor: number;
  roughness: number;
  sheenColor: number;
}

const GIFT_PALETTES: Record<GiftStyleId, GiftPalette> = {
  amatista: {
    boxColor: 0x5d2899,
    ribbonColor: 0xf4cf84,
    roughness: 0.32,
    sheenColor: 0xd9a8ff
  },
  oro: {
    boxColor: 0xf0ddf7,
    ribbonColor: 0xd8a3ff,
    roughness: 0.24,
    sheenColor: 0xffffff
  },
  medianoche: {
    boxColor: 0x24174d,
    ribbonColor: 0xf2b5e2,
    roughness: 0.34,
    sheenColor: 0x9980ff
  },
  rosa: {
    boxColor: 0x9c2e82,
    ribbonColor: 0xffe09e,
    roughness: 0.3,
    sheenColor: 0xffb3e6
  }
};

export class PedestalAndGifts {
  public readonly group = new THREE.Group();
  public readonly fxGroup = new THREE.Group();
  public readonly giftsGroup = new THREE.Group();

  private readonly runeUniforms: {
    uTime: { value: number };
    uColor: { value: THREE.Color };
    uPulseStrength: { value: number };
  };

  private crystalMaterial!: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
  private readonly animatedGifts: AnimatedGift[] = [];
  private readonly giftSlots: Array<{ x: number; z: number; rotY: number; scale: number }> = [];
  private readonly quality: QualityProfile;
  private readonly giftBoxMats = new Map<GiftStyleId, THREE.Material>();
  private readonly giftRibbonMats = new Map<GiftStyleId, THREE.Material>();
  private readonly bowLoopGeo: THREE.TorusGeometry;
  private readonly bowKnotGeo: THREE.SphereGeometry;
  private pulseTimer = 0;

  constructor(quality: QualityProfile, seedDefaults = true) {
    this.quality = quality;
    this.bowLoopGeo = new THREE.TorusGeometry(0.048, 0.014, quality.isMobile ? 6 : 10, quality.isMobile ? 12 : 22);
    this.bowKnotGeo = new THREE.SphereGeometry(0.024, quality.isMobile ? 8 : 12, quality.isMobile ? 8 : 12);
    this.runeUniforms = {
      uTime: { value: 0 },
      uColor: { value: MOODS.amatista.runeColor.clone() },
      uPulseStrength: { value: 0 }
    };

    this.buildPedestal();
    this.buildArcaneRuneRing();
    this.buildCrystalClusters();
    this.generateGiftSlots();
    this.group.add(this.giftsGroup);

    if (seedDefaults) {
      this.seedStarterGifts();
    }
  }

  public seedStarterGifts(): void {
    this.addGift(
      {
        id: 'seed-1',
        sender: 'Luna',
        message: 'Que la magia ilumine tus noches de invierno.',
        style: 'amatista'
      },
      false
    );
    this.addGift(
      {
        id: 'seed-2',
        sender: 'Astrid',
        message: 'Deseos dorados bajo el abeto amatista.',
        style: 'oro'
      },
      false
    );
    this.addGift(
      {
        id: 'seed-3',
        sender: 'Orion',
        message: 'Paz, estrellas y sueños cumplidos.',
        style: 'medianoche'
      },
      false
    );
  }

  public hasGift(id: string): boolean {
    return this.animatedGifts.some((g) => g.data.id === id);
  }

  public clearGifts(): void {
    for (const g of this.animatedGifts) {
      this.disposeGiftGeometries(g.group);
      this.giftsGroup.remove(g.group);
    }
    this.animatedGifts.length = 0;
  }

  private disposeGiftGeometries(group: THREE.Group): void {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry !== this.bowLoopGeo && obj.geometry !== this.bowKnotGeo) {
          obj.geometry.dispose();
        }
      }
    });
  }

  public get giftCount(): number {
    return this.animatedGifts.length;
  }

  public setMood(moodId: MoodId): void {
    this.runeUniforms.uColor.value.copy(MOODS[moodId].runeColor);
  }

  public triggerMagicPulse(): void {
    this.pulseTimer = 1.0;
  }

  public hasActiveDrop(): boolean {
    return this.animatedGifts.some((g) => g.isDropping);
  }

  public update(elapsed: number, delta: number): boolean {
    this.runeUniforms.uTime.value = elapsed;
    if (this.pulseTimer > 0) {
      this.pulseTimer = Math.max(0, this.pulseTimer - delta * 0.75);
      this.runeUniforms.uPulseStrength.value = Math.sin(this.pulseTimer * Math.PI);
    } else {
      this.runeUniforms.uPulseStrength.value = 0;
    }

    // Subtle crystal breathing shimmer (shared single material!)
    this.crystalMaterial.emissiveIntensity =
      0.48 + Math.sin(elapsed * 1.8) * 0.14 + this.runeUniforms.uPulseStrength.value * 0.55;

    // Elastic drop animation for newly placed gifts
    let droppedOrMoving = false;
    for (const g of this.animatedGifts) {
      if (!g.isDropping) continue;
      droppedOrMoving = true;
      g.animAge += delta;
      const t = Math.min(1, g.animAge / g.animDuration);
      const easeOutBounce = this.easeOutBack(t);
      const dropOffset = (1 - easeOutBounce) * 1.85;
      g.group.position.y = g.baseY + Math.max(-0.02, dropOffset);
      const s = THREE.MathUtils.lerp(0.55, 1.0, Math.min(1, t * 1.4));
      g.group.scale.setScalar(s);
      if (t >= 1) {
        g.group.position.y = g.baseY;
        g.group.scale.setScalar(1.0);
        g.isDropping = false;
      }
    }
    return droppedOrMoving;
  }

  private easeOutBack(x: number): number {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  private buildPedestal(): void {
    const tex = createMoonstoneTextures(
      this.quality.moonstoneSize,
      this.quality.textureOctaves,
      this.quality.isMobile ? 2 : 4
    );
    tex.map.repeat.set(2, 2);
    tex.roughnessMap.repeat.set(2, 2);
    tex.bumpMap.repeat.set(2, 2);

    const stoneMat = this.quality.isMobile
      ? new THREE.MeshStandardMaterial({
          map: tex.map,
          roughnessMap: tex.roughnessMap,
          bumpMap: tex.bumpMap,
          bumpScale: 0.018,
          roughness: 0.48,
          metalness: 0.12
        })
      : new THREE.MeshPhysicalMaterial({
          map: tex.map,
          roughnessMap: tex.roughnessMap,
          bumpMap: tex.bumpMap,
          bumpScale: 0.018,
          roughness: 0.52,
          metalness: 0.08,
          clearcoat: 0.38,
          clearcoatRoughness: 0.32
        });

    // Main beveled top disc using LatheGeometry for smooth chamfered silhouette
    const discSegs = this.quality.isMobile ? 48 : 80;
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(0.0, 0.02),
      new THREE.Vector2(2.74, 0.02),
      new THREE.Vector2(2.78, 0.06),
      new THREE.Vector2(2.78, 0.19),
      new THREE.Vector2(2.71, PEDESTAL_TOP_Y),
      new THREE.Vector2(0.0, PEDESTAL_TOP_Y)
    ];
    const discGeo = new THREE.LatheGeometry(pts, discSegs);
    const mainDisc = new THREE.Mesh(discGeo, stoneMat);
    mainDisc.receiveShadow = true;
    mainDisc.castShadow = true;
    this.group.add(mainDisc);

    // Lower dark obsidian plinth step + subtle golden brass trim inlay
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x1a0d2e,
      roughness: 0.45,
      metalness: 0.25
    });
    const baseStep = new THREE.Mesh(new THREE.CylinderGeometry(2.86, 2.94, 0.09, discSegs), baseMat);
    baseStep.position.y = -0.02;
    baseStep.receiveShadow = true;
    this.group.add(baseStep);

    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xe6bf7a,
      metalness: 0.9,
      roughness: 0.22
    });
    const trimRing = new THREE.Mesh(new THREE.TorusGeometry(2.745, 0.012, 8, discSegs), trimMat);
    trimRing.rotation.x = Math.PI / 2;
    trimRing.position.y = 0.035;
    this.group.add(trimRing);

    // Wide sanctuary floor disc extending seamlessly into exponential fog
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x110620,
      roughness: 0.92,
      metalness: 0.04
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(64, this.quality.isMobile ? 32 : 56), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.065;
    floor.receiveShadow = true;
    this.group.add(floor);
  }

  private buildArcaneRuneRing(): void {
    const ringGeo = new THREE.RingGeometry(1.78, 2.66, this.quality.isMobile ? 48 : 80, 1);
    ringGeo.rotateX(-Math.PI / 2);

    const mat = new THREE.ShaderMaterial({
      uniforms: this.runeUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec3 vLocalPos;
        void main() {
          vLocalPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uPulseStrength;
        varying vec3 vLocalPos;

        void main() {
          float r = length(vLocalPos.xz);
          float ang = atan(vLocalPos.z, vLocalPos.x);

          // Double fine concentric circles
          float outerLine = smoothstep(0.016, 0.002, abs(r - 2.55));
          float innerLine = smoothstep(0.014, 0.002, abs(r - 2.12));
          float midCircle = smoothstep(0.01, 0.001, abs(r - 2.34));

          // Celestial degree ticks rotating gently
          float tickAng = ang + uTime * 0.08;
          float ticks = smoothstep(0.84, 0.99, cos(tickAng * 36.0))
                      * smoothstep(0.06, 0.01, abs(r - 2.45));

          // Larger arcane diamond glyphs around the ring
          float glyphAng = ang - uTime * 0.05;
          float sector = fract(glyphAng / (6.2831853 / 12.0)) - 0.5;
          float glyph = smoothstep(0.065, 0.01, abs(sector) * 1.4 + abs(r - 2.23) * 1.8);

          // Flowing light arc wave
          float arcWave = 0.55 + 0.45 * sin(ang * 3.0 - uTime * 1.15);

          float pattern = (outerLine + innerLine * 0.75 + midCircle * 0.45 + ticks * 0.9 + glyph * 0.85) * arcWave;
          float boost = 1.0 + uPulseStrength * 1.25;
          vec3 col = mix(uColor, vec3(1.0, 0.88, 0.65), glyph * 0.35 + uPulseStrength * 0.3);
          gl_FragColor = vec4(col * pattern * 1.25 * boost, clamp(pattern * 0.72 * boost, 0.0, 0.95));
        }
      `
    });

    const ringMesh = new THREE.Mesh(ringGeo, mat);
    ringMesh.position.y = PEDESTAL_TOP_Y + 0.004;
    this.fxGroup.add(ringMesh);
  }

  private buildCrystalClusters(): void {
    const clusterLocations = [
      { x: -1.42, z: 1.08, scale: 1.0, rot: 0.4 },
      { x: 1.62, z: 0.95, scale: 0.85, rot: -0.9 },
      { x: -1.78, z: -0.92, scale: 0.92, rot: 2.1 },
      { x: 1.38, z: -1.48, scale: 0.78, rot: -2.3 }
    ];

    this.crystalMaterial = this.quality.isMobile
      ? new THREE.MeshStandardMaterial({
          color: 0x9b54ff,
          metalness: 0.22,
          roughness: 0.14,
          emissive: new THREE.Color(0x6c24cc),
          emissiveIntensity: 0.48
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0x9b54ff,
          metalness: 0.08,
          roughness: 0.09,
          clearcoat: 1.0,
          iridescence: this.quality.enableTreeIridescence ? 0.95 : 0.0,
          iridescenceIOR: 1.54,
          emissive: new THREE.Color(0x6c24cc),
          emissiveIntensity: 0.48
        });

    for (const loc of clusterLocations) {
      const cluster = new THREE.Group();
      cluster.position.set(loc.x, PEDESTAL_TOP_Y - 0.02, loc.z);
      cluster.rotation.y = loc.rot;
      cluster.scale.setScalar(loc.scale);

      const shards = [
        { h: 0.42, r: 0.09, tiltX: 0.12, tiltZ: -0.1, dx: 0, dz: 0 },
        { h: 0.30, r: 0.072, tiltX: -0.28, tiltZ: 0.24, dx: 0.09, dz: 0.06 },
        { h: 0.25, r: 0.065, tiltX: 0.26, tiltZ: 0.32, dx: -0.08, dz: 0.05 },
        { h: 0.19, r: 0.052, tiltX: -0.18, tiltZ: -0.34, dx: 0.03, dz: -0.08 }
      ];

      for (const s of shards) {
        const shardGroup = new THREE.Group();
        shardGroup.position.set(s.dx, 0, s.dz);
        shardGroup.rotation.set(s.tiltX, 0, s.tiltZ);

        const shaftGeo = new THREE.CylinderGeometry(s.r * 0.86, s.r, s.h * 0.72, 6);
        const tipGeo = new THREE.ConeGeometry(s.r * 0.86, s.h * 0.34, 6);

        const shaft = new THREE.Mesh(shaftGeo, this.crystalMaterial);
        shaft.position.y = s.h * 0.36;
        shaft.castShadow = true;
        shaft.receiveShadow = true;

        const tip = new THREE.Mesh(tipGeo, this.crystalMaterial);
        tip.position.y = s.h * 0.72 + s.h * 0.17;
        tip.castShadow = true;

        shardGroup.add(shaft, tip);
        cluster.add(shardGroup);
      }

      this.group.add(cluster);
    }
  }

  private generateGiftSlots(): void {
    // 14 collision-free slots in two concentric rings around the trunk, avoiding crystals
    const innerAngles = [0.25, 1.35, 2.55, 3.75, 4.95];
    for (let i = 0; i < innerAngles.length; i++) {
      const a = innerAngles[i];
      const r = 0.88 + (i % 2) * 0.18;
      this.giftSlots.push({
        x: Math.cos(a) * r,
        z: Math.sin(a) * r,
        rotY: a + (i % 2 ? 0.45 : -0.35),
        scale: 0.94 + (i % 3) * 0.08
      });
    }

    const outerAngles = [0.05, 0.72, 1.48, 2.15, 2.95, 3.55, 4.25, 4.88, 5.58];
    for (let i = 0; i < outerAngles.length; i++) {
      const a = outerAngles[i];
      const r = 1.62 + (i % 2) * 0.24;
      this.giftSlots.push({
        x: Math.cos(a) * r,
        z: Math.sin(a) * r,
        rotY: a * 1.3,
        scale: 0.88 + (i % 3) * 0.1
      });
    }
  }

  public addGift(data: GiftData, animate = true): THREE.Vector3 | null {
    if (this.hasGift(data.id)) return null;

    let slotIndex: number;
    if (this.animatedGifts.length >= this.giftSlots.length) {
      const oldest = this.animatedGifts.shift()!;
      this.disposeGiftGeometries(oldest.group);
      this.giftsGroup.remove(oldest.group);
      slotIndex = oldest.slotIndex;
    } else {
      slotIndex = this.animatedGifts.length;
    }

    const idx = slotIndex;
    const slot = this.giftSlots[slotIndex];
    const pal = GIFT_PALETTES[data.style] ?? GIFT_PALETTES.amatista;

    const w = (0.34 + (idx % 3) * 0.05) * slot.scale;
    const h = (0.26 + ((idx + 1) % 3) * 0.055) * slot.scale;
    const d = (0.32 + ((idx + 2) % 2) * 0.06) * slot.scale;

    const giftGroup = new THREE.Group();
    giftGroup.position.set(slot.x, PEDESTAL_TOP_Y, slot.z);
    giftGroup.rotation.y = slot.rotY;
    giftGroup.userData.giftData = data;

    let boxMat = this.giftBoxMats.get(data.style);
    if (!boxMat) {
      boxMat = this.quality.isMobile
        ? new THREE.MeshStandardMaterial({
            color: pal.boxColor,
            roughness: pal.roughness,
            metalness: 0.16
          })
        : new THREE.MeshPhysicalMaterial({
            color: pal.boxColor,
            roughness: pal.roughness,
            metalness: 0.12,
            clearcoat: 0.4,
            sheen: this.quality.enableTreeSheen ? 0.85 : 0.0,
            sheenRoughness: 0.35,
            sheenColor: new THREE.Color(pal.sheenColor)
          });
      this.giftBoxMats.set(data.style, boxMat);
    }

    let ribbonMat = this.giftRibbonMats.get(data.style);
    if (!ribbonMat) {
      ribbonMat = new THREE.MeshStandardMaterial({
        color: pal.ribbonColor,
        metalness: 0.82,
        roughness: 0.22
      });
      this.giftRibbonMats.set(data.style, ribbonMat);
    }

    const boxGeo = new THREE.BoxGeometry(w, h, d);
    const boxMesh = new THREE.Mesh(boxGeo, boxMat);
    boxMesh.position.y = h * 0.5;
    boxMesh.castShadow = true;
    boxMesh.receiveShadow = true;
    boxMesh.userData.giftData = data;
    giftGroup.add(boxMesh);

    // Subtle lid overhang
    const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.024, h * 0.22, d + 0.024), boxMat);
    lidMesh.position.y = h * 0.91;
    lidMesh.castShadow = true;
    lidMesh.receiveShadow = true;
    lidMesh.userData.giftData = data;
    giftGroup.add(lidMesh);

    // Crossed ribbons
    const ribA = new THREE.Mesh(new THREE.BoxGeometry(w + 0.032, h + 0.015, 0.055), ribbonMat);
    ribA.position.y = h * 0.51;
    ribA.userData.giftData = data;
    giftGroup.add(ribA);

    const ribB = new THREE.Mesh(new THREE.BoxGeometry(0.055, h + 0.015, d + 0.032), ribbonMat);
    ribB.position.y = h * 0.51;
    ribB.userData.giftData = data;
    giftGroup.add(ribB);

    // Sculpted bow loops on top (shared geometries)
    const bowGroup = new THREE.Group();
    bowGroup.position.y = h * 1.03;
    for (let k = 0; k < 4; k++) {
      const loop = new THREE.Mesh(this.bowLoopGeo, ribbonMat);
      const a = (k * Math.PI) / 2 + Math.PI / 4;
      loop.rotation.y = a;
      loop.rotation.x = Math.PI * 0.35;
      loop.position.set(Math.cos(a) * 0.032, 0.022, Math.sin(a) * 0.032);
      loop.userData.giftData = data;
      bowGroup.add(loop);
    }
    const knot = new THREE.Mesh(this.bowKnotGeo, ribbonMat);
    knot.position.y = 0.02;
    knot.userData.giftData = data;
    bowGroup.add(knot);
    giftGroup.add(bowGroup);

    this.giftsGroup.add(giftGroup);

    this.animatedGifts.push({
      group: giftGroup,
      data,
      slotIndex,
      baseY: PEDESTAL_TOP_Y,
      animAge: 0,
      animDuration: 0.72,
      isDropping: animate
    });

    if (animate) {
      giftGroup.position.y = PEDESTAL_TOP_Y + 1.85;
      giftGroup.scale.setScalar(0.55);
    }

    return new THREE.Vector3(slot.x, PEDESTAL_TOP_Y + h * 0.7, slot.z);
  }
}
