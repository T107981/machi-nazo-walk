import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { isCorrect } from './normalize';
import type { WidgetCfg, WidgetDef } from './escape';
import {
  DIRS,
  MIRROR_ANSWER,
  MIRROR_NOTES,
  MIRROR_STACKS,
  NET_CARDS,
  NET_SLOTS,
  NET_TRAY_ORDER,
  SHADOW_ANSWER,
  SHADOW_TEXT,
  STRIKE_ANSWER,
  STRIKE_TEXT,
  WIN_ANSWER,
  WIN_COLS,
  WIN_INIT,
  WIN_WING,
  netConnected,
  type Half,
  type NetCard,
} from './windows45';

/** 大きなゆがみの、画面の中で動かすしかけ（『四十五の窓』の5つの謎） */
export function WidgetPanel({ def, onSolve }: { def: WidgetDef; onSolve: () => void }) {
  switch (def.kind) {
    case 'strike':
      return <StrikeWidget onSolve={onSolve} />;
    case 'net':
      return <NetWidget onSolve={onSolve} />;
    case 'mirror':
      return <MirrorWidget onSolve={onSolve} />;
    case 'shadow':
      return <ShadowWidget onSolve={onSolve} />;
    case 'windows':
      return <WindowsWidget onSolve={onSolve} />;
    case 'answer':
      return <GAnswer cfg={def.cfg ?? {}} onSolve={onSolve} />;
    case 'choice':
    case 'chat':
      return <GChoice cfg={def.cfg ?? {}} onSolve={onSolve} />;
    case 'order':
      return <GOrder cfg={def.cfg ?? {}} onSolve={onSolve} />;
    case 'overlay':
      return <GOverlay cfg={def.cfg ?? {}} onSolve={onSolve} />;
    default:
      return null;
  }
}

/** こたえを書いて送る欄 */
export function AnswerBox({ answers, onOk, label }: { answers: string[]; onOk: () => void; label: string }) {
  const [v, setV] = useState('');
  const [ng, setNg] = useState(false);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (isCorrect(v, answers)) onOk();
    else setNg(true);
  }
  return (
    <form className="answer-form w45-answer" onSubmit={submit}>
      <label className="label" htmlFor="w45-ans">{label}</label>
      <input id="w45-ans" type="text" value={v} onChange={(e) => { setV(e.target.value); setNg(false); }} autoComplete="off" placeholder="ひらがなで" />
      <button type="submit" className="btn primary">こたえる</button>
      {ng && <p className="feedback wrong" role="status">……ちがうみたいだ。</p>}
    </form>
  );
}

/* ───────────── 5F：決まり文句を消して、本音を残す ───────────── */
function StrikeWidget({ onSolve }: { onSolve: () => void }) {
  const chars = [...STRIKE_TEXT];
  const [off, setOff] = useState<boolean[]>(() => chars.map(() => false));
  const rest = chars.filter((_, i) => !off[i]).join('');
  const done = useRef(false);
  useEffect(() => {
    if (rest === STRIKE_ANSWER && !done.current) {
      done.current = true;
      onSolve();
    }
  }, [rest, onSolve]);
  return (
    <section className="card w45" aria-label="退職届">
      <p className="label">文字をタップすると、消せます（もう一度で、もどる）</p>
      <div className="w45-strike">
        {chars.map((c, i) => (
          <button key={i} type="button" className={`w45-ch ${off[i] ? 'off' : ''}`} aria-pressed={off[i]} aria-label={`${i + 1}文字目`} onClick={() => setOff((o) => o.map((x, k) => (k === i ? !x : x)))}>
            {c}
          </button>
        ))}
      </div>
      <p className="w45-rest" aria-live="polite">のこり：{rest || '　'}</p>
      <button type="button" className="btn ghost" onClick={() => setOff(chars.map(() => false))}>ぜんぶ、もどす</button>
      <AnswerBox answers={[STRIKE_ANSWER]} onOk={() => { if (!done.current) { done.current = true; onSolve(); } }} label="または、見つけた言葉を書く" />
    </section>
  );
}

