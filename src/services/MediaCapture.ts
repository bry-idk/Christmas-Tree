export interface CaptureResult {
  filename: string;
  width: number;
  height: number;
  mimeType: string;
}

export interface VideoRenderProgress {
  frame: number;
  totalFrames: number;
  percent: number;
  width: number;
  height: number;
}

export interface RenderVideoOptions {
  sourceCanvas: HTMLCanvasElement;
  durationSeconds?: number;
  fps?: number;
  maxTextureSize?: number;
  includeOverlay?: boolean;
  signal?: AbortSignal;
  renderFrameAt: (
    timeSeconds: number,
    deltaSeconds: number,
    width: number,
    height: number,
    copyNow: () => void
  ) => void;
  onProgress?: (progress: VideoRenderProgress) => void;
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

export function drawCover9x16(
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

export function drawSignatureOverlay(
  ctx: CanvasRenderingContext2D,
  outW: number,
  outH: number
): void {
  // Subtle top twilight gradient so editorial serif typography reads crisply over aurora/god-rays
  const topGrad = ctx.createLinearGradient(0, 0, 0, outH * 0.34);
  topGrad.addColorStop(0, 'rgba(7, 2, 18, 0.68)');
  topGrad.addColorStop(0.58, 'rgba(7, 2, 18, 0.30)');
  topGrad.addColorStop(1, 'rgba(7, 2, 18, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, outW, outH * 0.34);

  const marginX = Math.round(outW * 0.072);
  const brandSize = Math.round(outW * 0.048);
  const titleSize = Math.round(outW * 0.122);
  const brandY = Math.round(outH * 0.044);
  const titleStartY = Math.round(outH * 0.084);
  const lineHeight = Math.round(titleSize * 0.94);

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(18, 5, 38, 0.78)';
  ctx.shadowBlur = Math.round(outW * 0.018);
  ctx.shadowOffsetY = Math.round(outW * 0.004);

  // Small italic serif brand mark ("Abeto")
  ctx.font = `italic 500 ${brandSize}px "Cormorant Garamond", Georgia, serif`;
  ctx.fillStyle = 'rgba(244, 232, 255, 0.90)';
  ctx.fillText('Abeto', marginX, brandY);

  // Large 2-line italic serif editorial title placed well above the star topper
  ctx.font = `italic 500 ${titleSize}px "Cormorant Garamond", Georgia, serif`;
  ctx.fillStyle = 'rgba(252, 248, 255, 0.98)';
  ctx.fillText('Arbol de', marginX, titleStartY);
  ctx.fillText('Bry :)', marginX, titleStartY + lineHeight);
  ctx.restore();
}

export async function ensureEditorialFontLoaded(): Promise<void> {
  if (!('fonts' in document)) return;
  try {
    await Promise.all([
      document.fonts.load('italic 500 72px "Cormorant Garamond"'),
      document.fonts.load('italic 500 180px "Cormorant Garamond"')
    ]);
  } catch {
    // Continue with fallback serif if font request fails offline
  }
}

export async function exportPhoto9x16(
  sourceCanvas: HTMLCanvasElement,
  isMobile: boolean,
  includeOverlay = true,
  renderPortrait?: (width: number, height: number, captureNow: () => void) => void
): Promise<CaptureResult> {
  if (includeOverlay) {
    await ensureEditorialFontLoaded();
  }

  const outW = isMobile ? 1080 : 1440;
  const outH = isMobile ? 1920 : 2560;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo preparar el lienzo de exportación.');
  }

  const copyFrame = () => {
    ctx.fillStyle = '#090314';
    ctx.fillRect(0, 0, outW, outH);
    drawCover9x16(ctx, sourceCanvas, outW, outH, 0.5);
    if (includeOverlay) {
      drawSignatureOverlay(ctx, outW, outH);
    }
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
        const suffix = includeOverlay ? '' : '-clean';
        const filename = `arbol-de-bry-9x16${suffix}-${stamp}.png`;
        triggerDownload(blob, filename);
        resolve({ filename, width: outW, height: outH, mimeType: 'image/png' });
      },
      'image/png',
      1.0
    );
  });
}

function pickFallbackMimeType(): { mimeType: string; ext: string } | null {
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
      // ignore
    }
  }
  return null;
}

async function pickWebCodecsConfig(
  maxTextureSize: number,
  fps: number
): Promise<{ width: number; height: number; config: VideoEncoderConfig } | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }

  // Try true 2K 9:16 (1440x2560) first, gracefully falling back to 1080x1920 only if hardware caps codec level
  const sizeOptions: Array<{ w: number; h: number; bitrate: number }> = [];
  if (maxTextureSize >= 2560) {
    sizeOptions.push({ w: 1440, h: 2560, bitrate: 20_000_000 });
  }
  if (maxTextureSize >= 1920) {
    sizeOptions.push({ w: 1080, h: 1920, bitrate: 12_000_000 });
  }

  const codecs = [
    'avc1.640033', // High 5.1 (4K)
    'avc1.4d0033', // Main 5.1
    'avc1.640032', // High 5.0 (2K vertical)
    'avc1.4d0032', // Main 5.0
    'avc1.64002a', // High 4.2 (1080p)
    'avc1.42002a'  // Baseline 4.2
  ];

  for (const sz of sizeOptions) {
    for (const codec of codecs) {
      const cfg: VideoEncoderConfig = {
        codec,
        width: sz.w,
        height: sz.h,
        bitrate: sz.bitrate,
        framerate: fps
      };
      try {
        const res = await VideoEncoder.isConfigSupported(cfg);
        if (res.supported) {
          return { width: sz.w, height: sz.h, config: res.config ?? cfg };
        }
      } catch {
        // try next codec/size
      }
    }
  }
  return null;
}

