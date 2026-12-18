export interface CaptureResult {
  filename: string;
  width: number;
  height: number;
  mimeType: string;
}

const TARGET_RATIO = 9 / 16;

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 4000);
}

function drawCover9x16(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  outW: number,
  outH: number,
  biasX = 0.5
): void {
  const srcW = source.width;
  const srcH = source.height;
  if (srcW === 0 || srcH === 0) return;

  const srcAspect = srcW / srcH;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;

  if (srcAspect > TARGET_RATIO) {
    sw = srcH * TARGET_RATIO;
    sx = Math.max(0, Math.min(srcW - sw, (srcW - sw) * biasX));
  } else {
    sh = srcW / TARGET_RATIO;
    sy = Math.max(0, Math.min(srcH - sh, (srcH - sh) * 0.5));
  }

  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, outW, outH);
}

function drawSignatureOverlay(ctx: CanvasRenderingContext2D, outW: number, outH: number): void {
  const grad = ctx.createLinearGradient(0, outH * 0.78, 0, outH);
  grad.addColorStop(0, 'rgba(6, 2, 14, 0)');
  grad.addColorStop(1, 'rgba(6, 2, 14, 0.55)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, outH * 0.78, outW, outH * 0.22);

  const fontSize = Math.round(outW * 0.056);
  ctx.save();
  ctx.font = `600 ${fontSize}px Fraunces, Georgia, serif`;
  ctx.fillStyle = 'rgba(251, 245, 255, 0.92)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor = 'rgba(130, 62, 232, 0.55)';
  ctx.shadowBlur = Math.round(outW * 0.02);
  ctx.fillText('Arbol de Bry :)', outW / 2, outH - Math.round(outH * 0.048));
  ctx.restore();
}

function pickVideoMimeType(): { mimeType: string; ext: string } | null {
  if (typeof MediaRecorder === 'undefined') return null;

  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' }
  ];

  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
    } catch {
      // Ignore unsupported codec query errors
    }
  }
  return null;
}

export function canRecordVideo(): boolean {
  const probe = document.createElement('canvas');
  return typeof probe.captureStream === 'function' && pickVideoMimeType() !== null;
}

export function exportPhoto9x16(
  sourceCanvas: HTMLCanvasElement,
  isMobile: boolean,
  biasX = 0.5,
  renderPortrait?: (width: number, height: number, captureNow: () => void) => void
): Promise<CaptureResult> {
  const outW = isMobile ? 720 : 1080;
  const outH = isMobile ? 1280 : 1920;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) {
    return Promise.reject(new Error('No se pudo preparar el lienzo de exportación.'));
  }

  const copyFrame = () => {
    ctx.fillStyle = '#090314';
    ctx.fillRect(0, 0, outW, outH);
    drawCover9x16(ctx, sourceCanvas, outW, outH, renderPortrait ? 0.5 : biasX);
    drawSignatureOverlay(ctx, outW, outH);
  };

  if (renderPortrait) {
    renderPortrait(outW, outH, copyFrame);
  } else {
    copyFrame();
  }

  return new Promise((resolve, reject) => {
    outCanvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('No se pudo generar la imagen PNG.'));
          return;
        }
        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
        const filename = `arbol-de-bry-9x16-${stamp}.png`;
        triggerDownload(blob, filename);
        resolve({ filename, width: outW, height: outH, mimeType: 'image/png' });
      },
      'image/png',
      1.0
    );
  });
}

export class VideoRecorder9x16 {
  private readonly outCanvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private mimeInfo: { mimeType: string; ext: string } | null = null;
  private active = false;
  private biasX = 0.5;

  public readonly width: number;
  public readonly height: number;

  constructor(isMobile: boolean) {
    this.width = isMobile ? 720 : 1080;
    this.height = isMobile ? 1280 : 1920;
    this.outCanvas.width = this.width;
    this.outCanvas.height = this.height;
    const ctx = this.outCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo crear el lienzo de grabación.');
    }
    this.ctx = ctx;
  }

  public get isRecording(): boolean {
    return this.active;
  }

  public get elapsedSeconds(): number {
    return this.active ? Math.max(0, (performance.now() - this.startedAt) / 1000) : 0;
  }

  public start(sourceCanvas: HTMLCanvasElement, biasX = 0.5): void {
    if (this.active) return;
    if (typeof this.outCanvas.captureStream !== 'function') {
      throw new Error('Tu navegador no permite grabar video desde el canvas.');
    }
    const mimeInfo = pickVideoMimeType();
    if (!mimeInfo) {
      throw new Error('Tu navegador no soporta formatos de grabación de video.');
    }

    this.mimeInfo = mimeInfo;
    this.biasX = biasX;
    this.chunks = [];

    // Draw an initial frame immediately before starting capture stream
    this.captureFrame(sourceCanvas);

    this.stream = this.outCanvas.captureStream(30);
    this.recorder = new MediaRecorder(this.stream, {
      mimeType: mimeInfo.mimeType,
      videoBitsPerSecond: this.width >= 1080 ? 5_500_000 : 3_200_000
    });

    this.recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.chunks.push(ev.data);
      }
    };

    this.recorder.start(250);
    this.startedAt = performance.now();
    this.active = true;
  }

  public captureFrame(sourceCanvas: HTMLCanvasElement): void {
    this.ctx.fillStyle = '#090314';
    this.ctx.fillRect(0, 0, this.width, this.height);
    drawCover9x16(this.ctx, sourceCanvas, this.width, this.height, this.biasX);
    drawSignatureOverlay(this.ctx, this.width, this.height);
  }

  public stop(): Promise<CaptureResult | null> {
    if (!this.active || !this.recorder) return Promise.resolve(null);
    const recorder = this.recorder;
    const mimeInfo = this.mimeInfo ?? { mimeType: 'video/webm', ext: 'webm' };
    this.active = false;

    return new Promise((resolve) => {
      recorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: mimeInfo.mimeType });
        this.chunks = [];
        if (this.stream) {
          this.stream.getTracks().forEach((t) => t.stop());
          this.stream = null;
        }
        this.recorder = null;

        if (blob.size === 0) {
          resolve(null);
          return;
        }

        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
        const filename = `arbol-de-bry-9x16-${stamp}.${mimeInfo.ext}`;
        triggerDownload(blob, filename);
        resolve({
          filename,
          width: this.width,
          height: this.height,
          mimeType: mimeInfo.mimeType
        });
      };

      try {
        recorder.stop();
      } catch {
        resolve(null);
      }
    });
  }
}
