import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MOODS, MoodConfig, MoodId } from './Moods';
import type { QualityProfile } from './Quality';

export class SceneManager {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;
  public readonly fog: THREE.FogExp2;

  public readonly keyLight: THREE.DirectionalLight;
  public readonly rimLight: THREE.DirectionalLight;
  public readonly fillLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly starPointLight: THREE.PointLight;
  public readonly canopyLights: THREE.PointLight[] = [];

  private envRenderTarget: THREE.WebGLRenderTarget;
  private baseFogDensity: number = MOODS.amatista.fogDensity;
  private fogMultiplier = 1.8;
  private lastFramingKey: 'portrait' | 'tablet' | 'desktop';
  private readonly quality: QualityProfile;

  constructor(canvas: HTMLCanvasElement, quality: QualityProfile) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !quality.isMobile && quality.useMSAA === 0,
      powerPreference: 'high-performance',
      stencil: false
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxPixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = quality.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(MOODS.amatista.fogColor.getHex(), MOODS.amatista.fogDensity * this.fogMultiplier);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 100);
    const framing = this.getCameraFraming(window.innerWidth, window.innerHeight);
    this.lastFramingKey = framing.key;
    this.camera.position.set(framing.targetX, framing.camY, framing.distance);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(framing.targetX, framing.targetY, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.minDistance = 4.6;
    this.controls.maxDistance = 18.5;
    this.controls.minPolarAngle = 0.36;
    this.controls.maxPolarAngle = Math.PI * 0.51;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.48;
    this.controls.update();

    this.envRenderTarget = this.buildProceduralEnvironment();
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.62;

    // Key light (sculpted upper-front-left studio key for crisp shadows & velvety contrast)
    this.keyLight = new THREE.DirectionalLight(0xfff1dc, 2.25);
    this.keyLight.position.set(6.2, 10.2, 5.8);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    this.keyLight.shadow.camera.left = -4.2;
    this.keyLight.shadow.camera.right = 4.2;
    this.keyLight.shadow.camera.top = 5.8;
    this.keyLight.shadow.camera.bottom = -1.2;
    this.keyLight.shadow.camera.near = 1.5;
    this.keyLight.shadow.camera.far = 22.0;
    this.keyLight.shadow.bias = -0.00025;
    this.keyLight.shadow.normalBias = 0.022;
    this.keyLight.shadow.radius = quality.softShadows ? 2.6 : 1.8;
    this.scene.add(this.keyLight);

    // Back-left luminous rim light for crisp silhouette separation
    this.rimLight = new THREE.DirectionalLight(MOODS.amatista.rimLight, 2.2);
    this.rimLight.position.set(-6.4, 5.6, -5.8);
    this.scene.add(this.rimLight);

    // Subtle warm champagne fill so shadow side keeps deep velvety jewel tones
    this.fillLight = new THREE.DirectionalLight(0xffdcb0, 0.5);
    this.fillLight.position.set(4.8, 2.6, -3.8);
    this.scene.add(this.fillLight);

    // Atmospheric hemisphere fill kept restrained for strong contrast & overhangs
    this.hemiLight = new THREE.HemisphereLight(
      MOODS.amatista.hemiSky,
      0x10051f,
      0.52
    );
    this.scene.add(this.hemiLight);

    // Practical star topper light washing upper crown in warm gold
    this.starPointLight = new THREE.PointLight(0xffe4ad, 3.8, 9.5, 1.8);
    this.starPointLight.position.set(0, 4.95, 0);
    this.scene.add(this.starPointLight);

    // Dynamic orbiting canopy practical lights (royal violet/magenta tones, never muddy cyan)
    const canopyColors = [0xc26eff, 0xff6ee0, 0x8f6bff];
    const lightCount = Math.min(canopyColors.length, Math.max(0, quality.canopyLightCount));
    for (let i = 0; i < lightCount; i++) {
      const pLight = new THREE.PointLight(
        canopyColors[i],
        quality.isMobile ? 1.55 : 1.45,
        quality.isMobile ? 6.2 : 5.8,
        1.85
      );
      this.canopyLights.push(pLight);
      this.scene.add(pLight);
    }
  }

  private getCameraFraming(width: number, height: number): {
    key: 'portrait' | 'tablet' | 'desktop';
    targetX: number;
    targetY: number;
    camY: number;
    distance: number;
  } {
    const aspect = width / Math.max(1, height);
    if (aspect < 0.78) {
      // Portrait mobile: generous framing with clean breathing room above bottom HUD
      return {
        key: 'portrait',
        targetX: 0.0,
        targetY: 1.62,
        camY: 4.15,
        distance: 14.0
      };
    }
    if (width <= 900) {
      return {
        key: 'tablet',
        targetX: 0.0,
        targetY: 2.18,
        camY: 3.55,
        distance: 11.2
      };
    }
    // Frame tree subtly right-of-center on desktop so editorial typography on the left breathes cleanly
    return {
      key: 'desktop',
      targetX: -0.62,
      targetY: 2.32,
      camY: 3.25,
      distance: 9.8
    };
  }

  private buildProceduralEnvironment(): THREE.WebGLRenderTarget {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x0c051a);

    const addPanel = (
      colorHex: number,
      intensity: number,
      w: number,
      h: number,
      pos: [number, number, number],
      lookAt: [number, number, number] = [0, 0, 0]
    ) => {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(colorHex).multiplyScalar(intensity)
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.position.set(...pos);
      mesh.lookAt(...lookAt);
      envScene.add(mesh);
    };

    // Softbox studio panels for rich glossy reflections without washing out royal violet contrast
    addPanel(0xfff1dc, 3.4, 7.2, 8.8, [8, 9, 8]);
    addPanel(0xc88cff, 2.8, 7.8, 6.8, [-9, 5, 5]);
    addPanel(0xff74e0, 2.5, 6.4, 7.6, [-6, 6, -9]);
    addPanel(0x8e64f5, 1.9, 8.5, 4.8, [7, 4, -8]);
    addPanel(0xebd8ff, 2.2, 5.8, 5.8, [0, 12, 0], [0, 0, 0]);
    addPanel(0x165e36, 0.42, 12.0, 12.0, [0, -8, 0], [0, 0, 0]);

    const rt = pmrem.fromScene(envScene, 0.045);
    envScene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
    pmrem.dispose();
    return rt;
  }

  public setMood(moodId: MoodId): void {
    const mood: MoodConfig = MOODS[moodId];
    this.fog.color.copy(mood.fogColor);
    this.baseFogDensity = mood.fogDensity;
    this.fog.density = this.baseFogDensity * this.fogMultiplier;

    this.keyLight.color.copy(mood.keyLight);
    this.rimLight.color.copy(mood.rimLight);
    this.hemiLight.color.copy(mood.hemiSky);
    this.hemiLight.groundColor.copy(mood.hemiGround);
  }

  public setFogMultiplier(mult: number): void {
    this.fogMultiplier = mult;
    this.fog.density = this.baseFogDensity * this.fogMultiplier;
  }

  public requestShadowUpdate(): void {
    this.renderer.shadowMap.needsUpdate = true;
  }

  /**
   * Render-only ultra shadow & studio exposure boost (restored immediately on exit).
   */
  public setCinemaRenderLighting(enabled: boolean): void {
    const maxTex = this.renderer.capabilities.maxTextureSize || 2048;
    const targetShadowSize = enabled ? Math.min(4096, maxTex) : this.quality.shadowMapSize;

    if (this.keyLight.shadow.mapSize.x !== targetShadowSize) {
      this.keyLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
      if (this.keyLight.shadow.map) {
        this.keyLight.shadow.map.dispose();
        this.keyLight.shadow.map = null;
      }
    }

    this.renderer.shadowMap.type =
      enabled || this.quality.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.keyLight.shadow.radius = enabled ? 3.5 : this.quality.softShadows ? 2.6 : 1.8;
    this.renderer.toneMappingExposure = enabled ? 1.12 : 1.06;
    this.scene.environmentIntensity = enabled ? 0.74 : 0.62;
    this.keyLight.intensity = enabled ? 2.45 : 2.25;
    this.rimLight.intensity = enabled ? 2.55 : 2.2;
    this.requestShadowUpdate();
  }

  public update(elapsed: number): void {
    this.controls.update();

    // Gentle star shimmer
    this.starPointLight.intensity = 3.6 + Math.sin(elapsed * 2.6) * 0.42 + Math.sin(elapsed * 5.7) * 0.18;

    // Slowly orbit magical canopy fill lights around the tree
    for (let i = 0; i < this.canopyLights.length; i++) {
      const light = this.canopyLights[i];
      const angle = elapsed * (0.28 + i * 0.08) + (i * Math.PI * 2) / this.canopyLights.length;
      const y = 1.45 + i * 0.95 + Math.sin(elapsed * 0.9 + i) * 0.22;
      const radius = 2.15 - i * 0.3;
      light.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      light.intensity = 1.35 + Math.sin(elapsed * 1.7 + i * 2.1) * 0.3;
    }
  }

  public resize(width: number, height: number): void {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    const framing = this.getCameraFraming(width, height);
    if (framing.key !== this.lastFramingKey) {
      this.lastFramingKey = framing.key;
      const offset = this.camera.position.clone().sub(this.controls.target);
      const spherical = new THREE.Spherical().setFromVector3(offset);
      spherical.radius = framing.distance;
      this.controls.target.set(framing.targetX, framing.targetY, 0);
      offset.setFromSpherical(spherical);
      this.camera.position.copy(this.controls.target).add(offset);
      this.camera.position.y = Math.max(this.camera.position.y, framing.camY * 0.85);
      this.controls.update();
    }
  }

  public dispose(): void {
    this.envRenderTarget.dispose();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