/* ───────────── 4F：展開図の箱 ───────────── */
function HalfGlyph({ h }: { h: Half }) {
  return (
    <span className={`hg hg-${h.part}`} aria-hidden="true">
      <span className="hg-g">{h.g}</span>
    </span>
  );
}

function CardView({ card, rot }: { card: NetCard; rot: number }) {
  return (
    <span className="net-card" style={{ transform: `rotate(${rot * 90}deg)` }}>
      <span className="net-text">
        {card.lines.map((l, i) => (
          <span key={i} className="net-line">{l}</span>
        ))}
      </span>
      {DIRS.map((d) => {
        const h = card.edges[d];
        return h ? (
          <span key={d} className={`net-half ${d}`}>
            <HalfGlyph h={h} />
          </span>
        ) : null;
      })}
    </span>
  );
}

function NetWidget({ onSolve }: { onSolve: () => void }) {
  const [slots, setSlots] = useState<Array<string | null>>(() => NET_SLOTS.map(() => null));
  const [rots, setRots] = useState<Record<string, number>>(() => Object.fromEntries(NET_CARDS.map((c) => [c.id, c.rot])));
  const [sel, setSel] = useState<string | null>(null);
  const [msg, setMsg] = useState('面をえらんで、展開図の場所にならべよう。');
  const tray = NET_TRAY_ORDER.filter((id) => !slots.includes(id));

  function check(next: Array<string | null>, r: Record<string, number>) {
    if (next.some((x) => x === null)) {
      setMsg('面をえらんで、展開図の場所にならべよう。');
      return;
    }
    const res = netConnected(next.map((id) => ({ id: id as string, rot: r[id as string] })));
    if (res.ok === res.total) {
      setMsg('ぜんぶの辺で、文字がつながった。');
      onSolve();
    } else {
      setMsg(`つながっていない辺が ${res.total - res.ok} か所ある。向きは、そろっているかな？`);
    }
  }

  function pickTray(id: string) {
    setSel((s) => (s === id ? null : id));
  }
  function clickSlot(i: number) {
    const here = slots[i];
    if (sel === null) {
      if (here) setSel(here);
      return;
    }
    if (here === sel) return;
    const next = [...slots];
    const from = next.indexOf(sel);
    if (from >= 0) next[from] = here;
    next[i] = sel;
    setSlots(next);
    setSel(null);
    check(next, rots);
  }
  function rotate() {
    if (!sel) return;
    const r = { ...rots, [sel]: (rots[sel] + 1) % 4 };
    setRots(r);
    check(slots, r);
  }
  function back() {
    if (!sel) return;
    const next = slots.map((x) => (x === sel ? null : x));
    setSlots(next);
    setSel(null);
    check(next, rots);
  }

  return (
    <section className="card w45" aria-label="母の箱の展開図">
      <p className="label">箱を、ひらいた形に、ならべる</p>
      <p className="muted small">面をタップして選び、下の枠をタップして置きます。選んだ面は「まわす」で向きを直せます。</p>
      <div className="net-tray" aria-label="手もとの面">
        {tray.length === 0 && <span className="muted small">すべて、置きました。</span>}
        {tray.map((id) => {
          const card = NET_CARDS.find((c) => c.id === id)!;
          return (
            <button key={id} type="button" className={`net-pick ${sel === id ? 'on' : ''}`} data-card={id} aria-pressed={sel === id} aria-label={`手もとの面 ${card.lines.join('')}`} onClick={() => pickTray(id)}>
              <CardView card={card} rot={rots[id]} />
            </button>
          );
        })}
      </div>
      <div className="net-ctrl">
        <button type="button" className="btn secondary" disabled={!sel} onClick={rotate}>⟳ まわす</button>
        <button type="button" className="btn ghost" disabled={!sel || !slots.includes(sel)} onClick={back}>手もとへ、もどす</button>
      </div>
      <div className="net-board" aria-label="展開図">
        {NET_SLOTS.map((p, i) => {
          const id = slots[i];
          const card = id ? NET_CARDS.find((c) => c.id === id)! : null;
          return (
            <button
              key={i}
              type="button"
              className={`net-slot ${id && sel === id ? 'on' : ''}`}
              data-slot={i}
              style={{ gridColumn: p.col + 1, gridRow: p.row + 1 }}
              aria-label={card ? `場所${i + 1}：面を置いてある` : `場所${i + 1}：空き`}
              onClick={() => clickSlot(i)}
            >
              {card ? <CardView card={card} rot={rots[card.id]} /> : <span className="net-empty">{i + 1}</span>}
            </button>
          );
        })}
      </div>
      <p className="w45-rest" role="status" aria-live="polite">{msg}</p>
    </section>
  );
}

