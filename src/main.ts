import './style.css';
import * as THREE from 'three';
import { SceneManager } from './scene/SceneManager';
import { MagicalTree } from './scene/MagicalTree';
import { GiftData, GiftStyleId, PedestalAndGifts } from './scene/PedestalAndGifts';
import { AtmosphereAndParticles } from './scene/AtmosphereAndParticles';
import { GlowingGrass } from './scene/GlowingGrass';
import { PostProcessingPipeline } from './scene/PostProcessing';
import { detectQualityProfile } from './scene/Quality';
import { MoodId } from './scene/Moods';
import { MagicAudio } from './audio/MagicAudio';
import { GiftService, StoredGift } from './services/GiftService';
import { AdaptiveFramePacer, probeGpuDiagnostics } from './services/GpuDiagnostics';
import { exportPhoto9x16, renderVideo2K9x16 } from './services/MediaCapture';

const STYLE_LABELS: Record<GiftStyleId, string> = {
  amatista: 'Amatista & Oro',
  oro: 'Perla & Lavanda',
  medianoche: 'Medianoche',
  rosa: 'Rosa Estelar'
};

const quality = detectQualityProfile();
const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
const sceneMgr = new SceneManager(canvas, quality);
const tree = new MagicalTree(quality);
const giftService = new GiftService();
const pedestal = new PedestalAndGifts(quality, false);
const atmosphere = new AtmosphereAndParticles(sceneMgr.renderer.getPixelRatio(), quality);
const grass = new GlowingGrass(quality, sceneMgr.fog.color, sceneMgr.fog.density);
const audio = new MagicAudio();

sceneMgr.scene.add(pedestal.group);
sceneMgr.scene.add(tree.group);
sceneMgr.scene.add(grass.fxGroup);
sceneMgr.scene.add(atmosphere.fxGroup);
sceneMgr.scene.add(tree.fxGroup);
sceneMgr.scene.add(pedestal.fxGroup);

const post = new PostProcessingPipeline(
  sceneMgr.renderer,
  sceneMgr.scene,
  sceneMgr.camera,
  [grass.fxGroup, atmosphere.fxGroup, tree.fxGroup, pedestal.fxGroup],
  window.innerWidth,
  window.innerHeight,
  quality
);

const allGifts: StoredGift[] = [];

// Raycasting for clicking gifts on pedestal
const raycaster = new THREE.Raycaster();
const pointerDownPos = new THREE.Vector2();
const raycastNdc = new THREE.Vector2();
const tooltipEl = document.getElementById('gift-tooltip')!;
const tooltipSenderEl = document.getElementById('tooltip-sender')!;
const tooltipMsgEl = document.getElementById('tooltip-msg')!;
let tooltipHideTimer: number | null = null;

function hideTooltip(): void {
  tooltipEl.classList.add('hidden');
  if (tooltipHideTimer !== null) {
    window.clearTimeout(tooltipHideTimer);
    tooltipHideTimer = null;
  }
}

function showGiftTooltip(gift: GiftData, clientX: number, clientY: number): void {
  tooltipSenderEl.textContent = `De ${gift.sender}`;
  tooltipMsgEl.textContent = `“${gift.message}”`;
  tooltipEl.style.left = `${Math.min(window.innerWidth - 130, Math.max(130, clientX))}px`;
  tooltipEl.style.top = `${Math.min(window.innerHeight - 90, Math.max(115, clientY))}px`;
  tooltipEl.classList.remove('hidden');

  if (tooltipHideTimer !== null) window.clearTimeout(tooltipHideTimer);
  tooltipHideTimer = window.setTimeout(() => {
    tooltipEl.classList.add('hidden');
    tooltipHideTimer = null;
  }, 4200);
}

canvas.addEventListener('pointerdown', (e) => {
  pointerDownPos.set(e.clientX, e.clientY);
});

