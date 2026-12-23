// 大きなゆがみ（短い物語もの）の進み具合を、この端末の中だけに保存する。
import type { Flags } from './escape';

export type ScenSave = { flags: Flags; bag: string[] } | null;
export type ScenState = { room: number; stage: 'play' | 'epilogue' | 'done'; rooms: ScenSave[]; hints: number };

const key = (id: string) => `machi-nazo:scn:${id}:v1`;

export function freshScen(n: number): ScenState {
  return { room: 0, stage: 'play', rooms: Array.from({ length: n }, () => null), hints: 0 };
}

export function loadScen(id: string, n: number): ScenState | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key(id));
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<ScenState>;
    if (typeof p.room !== 'number' || p.room < 0 || p.room >= n) return null;
    if (!['play', 'epilogue', 'done'].includes(String(p.stage))) return null;
    if (!Array.isArray(p.rooms) || p.rooms.length !== n) return null;
    return { room: p.room, stage: p.stage as ScenState['stage'], rooms: p.rooms as ScenSave[], hints: typeof p.hints === 'number' ? p.hints : 0 };
  } catch {
    return null;
  }
}

export function saveScen(id: string, s: ScenState): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key(id), JSON.stringify(s));
  } catch {
    // 保存できなくても続けられる
  }
}

export function clearScen(id: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key(id));
  } catch {
    // 何もしない
  }
}