/* ───────────── 3F：重なった鏡文字 ───────────── */
function MirrorWidget({ onSolve }: { onSolve: () => void }) {
  return (
    <section className="card w45" aria-label="湯気の鏡">
      <p className="label">書き置きの、最後の言葉</p>
      <ul className="mir-notes small">
        {MIRROR_NOTES.map((n) => (
          <li key={n.d}><b>{n.d}</b>　{n.t}</li>
        ))}
      </ul>
      <p className="label">くもった鏡</p>
      <p className="muted small">何晩ぶんも重なった、指のあと。</p>
      <div className="mir-glass" aria-label="鏡の重なった文字">
        {MIRROR_STACKS.map((stack, s) => (
          <span key={s} className="mir-stack">
            {stack.map((g, i) => (
              <span
                key={i}
                className="mir-g"
                style={{ transform: `translate(${(((i * 37 + s * 11) % 9) - 4) * 2.2}px, ${(((i * 53 + s * 7) % 9) - 4) * 1.6}px) rotate(${(((i * 29 + s * 5) % 17) - 8) * 1.5}deg)` }}
              >
                {g}
              </span>
            ))}
          </span>
        ))}
      </div>
      <AnswerBox answers={[MIRROR_ANSWER]} onOk={onSolve} label="あかりの、最後の言葉" />
    </section>
  );
}

/* ───────────── 2F：ガラスとカーテンの切り紙 ───────────── */
const SW = 300;
const SH = 84;
const CELL = 8;
function owner(cx: number, cy: number): number {
  return ((cx + (Math.floor(cy / 2) % 2)) >> 1) % 2;
}
function cellRects(who: number): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  for (let cy = 0; cy < Math.ceil(SH / CELL); cy++) for (let cx = 0; cx < Math.ceil(SW / CELL); cx++) if (owner(cx, cy) === who) out.push({ x: cx * CELL, y: cy * CELL });
  return out;
}
const GLASS = cellRects(0);
const CURTAIN = cellRects(1);

