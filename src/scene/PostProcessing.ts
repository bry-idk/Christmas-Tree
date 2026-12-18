import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const FinalAtmosphereShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.36 },
    uChromatic: { value: 0.00075 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    uniform float uChromatic;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);

      // Subtle edge-only chromatic aberration
      vec2 shift = centered * dist * uChromatic;
      float r = texture2D(tDiffuse, vUv + shift).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - shift).b;
      vec3 col = vec3(r, g, b);

      // Gentle twilight vignette keeping center crisp and luminous
      float vig = 1.0 - smoothstep(0.42, 0.92, dist) * uVignette;
      col *= vig;

      // Tiny linear dither to avoid dark gradient banding
      col += (rand(vUv * 512.0) - 0.5) * 0.0025;

      gl_FragColor = vec4(col, 1.0);
    }
  `
};

export class PostProcessingPipeline {
  public readonly composer: EffectComposer;
  public readonly gtaoPass: GTAOPass;
  public readonly bloomPass: UnrealBloomPass;
  public readonly atmospherePass: ShaderPass;
  public readonly outputPass: OutputPass;

  private readonly fxGroups: THREE.Object3D[];
  private gtaoEnabled = true;
  private gtaoDebugAO = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    fxGroups: THREE.Object3D[],
    width: number,
    height: number
  ) {
    this.fxGroups = fxGroups;
    const pr = renderer.getPixelRatio();
    const bufW = Math.max(1, Math.floor(width * pr));
    const bufH = Math.max(1, Math.floor(height * pr));

    const rt = new THREE.WebGLRenderTarget(bufW, bufH, {
      type: THREE.HalfFloatType,
      samples: 4
    });

    this.composer = new EffectComposer(renderer, rt);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(width, height);

    const renderPass = new RenderPass(scene, camera);
    this.composer.addPass(renderPass);

    this.gtaoPass = new GTAOPass(scene, camera, bufW, bufH);
    this.gtaoPass.updateGtaoMaterial({
      radius: 0.36,
      distanceExponent: 1.5,
      thickness: 1.0,
      scale: 1.18,
      samples: 16,
      distanceFallOff: 1.0
    });
    this.gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 4,
      radiusExponent: 2,
      rings: 2,
      samples: 16
    });
    this.gtaoPass.blendIntensity = 0.85;
    this.gtaoPass.output = GTAOPass.OUTPUT.Default;

    // Exclude transparent / additive / skyDome fxGroups during GTAO pre-pass & output
    const originalGtaoRender = this.gtaoPass.render.bind(this.gtaoPass);
    this.gtaoPass.render = (ren, writeBuffer, readBuffer, deltaTime, maskActive) => {
      const prevVis = this.fxGroups.map((g) => g.visible);
      for (const g of this.fxGroups) g.visible = false;
      try {
        originalGtaoRender(ren, writeBuffer, readBuffer, deltaTime, maskActive);
      } finally {
        for (let i = 0; i < this.fxGroups.length; i++) {
          this.fxGroups[i].visible = prevVis[i];
        }
      }
    };
    this.composer.addPass(this.gtaoPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.46, // strength
      0.58, // radius
      0.84  // threshold (selective HDR bloom)
    );
    this.composer.addPass(this.bloomPass);

    this.atmospherePass = new ShaderPass(FinalAtmosphereShader);
    this.composer.addPass(this.atmospherePass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  public setGTAOEnabled(enabled: boolean): void {
    this.gtaoEnabled = enabled;
    this.gtaoPass.enabled = enabled || this.gtaoDebugAO;
    this.syncGtaoOutputMode();
  }

  public setGTAOIntensity(intensity: number): void {
    this.gtaoPass.blendIntensity = intensity;
  }

  public setGTAODebugAO(debug: boolean): void {
    this.gtaoDebugAO = debug;
    this.gtaoPass.enabled = this.gtaoEnabled || debug;
    this.bloomPass.enabled = !debug;
    this.atmospherePass.enabled = !debug;
    this.syncGtaoOutputMode();
  }

  private syncGtaoOutputMode(): void {
    if (this.gtaoDebugAO) {
      this.gtaoPass.output = GTAOPass.OUTPUT.Denoise;
    } else {
      this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    }
  }

  public setBloomStrength(strength: number): void {
    this.bloomPass.strength = strength;
  }

  public resize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  public render(): void {
    this.composer.render();
  }

  public dispose(): void {
    this.gtaoPass.dispose();
    this.bloomPass.dispose();
    this.composer.dispose();
  }
}
