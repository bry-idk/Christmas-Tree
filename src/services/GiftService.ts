import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { GiftData, GiftStyleId } from '../scene/PedestalAndGifts';

export interface StoredGift extends GiftData {
  createdAt?: string;
}

interface GiftRow {
  id: string;
  sender: string;
  message: string;
  style: GiftStyleId;
  created_at: string;
}

export class GiftService {
  private readonly client: SupabaseClient | null;
  private channel: RealtimeChannel | null = null;

  public readonly isConfigured: boolean;

  constructor() {
    const url = import.meta.env.VITE_SUPABASE_URL?.trim();
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

    if (url && key) {
      this.client = createClient(url, key);
      this.isConfigured = true;
    } else {
      this.client = null;
      this.isConfigured = false;
    }
  }

  public async fetchAllGifts(): Promise<StoredGift[]> {
    if (!this.client) return [];

    const { data, error } = await this.client
      .from('gifts')
      .select('id, sender, message, style, created_at')
      .order('created_at', { ascending: true })
      .limit(120);

    if (error) {
      throw new Error(error.message);
    }

    return (data as GiftRow[]).map((row) => ({
      id: row.id,
      sender: row.sender,
      message: row.message,
      style: row.style,
      createdAt: row.created_at
    }));
  }

  public async createGift(input: {
    sender: string;
    message: string;
    style: GiftStyleId;
  }): Promise<StoredGift> {
    if (!this.client) {
      return {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sender: input.sender,
        message: input.message,
        style: input.style,
        createdAt: new Date().toISOString()
      };
    }

    const { data, error } = await this.client
      .from('gifts')
      .insert({
        sender: input.sender,
        message: input.message,
        style: input.style
      })
      .select('id, sender, message, style, created_at')
      .single();

    if (error) {
      throw new Error(error.message);
    }

    const row = data as GiftRow;
    return {
      id: row.id,
      sender: row.sender,
      message: row.message,
      style: row.style,
      createdAt: row.created_at
    };
  }

  public subscribeToNewGifts(onGift: (gift: StoredGift) => void): void {
    if (!this.client) return;

    this.channel = this.client
      .channel('gifts-realtime')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'gifts' },
        (payload) => {
          const row = payload.new as Partial<GiftRow> | undefined;
          if (!row?.id || !row.sender || !row.message || !row.style) return;
          onGift({
            id: row.id,
            sender: row.sender,
            message: row.message,
            style: row.style,
            createdAt: row.created_at
          });
        }
      )
      .subscribe();
  }

  public dispose(): void {
    if (this.channel && this.client) {
      void this.client.removeChannel(this.channel);
      this.channel = null;
    }
  }
}