function ShadowWidget({ onSolve }: { onSolve: () => void }) {
  const [dx, setDx] = useState(46);
  const [outside, setOutside] = useState(false);
  const aligned = Math.abs(dx) <= 4;
  const eff = aligned ? 0 : dx;
  const mirror = `translate(${SW},0) scale(-1,1)`;
  const txt = (fill: string) => (
    <g transform={mirror}>
      <text x={SW / 2} y={60} textAnchor="middle" fontSize="46" fontWeight="700" fill={fill} textLength="264" lengthAdjust="spacingAndGlyphs">{SHADOW_TEXT}</text>
    </g>
  );
  return (
    <section className="card w45" aria-label="窓とカーテン">
      <p className="label">ガラスの上に、カーテンを重ねる</p>
      <div className="sh-view">
        <svg viewBox={`0 0 ${SW} ${SH}`} className="sh-svg" style={{ transform: outside ? 'scaleX(-1)' : 'none' }} role="img" aria-label="窓に貼られた切り紙">
          <defs>
            <clipPath id="sh-g">{GLASS.map((c, i) => <rect key={i} x={c.x} y={c.y} width={CELL} height={CELL} />)}</clipPath>
            <clipPath id="sh-c">{CURTAIN.map((c, i) => <rect key={i} x={c.x} y={c.y} width={CELL} height={CELL} />)}</clipPath>
          </defs>
          <rect width={SW} height={SH} fill="#0a1030" />
          <g clipPath="url(#sh-g)">{txt('#cfe9ff')}</g>
          <g transform={`translate(${eff},0)`}>
            <g clipPath="url(#sh-c)">{txt('#ffd98a')}</g>
          </g>
        </svg>
      </div>
      <label className="label" htmlFor="sh-range">カーテンの位置</label>
      <input id="sh-range" type="range" min={-60} max={60} step={1} value={dx} onChange={(e) => setDx(Number(e.target.value))} aria-valuetext={aligned ? 'ぴったり' : 'ずれている'} />
      <p className="w45-rest" aria-live="polite">{aligned ? '文字の形が、そろった。' : 'ずれている。'}</p>
      <button type="button" className="btn secondary" aria-pressed={outside} onClick={() => setOutside((o) => !o)}>
        {outside ? '中から見る（もとにもどす）' : '外から見る（左右を入れかえる）'}
      </button>
      <AnswerBox answers={[SHADOW_ANSWER]} onOk={onSolve} label="窓に浮かんだ言葉" />
    </section>
  );
}

/* ───────────── 1F：窓に灯す ───────────── */
function WindowsWidget({ onSolve }: { onSolve: () => void }) {
  const [lit, setLit] = useState<string[]>([]);
  const [msg, setMsg] = useState('青いシールは、4枚。灯したい窓を、タップしよう。');
  const left = 4 - lit.length;

  function tap(key: string) {
    if (WIN_INIT.includes(key)) {
      setMsg('そこは、最初から灯っている窓だ。');
      return;
    }
    if (lit.includes(key)) {
      setLit(lit.filter((k) => k !== key));
      setMsg('シールを、はがした。');
      return;
    }
    if (lit.length >= 4) {
      setMsg('シールは、4枚。どれかを、はがしてから。');
      return;
    }
    const next = [...lit, key];
    setLit(next);
    if (next.length < 4) {
      setMsg('灯りがともった。');
      return;
    }
    if (WIN_ANSWER.every((k) => next.includes(k))) {
      setMsg('4つの窓が、やさしく光った。');
      onSolve();
    } else {
      setMsg('4つ灯したけれど、何も起こらない。……窓が、ちがうのかもしれない。');
    }
  }

  const cls = (key: string) => `win ${WIN_INIT.includes(key) ? 'on0' : lit.includes(key) ? 'on1' : ''}`;
  return (
    <section className="card w45" aria-label="団地の窓">
      <p className="label">のこりのシール：{left}枚</p>
      <div className="win-building" aria-label="団地の外観">
        {[...WIN_COLS.keys()].reverse().map((c) => (
          <div key={c} className="win-col">
            {WIN_COLS[c].map((g, r) =>
              g === '' ? (
                <span key={r} className="win wall" aria-hidden="true" />
              ) : (
                <button key={r} type="button" className={cls(`main:${c}:${r}`)} data-win={`main:${c}:${r}`} aria-label={`大きい棟の窓（左から${WIN_COLS.length - c}列め、上から${r + 1}段め）`} aria-pressed={lit.includes(`main:${c}:${r}`) || WIN_INIT.includes(`main:${c}:${r}`)} onClick={() => tap(`main:${c}:${r}`)} />
              ),
            )}
          </div>
        ))}
      </div>
      <p className="muted small">となりの、小さい棟</p>
      <div className="win-building wing" aria-label="となりの小さい棟">
        {[...WIN_WING.keys()].reverse().map((c) => (
          <div key={c} className="win-col">
            {WIN_WING[c].map((_g, r) => (
              <button key={r} type="button" className={cls(`wing:${c}:${r}`)} data-win={`wing:${c}:${r}`} aria-label={`小さい棟の窓（左から${WIN_WING.length - c}列め、上から${r + 1}段め）`} aria-pressed={lit.includes(`wing:${c}:${r}`)} onClick={() => tap(`wing:${c}:${r}`)} />
            ))}
          </div>
        ))}
      </div>
      <p className="w45-rest" role="status" aria-live="polite">{msg}</p>
      <button type="button" className="btn ghost" onClick={() => { setLit([]); setMsg('シールを、ぜんぶはがした。'); }}>シールを、ぜんぶはがす</button>
    </section>
  );
}


