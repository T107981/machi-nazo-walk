// 『四十五の窓』の進み具合を、この端末の中だけに保存する（位置情報は保存しない）。
import type { Flags } from './escape';

const KEY = 'machi-nazo:w45:v1';
const KEY_NOHINT = 'machi-nazo:w45:nohint';

export type W45Stage = 'play' | 'stairs' | 'epilogue' | 'done';
export type W45Floor = { flags: Flags; bag: string[] } | null;
export type W45State = {
  /** いまの階（0=5F … 4=1F） */
  floor: number;
  stage: W45Stage;
  floors: W45Floor[];
  /** ヒントを見た回数（全部の階の合計） */
  hints: number;
};

export function freshW45(): W45State {
  return { floor: 0, stage: 'play', floors: [null, null, null, null, null], hints: 0 };
}

export function loadW45(): W45State | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<W45State>;
    if (typeof p.floor !== 'number' || p.floor < 0 || p.floor > 4) return null;
    if (!['play', 'stairs', 'epilogue', 'done'].includes(String(p.stage))) return null;
    if (!Array.isArray(p.floors) || p.floors.length !== 5) return null;
    return { floor: p.floor, stage: p.stage as W45Stage, floors: p.floors as W45Floor[], hints: typeof p.hints === 'number' ? p.hints : 0 };
  } catch {
    return null;
  }
}

export function saveW45(s: W45State): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // 保存できなくても続けられる
  }
}

export function clearW45(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(KEY);
  } catch {
    // 何もしない
  }
}

/** ヒントなしでクリアしたことがあるか */
export function hasNoHintClear(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(KEY_NOHINT) === '1';
  } catch {
    return false;
  }
}

export function markNoHintClear(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY_NOHINT, '1');
  } catch {
    // 何もしない
  }
}
