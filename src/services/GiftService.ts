import type { GiftData, GiftStyleId } from '../scene/PedestalAndGifts';

export interface StoredGift extends GiftData {
  createdAt?: string;
}

const STORAGE_KEY = 'arbol-de-bry:gifts:v1';

const STARTER_GIFTS: StoredGift[] = [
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

function isValidStyle(value: unknown): value is GiftStyleId {
  return value === 'amatista' || value === 'oro' || value === 'medianoche' || value === 'rosa';
}

export class GiftService {
  public loadGifts(): StoredGift[] {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return STARTER_GIFTS.map((gift) => ({ ...gift }));
      }
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return STARTER_GIFTS.map((gift) => ({ ...gift }));
      }
      const valid = parsed.filter(
        (item): item is StoredGift =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as StoredGift).id === 'string' &&
          typeof (item as StoredGift).sender === 'string' &&
          typeof (item as StoredGift).message === 'string' &&
          isValidStyle((item as StoredGift).style)
      );
      return valid.length > 0 ? valid : STARTER_GIFTS.map((gift) => ({ ...gift }));
    } catch {
      return STARTER_GIFTS.map((gift) => ({ ...gift }));
    }
  }

  public saveGifts(gifts: StoredGift[]): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(gifts.slice(-120)));
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  }

  public createGift(input: {
    sender: string;
    message: string;
    style: GiftStyleId;
  }): StoredGift {
    return {
      id: `gift-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      sender: input.sender.trim().slice(0, 28) || 'Anónimo',
      message: input.message.trim().slice(0, 120) || 'Feliz invierno mágico.',
      style: input.style,
      createdAt: new Date().toISOString()
    };
  }
}
