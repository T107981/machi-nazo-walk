// 制作者モード：みんなが作る謎。いまは、この端末の中だけに保存される（審査・公開の仕組みは準備中）。
import { checkText } from './moderation';
import type { Line } from './script';
import type { SubPuzzle } from './commute';

const KEY = 'machi-nazo:works:v1';
export const CHAR_ICONS = ['☺', '☻', '♥', '★', '☾', '❀', '✿', '☁'] as const;
export const SCENE_MAX = 20;

export type Char = { id: string; name: string; icon: string };
export type Scene =
  | { k: 'talk'; who: string; text: string }
  | { k: 'puzzle'; title: string; question: string; answers: string; hints: [string, string, string] };

export type Work = {
  id: string;
  title: string;
  author: string;
  chars: Char[];
  scenes: Scene[];
  status: 'draft' | 'trial';
  ts: number;
};

/** 合言葉。本番では環境変数 VITE_CREATOR_PASSWORD で変える。※画面の入口の鍵で、強い防御ではありません */
export function creatorPassword(): string {
  return (import.meta.env?.VITE_CREATOR_PASSWORD as string | undefined) || 'kasanaria';
}

export const SAMPLE: Work = {
  id: 'sample1',
  title: 'サンプル：消えた置き手紙',
  author: 'リュカ',
  chars: [{ id: 'c1', name: 'ねこ', icon: '☺' }],
  scenes: [
    { k: 'talk', who: 'ryuka', text: 'これは、みんなが作る謎の見本だぞ。' },
    { k: 'talk', who: 'c1', text: 'にゃあ。置き手紙が、ひっくり返ってるにゃ。' },
    { k: 'puzzle', title: '逆さまの手紙', question: '手紙には「うよはお」と書いてある。右から読むと？', answers: 'おはよう', hints: ['右から読んでみよう。', '最後の文字から。', '朝のあいさつ。'] },
    { k: 'talk', who: 'ryuka', text: 'やるじゃないか！' },
  ],
  status: 'trial',
  ts: 0,
};

export function loadWorks(): Work[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    const mine = raw ? (JSON.parse(raw) as Work[]) : [];
    return [...mine, SAMPLE];
  } catch {
    return [SAMPLE];
  }
}
function mineOnly(): Work[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Work[]) : [];
  } catch {
    return [];
  }
}
export function saveWork(w: Work): void {
  const rest = mineOnly().filter((x) => x.id !== w.id);
  try {
    localStorage.setItem(KEY, JSON.stringify([{ ...w, ts: Date.now() }, ...rest]));
  } catch {
    // 保存できなくても続けられる
  }
}
export function newWork(author: string): Work {
  return { id: `w${Date.now()}`, title: '', author, chars: [], scenes: [], status: 'draft', ts: Date.now() };
}

/** 提出前のチェック。問題があれば、理由を返す */
export function validateWork(w: Work): string | null {
  if (w.title.trim() === '') return 'タイトルを入れてください。';
  if (w.scenes.length === 0) return '場面を1つ以上、足してください。';
  if (!w.scenes.some((s) => s.k === 'puzzle')) return '謎を1つ以上、入れてください。';
  for (const s of w.scenes) {
    if (s.k === 'puzzle' && (s.question.trim() === '' || s.answers.trim() === '')) return '謎の問題文と答えを入れてください。';
    if (s.k === 'talk' && s.text.trim() === '') return '空のセリフがあります。';
  }
  const all = [w.title, ...w.chars.map((c) => c.name), ...w.scenes.flatMap((s) => (s.k === 'talk' ? [s.text] : [s.title, s.question, ...s.hints]))];
  for (const t of all) {
    const c = checkText(t);
    if (!c.ok) return c.reason + `（「${t.slice(0, 12)}…」）`;
  }
  return null;
}

/** 場面のならびを、遊ぶ順番の部品にする（会話はまとめて1つ、謎は1つずつ） */
export type Part = { t: 'dialogue'; lines: Line[] } | { t: 'puzzle'; puzzle: SubPuzzle };
export function toParts(w: Work): Part[] {
  const parts: Part[] = [];
  for (const s of w.scenes) {
    if (s.k === 'puzzle') {
      parts.push({
        t: 'puzzle',
        puzzle: {
          title: s.title.trim() || '謎',
          question: s.question,
          answers: s.answers.split(/[,、，\n]/).map((a) => a.trim()).filter(Boolean),
          hints: s.hints.map((h) => h.trim() || '（ヒントはありません）') as SubPuzzle['hints'],
        },
      });
      continue;
    }
    const c = w.chars.find((x) => x.id === s.who);
    const line: Line =
      s.who === 'narr' ? { speaker: null, text: s.text }
      : s.who === 'mio' ? { speaker: 'mio', text: s.text }
      : s.who === 'ryuka' ? { speaker: 'ryuka', text: s.text }
      : { speaker: 'unknown', text: s.text, name: c ? `${c.icon} ${c.name}` : '？？？' };
    const last = parts[parts.length - 1];
    if (last && last.t === 'dialogue') last.lines.push(line);
    else parts.push({ t: 'dialogue', lines: [line] });
  }
  if (parts.length === 0 || parts[parts.length - 1].t === 'puzzle') {
    parts.push({ t: 'dialogue', lines: [{ speaker: 'system', text: '《おしまい。遊んでくれて、ありがとう！》' }] });
  }
  return parts;
}