/* ───────────── 汎用のしかけ ───────────── */
function GAnswer({ cfg, onSolve }: { cfg: WidgetCfg; onSolve: () => void }) {
  return (
    <section className="card w45" aria-label="こたえを書く">
      {cfg.prompt && <p className="small multiline">{cfg.prompt}</p>}
      <AnswerBox answers={cfg.answers ?? []} onOk={onSolve} label="こたえ" />
    </section>
  );
}

/** えらぶ（chat のときは、2つの画面を並べて見せる） */
function GChoice({ cfg, onSolve }: { cfg: WidgetCfg; onSolve: () => void }) {
  const [ng, setNg] = useState<number | null>(null);
  return (
    <section className="card w45" aria-label="えらぶ">
      {cfg.panes && (
        <div className="chat-panes">
          {cfg.panes.map((pn) => (
            <div key={pn.title} className="chat-pane">
              <p className="chat-title">{pn.title}</p>
              {pn.msgs.map((m, i) => (
                <p key={i} className={`chat-msg ${m.side}`}>{m.text}</p>
              ))}
            </div>
          ))}
        </div>
      )}
      {cfg.prompt && <p className="small multiline">{cfg.prompt}</p>}
      <div className="gchoice">
        {(cfg.options ?? []).map((o, i) => (
          <button
            key={i}
            type="button"
            className={`chip gchoice-btn ${ng === i ? 'ng' : ''}`}
            style={{ color: o.color, opacity: o.opacity }}
            onClick={() => (i === cfg.correct ? onSolve() : setNg(i))}
          >
            {o.text}
          </button>
        ))}
      </div>
      {ng !== null && <p className="feedback wrong" role="status">{cfg.ng ?? '……ちがうみたいだ。'}</p>}
    </section>
  );
}

/** 順にタップして並べる */
function GOrder({ cfg, onSolve }: { cfg: WidgetCfg; onSolve: () => void }) {
  const items = cfg.items ?? [];
  const [picked, setPicked] = useState<string[]>([]);
  const [ng, setNg] = useState(false);
  function tap(id: string) {
    if (picked.includes(id)) return;
    const next = [...picked, id];
    if (next.length < items.length) {
      setPicked(next);
      setNg(false);
      return;
    }
    if (next.join('|') === (cfg.order ?? []).join('|')) onSolve();
    else {
      setNg(true);
      setPicked([]);
    }
  }
  return (
    <section className="card w45" aria-label="並べる">
      {cfg.prompt && <p className="small multiline">{cfg.prompt}</p>}
      <p className="escape-input" aria-live="polite">
        {picked.map((id) => items.find((x) => x.id === id)?.label).join(' → ') || '　'}
      </p>
      <div className="board-chips">
        {items.map((it) => (
          <button key={it.id} type="button" className={`chip ${picked.includes(it.id) ? 'on' : ''}`} disabled={picked.includes(it.id)} onClick={() => tap(it.id)}>
            {it.label}
          </button>
        ))}
      </div>
      <button type="button" className="btn ghost" onClick={() => { setPicked([]); setNg(false); }}>やりなおす</button>
      {ng && <p className="feedback wrong" role="status">{cfg.ng ?? '……順番が、ちがうみたいだ。'}</p>}
    </section>
  );
}

