// アジャスターのランク。行動ごとにポイントがたまる（この端末の中だけに保存）。
const KEY = 'machi-nazo:rank:v1';

export type Tag = 'main' | 'area' | 'sub' | 'repair' | 'find' | 'surface' | 'deep' | 'mission';

/** ポイントの表（プロフィールにも表示する） */
export const POINT_TABLE: Array<{ tag: Tag; label: string; pts: number; note: string }> = [
  { tag: 'main', label: 'メインストーリーのクリア', pts: 50, note: '1話ごと' },
  { tag: 'area', label: '活動エリアの補正', pts: 5, note: '1日1回' },
  { tag: 'sub', label: '途中下車のサブストーリー', pts: 15, note: '1日1回' },
  { tag: 'repair', label: '修理屋で直す', pts: 8, note: '預かりものごと' },
  { tag: 'find', label: '？ポイントを見つける', pts: 5, note: '場所ごと' },
  { tag: 'surface', label: 'ゆがみの表面を繕う', pts: 10, note: '場所ごと' },
  { tag: 'deep', label: 'ゆがみの中へ入って解決', pts: 40, note: '場所ごと' },
];

export const RANKS = [
  { id: 'E', name: '見習い', min: 0 },
  { id: 'D', name: '初級', min: 40 },
  { id: 'C', name: '一般', min: 120 },
  { id: 'B', name: '上級', min: 300 },
  { id: 'A', name: '特級', min: 650 },
  { id: 'S', name: 'マスター', min: 1200 },
] as const;

type Log = Record<string, { p: number; t: Tag }>;

function load(): Log {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    return raw ? (JSON.parse(raw) as Log) : {};
  } catch {
    return {};
  }
}

/** ポイントを足す。同じ key（同じ出来事）は一度だけ。足したら true */
export function addPoints(key: string, tag: Tag): boolean {
  const log = load();
  if (log[key]) return false;
  const pts = POINT_TABLE.find((r) => r.tag === tag)?.pts ?? 0;
  log[key] = { p: pts, t: tag };
  save(log);
  // ゆがみを解決したら、デイリーミッション「ゆがみを1つ解決する」も達成
  if (tag === 'surface' || tag === 'deep') markMission('solve');
  return true;
}

function save(log: Log) {
  try {
    localStorage.setItem(KEY, JSON.stringify(log));
  } catch {
    // 保存できなくても続けられる
  }
}

/** デイリーミッション（毎日リセット）。達成すると、ランクのポイントが入る */
export const MISSIONS = [
  { id: 'login', label: 'ログインボーナス', note: 'この画面を開くだけ', pts: 2 },
  { id: 'map', label: 'ゆがみマップを開く', note: 'ホームの左下から', pts: 3 },
  { id: 'ar', label: 'ARでゆがみを探す', note: '近くのゆがみで「ARで探す」', pts: 4 },
  { id: 'solve', label: 'ゆがみを1つ解決する', note: '表面を繕う／中へ入る／大きなゆがみ', pts: 8 },
] as const;
export type MissionId = (typeof MISSIONS)[number]['id'];

/** 今日の日付（端末の時刻）。例：2026-12-23 */
export function todayKey(d = new Date()): string {
  const z = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

/** ミッションを達成にして、ポイントを足す。今日すでに達成していれば何もしない。足したら true */
export function markMission(id: MissionId): boolean {
  const m = MISSIONS.find((x) => x.id === id);
  if (!m) return false;
  const log = load();
  const key = `mission:${todayKey()}:${id}`;
  if (log[key]) return false;
  log[key] = { p: m.pts, t: 'mission' };
  save(log);
  return true;
}

export function missionStatus(): Array<{ id: MissionId; done: boolean }> {
  const log = load();
  const day = todayKey();
  return MISSIONS.map((m) => ({ id: m.id, done: !!log[`mission:${day}:${m.id}`] }));
}

export type RankInfo = {
  total: number;
  rank: (typeof RANKS)[number];
  next: (typeof RANKS)[number] | null;
  /** 次のランクまでの進み具合 0〜1 */
  progress: number;
  counts: Record<Tag, number>;
};

export function getRankInfo(): RankInfo {
  const log = load();
  const counts: Record<Tag, number> = { main: 0, area: 0, sub: 0, repair: 0, find: 0, surface: 0, deep: 0, mission: 0 };
  let total = 0;
  for (const v of Object.values(log)) {
    total += v.p;
    counts[v.t] = (counts[v.t] ?? 0) + 1;
  }
  let idx = 0;
  RANKS.forEach((r, i) => {
    if (total >= r.min) idx = i;
  });
  const rank = RANKS[idx];
  const next = RANKS[idx + 1] ?? null;
  const progress = next ? (total - rank.min) / (next.min - rank.min) : 1;
  return { total, rank, next, progress, counts };
}