canvas.addEventListener('pointerup', (e) => {
  const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  if (dist > 6) return;

  raycastNdc.set(
    (e.clientX / window.innerWidth) * 2 - 1,
    -(e.clientY / window.innerHeight) * 2 + 1
  );
  raycaster.setFromCamera(raycastNdc, sceneMgr.camera);
  const hits = raycaster.intersectObjects(pedestal.giftsGroup.children, true);
  if (hits.length > 0) {
    const hitData = hits[0].object.userData.giftData as GiftData | undefined;
    if (hitData) {
      showGiftTooltip(hitData, e.clientX, e.clientY);
      atmosphere.emitBurst(hits[0].point, quality.isMobile ? 22 : 32, 0.85);
      audio.playGiftChime();
    }
  } else {
    hideTooltip();
  }
});

// Gracefully guard against mobile WebGL context loss/restoration
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
});
canvas.addEventListener('webglcontextrestored', () => {
  sceneMgr.requestShadowUpdate();
});

// Gift Counter & Wishes Book
const giftCounterEl = document.getElementById('gift-counter')!;
const giftHintEl = document.getElementById('gift-hint')!;
const wishesModal = document.getElementById('wishes-modal')!;
const wishesListEl = document.getElementById('wishes-list')!;
const wishesStatusEl = document.getElementById('wishes-status')!;

function updateGiftCounter(): void {
  const n = allGifts.length;
  giftCounterEl.textContent = n === 1 ? '1 regalo bajo el árbol' : `${n} regalos bajo el árbol`;
  if (n === 0) {
    giftHintEl.textContent = 'Sé la primera persona en dejarle algo.';
  } else {
    giftHintEl.textContent = quality.isMobile
      ? 'Toca cualquier regalo para leer su deseo.'
      : 'Haz clic sobre cualquier regalo para leer su deseo.';
  }
}

function renderWishesList(): void {
  const n = allGifts.length;
  wishesStatusEl.textContent =
    n === 0
      ? 'Deja el primer deseo debajo del árbol.'
      : n === 1
        ? '1 deseo guardado bajo el árbol.'
        : `${n} deseos guardados bajo el árbol.`;

  wishesListEl.innerHTML = '';
  if (allGifts.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'wish-empty';
    empty.textContent = 'Aún no hay regalos. ¡Deja el primero debajo del árbol!';
    wishesListEl.appendChild(empty);
    return;
  }

  for (const gift of [...allGifts].reverse()) {
    const item = document.createElement('article');
    item.className = 'wish-item';

    const head = document.createElement('div');
    head.className = 'wish-head';

    const sender = document.createElement('span');
    sender.className = 'wish-sender';
    sender.textContent = `De ${gift.sender}`;

    const tag = document.createElement('span');
    tag.className = 'wish-tag';
    tag.textContent = STYLE_LABELS[gift.style] ?? gift.style;

    const msg = document.createElement('p');
    msg.className = 'wish-msg';
    msg.textContent = `“${gift.message}”`;

    head.appendChild(sender);
    head.appendChild(tag);
    item.appendChild(head);
    item.appendChild(msg);
    wishesListEl.appendChild(item);
  }
}

function receiveGift(gift: StoredGift, animate: boolean, persist = false): void {
  if (allGifts.some((g) => g.id === gift.id)) return;
  allGifts.push(gift);
  const dropPos = pedestal.addGift(gift, animate);
  sceneMgr.requestShadowUpdate();
  if (persist) {
    giftService.saveGifts(allGifts);
  }
  if (animate && dropPos) {
    atmosphere.emitBurst(dropPos, quality.isMobile ? 42 : 68, 1.35);
    pedestal.triggerMagicPulse();
    grass.triggerMagicPulse();
    audio.playGiftChime();
  }
  updateGiftCounter();
  if (!wishesModal.classList.contains('hidden')) {
    renderWishesList();
  }
}

for (const gift of giftService.loadGifts()) {
  receiveGift(gift, false, false);
}
updateGiftCounter();

document.getElementById('btn-open-wishes')!.addEventListener('click', () => {
  hideTooltip();
  renderWishesList();
  wishesModal.classList.remove('hidden');
});
document.getElementById('btn-close-wishes')!.addEventListener('click', () => {
  wishesModal.classList.add('hidden');
});
wishesModal.addEventListener('click', (e) => {
  if (e.target === wishesModal) wishesModal.classList.add('hidden');
});

