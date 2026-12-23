// 脱出ゲーム方式の「大きなゆがみ」。探す・拾う・使う、で進む。謎は、ストーリーの流れの中にある。
export type Flags = Record<string, boolean>;

/** 画面の中で動かす、しかけの種類（EscapeWidgets.tsx で作る） */
export type WidgetKind = 'strike' | 'net' | 'mirror' | 'shadow' | 'windows' | 'answer' | 'choice' | 'order' | 'chat' | 'overlay';

/** 汎用のしかけの設定（『朝の赤ペン』『となりの机』で使う） */
export type WidgetCfg = {
  prompt?: string;
  /** answer / overlay：こたえ（ひらがな） */
  answers?: string[];
  /** choice / chat：えらぶ */
  options?: Array<{ text: string; color?: string; opacity?: number }>;
  correct?: number;
  /** order：順にタップ */
  items?: Array<{ id: string; label: string }>;
  order?: string[];
  ng?: string;
  /** chat：2つの画面 */
  panes?: Array<{ title: string; msgs: Array<{ side: 'l' | 'r'; text: string }> }>;
  /** overlay：重ね見 */
  word?: string;
  decoy?: string;
};
export type WidgetDef = {
  kind: WidgetKind;
  /** 解けたときに立てるフラグ */
  flag: string;
  /** 解けたときの文章 */
  ok: string;
  /** これが立っていないと開けない */
  need?: string;
  needText?: string;
  cfg?: WidgetCfg;
};

export type Obj = {
  id: string;
  icon: string;
  name: string;
  /** 調べたときの文章（状況によって変わる） */
  look: (f: Flags) => string;
  /** 拾えるもの */
  take?: { item: string; flag: string; text: string };
  /** 持ち物を使ったときの変化 */
  use?: Array<{ item: string; flag: string; text: string }>;
  /** 触ると、一度だけ起きること（スイッチを押す、など） */
  act?: { flag: string; text: string };
  /** 画面の中で動かす、しかけ（展開図、重ね見、など） */
  widget?: WidgetDef;
  /** 記号を順に押す仕掛け */
  code?: { options: string[]; answer: string; flag: string; ng: string; ok: string };
};

export type ItemDef = { id: string; name: string; icon: string; note: string };

export type EscapeScene = {
  id: string;
  title: string;
  world: string;
  intro: string;
  outro: string;
  items: ItemDef[];
  objects: Obj[];
  /** ヒント：状況に合わせて、段階的に */
  hint: (f: Flags, level: number) => string;
  clearFlag: string;
};