const nextTick = () => new Promise<void>((r) => window.setTimeout(r, 0));

export async function renderVideo2K9x16(opts: RenderVideoOptions): Promise<CaptureResult> {
  const includeOverlay = opts.includeOverlay !== false;
  if (includeOverlay) {
    await ensureEditorialFontLoaded();
  }

  const durationSeconds = opts.durationSeconds ?? 15;
  const fps = opts.fps ?? 30;
  const totalFrames = Math.round(durationSeconds * fps);
  const deltaSeconds = 1 / fps;
  const maxTex = opts.maxTextureSize ?? 4096;

  const wc = await pickWebCodecsConfig(maxTex, fps);
  const outW = wc ? wc.width : maxTex >= 2560 ? 1440 : 1080;
  const outH = wc ? wc.height : maxTex >= 2560 ? 2560 : 1920;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) {
    throw new Error('No se pudo preparar el lienzo de renderizado.');
  }

  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const suffix = includeOverlay ? '' : '-clean';

  // Primary path: Offline exact-FPS H.264 MP4 via WebCodecs + mp4-muxer (lazy loaded!)
  if (wc) {
    const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width: outW,
        height: outH,
        frameRate: fps
      },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset'
    });

    let encodeError: Error | null = null;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        encodeError = err instanceof Error ? err : new Error(String(err));
      }
    });

    encoder.configure(wc.config);

    try {
      for (let i = 0; i < totalFrames; i++) {
        if (opts.signal?.aborted) {
          throw new DOMException('Render cancelado', 'AbortError');
        }
        if (encodeError) throw encodeError;

        // Backpressure so mobile memory never spikes
        while (encoder.encodeQueueSize > 4) {
          await nextTick();
          if (opts.signal?.aborted) {
            throw new DOMException('Render cancelado', 'AbortError');
          }
          if (encodeError) throw encodeError;
        }

        const timeSeconds = i * deltaSeconds;
        opts.renderFrameAt(timeSeconds, deltaSeconds, outW, outH, () => {
          outCtx.fillStyle = '#090314';
          outCtx.fillRect(0, 0, outW, outH);
          drawCover9x16(outCtx, opts.sourceCanvas, outW, outH, 0.5);
          if (includeOverlay) {
            drawSignatureOverlay(outCtx, outW, outH);
          }
        });

        const timestampUs = Math.round((i * 1_000_000) / fps);
        const frameDurationUs = Math.round(1_000_000 / fps);
        const videoFrame = new VideoFrame(outCanvas, {
          timestamp: timestampUs,
          duration: frameDurationUs
        });

        try {
          encoder.encode(videoFrame, { keyFrame: i % (fps * 2) === 0 });
        } finally {
          videoFrame.close();
        }

        opts.onProgress?.({
          frame: i + 1,
          totalFrames,
          percent: Math.round(((i + 1) / totalFrames) * 100),
          width: outW,
          height: outH
        });

        // Yield to keep progress bar & Cancel button responsive
        await nextTick();
      }

      await encoder.flush();
      if (encodeError) throw encodeError;
      muxer.finalize();

      const blob = new Blob([target.buffer], { type: 'video/mp4' });
      const filename = `arbol-de-bry-2k${suffix}-${outW}x${outH}-${stamp}.mp4`;
      triggerDownload(blob, filename);
      return { filename, width: outW, height: outH, mimeType: 'video/mp4' };
    } finally {
      if (encoder.state !== 'closed') {
        try {
          encoder.close();
        } catch {
          // ignore
        }
      }
    }
  }

  // Fallback path for browsers without WebCodecs: MediaRecorder at 2K
  const fallbackMime = pickFallbackMimeType();
  if (!fallbackMime || typeof outCanvas.captureStream !== 'function') {
    throw new Error('Tu navegador no soporta renderizado de video 2K.');
  }

  const stream = outCanvas.captureStream(0);
  const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
  const recorder = new MediaRecorder(stream, {
    mimeType: fallbackMime.mimeType,
    videoBitsPerSecond: 16_000_000
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  recorder.start(250);
  try {
    for (let i = 0; i < totalFrames; i++) {
      if (opts.signal?.aborted) {
        throw new DOMException('Render cancelado', 'AbortError');
      }
      const timeSeconds = i * deltaSeconds;
      opts.renderFrameAt(timeSeconds, deltaSeconds, outW, outH, () => {
        outCtx.fillStyle = '#090314';
        outCtx.fillRect(0, 0, outW, outH);
        drawCover9x16(outCtx, opts.sourceCanvas, outW, outH, 0.5);
        if (includeOverlay) {
          drawSignatureOverlay(outCtx, outW, outH);
        }
      });
      if (typeof track.requestFrame === 'function') {
        track.requestFrame();
      }
      opts.onProgress?.({
        frame: i + 1,
        totalFrames,
        percent: Math.round(((i + 1) / totalFrames) * 100),
        width: outW,
        height: outH
      });
      await new Promise<void>((r) => window.setTimeout(r, Math.round(1000 / fps)));
    }
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    if (recorder.state !== 'inactive') recorder.stop();
    throw err;
  }

  return new Promise<CaptureResult>((resolve, reject) => {
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: fallbackMime.mimeType });
      if (blob.size === 0) {
        reject(new Error('No se pudo generar el video.'));
        return;
      }
      const filename = `arbol-de-bry-2k${suffix}-${outW}x${outH}-${stamp}.${fallbackMime.ext}`;
      triggerDownload(blob, filename);
      resolve({ filename, width: outW, height: outH, mimeType: fallbackMime.mimeType });
    };
    recorder.stop();
  });
}