// Sound toggle
const btnSound = document.getElementById('btn-sound')!;
const iconSoundOff = document.getElementById('icon-sound-off')!;
const iconSoundOn = document.getElementById('icon-sound-on')!;
btnSound.addEventListener('click', () => {
  const on = audio.toggle();
  iconSoundOff.classList.toggle('hidden', on);
  iconSoundOn.classList.toggle('hidden', !on);
});

// Magic Pulse
const btnPulse = document.getElementById('btn-pulse')!;
function triggerPulse(): void {
  tree.triggerMagicPulse();
  pedestal.triggerMagicPulse();
  atmosphere.triggerMagicPulse();
  grass.triggerMagicPulse();
  audio.playPulseChord();
}
btnPulse.addEventListener('click', triggerPulse);

// Studio Drawer
const studioDrawer = document.getElementById('studio-drawer')!;
document.getElementById('btn-studio')!.addEventListener('click', () => {
  hideTooltip();
  studioDrawer.classList.toggle('hidden');
});
document.getElementById('btn-close-studio')!.addEventListener('click', () => {
  studioDrawer.classList.add('hidden');
});

// Mood presets
const moodButtons = document.querySelectorAll<HTMLButtonElement>('.mood-chip');
moodButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const moodId = btn.dataset.mood as MoodId;
    moodButtons.forEach((b) => b.classList.toggle('active', b === btn));
    sceneMgr.setMood(moodId);
    tree.setMood(moodId);
    pedestal.setMood(moodId);
    atmosphere.setMood(moodId);
    grass.setFog(sceneMgr.fog.color, sceneMgr.fog.density);
  });
});

// GTAO / Bloom / Fog / Particles / Auto-rotate controls
const chkGtao = document.getElementById('chk-gtao') as HTMLInputElement;
const rngGtao = document.getElementById('rng-gtao') as HTMLInputElement;
const valGtao = document.getElementById('val-gtao')!;
const chkAoDebug = document.getElementById('chk-ao-debug') as HTMLInputElement;
const rngBloom = document.getElementById('rng-bloom') as HTMLInputElement;
const valBloom = document.getElementById('val-bloom')!;
const rngFog = document.getElementById('rng-fog') as HTMLInputElement;
const valFog = document.getElementById('val-fog')!;
const chkParticles = document.getElementById('chk-particles') as HTMLInputElement;
const chkAutorotate = document.getElementById('chk-autorotate') as HTMLInputElement;
const gpuStatusEl = document.getElementById('gpu-status')!;

void probeGpuDiagnostics(sceneMgr.renderer.capabilities.isWebGL2).then((info) => {
  const wgslState = info.webgpuAvailable ? 'WebGPU listo' : 'Modo estándar';
  const adapter = info.adapterSummary ? ` · ${info.adapterSummary}` : '';
  gpuStatusEl.textContent = `${info.rendererLabel} · ${wgslState}${adapter}`;
});

chkGtao.checked = post.isGTAOEnabled();

chkGtao.addEventListener('change', () => post.setGTAOEnabled(chkGtao.checked));
rngGtao.addEventListener('input', () => {
  const v = parseFloat(rngGtao.value);
  valGtao.textContent = v.toFixed(2);
  post.setGTAOIntensity(v);
});
chkAoDebug.addEventListener('change', () => post.setGTAODebugAO(chkAoDebug.checked));

rngBloom.addEventListener('input', () => {
  const v = parseFloat(rngBloom.value);
  valBloom.textContent = v.toFixed(2);
  post.setBloomStrength(v);
});

rngFog.addEventListener('input', () => {
  const v = parseFloat(rngFog.value);
  valFog.textContent = v.toFixed(2);
  sceneMgr.setFogMultiplier(v);
  atmosphere.setFogDensityScale(v);
  grass.setFog(sceneMgr.fog.color, sceneMgr.fog.density);
});

