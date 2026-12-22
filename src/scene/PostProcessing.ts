import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { QualityProfile } from './Quality';

const FinalAtmosphereShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.36 },
    uChromatic: { value: 0.00075 },
    uContrast: { value: 1.0 },
    uSaturation: { value: 1.0 }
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
    uniform float uContrast;
    uniform float uSaturation;
    varying vec2 vUv;

    float ign(vec2 p) {
      return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);

      // Subtle edge-only chromatic aberration (skipped when uChromatic == 0)
      vec3 col;
      if (uChromatic > 0.00001) {
        vec2 shift = centered * dist * uChromatic;
        col = vec3(
          texture2D(tDiffuse, vUv + shift).r,
          texture2D(tDiffuse, vUv).g,
          texture2D(tDiffuse, vUv - shift).b
        );
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      // Render-only cinema contrast & jewel saturation lift (no-op at 1.0 / 1.0 live)
      if (uContrast > 1.001 || uSaturation > 1.001) {
        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(luma), col, uSaturation);
        col = max(vec3(0.0), (col - 0.5) * uContrast + 0.5);
      }

      // Gentle twilight vignette keeping center crisp and luminous
      float vig = 1.0 - smoothstep(0.42, 0.92, dist) * uVignette;
      col *= vig;

      // Trig-free Interleaved Gradient Noise dither to prevent dark gradient banding
      col += (ign(gl_FragCoord.xy) - 0.5) * 0.0025;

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

  private readonly renderer: THREE.WebGLRenderer;
  private readonly fxGroups: THREE.Object3D[];
  private readonly prevFxVis: boolean[];
  private readonly quality: QualityProfile;
  private gtaoEnabled: boolean;
  private gtaoDebugAO = false;
  private renderFullRes = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    fxGroups: THREE.Object3D[],
    width: number,
    height: number,
    quality: QualityProfile
  ) {
    this.renderer = renderer;
    this.fxGroups = fxGroups;
    this.prevFxVis = new Array<boolean>(fxGroups.length);
    this.quality = quality;
    this.gtaoEnabled = quality.enableGTAOByDefault;

    const pr = renderer.getPixelRatio();
    const bufW = Math.max(1, Math.floor(width * pr));
    const bufH = Math.max(1, Math.floor(height * pr));

    const samples = renderer.capabilities.isWebGL2 ? quality.useMSAA : 0;
    const rt = new THREE.WebGLRenderTarget(bufW, bufH, {
      type: THREE.HalfFloatType,
      samples
    });

    this.composer = new EffectComposer(renderer, rt);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(width, height);

    const renderPass = new RenderPass(scene, camera);
    this.composer.addPass(renderPass);

    const gtaoW = Math.max(1, Math.floor(bufW * quality.gtaoScale));
    const gtaoH = Math.max(1, Math.floor(bufH * quality.gtaoScale));
    this.gtaoPass = new GTAOPass(scene, camera, gtaoW, gtaoH);
    this.gtaoPass.updateGtaoMaterial({
      radius: 0.36,
      distanceExponent: 1.5,
      thickness: 1.0,
      scale: 1.18,
      samples: quality.gtaoSamples,
      distanceFallOff: 1.0
    });
    this.gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 4,
      radiusExponent: 2,
      rings: quality.gtaoPdRings,
      samples: quality.gtaoPdSamples
    });
    this.gtaoPass.blendIntensity = 0.85;
    this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    this.gtaoPass.enabled = this.gtaoEnabled;

    // Exclude transparent / additive / skyDome fxGroups during GTAO pre-pass & output (zero GC per frame)
    const originalGtaoRender = this.gtaoPass.render.bind(this.gtaoPass);
    this.gtaoPass.render = (ren, writeBuffer, readBuffer, deltaTime, maskActive) => {
      for (let i = 0; i < this.fxGroups.length; i++) {
        this.prevFxVis[i] = this.fxGroups[i].visible;
        this.fxGroups[i].visible = false;
      }
      try {
        originalGtaoRender(ren, writeBuffer, readBuffer, deltaTime, maskActive);
      } finally {
        for (let i = 0; i < this.fxGroups.length; i++) {
          this.fxGroups[i].visible = this.prevFxVis[i];
        }
      }
    };
    this.composer.addPass(this.gtaoPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(bufW * quality.bloomScale)), Math.max(1, Math.floor(bufH * quality.bloomScale))),
      0.38, // strength (tight crisp glow, zero milky haze)
      0.52, // radius
      0.88  // threshold (selective HDR bloom)
    );
    this.composer.addPass(this.bloomPass);

    // Re-apply scaled pass sizes because EffectComposer.addPass resets them to full buffer size
    this.applyScaledPassSizes(width, height, pr);

    this.atmospherePass = new ShaderPass(FinalAtmosphereShader);
    this.atmospherePass.uniforms.uChromatic.value = quality.enableChromatic ? 0.00075 : 0.0;
    this.composer.addPass(this.atmospherePass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  public isGTAOEnabled(): boolean {
    return this.gtaoEnabled;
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

  public addTemporaryFxGroup(group: THREE.Object3D): void {
    this.fxGroups.push(group);
    this.prevFxVis.push(group.visible);
  }

  public removeTemporaryFxGroup(group: THREE.Object3D): void {
    const idx = this.fxGroups.indexOf(group);
    if (idx !== -1) {
      this.fxGroups.splice(idx, 1);
      this.prevFxVis.splice(idx, 1);
    }
  }

  public snapshotState(): {
    gtaoEnabled: boolean;
    gtaoDebugAO: boolean;
    gtaoIntensity: number;
    bloomEnabled: boolean;
    bloomStrength: number;
    bloomRadius: number;
    bloomThreshold: number;
    atmosphereEnabled: boolean;
    chromatic: number;
    vignette: number;
    contrast: number;
    saturation: number;
    samples: number;
  } {
    return {
      gtaoEnabled: this.gtaoEnabled,
      gtaoDebugAO: this.gtaoDebugAO,
      gtaoIntensity: this.gtaoPass.blendIntensity,
      bloomEnabled: this.bloomPass.enabled,
      bloomStrength: this.bloomPass.strength,
      bloomRadius: this.bloomPass.radius,
      bloomThreshold: this.bloomPass.threshold,
      atmosphereEnabled: this.atmospherePass.enabled,
      chromatic: this.atmospherePass.uniforms.uChromatic.value as number,
      vignette: this.atmospherePass.uniforms.uVignette.value as number,
      contrast: this.atmospherePass.uniforms.uContrast.value as number,
      saturation: this.atmospherePass.uniforms.uSaturation.value as number,
      samples: this.composer.renderTarget1.samples
    };
  }

  public applyMaxRenderQuality(): void {
    this.renderFullRes = true;
    // Enable true 4x MSAA on WebGL2 composer render targets strictly during offline render
    if (this.renderer.capabilities.isWebGL2) {
      const targetSamples = Math.min(4, this.renderer.capabilities.maxSamples || 4);
      if (this.composer.renderTarget1.samples !== targetSamples) {
        this.composer.renderTarget1.samples = targetSamples;
        this.composer.renderTarget1.dispose();
        this.composer.renderTarget2.samples = targetSamples;
        this.composer.renderTarget2.dispose();
      }
    }

    this.gtaoDebugAO = false;
    this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    this.gtaoPass.enabled = true;
    this.gtaoPass.blendIntensity = Math.max(0.95, this.gtaoPass.blendIntensity);
    // Cinema-grade 32-sample GTAO & 16-sample 2-ring Poisson denoise strictly for offline render
    this.gtaoPass.updateGtaoMaterial({
      radius: 0.42,
      distanceExponent: 1.5,
      thickness: 1.05,
      scale: 1.22,
      samples: 32,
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
    this.bloomPass.enabled = true;
    this.bloomPass.strength = Math.max(0.48, this.bloomPass.strength);
    this.bloomPass.radius = 0.62;
    this.bloomPass.threshold = 0.80;
    this.atmospherePass.enabled = true;
    this.atmospherePass.uniforms.uChromatic.value = 0.00095;
    this.atmospherePass.uniforms.uVignette.value = 0.42;
    this.atmospherePass.uniforms.uContrast.value = 1.07;
    this.atmospherePass.uniforms.uSaturation.value = 1.09;
  }

  public restoreState(state: {
    gtaoEnabled: boolean;
    gtaoDebugAO: boolean;
    gtaoIntensity: number;
    bloomEnabled: boolean;
    bloomStrength: number;
    bloomRadius: number;
    bloomThreshold: number;
    atmosphereEnabled: boolean;
    chromatic: number;
    vignette: number;
    contrast: number;
    saturation: number;
    samples: number;
  }): void {
    this.renderFullRes = false;
    if (this.composer.renderTarget1.samples !== state.samples) {
      this.composer.renderTarget1.samples = state.samples;
      this.composer.renderTarget1.dispose();
      this.composer.renderTarget2.samples = state.samples;
      this.composer.renderTarget2.dispose();
    }

    this.gtaoEnabled = state.gtaoEnabled;
    this.gtaoDebugAO = state.gtaoDebugAO;
    this.gtaoPass.enabled = state.gtaoEnabled || state.gtaoDebugAO;
    this.gtaoPass.blendIntensity = state.gtaoIntensity;
    this.gtaoPass.updateGtaoMaterial({
      radius: 0.36,
      distanceExponent: 1.5,
      thickness: 1.0,
      scale: 1.18,
      samples: this.quality.gtaoSamples,
      distanceFallOff: 1.0
    });
    this.gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 4,
      radiusExponent: 2,
      rings: this.quality.gtaoPdRings,
      samples: this.quality.gtaoPdSamples
    });
    this.bloomPass.enabled = state.bloomEnabled;
    this.bloomPass.strength = state.bloomStrength;
    this.bloomPass.radius = state.bloomRadius;
    this.bloomPass.threshold = state.bloomThreshold;
    this.atmospherePass.enabled = state.atmosphereEnabled;
    this.atmospherePass.uniforms.uChromatic.value = state.chromatic;
    this.atmospherePass.uniforms.uVignette.value = state.vignette;
    this.atmospherePass.uniforms.uContrast.value = state.contrast;
    this.atmospherePass.uniforms.uSaturation.value = state.saturation;
    this.syncGtaoOutputMode();
  }

  private applyScaledPassSizes(width: number, height: number, pixelRatio: number): void {
    const bufW = Math.max(1, Math.floor(width * pixelRatio));
    const bufH = Math.max(1, Math.floor(height * pixelRatio));
    const gtaoScale = this.renderFullRes ? 1.0 : this.quality.gtaoScale;
    const bloomScale = this.renderFullRes ? 1.0 : this.quality.bloomScale;
    const gtaoW = Math.max(1, Math.floor(bufW * gtaoScale));
    const gtaoH = Math.max(1, Math.floor(bufH * gtaoScale));
    this.gtaoPass.setSize(gtaoW, gtaoH);
    const bloomW = Math.max(1, Math.floor(bufW * bloomScale));
    const bloomH = Math.max(1, Math.floor(bufH * bloomScale));
    this.bloomPass.setSize(bloomW, bloomH);
  }

  public resize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.applyScaledPassSizes(width, height, pixelRatio);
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
