// ゆがみマップの、ゆがみ・？ポイントの作り方。
// 世界を約270mの格子に区切り、格子ごとに「同じ場所には、いつも同じものがある」ように決める（全員に同じ地図が見える）。
// いまは仮の自動配置。本番では、決まった場所のデータ（作った場所）に差し替えられる。
import type { SubPuzzle } from './commute';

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
};

function hash(a: number, b: number, salt: number): number {
  let h = (a * 374761393 + b * 668265263 + salt * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const NAMES: Array<[string, string]> = [
  ['言えなかった「ありがとう」', 'いつか言おうと思っているうちに、タイミングを逃した気持ち。'],
  ['返しそびれた傘', '「今度返すね」のまま、季節がひとつ変わってしまった。'],
  ['送れなかった返信', '書きかけのまま、既読の手前で止まっている。'],
  ['読みかけの手紙', 'あとで読もう、と閉じたまま、ずっとそこにある。'],
  ['行きそびれた約束', '「また今度」が、いつのまにか何回も重なった。'],
  ['鳴らなかった電話', 'かけようとして、指だけが止まった夜の気持ち。'],
  ['片づけそびれた箱', 'そのうち捨てよう、と言いながら残っている。'],
  ['謝りそびれた一言', '「ごめん」の前で、ほんの少し意地がまさった。'],
];
const MORE_NAMES = ['止まった腕時計', '渡せなかった花', '聞けなかった「元気？」', '消せなかった写真'];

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
      });
    }
  }
  return out;
}

/** 奥まで入ったときの、所要時間（分）・難易度・移動予測範囲（半径m） */
export function deepInfo(p: MapPoint): { minutes: number; stars: string; radius: number } {
  return { minutes: 8 + p.level * 6, stars: '★'.repeat(p.level) + '☆'.repeat(3 - p.level), radius: 120 + p.level * 110 };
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

export function makePuzzle(seed: number, kind: 'rev' | 'shift' | 'seq', n: number): SubPuzzle {
  const r = (salt: number) => hash(seed, n, salt + 40);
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

export const RIFT_INTRO = (name: string, feeling: string) =>
  `リュカ『ここだ！「${name}」……。』\n\n《ゆがみを感知。${feeling}》\n\nリュカ『「あとで」が積もって、にごってる。ひとつずつ、ほどいていくぞ。』`;
export const RIFT_MID = 'リュカ『いいぞ。にごりが、少しずつ薄くなってきた。』';
export const RIFT_OUTRO = (name: string) =>
  `リュカ『……見ろ。「${name}」が、ちゃんと重なっていく。』\n\n《ゆがみの核を修復。持ち主の想いが、もとの場所へ戻りました。》\n\nリュカ『お疲れ！それにしても、よく最後まで付き合ってくれたな。』`;

// ---------- ルートを歩いて解く（1周するゆがみ） ----------
export const WALK_INTRO = (name: string) =>
  `リュカ『ここが入口だ。「${name}」は、ひとつの場所じゃない。道のりに「あとで」が3つ散らばってる。』\n\nリュカ『地図に出た道をたどって、ぐるっと一周するぞ。地点ごとに、謎が待ってる。』\n\n《歩きながらスマホを見ないでください。立ち止まって、安全な場所で。》`;
export const WALK_CP = [
  'リュカ『ひとつ目の「あとで」だ。……誰かが、ここで足を止めたまま、先へ進めなかったみたいだな。』',
  'リュカ『ふたつ目。さっきより、空気がにごってる。でも、道はちゃんと続いてる。』',
  'リュカ『最後の「あとで」だ。……聞こえるか？言いたかったことが、ここでずっと待ってたんだ。』',
];
export const WALK_GOT = (n: number) => `《「あとで」を1つ回収しました（${n}/3）》`;
export const WALK_BACK = 'リュカ『3つ、拾えたな。核へ戻ろう。出口は、最初の場所だ。』';
export const WALK_OUTRO = (name: string) =>
  `リュカ『……重なった。「${name}」が、ぜんぶ、もとの場所へ戻っていく。』\n\n《ゆがみの核を修復。一周の道のりで、持ち主の想いがつながりました。》\n\nリュカ『一周、おつかれ！この道のりは、ちゃんと君の足跡になったぞ。』`;