chkParticles.addEventListener('change', () => atmosphere.setParticlesEnabled(chkParticles.checked));
chkAutorotate.addEventListener('change', () => {
  sceneMgr.controls.autoRotate = chkAutorotate.checked;
});

// Hide / Show HUD
const hudEl = document.getElementById('hud')!;
const btnShowHud = document.getElementById('btn-show-hud')!;
function toggleHud(forceShow?: boolean): void {
  const hide = forceShow !== undefined ? !forceShow : !hudEl.classList.contains('hidden');
  hudEl.classList.toggle('hidden', hide);
  btnShowHud.classList.toggle('hidden', !hide);
}
document.getElementById('btn-hide-hud')!.addEventListener('click', () => toggleHud(false));
btnShowHud.addEventListener('click', () => toggleHud(true));
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    giftModal.classList.add('hidden');
    wishesModal.classList.add('hidden');
    studioDrawer.classList.add('hidden');
    hideTooltip();
    return;
  }
  if (
    e.key.toLowerCase() === 'h' &&
    document.activeElement?.tagName !== 'INPUT' &&
    document.activeElement?.tagName !== 'TEXTAREA'
  ) {
    toggleHud();
  }
});

// Add Gift Modal
const giftModal = document.getElementById('gift-modal')!;
const giftForm = document.getElementById('gift-form') as HTMLFormElement;
const inputSender = document.getElementById('input-sender') as HTMLInputElement;
const inputMessage = document.getElementById('input-message') as HTMLTextAreaElement;
const msgCharCountEl = document.getElementById('msg-char-count')!;
const giftFormErrorEl = document.getElementById('gift-form-error')!;
const submitGiftBtn = document.getElementById('btn-submit-gift') as HTMLButtonElement;
const styleButtons = document.querySelectorAll<HTMLButtonElement>('.style-swatch');
let selectedStyle: GiftStyleId = 'amatista';

function updateCharCount(): void {
  msgCharCountEl.textContent = `${inputMessage.value.length}/120`;
}

function resetGiftStyle(): void {
  selectedStyle = 'amatista';
  styleButtons.forEach((b) => b.classList.toggle('active', b.dataset.style === 'amatista'));
}

inputMessage.addEventListener('input', updateCharCount);

styleButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedStyle = btn.dataset.style as GiftStyleId;
    styleButtons.forEach((b) => b.classList.toggle('active', b === btn));
  });
});

document.getElementById('btn-open-gift')!.addEventListener('click', () => {
  hideTooltip();
  giftFormErrorEl.classList.add('hidden');
  updateCharCount();
  giftModal.classList.remove('hidden');
  if (!quality.isMobile) {
    inputSender.focus();
  }
});
document.getElementById('btn-close-modal')!.addEventListener('click', () => {
  giftModal.classList.add('hidden');
});
giftModal.addEventListener('click', (e) => {
  if (e.target === giftModal) giftModal.classList.add('hidden');
});

giftForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const sender = inputSender.value.trim() || 'Anónimo';
  const message = inputMessage.value.trim() || 'Feliz invierno mágico.';

  giftFormErrorEl.classList.add('hidden');
  submitGiftBtn.disabled = true;

  const saved = giftService.createGift({
    sender,
    message,
    style: selectedStyle
  });
  receiveGift(saved, true, true);
  giftForm.reset();
  resetGiftStyle();
  updateCharCount();
  giftModal.classList.add('hidden');
  submitGiftBtn.disabled = false;
});

// Throttled resize handler
let dynamicPrScale = 1.0;
let resizeRaf: number | null = null;
function applyResize(): void {
  resizeRaf = null;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pr = Math.max(0.85, Math.min(window.devicePixelRatio, quality.maxPixelRatio) * dynamicPrScale);
  sceneMgr.renderer.setPixelRatio(pr);
  sceneMgr.resize(w, h);
  atmosphere.setPixelRatio(pr);
  post.resize(w, h, pr);
}
window.addEventListener('resize', () => {
  if (resizeRaf === null) {
    resizeRaf = requestAnimationFrame(applyResize);
  }
});

