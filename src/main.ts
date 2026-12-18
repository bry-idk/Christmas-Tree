import './style.css';
import * as THREE from 'three';
import { SceneManager } from './scene/SceneManager';
import { MagicalTree } from './scene/MagicalTree';
import { GiftData, GiftStyleId, PedestalAndGifts } from './scene/PedestalAndGifts';
import { AtmosphereAndParticles } from './scene/AtmosphereAndParticles';
import { PostProcessingPipeline } from './scene/PostProcessing';
import { MoodId } from './scene/Moods';
import { MagicAudio } from './audio/MagicAudio';
import { GiftService, StoredGift } from './services/GiftService';

const STYLE_LABELS: Record<GiftStyleId, string> = {
  amatista: 'Amatista & Oro',
  oro: 'Perla & Lavanda',
  medianoche: 'Medianoche',
  rosa: 'Rosa Estelar'
};

const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
const sceneMgr = new SceneManager(canvas);
const tree = new MagicalTree();
const giftService = new GiftService();
const pedestal = new PedestalAndGifts(!giftService.isConfigured);
const atmosphere = new AtmosphereAndParticles(sceneMgr.renderer.getPixelRatio());
const audio = new MagicAudio();

sceneMgr.scene.add(pedestal.group);
sceneMgr.scene.add(tree.group);
sceneMgr.scene.add(atmosphere.fxGroup);
sceneMgr.scene.add(tree.fxGroup);
sceneMgr.scene.add(pedestal.fxGroup);

const post = new PostProcessingPipeline(
  sceneMgr.renderer,
  sceneMgr.scene,
  sceneMgr.camera,
  [atmosphere.fxGroup, tree.fxGroup, pedestal.fxGroup],
  window.innerWidth,
  window.innerHeight
);

// Maintain complete gift list (including >14 gifts for the Wishes Book)
const allGifts: StoredGift[] = giftService.isConfigured
  ? []
  : [
      {
        id: 'seed-1',
        sender: 'Luna',
        message: 'Que la magia ilumine tus noches de invierno.',
        style: 'amatista'
      },
      {
        id: 'seed-2',
        sender: 'Astrid',
        message: 'Deseos dorados bajo el abeto amatista.',
        style: 'oro'
      },
      {
        id: 'seed-3',
        sender: 'Orion',
        message: 'Paz, estrellas y sueños cumplidos.',
        style: 'medianoche'
      }
    ];

// Raycasting for clicking gifts on pedestal
const raycaster = new THREE.Raycaster();
const pointerDownPos = new THREE.Vector2();
const tooltipEl = document.getElementById('gift-tooltip')!;
const tooltipSenderEl = document.getElementById('tooltip-sender')!;
const tooltipMsgEl = document.getElementById('tooltip-msg')!;
let tooltipHideTimer: number | null = null;

function showGiftTooltip(gift: GiftData, clientX: number, clientY: number): void {
  tooltipSenderEl.textContent = `De ${gift.sender}`;
  tooltipMsgEl.textContent = `“${gift.message}”`;
  tooltipEl.style.left = `${Math.min(window.innerWidth - 130, Math.max(130, clientX))}px`;
  tooltipEl.style.top = `${Math.max(90, clientY)}px`;
  tooltipEl.classList.remove('hidden');

  if (tooltipHideTimer !== null) window.clearTimeout(tooltipHideTimer);
  tooltipHideTimer = window.setTimeout(() => {
    tooltipEl.classList.add('hidden');
  }, 4200);
}

canvas.addEventListener('pointerdown', (e) => {
  pointerDownPos.set(e.clientX, e.clientY);
});

canvas.addEventListener('pointerup', (e) => {
  const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  if (dist > 6) return;

  const ndc = new THREE.Vector2(
    (e.clientX / window.innerWidth) * 2 - 1,
    -(e.clientY / window.innerHeight) * 2 + 1
  );
  raycaster.setFromCamera(ndc, sceneMgr.camera);
  const hits = raycaster.intersectObjects(pedestal.giftsGroup.children, true);
  if (hits.length > 0) {
    const hitData = hits[0].object.userData.giftData as GiftData | undefined;
    if (hitData) {
      showGiftTooltip(hitData, e.clientX, e.clientY);
      atmosphere.emitBurst(hits[0].point, 32, 0.85);
      audio.playGiftChime();
    }
  } else {
    tooltipEl.classList.add('hidden');
  }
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
    giftHintEl.textContent = 'Haz clic sobre cualquier regalo para leer su deseo.';
  }
}