export const TOWER: EscapeScene = {
  id: 'tower',
  title: '星のオルゴール塔',
  world: '第1階層',
  intro:
    'リュカ『着いたぞ。ここが、大きなゆがみの入口……。』\n\n光の粒が舞い上がり、目の前に、星空へのびる白い塔が現れた。中庭には光る噴水。奥には大きな扉。\n\n《ゆがみを感知。「もう一度、弾いてみたい」という気持ちが、奪われています。》\n\nリュカ『ウツロは、大事なものを隠すとき、いつも変なものを置いていくんだよな……。暗号とか、使い方のわからない道具とかな。』\n\nリュカ『まわりを調べて、拾って、使ってみろ。ひとつずつ、ほどけば開くはずだ。』',
  outro:
    '扉に、4つのしるしが順に灯った。月、星、鳥、雲。\n\nオルゴールの旋律が、塔いっぱいにひびく。扉が、ゆっくりと開いた。\n\n《ゆがみの核を修復。奪われていた「もう一度、弾いてみたい」という気持ちが、持ち主のもとへ戻りました。》\n\nリュカ『やったな！　ウツロのやつ、音がきらいだったらしい。……だから、音の仕掛けを隠したんだな。』',
  items: [{ id: 'key', name: '羽根の鍵', icon: '🪶', note: '先が羽根の形をした、銀の小さな鍵。使い道は、よくわからない。' }],
  clearFlag: 'cleared',
  objects: [
    {
      id: 'fountain',
      icon: '⛲',
      name: '噴水',
      look: (f) =>
        f.gotKey ? '光る水が、静かにあふれている。水面に、塔の影がゆれている。' : '塔の中庭にある、光る水の噴水。底で、何かがきらりと光っている。',
      take: { item: 'key', flag: 'gotKey', text: '水に手を入れると、羽根の形をした銀の鍵が指にふれた。\n《取得：羽根の鍵》\nリュカ『ふつうの鍵とは、ちょっと形がちがうな。どこに使うんだ？』' },
    },
    {
      id: 'musicbox',
      icon: '🎶',
      name: 'オルゴール',
      look: (f) =>
        f.played
          ? '台座の上のオルゴール。旋律は「ミ・ド・ソ・ラ」。同じ4つの音が、くり返し流れている。'
          : '台座の上の、大きなオルゴール。横に、小さなねじ穴がある。いまは、ぴくりとも鳴らない。',
      use: [
        {
          item: 'key',
          flag: 'played',
          text: '羽根の鍵を、ねじ穴に差してまわした。ふつうの鍵じゃなくて、ねじ巻きの鍵だったらしい。\n\nオルゴールが、ゆっくり鳴りはじめた。\n「ミ・ド・ソ・ラ」。同じ旋律が、くり返される。\nリュカ『音だ！　ウツロは、音を隠してたんだな。』',
        },
      ],
    },
    {
      id: 'stele',
      icon: '🪨',
      name: '石碑',
      look: () =>
        '中庭の端に、古い石碑が立っている。詩が刻まれていた。\n\n　月は　ミのまどから　のぞき\n　星は　ドのまどから　またたき\n　鳥は　ソのまどから　はばたき\n　雲は　ラのまどから　ながれる\n\n下には、小さく「音をたどり、空をならべよ」とある。',
    },
    {
      id: 'shelf',
      icon: '📚',
      name: '本だな',
      look: () =>
        '壁ぎわの本だな。ウツロの落書きだらけだ。「どうせムダ」「あとで」「やめちまえ」。\n\n破れた楽譜が散らばっている。読める文字は「ド」「レ」「ミ」だけ。\nリュカ『……こうやって、やる気をけずっていくんだ。許せねえ。』',
    },
    {
      id: 'door',
      icon: '🚪',
      name: '星の扉',
      look: (f) =>
        f.cleared
          ? '扉は、開いている。'
          : '塔の奥の大きな扉。4つの空のしるし「月・星・鳥・雲」が並んでいて、順に押す仕掛けのようだ。まちがえると、押したしるしは全部消える。',
      code: {
        options: ['月', '星', '鳥', '雲'],
        answer: '月星鳥雲',
        flag: 'cleared',
        ok: '4つのしるしが、順に灯った。',
        ng: 'しるしが、すっと消えてしまった。……順番が、ちがうみたいだ。',
      },
    },
  ],
  hint: (f, level) => {
    const stage = !f.gotKey ? 0 : !f.played ? 1 : 2;
    const hs = [
      ['まず、まわりを調べてみよう。光ってるものがなかったか？', '噴水の底で、何かが光っていた。', '噴水を調べて、拾ってみろ。'],
      ['拾った鍵は、どこかに使うはずだ。', '「ねじ穴」のあるものが、あったよな。', '羽根の鍵を選んで、オルゴールに使ってみろ。'],
      ['オルゴールの旋律と、石碑の詩を、見くらべてみろ。', 'ミ・ド・ソ・ラの順に、それぞれの「まど」から、何が見える？', 'ミ＝月、ド＝星、ソ＝鳥、ラ＝雲。その順に、扉のしるしを押せ。'],
    ];
    return hs[stage][Math.min(level, 2)];
  },
};