// 9:16 Photo Export & Offline 2K Cinema Video Renderer
const PORTRAIT_TARGET_Y = 2.85;
const PORTRAIT_CAM_DIST = 13.0;
const PORTRAIT_CAM_Y = 4.15;
const CLEAN_TARGET_Y = 2.45;
const CLEAN_CAM_DIST = 12.6;
const CLEAN_CAM_Y = 3.85;
const VIDEO_DURATION_SECONDS = 15;
const VIDEO_FPS = 30;

const btnSavePhoto = document.getElementById('btn-save-photo') as HTMLButtonElement;
const btnRecordVideo = document.getElementById('btn-record-video') as HTMLButtonElement;
const chkCleanExport = document.getElementById('chk-clean-export') as HTMLInputElement;
const renderOverlayEl = document.getElementById('render-overlay')!;
const renderPctEl = document.getElementById('render-pct')!;
const renderBarFillEl = document.getElementById('render-bar-fill')!;
const renderMetaEl = document.getElementById('render-meta')!;
const btnCancelRender = document.getElementById('btn-cancel-render') as HTMLButtonElement;
const captureToastEl = document.getElementById('capture-toast')!;
let toastTimer: number | null = null;
let renderAbortCtrl: AbortController | null = null;
let isRenderingVideo = false;

function showCaptureToast(message: string): void {
  captureToastEl.textContent = message;
  captureToastEl.classList.remove('hidden');
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    captureToastEl.classList.add('hidden');
    toastTimer = null;
  }, 3400);
}

