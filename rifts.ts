// ゆがみマップの、ゆがみ・？ポイントの作り方。
// 世界を約270mの格子に区切り、格子ごとに「同じ場所には、いつも同じものがある」ように決める（全員に同じ地図が見える）。
// いまは仮の自動配置。本番では、決まった場所のデータ（作った場所）に差し替えられる。
import type { SubPuzzle } from './commute';
import { CULPRIT_PUZZLES, RULE_PUZZLES } from './puzzles2';

export const CELL_DEG = 0.0025;

export type MapPoint = {
  id: string;
  lat: number;
  lon: number;
  /** rift = ゆがみ / unknown = ？ポイント */
  kind: 'rift' | 'unknown';
  /** ？を開けたときに何が出るか（kind が unknown のときだけ使う） */
  hidden: 'item' | 'rift';
  /** 1〜3 */
  level: number;
  name: string;
  feeling: string;
  /** ゆがみの中の世界のタイプ（人それぞれ） */
  world: (typeof WORLDS)[number];
};

function hash(a: number, b: number, salt: number): number {
  let h = (a * 374761393 + b * 668265263 + salt * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const NAMES: Array<[string, string]> = [
  ['取りあげられた「がんばろう」', '毎日つづけてきたことへ向かう気持ちを、ウツロが奪っていった。'],
  ['しぼんだ夢', '「いつか」と思い描いていた夢への気持ちが、色をなくしている。'],
  ['消えかけた「やってみたい」', '始めようとした気持ちが、ふっと薄くなった。'],
  ['止まった「あと少し」', 'あと少しで届くはずの気持ちが、途中で止まっている。'],
  ['くもった「楽しい」', '好きだったことの楽しさを、ウツロが持っていった。'],
  ['とけた「また明日」', '明日への気持ちが、あやふやになってしまった。'],
  ['色あせた「ありがとう」', '伝えたかった気持ちが、言葉になる前に薄れてしまった。'],
  ['折れかけた「もう一度」', 'もう一度挑む気持ちを、ウツロがそっと折っていった。'],
];
const MORE_NAMES = ['しずんだ「ただいま」', '遠のいた「いってきます」', 'ほどけた「約束」', 'かすれた「好き」'];
export const WORLDS = [
  { name: '星のオルゴール塔', icon: '🗼', floors: 3 },
  { name: '水晶の森', icon: '🔮', floors: 3 },
  { name: '空の図書館', icon: '📚', floors: 4 },
  { name: '氷の回廊', icon: '❄', floors: 3 },
  { name: '花ひらく時計台', icon: '🕰', floors: 2 },
];

export function pointsInBounds(minLat: number, minLon: number, maxLat: number, maxLon: number): MapPoint[] {
  const out: MapPoint[] = [];
  const ix0 = Math.floor(minLon / CELL_DEG);
  const ix1 = Math.floor(maxLon / CELL_DEG);
  const iy0 = Math.floor(minLat / CELL_DEG);
  const iy1 = Math.floor(maxLat / CELL_DEG);
  if ((ix1 - ix0 + 1) * (iy1 - iy0 + 1) > 400) return out;
  for (let ix = ix0; ix <= ix1; ix++) {
    for (let iy = iy0; iy <= iy1; iy++) {
      if (hash(ix, iy, 1) > 0.62) continue;
      const lon = (ix + 0.1 + hash(ix, iy, 2) * 0.8) * CELL_DEG;
      const lat = (iy + 0.1 + hash(ix, iy, 3) * 0.8) * CELL_DEG;
      const unknown = hash(ix, iy, 4) < 0.4;
      const nm = NAMES[Math.floor(hash(ix, iy, 5) * NAMES.length)];
      const level = 1 + Math.floor(hash(ix, iy, 6) * 3);
      out.push({
        id: `${ix}_${iy}`,
        lat,
        lon,
        kind: unknown ? 'unknown' : 'rift',
        hidden: hash(ix, iy, 7) < 0.55 ? 'item' : 'rift',
        level,
        name: hash(ix, iy, 8) < 0.2 ? MORE_NAMES[Math.floor(hash(ix, iy, 9) * MORE_NAMES.length)] : nm[0],
        feeling: nm[1],
        world: WORLDS[Math.floor(hash(ix, iy, 10) * WORLDS.length)],
      });
    }
  }
  return out;
}

/** 奥まで入ったときの、所要時間（分）・難易度・移動予測範囲（半径m） */
export function deepInfo(p: MapPoint): { minutes: number; stars: string; radius: number } {
  return { minutes: 8 + p.level * 6, stars: '★'.repeat(p.level) + '☆'.repeat(3 - p.level), radius: 150 };
}

// ---------- 場所の記録（この端末の中だけ） ----------
const KEY = 'machi-nazo:map:v1';
export type MapSave = { found: string[]; cleared: Record<string, 's' | 'd'>; items: number };

export function loadMapSave(): MapSave {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    if (raw) {
      const v = JSON.parse(raw) as Partial<MapSave>;
      return { found: v.found ?? [], cleared: v.cleared ?? {}, items: v.items ?? 0 };
    }
  } catch {
    // 読めなければ初期値
  }
  return { found: [], cleared: {}, items: 0 };
}
export function saveMapSave(s: MapSave): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // 保存できなくても続けられる
  }
}

// ---------- 謎の作り方（種から、いつも同じ謎が出る） ----------
const GOJUON = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん'.split('');
const WORDS = ['おかえり', 'おつかれ', 'またね', 'あした', 'すき', 'おはよう', 'こんにちは', 'さよなら', 'ほたる', 'ゆうひ'];

