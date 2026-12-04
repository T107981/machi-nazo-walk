// アジャスターのランク。行動ごとにポイントがたまる（この端末の中だけに保存）。
const KEY = 'machi-nazo:rank:v1';

export type Tag = 'main' | 'area' | 'sub' | 'repair' | 'find' | 'surface' | 'deep';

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
  try {
    localStorage.setItem(KEY, JSON.stringify(log));
  } catch {
    // 保存できなくても続けられる
  }
  return true;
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
  const counts: Record<Tag, number> = { main: 0, area: 0, sub: 0, repair: 0, find: 0, surface: 0, deep: 0 };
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