btnSavePhoto.addEventListener('click', async () => {
  hideTooltip();
  if (isRenderingVideo) return;
  const includeOverlay = !chkCleanExport.checked;
  const targetY = includeOverlay ? PORTRAIT_TARGET_Y : CLEAN_TARGET_Y;
  const camDist = includeOverlay ? PORTRAIT_CAM_DIST : CLEAN_CAM_DIST;
  const camY = includeOverlay ? PORTRAIT_CAM_Y : CLEAN_CAM_Y;

  btnSavePhoto.disabled = true;
  btnRecordVideo.disabled = true;

  const prevW = window.innerWidth;
  const prevH = window.innerHeight;
  const prevPr = sceneMgr.renderer.getPixelRatio();
  const prevAspect = sceneMgr.camera.aspect;
  const prevPos = sceneMgr.camera.position.clone();
  const prevTarget = sceneMgr.controls.target.clone();
  const prevPostState = post.snapshotState();
  const prevFogVal = parseFloat(rngFog.value);
  const prevParticlesOn = chkParticles.checked;
  const azimuth = Math.atan2(prevPos.x - prevTarget.x, prevPos.z - prevTarget.z);

  const { RenderCinemaFX } = await import('./scene/RenderCinemaFX');
  const cinemaFx = new RenderCinemaFX(sceneMgr.fog.color, sceneMgr.fog.density);

  try {
    // Engage full Cinema Ultra mode strictly for this 1-frame 9:16 photo capture
    post.applyMaxRenderQuality();
    sceneMgr.setFogMultiplier(1.8);
    atmosphere.setFogDensityScale(1.8);
    grass.setFog(sceneMgr.fog.color, sceneMgr.fog.density);
    atmosphere.setParticlesEnabled(true);
    tree.setRenderCinemaMode(true);
    sceneMgr.setCinemaRenderLighting(true);

    sceneMgr.scene.add(cinemaFx.group);
    sceneMgr.scene.add(cinemaFx.fxGroup);
    post.addTemporaryFxGroup(cinemaFx.fxGroup);
    cinemaFx.update(clock.elapsedTime, 1 / 30);

    const res = await exportPhoto9x16(
      canvas,
      quality.isMobile,
      includeOverlay,
      (width, height, captureNow) => {
        sceneMgr.camera.aspect = width / height;
        sceneMgr.camera.updateProjectionMatrix();
        sceneMgr.controls.target.set(0, targetY, 0);
        sceneMgr.camera.position.set(Math.sin(azimuth) * camDist, camY, Math.cos(azimuth) * camDist);
        sceneMgr.camera.lookAt(0, targetY, 0);

        sceneMgr.renderer.setPixelRatio(1);
        sceneMgr.renderer.setSize(width, height, false);
        atmosphere.setPixelRatio(1);
        post.resize(width, height, 1);
        sceneMgr.requestShadowUpdate();
        post.render();

        captureNow();
      }
    );

    const tag = includeOverlay ? '' : ' limpia';
    showCaptureToast(`Foto 9:16${tag} guardada (${res.width}×${res.height})`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'No se pudo guardar la foto.';
    showCaptureToast(msg);
  } finally {
    post.removeTemporaryFxGroup(cinemaFx.fxGroup);
    sceneMgr.scene.remove(cinemaFx.group);
    sceneMgr.scene.remove(cinemaFx.fxGroup);
    cinemaFx.dispose();

    tree.setRenderCinemaMode(false);
    sceneMgr.setCinemaRenderLighting(false);
    post.restoreState(prevPostState);
    sceneMgr.setFogMultiplier(prevFogVal);
    atmosphere.setFogDensityScale(prevFogVal);
    grass.setFog(sceneMgr.fog.color, sceneMgr.fog.density);
    atmosphere.setParticlesEnabled(prevParticlesOn);

    sceneMgr.camera.aspect = prevAspect;
    sceneMgr.camera.updateProjectionMatrix();
    sceneMgr.camera.position.copy(prevPos);
    sceneMgr.controls.target.copy(prevTarget);
    sceneMgr.camera.lookAt(prevTarget);
    sceneMgr.renderer.setPixelRatio(prevPr);
    sceneMgr.renderer.setSize(prevW, prevH, false);
    atmosphere.setPixelRatio(prevPr);
    post.resize(prevW, prevH, prevPr);
    sceneMgr.requestShadowUpdate();
    post.render();

    btnSavePhoto.disabled = false;
    btnRecordVideo.disabled = false;
  }
});

btnCancelRender.addEventListener('click', () => {
  renderAbortCtrl?.abort();
});

btnRecordVideo.addEventListener('click', async () => {
  hideTooltip();
  if (isRenderingVideo) return;

  const includeOverlay = !chkCleanExport.checked;
  const targetY = includeOverlay ? PORTRAIT_TARGET_Y : CLEAN_TARGET_Y;
  const camDist = includeOverlay ? PORTRAIT_CAM_DIST : CLEAN_CAM_DIST;
  const camY = includeOverlay ? PORTRAIT_CAM_Y : CLEAN_CAM_Y;

  isRenderingVideo = true;
  renderAbortCtrl = new AbortController();
  studioDrawer.classList.add('hidden');
  btnSavePhoto.disabled = true;
  btnRecordVideo.disabled = true;
  renderPctEl.textContent = '0%';
  renderBarFillEl.style.width = '0%';
  renderMetaEl.textContent = includeOverlay
    ? 'Preparando render Cinema Ultra (15s)…'
    : 'Preparando render limpio sin texto (15s)…';
  renderOverlayEl.classList.remove('hidden');

  // Pause live animation loop during offline max-quality render
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }

  // Snapshot all live settings so we can restore them pixel-accurately afterwards
  const prevW = window.innerWidth;
  const prevH = window.innerHeight;
  const prevPr = sceneMgr.renderer.getPixelRatio();
  const prevAspect = sceneMgr.camera.aspect;
  const prevPos = sceneMgr.camera.position.clone();
  const prevTarget = sceneMgr.controls.target.clone();
  const prevPostState = post.snapshotState();
  const prevFogVal = parseFloat(rngFog.value);
  const prevParticlesOn = chkParticles.checked;
  const startAzimuth = Math.atan2(prevPos.x - prevTarget.x, prevPos.z - prevTarget.z);
  // Match exact live OrbitControls autoRotate angular velocity (rad/s)
  const normalOmega = ((2 * Math.PI) / 60) * sceneMgr.controls.autoRotateSpeed;

  // Engage RENDER-ONLY Cinema Ultra upgrades (4x MSAA, 4K soft shadows, 32-sample full-res GTAO,
  // full-res Bloom, filmic contrast/saturation, 3rd+4th diamond sparkle layers, volumetric star rays,
  // 220 bokeh orbs, 220 emerald meadow fireflies, 3-point accent lights & +3400 hero grass blades)
  post.applyMaxRenderQuality();
  sceneMgr.setFogMultiplier(1.8);
  atmosphere.setFogDensityScale(1.8);
  grass.setFog(sceneMgr.fog.color, sceneMgr.fog.density);
  atmosphere.setParticlesEnabled(true);
  tree.setRenderCinemaMode(true);
  sceneMgr.setCinemaRenderLighting(true);

  const { RenderCinemaFX } = await import('./scene/RenderCinemaFX');
  const cinemaFx = new RenderCinemaFX(sceneMgr.fog.color, sceneMgr.fog.density);
  sceneMgr.scene.add(cinemaFx.group);
  sceneMgr.scene.add(cinemaFx.fxGroup);
  post.addTemporaryFxGroup(cinemaFx.fxGroup);

  let pulse1Triggered = false;
  let pulse2Triggered = false;
  let lastConfiguredW = 0;
  let lastConfiguredH = 0;

  try {
    const result = await renderVideo2K9x16({
      sourceCanvas: canvas,
      durationSeconds: VIDEO_DURATION_SECONDS,
      fps: VIDEO_FPS,
      maxTextureSize: sceneMgr.renderer.capabilities.maxTextureSize,
      includeOverlay,
      signal: renderAbortCtrl.signal,
      renderFrameAt: (timeSeconds, deltaSeconds, width, height, copyNow) => {
        if (width !== lastConfiguredW || height !== lastConfiguredH) {
          lastConfiguredW = width;
          lastConfiguredH = height;
          sceneMgr.camera.aspect = width / height;
          sceneMgr.camera.updateProjectionMatrix();
          sceneMgr.renderer.setPixelRatio(1);
          sceneMgr.renderer.setSize(width, height, false);
          atmosphere.setPixelRatio(1);
          post.resize(width, height, 1);
          sceneMgr.requestShadowUpdate();
        }

        // Exact normal OrbitControls rotation speed & steady closer camera
        const azimuth = startAzimuth - timeSeconds * normalOmega;
        sceneMgr.controls.target.set(0, targetY, 0);
        sceneMgr.camera.position.set(
          Math.sin(azimuth) * camDist,
          camY,
          Math.cos(azimuth) * camDist
        );
        sceneMgr.camera.lookAt(0, targetY, 0);

        if (!pulse1Triggered && timeSeconds >= 2.5) {
          pulse1Triggered = true;
          tree.triggerMagicPulse();
          pedestal.triggerMagicPulse();
          atmosphere.triggerMagicPulse();
          grass.triggerMagicPulse();
          cinemaFx.triggerMagicPulse();
        } else if (!pulse2Triggered && timeSeconds >= 9.5) {
          pulse2Triggered = true;
          tree.triggerMagicPulse();
          pedestal.triggerMagicPulse();
          atmosphere.triggerMagicPulse();
          grass.triggerMagicPulse();
          cinemaFx.triggerMagicPulse();
        }

        // Update all scene + render-only cinema elements deterministically at 30fps
        sceneMgr.starPointLight.intensity = 3.8 + Math.sin(timeSeconds * 2.6) * 0.45 + Math.sin(timeSeconds * 5.7) * 0.2;
        for (let i = 0; i < sceneMgr.canopyLights.length; i++) {
          const light = sceneMgr.canopyLights[i];
          const ang = timeSeconds * (0.28 + i * 0.08) + (i * Math.PI * 2) / sceneMgr.canopyLights.length;
          const y = 1.45 + i * 0.95 + Math.sin(timeSeconds * 0.9 + i) * 0.22;
          const radius = 2.15 - i * 0.3;
          light.position.set(Math.cos(ang) * radius, y, Math.sin(ang) * radius);
          light.intensity = 1.55 + Math.sin(timeSeconds * 1.7 + i * 2.1) * 0.35;
        }
        tree.update(timeSeconds, deltaSeconds);
        const dropMoving = pedestal.update(timeSeconds, deltaSeconds);
        if (dropMoving) sceneMgr.requestShadowUpdate();
        grass.update(timeSeconds, deltaSeconds);
        atmosphere.update(timeSeconds, deltaSeconds);
        cinemaFx.update(timeSeconds, deltaSeconds);

        post.render();
        copyNow();
      },
      onProgress: (p) => {
        renderPctEl.textContent = `${p.percent}%`;
        renderBarFillEl.style.width = `${p.percent}%`;
        const modeTag = includeOverlay ? 'Cinema Ultra' : 'Sin texto · Cinema Ultra';
        renderMetaEl.textContent = `${p.width}×${p.height} · Frame ${p.frame}/${p.totalFrames} · ${modeTag}`;
      }
    });

    const tag = includeOverlay ? '' : ' limpio';
    showCaptureToast(`Video${tag} (15s) listo (${result.width}×${result.height})`);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      showCaptureToast('Render cancelado');
    } else {
      const msg = err instanceof Error ? err.message : 'No se pudo renderizar el video.';
      showCaptureToast(msg);
    }
  } finally {
    // Remove & dispose all render-only cinema extras immediately so live performance is untouched
    post.removeTemporaryFxGroup(cinemaFx.fxGroup);
    sceneMgr.scene.remove(cinemaFx.group);
    sceneMgr.scene.remove(cinemaFx.fxGroup);
    cinemaFx.dispose();

    // Restore exact live quality, MSAA, shadows, material flags, camera, controls, and viewport
    tree.setRenderCinemaMode(false);
    sceneMgr.setCinemaRenderLighting(false);
    post.restoreState(prevPostState);
    sceneMgr.setFogMultiplier(prevFogVal);
    atmosphere.setFogDensityScale(prevFogVal);
    grass.setFog(sceneMgr.fog.color, sceneMgr.fog.density);
    atmosphere.setParticlesEnabled(prevParticlesOn);

    sceneMgr.camera.aspect = prevAspect;
    sceneMgr.camera.updateProjectionMatrix();
    sceneMgr.camera.position.copy(prevPos);
    sceneMgr.controls.target.copy(prevTarget);
    sceneMgr.camera.lookAt(prevTarget);
    sceneMgr.renderer.setPixelRatio(prevPr);
    sceneMgr.renderer.setSize(prevW, prevH, false);
    atmosphere.setPixelRatio(prevPr);
    post.resize(prevW, prevH, prevPr);
    sceneMgr.requestShadowUpdate();

    renderOverlayEl.classList.add('hidden');
    btnSavePhoto.disabled = false;
    btnRecordVideo.disabled = false;
    renderAbortCtrl = null;
    isRenderingVideo = false;

    if (!document.hidden && rafId === null) {
      clock.getDelta();
      animate();
    }
  }
});

// Render loop (pauses cleanly when tab is hidden)
const clock = new THREE.Clock();
const framePacer = new AdaptiveFramePacer();
let rafId: number | null = null;
let prevDropActive = false;

function animate(): void {
  rafId = requestAnimationFrame(animate);
  const delta = Math.min(0.05, clock.getDelta());
  const elapsed = clock.elapsedTime;

  const newScale = framePacer.tick(delta, quality.isMobile);
  if (newScale !== null) {
    dynamicPrScale = newScale;
    applyResize();
  }

  sceneMgr.update(elapsed);
  tree.update(elapsed, delta);
  const dropMoving = pedestal.update(elapsed, delta);
  if (dropMoving || prevDropActive) {
    sceneMgr.requestShadowUpdate();
  }
  prevDropActive = dropMoving;
  grass.update(elapsed, delta);
  atmosphere.update(elapsed, delta);

  post.render();
}

document.addEventListener('visibilitychange', () => {
  audio.setSuspended(document.hidden);
  if (document.hidden) {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  } else if (!isRenderingVideo && rafId === null) {
    clock.getDelta();
    animate();
  }
});

animate();