function shift(word: string, d: number): string {
  return word
    .split('')
    .map((ch) => {
      const i = GOJUON.indexOf(ch);
      return i < 0 ? ch : GOJUON[(i + d + GOJUON.length) % GOJUON.length];
    })
    .join('');
}

export function makePuzzle(seed: number, kind: 'rev' | 'shift' | 'seq' | 'rule' | 'culprit', n: number): SubPuzzle {
  const r = (salt: number) => hash(seed, n, salt + 40);
  if (kind === 'rule') return RULE_PUZZLES[Math.floor(r(11) * RULE_PUZZLES.length)];
  if (kind === 'culprit') return CULPRIT_PUZZLES[Math.floor(r(12) * CULPRIT_PUZZLES.length)];
  const word = WORDS[Math.floor(r(1) * WORDS.length)];
  if (kind === 'rev') {
    return {
      title: '逆さまの伝言',
      question: `ゆがみの壁に、逆から書かれた文字が浮かんでいる。\n\n　${word.split('').reverse().join('')}\n\n本当の言葉は？`,
      answers: [word],
      hints: ['右から左へ、読んでみよう。', '最後の文字が、いちばん最初の文字になる。', `${word.length}文字の、あいさつや気持ちの言葉。`],
    };
  }
  if (kind === 'shift') {
    const shown = shift(word, 1);
    return {
      title: 'ずれた文字',
      question: `文字が、五十音で1つ後ろにずれてしまっている。\n\n　${shown}\n\nもとの言葉は？`,
      answers: [word],
      hints: ['「あいうえお かきくけこ…」の並び順で考えよう。', '1つ前の文字に戻す。「か」なら「お」。', `${word.length}文字。${word[0]}から始まる言葉。`],
    };
  }
  const a = 2 + Math.floor(r(2) * 5);
  const d = 2 + Math.floor(r(3) * 5);
  const seq = [0, 1, 2, 3].map((i) => a + d * i);
  return {
    title: '止まった数字',
    question: `ゆがみの時計が、数字を刻んでいる。\n\n　${seq.join('　→　')}　→　？\n\n？に入る数字は？`,
    answers: [String(a + d * 4)],
    hints: ['となりの数字との差を見てみよう。', `差は、いつも ${d}。`, `${seq[3]} の次は？`],
  };
}

export const RIFT_INTRO = (name: string, feeling: string, world = '') =>
  `リュカ『ここだ！「${name}」……。ウツロの仕業だな。』\n\n《ゆがみを感知。${feeling}》\n\n光が広がり、${world ? `「${world}」の` : 'きれいな'}ファンタジーの世界が、目の前に現れた。\n\nリュカ『ウツロは、大事なものを隠すとき、いつもこうやって暗号を置いていくんだよな……。ひとつずつ、ほどくぞ。』`;
export const RIFT_MID = 'リュカ『いいぞ。奪われた気持ちが、少しずつ戻ってきた。』';
export const RIFT_OUTRO = (name: string) =>
  `リュカ『……見ろ。「${name}」が、ちゃんと重なっていく。』\n\n《ゆがみの核を修復。奪われた気持ちが、持ち主のもとへ戻りました。》\n\nリュカ『お疲れ！それにしても、よく最後まで付き合ってくれたな。』`;

// ---------- ルートを歩いて解く（1周するゆがみ） ----------
export const WALK_INTRO = (name: string, world: string, oneWay: boolean) =>
  `リュカ『ここが入口だ。「${name}」……「${world}」のゆがみだな。ウツロに奪われた気持ちのかけらが、道のりに3つ散らばってる。』\n\nリュカ『${oneWay ? '地図の道をたどって、ゆがみの奥にある核まで、進むぞ。' : '地図の道をたどって、ぐるっと一周して、ここへ戻ってくるぞ。'}地点ごとに、ウツロの置いていった仕掛けが待ってる。』\n\n《歩きながらスマホを見ないでください。立ち止まって、安全な場所で。》`;
export const WALK_CP = [
  'リュカ『ひとつ目のかけらだ。……ここで、がんばろうって気持ちが途切れたみたいだな。』',
  'リュカ『ふたつ目。さっきより、きらめきが濃い。ゆがみの奥へ、近づいてるぞ。』',
  'リュカ『最後のかけらだ。……聞こえるか？　もう一度やりたいって気持ちが、ここでずっと待ってたんだ。』',
];
export const WALK_GOT = (n: number) => `《気持ちのかけらを1つ回収しました（${n}/3）》`;
export const WALK_BACK = (oneWay: boolean) => oneWay ? 'リュカ『3つ、拾えたな。この先に核がある。向かうぞ！』' : 'リュカ『3つ、拾えたな。核へ戻ろう。出口は、最初の場所だ。』';
export const WALK_OUTRO = (name: string) =>
  `リュカ『……重なった。「${name}」が、もとの場所へ戻っていく。』\n\n《ゆがみの核を修復。奪われた気持ちが、持ち主のもとへ戻りました。》\n\nリュカ『おつかれ！　この道のりは、ちゃんと君の足跡になったぞ。』`;

/** ゆがみの奥（3問）と、歩くルート（3地点）の謎の並び。「石碑のきまり → 犯人選び → 暗号」の順に、場所ごとに少し変わる */
export function riftKinds(seed: number): Array<'rule' | 'culprit' | 'rev' | 'shift' | 'seq'> {
  const last = (['rev', 'shift', 'seq'] as const)[Math.floor(hash(seed, 99, 5) * 3)];
  return ['rule', 'culprit', last];
}
