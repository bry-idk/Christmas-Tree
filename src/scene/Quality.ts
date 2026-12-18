export type QualityTier = 'low' | 'medium' | 'high';

export interface QualityProfile {
  tier: QualityTier;
  isMobile: boolean;
  maxPixelRatio: number;
  useMSAA: number;
  enableGTAOByDefault: boolean;
  gtaoScale: number;
  gtaoSamples: number;
  gtaoPdSamples: number;
  gtaoPdRings: number;
  bloomScale: number;
  enableChromatic: boolean;
  shadowMapSize: number;
  softShadows: boolean;
  canopyLightCount: number;
  moonstoneSize: number;
  barkSize: number;
  sparkleSize: number;
  textureOctaves: number;
  tierRadialSegs: number;
  tierHeightSegs: number;
  enableTreeIridescence: boolean;
  enableTreeSheen: boolean;
  enableOrnamentShadows: boolean;
  skySegmentsW: number;
  skySegmentsH: number;
  skyFbmOctaves: number;
  mistLayers: number;
  mistSegments: number;
  mistFbmOctaves: number;
  fireflyCount: number;
  stardustCount: number;
  burstCount: number;
  ribbonSteps: number;
  ribbonTubeSegs: number;
  grassCount: number;
}

export function detectQualityProfile(): QualityProfile {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isMobileUA = /Android|iPhone|iPad|iPod|IEMobile|Opera Mini|Mobile/i.test(ua);
  const coarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const smallViewport = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 760;
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  const mem = typeof navigator !== 'undefined' ? (navigator as { deviceMemory?: number }).deviceMemory : undefined;

  const isMobile = isMobileUA || coarsePointer || smallViewport;
  const isWeakHardware = cores <= 4 || (mem !== undefined && mem <= 4);

  if (isMobile) {
    return {
      tier: 'low',
      isMobile: true,
      maxPixelRatio: 1.25,
      useMSAA: 0,
      enableGTAOByDefault: false,
      gtaoScale: 0.5,
      gtaoSamples: 8,
      gtaoPdSamples: 8,
      gtaoPdRings: 1,
      bloomScale: 0.5,
      enableChromatic: false,
      shadowMapSize: 1024,
      softShadows: false,
      canopyLightCount: 1,
      moonstoneSize: 512,
      barkSize: 256,
      sparkleSize: 64,
      textureOctaves: 3,
      tierRadialSegs: 52,
      tierHeightSegs: 16,
      enableTreeIridescence: false,
      enableTreeSheen: false,
      enableOrnamentShadows: false,
      skySegmentsW: 28,
      skySegmentsH: 18,
      skyFbmOctaves: 2,
      mistLayers: 2,
      mistSegments: 36,
      mistFbmOctaves: 2,
      fireflyCount: 150,
      stardustCount: 180,
      burstCount: 84,
      ribbonSteps: 68,
      ribbonTubeSegs: 88,
      grassCount: 2400
    };
  }

  if (isWeakHardware) {
    return {
      tier: 'medium',
      isMobile: false,
      maxPixelRatio: 1.5,
      useMSAA: 0,
      enableGTAOByDefault: false,
      gtaoScale: 0.65,
      gtaoSamples: 10,
      gtaoPdSamples: 10,
      gtaoPdRings: 1,
      bloomScale: 0.6,
      enableChromatic: false,
      shadowMapSize: 1024,
      softShadows: true,
      canopyLightCount: 2,
      moonstoneSize: 512,
      barkSize: 384,
      sparkleSize: 96,
      textureOctaves: 3,
      tierRadialSegs: 68,
      tierHeightSegs: 20,
      enableTreeIridescence: true,
      enableTreeSheen: false,
      enableOrnamentShadows: true,
      skySegmentsW: 36,
      skySegmentsH: 24,
      skyFbmOctaves: 3,
      mistLayers: 3,
      mistSegments: 52,
      mistFbmOctaves: 3,
      fireflyCount: 260,
      stardustCount: 340,
      burstCount: 120,
      ribbonSteps: 100,
      ribbonTubeSegs: 130,
      grassCount: 4200
    };
  }

  return {
    tier: 'high',
    isMobile: false,
    maxPixelRatio: 2,
    useMSAA: 4,
    enableGTAOByDefault: true,
    gtaoScale: 0.75,
    gtaoSamples: 12,
    gtaoPdSamples: 10,
    gtaoPdRings: 2,
    bloomScale: 0.75,
    enableChromatic: true,
    shadowMapSize: 2048,
    softShadows: true,
    canopyLightCount: 3,
    moonstoneSize: 768,
    barkSize: 512,
    sparkleSize: 128,
    textureOctaves: 3,
    tierRadialSegs: 80,
    tierHeightSegs: 22,
    enableTreeIridescence: true,
    enableTreeSheen: true,
    enableOrnamentShadows: true,
    skySegmentsW: 40,
    skySegmentsH: 26,
    skyFbmOctaves: 3,
    mistLayers: 3,
    mistSegments: 64,
    mistFbmOctaves: 3,
    fireflyCount: 340,
    stardustCount: 440,
    burstCount: 160,
    ribbonSteps: 120,
    ribbonTubeSegs: 150,
    grassCount: 6500
  };
}
