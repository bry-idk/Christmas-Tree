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
  private fogMultiplier = 1.0;

  constructor(canvas: HTMLCanvasElement, quality: QualityProfile) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !quality.isMobile && quality.useMSAA === 0,
      powerPreference: 'high-performance',
      stencil: false
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxPixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = quality.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(MOODS.amatista.fogColor.getHex(), MOODS.amatista.fogDensity);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 100);
    // Frame tree subtly right-of-center on desktop so editorial typography on the left breathes cleanly
    const targetOffsetX = window.innerWidth > 900 ? -0.62 : 0.0;
    this.camera.position.set(targetOffsetX, 3.25, 9.8);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(targetOffsetX, 2.32, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.minDistance = 4.6;
    this.controls.maxDistance = 13.5;
    this.controls.minPolarAngle = 0.38;
    this.controls.maxPolarAngle = Math.PI * 0.515;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.48;
    this.controls.update();

    this.envRenderTarget = this.buildProceduralEnvironment();
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.95;

    // Key light (upper-front-left softbox studio key)
    this.keyLight = new THREE.DirectionalLight(MOODS.amatista.keyLight, 2.35);
    this.keyLight.position.set(5.5, 9.5, 6.5);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    this.keyLight.shadow.camera.left = -5.2;
    this.keyLight.shadow.camera.right = 5.2;
    this.keyLight.shadow.camera.top = 6.2;
    this.keyLight.shadow.camera.bottom = -2.2;
    this.keyLight.shadow.camera.near = 1.0;
    this.keyLight.shadow.camera.far = 24.0;
    this.keyLight.shadow.bias = -0.00035;
    this.keyLight.shadow.normalBias = 0.025;
    this.keyLight.shadow.radius = quality.softShadows ? 3.2 : 2.0;
    this.scene.add(this.keyLight);

    // Back-left magenta-violet rim light
    this.rimLight = new THREE.DirectionalLight(MOODS.amatista.rimLight, 1.85);
    this.rimLight.position.set(-6.0, 5.5, -5.5);
    this.scene.add(this.rimLight);

    // Warm champagne fill from lower-right-back
    this.fillLight = new THREE.DirectionalLight(0xffd7a8, 0.72);
    this.fillLight.position.set(4.5, 2.4, -4.0);
    this.scene.add(this.fillLight);

    // Soft atmospheric hemisphere fill
    this.hemiLight = new THREE.HemisphereLight(
      MOODS.amatista.hemiSky,
      MOODS.amatista.hemiGround,
      0.82
    );
    this.scene.add(this.hemiLight);

    // Practical star topper light
    this.starPointLight = new THREE.PointLight(0xffe2a3, 3.6, 8.5, 1.8);
    this.starPointLight.position.set(0, 4.95, 0);
    this.scene.add(this.starPointLight);

    // Dynamic orbiting canopy practical lights
    const canopyColors = [0xc26eff, 0xff6ee0, 0x997eff];
    const lightCount = Math.min(canopyColors.length, Math.max(0, quality.canopyLightCount));
    for (let i = 0; i < lightCount; i++) {
      const pLight = new THREE.PointLight(
        canopyColors[i],
        quality.isMobile ? 2.25 : 1.75,
        quality.isMobile ? 6.4 : 5.8,
        1.8
      );
      this.canopyLights.push(pLight);
      this.scene.add(pLight);
    }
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

    // Softbox studio panels for rich glossy reflections on baubles, clearcoat tiers, and crystal star
    addPanel(0xfff1dc, 3.4, 7.5, 9.0, [8, 9, 8]);
    addPanel(0xc88cff, 3.0, 8.0, 7.0, [-9, 5, 5]);
    addPanel(0xff74e0, 2.8, 6.5, 8.0, [-6, 6, -9]);
    addPanel(0x9b72ff, 2.2, 9.0, 5.0, [7, 4, -8]);
    addPanel(0xebd8ff, 2.4, 6.0, 6.0, [0, 12, 0], [0, 0, 0]);
    addPanel(0x28104a, 1.2, 16.0, 16.0, [0, -8, 0], [0, 0, 0]);

    const rt = pmrem.fromScene(envScene, 0.045);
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

  public update(elapsed: number): void {
    this.controls.update();

    // Gentle star shimmer
    this.starPointLight.intensity = 3.4 + Math.sin(elapsed * 2.6) * 0.4 + Math.sin(elapsed * 5.7) * 0.18;

    // Slowly orbit magical canopy fill lights around the tree
    for (let i = 0; i < this.canopyLights.length; i++) {
      const light = this.canopyLights[i];
      const angle = elapsed * (0.28 + i * 0.08) + (i * Math.PI * 2) / 3;
      const y = 1.45 + i * 0.95 + Math.sin(elapsed * 0.9 + i) * 0.22;
      const radius = 2.05 - i * 0.35;
      light.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      light.intensity = 1.45 + Math.sin(elapsed * 1.7 + i * 2.1) * 0.35;
    }
  }

  public resize(width: number, height: number): void {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    const desiredX = width > 900 ? -0.62 : 0.0;
    const dx = desiredX - this.controls.target.x;
    if (Math.abs(dx) > 0.01) {
      this.controls.target.x = desiredX;
      this.camera.position.x += dx;
    }
  }

  public dispose(): void {
    this.envRenderTarget.dispose();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