function renderWishesList(): void {
  wishesStatusEl.textContent = giftService.isConfigured
    ? 'Conectado a Supabase · Todos los deseos quedan guardados para Bry.'
    : 'Modo vista previa local (configura Supabase para guardar regalos de visitantes).';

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

function receiveGift(gift: StoredGift, animate: boolean): void {
  if (allGifts.some((g) => g.id === gift.id)) return;
  allGifts.push(gift);
  const dropPos = pedestal.addGift(gift, animate);
  if (animate && dropPos) {
    atmosphere.emitBurst(dropPos, 72, 1.35);
    pedestal.triggerMagicPulse();
    audio.playGiftChime();
  }
  updateGiftCounter();
  if (!wishesModal.classList.contains('hidden')) {
    renderWishesList();
  }
}

updateGiftCounter();

if (giftService.isConfigured) {
  void giftService
    .fetchAllGifts()
    .then((gifts) => {
      for (const gift of gifts) {
        receiveGift(gift, false);
      }
    })
    .catch((err) => {
      console.error('Error cargando regalos desde Supabase:', err);
    });

  giftService.subscribeToNewGifts((gift) => {
    receiveGift(gift, true);
  });
}

document.getElementById('btn-open-wishes')!.addEventListener('click', () => {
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
  audio.playPulseChord();
}
btnPulse.addEventListener('click', triggerPulse);

// Studio Drawer
const studioDrawer = document.getElementById('studio-drawer')!;
document.getElementById('btn-studio')!.addEventListener('click', () => {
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
  if (e.key.toLowerCase() === 'h' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
    toggleHud();
  }
});

// Add Gift Modal
const giftModal = document.getElementById('gift-modal')!;
const giftForm = document.getElementById('gift-form') as HTMLFormElement;
const inputSender = document.getElementById('input-sender') as HTMLInputElement;
const inputMessage = document.getElementById('input-message') as HTMLTextAreaElement;
const giftFormErrorEl = document.getElementById('gift-form-error')!;
const submitGiftBtn = document.getElementById('btn-submit-gift') as HTMLButtonElement;
const styleButtons = document.querySelectorAll<HTMLButtonElement>('.style-swatch');
let selectedStyle: GiftStyleId = 'amatista';

styleButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedStyle = btn.dataset.style as GiftStyleId;
    styleButtons.forEach((b) => b.classList.toggle('active', b === btn));
  });
});

document.getElementById('btn-open-gift')!.addEventListener('click', () => {
  giftFormErrorEl.classList.add('hidden');
  giftModal.classList.remove('hidden');
  inputSender.focus();
});
document.getElementById('btn-close-modal')!.addEventListener('click', () => {
  giftModal.classList.add('hidden');
});
giftModal.addEventListener('click', (e) => {
  if (e.target === giftModal) giftModal.classList.add('hidden');
});

giftForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const sender = inputSender.value.trim() || 'Anónimo';
  const message = inputMessage.value.trim() || 'Feliz invierno mágico.';

  giftFormErrorEl.classList.add('hidden');
  submitGiftBtn.disabled = true;
  submitGiftBtn.textContent = 'Guardando deseo...';

  try {
    const saved = await giftService.createGift({
      sender,
      message,
      style: selectedStyle
    });
    receiveGift(saved, true);
    giftForm.reset();
    giftModal.classList.add('hidden');
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'No se pudo guardar el regalo.';
    giftFormErrorEl.textContent = `No se pudo enviar el regalo (${detail}). Intenta de nuevo.`;
    giftFormErrorEl.classList.remove('hidden');
  } finally {
    submitGiftBtn.disabled = false;
    submitGiftBtn.textContent = 'Colocar bajo el árbol';
  }
});

// Resize handler
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pr = Math.min(window.devicePixelRatio, 2);
  sceneMgr.renderer.setPixelRatio(pr);
  sceneMgr.resize(w, h);
  atmosphere.setPixelRatio(pr);
  post.resize(w, h, pr);
});

// Render loop
const clock = new THREE.Clock();
function animate(): void {
  requestAnimationFrame(animate);
  const delta = Math.min(0.05, clock.getDelta());
  const elapsed = clock.elapsedTime;

  sceneMgr.update(elapsed);
  tree.update(elapsed, delta);
  pedestal.update(elapsed, delta);
  atmosphere.update(elapsed, delta);

  post.render();
}
animate();
