// 掲示板（いまは、この端末の中だけ。みんなで見られる形には、サーバーの接続が必要）
import { checkText } from './moderation';

const KEY = 'machi-nazo:board:v1';
export const TAGS = ['ゆがみ情報', '？ポイント', '質問', '雑談'] as const;
export type BoardTag = (typeof TAGS)[number];
export const POST_MAX = 120;

export type Post = { id: string; ts: number; name: string; tag: BoardTag; text: string; reported?: boolean; mine?: boolean };

const SEED: Post[] = [
  { id: 's1', ts: Date.UTC(2026, 10, 25), name: 'ユウ', tag: 'ゆがみ情報', text: '夕方の改札まわりは、ゆがみが濃いみたい。立ち止まって、安全な場所で見てね。' },
  { id: 's2', ts: Date.UTC(2026, 10, 26), name: 'ナナシ', tag: '？ポイント', text: '？ポイントを開けたら、預かりものが入ってた。修理屋で直せるよ。' },
  { id: 's3', ts: Date.UTC(2026, 10, 27), name: 'ミナト', tag: '質問', text: '「表面を繕う」と「中へ入る」って、ポイントは何がちがうの？' },
];

export function loadPosts(): Post[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    const mine = raw ? (JSON.parse(raw) as Post[]) : [];
    const hidden = new Set(mine.filter((p) => p.reported).map((p) => p.id));
    return [...mine.filter((p) => p.ts > 0), ...SEED].filter((p) => !hidden.has(p.id)).sort((a, b) => b.ts - a.ts);
  } catch {
    return SEED;
  }
}
function loadMine(): Post[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Post[]) : [];
  } catch {
    return [];
  }
}
function saveMine(p: Post[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // 保存できなくても続けられる
  }
}

export function addPost(name: string, tag: BoardTag, text: string): { ok: true } | { ok: false; reason: string } {
  const t = text.trim();
  if (t === '') return { ok: false, reason: '本文を書いてください。' };
  if (t.length > POST_MAX) return { ok: false, reason: `${POST_MAX}文字までです。` };
  const c = checkText(t);
  if (!c.ok) return c;
  const post: Post = { id: `m${Date.now()}`, ts: Date.now(), name, tag, text: t, mine: true };
  saveMine([post, ...loadMine()]);
  return { ok: true };
}

export function reportPost(id: string): void {
  const mine = loadMine();
  if (mine.some((p) => p.id === id)) {
    saveMine(mine.map((p) => (p.id === id ? { ...p, reported: true } : p)));
  } else {
    // サンプル投稿への通報は、この端末で隠すだけ
    saveMine([{ id, ts: 0, name: '', tag: '雑談', text: '', reported: true }, ...mine]);
  }
}