/* 重ね見：3枚のクリアファイル。3枚とも重なったところだけが黒くなる */
const OV_W = 44;
const OV_H = 16;
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function textCells(word: string): Set<number> {
  const out = new Set<number>();
  if (typeof document === 'undefined') return out;
  const c = document.createElement('canvas');
  const w = OV_W * 4;
  const h = OV_H * 4;
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return out;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#000';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let size = h * 0.95;
  g.font = `bold ${size}px sans-serif`;
  while (g.measureText(word).width > w * 0.94 && size > 8) {
    size -= 2;
    g.font = `bold ${size}px sans-serif`;
  }
  g.fillText(word, w / 2, h / 2 + 1);
  const d = g.getImageData(0, 0, w, h).data;
  for (let y = 0; y < OV_H; y++)
    for (let x = 0; x < OV_W; x++) {
      let dark = 0;
      for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) if (d[((y * 4 + dy) * w + x * 4 + dx) * 4] < 128) dark++;
      if (dark >= 6) out.add(y * OV_W + x);
    }
  return out;
}
function makeLayers(word: string, decoy: string): Set<number>[] {
  const real = textCells(word);
  const fake = textCells(decoy);
  const r = rng(45);
  const layers = [new Set<number>(), new Set<number>(), new Set<number>()];
  for (let i = 0; i < OV_W * OV_H; i++) {
    if (real.has(i)) {
      layers.forEach((l) => l.add(i));
    } else if (fake.has(i)) {
      layers[0].add(i);
      layers[1].add(i); // 2枚だけ重ねると、ひっかけの言葉が見える
    } else {
      const m = 1 + Math.floor(r() * 6); // 1〜6：3枚すべてには入らない
      for (let k = 0; k < 3; k++) if (m & (1 << k)) layers[k].add(i);
      if (layers.every((l) => l.has(i))) layers[Math.floor(r() * 3)].delete(i);
    }
  }
  return layers;
}
const OV_COL = ['#ff6b6b', '#6bb4ff', '#ffd23f'];
const OV_NAME = ['赤', '青', '黄'];

function GOverlay({ cfg, onSolve }: { cfg: WidgetCfg; onSolve: () => void }) {
  const layers = useMemo(() => makeLayers(cfg.word ?? 'たよって', cfg.decoy ?? 'ひとりで'), [cfg.word, cfg.decoy]);
  const [on, setOn] = useState([false, false, false]);
  const cells = [];
  for (let i = 0; i < OV_W * OV_H; i++) {
    const hits = on.map((v, k) => (v && layers[k].has(i) ? k : -1)).filter((k) => k >= 0);
    const n = on.filter(Boolean).length;
    let bg = 'transparent';
    if (hits.length === 3) bg = '#000';
    else if (hits.length > 0 && n > 0) bg = hits.length === 1 ? OV_COL[hits[0]] + '88' : '#7a5a8a99';
    cells.push(<span key={i} className="ov-cell" style={{ background: bg }} />);
  }
  return (
    <section className="card w45" aria-label="重ね見">
      {cfg.prompt && <p className="small multiline">{cfg.prompt}</p>}
      <div className="ov-grid" style={{ gridTemplateColumns: `repeat(${OV_W}, 1fr)` }} role="img" aria-label="重ねたクリアファイル">
        {cells}
      </div>
      <div className="board-chips">
        {OV_NAME.map((n, k) => (
          <button key={n} type="button" className={`chip ${on[k] ? 'on' : ''}`} aria-pressed={on[k]} onClick={() => setOn((v) => v.map((x, i) => (i === k ? !x : x)))}>
            {n}のファイル{on[k] ? '：重ねた' : ''}
          </button>
        ))}
      </div>
      <AnswerBox answers={cfg.answers ?? []} onOk={onSolve} label="黒くなったところの言葉" />
    </section>
  );
}
