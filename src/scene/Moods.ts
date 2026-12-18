import * as THREE from 'three';

export type MoodId = 'amatista' | 'aurora' | 'eclipse';

export interface MoodConfig {
  id: MoodId;
  label: string;
  fogColor: THREE.Color;
  fogDensity: number;
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  auroraA: THREE.Color;
  auroraB: THREE.Color;
  treeDeep: THREE.Color;
  treeMid: THREE.Color;
  treeRim: THREE.Color;
  treeGlow: THREE.Color;
  keyLight: THREE.Color;
  rimLight: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  mistColorA: THREE.Color;
  mistColorB: THREE.Color;
  godRayColor: THREE.Color;
  runeColor: THREE.Color;
}

export const MOODS: Record<MoodId, MoodConfig> = {
  amatista: {
    id: 'amatista',
    label: 'Amatista Real',
    fogColor: new THREE.Color(0x130826),
    fogDensity: 0.032,
    skyTop: new THREE.Color(0x090314),
    skyHorizon: new THREE.Color(0x16092b),
    auroraA: new THREE.Color(0x8c42ff),
    auroraB: new THREE.Color(0xf062d8),
    treeDeep: new THREE.Color(0x3a1869),
    treeMid: new THREE.Color(0x7c45c8),
    treeRim: new THREE.Color(0xd5a8ff),
    treeGlow: new THREE.Color(0xe79aff),
    keyLight: new THREE.Color(0xf2e6ff),
    rimLight: new THREE.Color(0xc85cff),
    hemiSky: new THREE.Color(0x9b72ff),
    hemiGround: new THREE.Color(0x1a0b30),
    mistColorA: new THREE.Color(0x652ec4),
    mistColorB: new THREE.Color(0xb875ff),
    godRayColor: new THREE.Color(0xcaa0ff),
    runeColor: new THREE.Color(0xc98eff)
  },
  aurora: {
    id: 'aurora',
    label: 'Aurora Astral',
    fogColor: new THREE.Color(0x0c0b29),
    fogDensity: 0.030,
    skyTop: new THREE.Color(0x050516),
    skyHorizon: new THREE.Color(0x0f0d2e),
    auroraA: new THREE.Color(0x6f58ff),
    auroraB: new THREE.Color(0x5ed6ff),
    treeDeep: new THREE.Color(0x2b1d6e),
    treeMid: new THREE.Color(0x6357d6),
    treeRim: new THREE.Color(0xbcd6ff),
    treeGlow: new THREE.Color(0x8cb8ff),
    keyLight: new THREE.Color(0xe3ecff),
    rimLight: new THREE.Color(0x6d9bff),
    hemiSky: new THREE.Color(0x7a8eff),
    hemiGround: new THREE.Color(0x110e32),
    mistColorA: new THREE.Color(0x4a38c4),
    mistColorB: new THREE.Color(0x73b6ff),
    godRayColor: new THREE.Color(0x9dc8ff),
    runeColor: new THREE.Color(0x88b4ff)
  },
  eclipse: {
    id: 'eclipse',
    label: 'Eclipse Dorado',
    fogColor: new THREE.Color(0x17061d),
    fogDensity: 0.034,
    skyTop: new THREE.Color(0x0a0210),
    skyHorizon: new THREE.Color(0x1c0723),
    auroraA: new THREE.Color(0xa6329e),
    auroraB: new THREE.Color(0xffaa63),
    treeDeep: new THREE.Color(0x411245),
    treeMid: new THREE.Color(0x873282),
    treeRim: new THREE.Color(0xf7c9ff),
    treeGlow: new THREE.Color(0xffba7a),
    keyLight: new THREE.Color(0xffe9d4),
    rimLight: new THREE.Color(0xff6bc2),
    hemiSky: new THREE.Color(0xbf6ec9),
    hemiGround: new THREE.Color(0x200821),
    mistColorA: new THREE.Color(0x7a2172),
    mistColorB: new THREE.Color(0xe084bd),
    godRayColor: new THREE.Color(0xffd2a6),
    runeColor: new THREE.Color(0xffc985)
  }
};
