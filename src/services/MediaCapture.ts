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
  // Subtle top twilight gradient so editorial serif typography reads crisply over aurora/god-rays
  const topGrad = ctx.createLinearGradient(0, 0, 0, outH * 0.36);
  topGrad.addColorStop(0, 'rgba(7, 2, 18, 0.62)');
  topGrad.addColorStop(0.55, 'rgba(7, 2, 18, 0.28)');
  topGrad.addColorStop(1, 'rgba(7, 2, 18, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, outW, outH * 0.36);

  const marginX = Math.round(outW * 0.075);
  const brandSize = Math.round(outW * 0.056);
  const titleSize = Math.round(outW * 0.145);
  const brandY = Math.round(outH * 0.072);
  const titleStartY = Math.round(outH * 0.122);
  const lineHeight = Math.round(titleSize * 0.94);

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(18, 5, 38, 0.72)';
  ctx.shadowBlur = Math.round(outW * 0.018);
  ctx.shadowOffsetY = Math.round(outW * 0.004);

  // Small italic serif brand mark ("Abeto")
  ctx.font = `italic 500 ${brandSize}px "Cormorant Garamond", Georgia, serif`;
  ctx.fillStyle = 'rgba(244, 232, 255, 0.88)';
  ctx.fillText('Abeto', marginX, brandY);

  // Large 2-line italic serif editorial title
  ctx.font = `italic 500 ${titleSize}px "Cormorant Garamond", Georgia, serif`;
  ctx.fillStyle = 'rgba(252, 248, 255, 0.97)';
  ctx.fillText('Arbol de', marginX, titleStartY);
  ctx.fillText('Bry :)', marginX, titleStartY + lineHeight);
  ctx.restore();
}

async function ensureEditorialFontLoaded(): Promise<void> {
  if (!('fonts' in document)) return;
  try {
    await Promise.all([
      document.fonts.load('italic 500 64px "Cormorant Garamond"'),
      document.fonts.load('italic 500 160px "Cormorant Garamond"')
    ]);
  } catch {
    // Continue with fallback serif if font request fails offline
  }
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

export async function exportPhoto9x16(
  sourceCanvas: HTMLCanvasElement,
  isMobile: boolean,
  biasX = 0.5,
  renderPortrait?: (width: number, height: number, captureNow: () => void) => void
): Promise<CaptureResult> {
  await ensureEditorialFontLoaded();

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
