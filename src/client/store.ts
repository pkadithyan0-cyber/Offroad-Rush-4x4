'use client';
// A small shared state for the whole site, and the player's settings in this browser.
import { useSyncExternalStore } from 'react';
import type { Profile, RoomState } from '@/shared/protocol';
import type { CameraView } from '@/game/camera';
import type { QualityName } from '@/game/quality';

export interface State {
  /** undefined while it is still loading, null when signed out. */
  profile: Profile | null | undefined;
  room: RoomState | null;
  connection: 'off' | 'connecting' | 'on';
  /** Why the server ended the connection. */
  ended: string | null;
  notice: string | null;
}
export interface Settings { volume: number; quality: QualityName | 'auto'; view: CameraView; units: 'kmh' | 'mph'; touchSize: number; swapTouch: boolean }
const DEFAULT_SETTINGS: Settings = { volume: 0.7, quality: 'auto', view: 'near', units: 'kmh', touchSize: 1, swapTouch: false };

function createStore<T extends object>(initial: T) {
  let state = initial;
  const listeners = new Set<() => void>();
  const get = () => state;
  const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
  return {
    get, subscribe,
    set: (change: Partial<T>) => { state = { ...state, ...change }; listeners.forEach((f) => f()); },
    use: () => useSyncExternalStore(subscribe, get, () => initial),
  };
}

export const store = createStore<State>({ profile: undefined, room: null, connection: 'off', ended: null, notice: null });

const KEY = 'offroad-settings';
const settings = createStore<Settings>(DEFAULT_SETTINGS);
export const useSettings = settings.use;
export const getSettings = settings.get;
export function loadSettings() {
  try { settings.set(JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* keep the defaults */ }
}
export function saveSettings(change: Partial<Settings>) {
  settings.set(change);
  try { localStorage.setItem(KEY, JSON.stringify(settings.get())); } catch { /* private browsing */ }
}

let noticeTimer: ReturnType<typeof setTimeout>;
export function notify(notice: string) {
  store.set({ notice });
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => store.set({ notice: null }), 5000);
}
