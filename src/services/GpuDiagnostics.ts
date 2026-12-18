export interface GpuDiagnosticsInfo {
  rendererLabel: string;
  webgpuAvailable: boolean;
  adapterSummary: string | null;
}

export async function probeGpuDiagnostics(isWebGL2: boolean): Promise<GpuDiagnosticsInfo> {
  const rendererLabel = isWebGL2 ? 'WebGL2' : 'WebGL';
  const nav = navigator as Navigator & {
    gpu?: {
      requestAdapter(): Promise<{
        info?: { description?: string; vendor?: string; architecture?: string };
      } | null>;
    };
  };

  if (!nav.gpu) {
    return {
      rendererLabel,
      webgpuAvailable: false,
      adapterSummary: null
    };
  }

  try {
    const adapter = await nav.gpu.requestAdapter();
    if (!adapter) {
      return {
        rendererLabel,
        webgpuAvailable: false,
        adapterSummary: null
      };
    }
    const info = adapter.info;
    const desc = [info?.vendor, info?.description || info?.architecture]
      .filter((s): s is string => Boolean(s && s.trim()))
      .join(' · ');
    return {
      rendererLabel,
      webgpuAvailable: true,
      adapterSummary: desc || 'Adaptador compatible'
    };
  } catch {
    return {
      rendererLabel,
      webgpuAvailable: false,
      adapterSummary: null
    };
  }
}

export class AdaptiveFramePacer {
  private accumTime = 0;
  private frames = 0;
  private adjustedDown = false;
  private currentScale = 1.0;

  /**
   * Tracks rolling FPS every ~1.2s and gently lowers pixel-ratio scale on struggling devices.
   * Returns a new scale (<= 1.0) only when it changes.
   */
  public tick(delta: number, isMobile: boolean): number | null {
    if (this.adjustedDown || delta <= 0) return null;
    this.accumTime += delta;
    this.frames += 1;

    if (this.accumTime < 1.2) return null;
    const fps = this.frames / this.accumTime;
    this.accumTime = 0;
    this.frames = 0;

    if (isMobile && fps < 28 && this.currentScale > 0.78) {
      this.currentScale = 0.78;
      this.adjustedDown = true;
      return this.currentScale;
    }

    if (!isMobile && fps < 30 && this.currentScale > 0.85) {
      this.currentScale = 0.85;
      this.adjustedDown = true;
      return this.currentScale;
    }

    return null;
  }
}
