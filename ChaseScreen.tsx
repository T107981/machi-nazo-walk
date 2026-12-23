import { useEffect, useRef, useState } from 'react';
import { track } from './analytics';
import { AnswerBox } from './EscapeWidgets';
import { DialogueScreen } from './DialogueScreen';
import {
  CHASE_AFTER,
  CHASE_EPILOGUE,
  CHASE_ID,
  CHASE_INTRO,
  CHASE_KEY,
  CHASE_LAST_HINTS,
  CHASE_LAST_STORY,
  CHASE_MARKS,
  CHASE_START,
  CHASE_STEPS,
  CHASE_TITLE,
  CHASE_WALK_M,
} from './chase';
import { distanceM } from './mapgeo';
import { addPoints } from './rank';
import { toLines } from './script';

type Props = { onExit: () => void };
type Sub = 'story' | 'turn' | 'walk' | 'last' | 'after' | 'epilogue';
type Saved = { step: number; sub: Sub; dirs: string[] };

const KEY = `machi-nazo:${CHASE_ID}:v1`;
function load(): Saved | null {
  try {
    const r = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    if (!r) return null;
    const p = JSON.parse(r) as Saved;
    return typeof p.step === 'number' && Array.isArray(p.dirs) ? p : null;
  } catch {
    return null;
  }
}
function save(s: Saved | null) {
  try {
    if (typeof localStorage === 'undefined') return;
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    // 保存できなくても続けられる
  }
}
export function chaseInProgress(): boolean {
  return load() !== null;
}

/** 5×5の交差点の地図。店から北へ向かい、曲がった順に追って、着いた場所をタップする */
function GridMap({ onPick }: { onPick: (ok: boolean, name: string) => void }) {
  const S = 52;
  const P = 26;
  const px = (v: number) => P + v * S;
  return (
    <svg viewBox={`0 0 ${P * 2 + S * 4} ${P * 2 + S * 4}`} className="chase-map" role="img" aria-label="60年前の町の地図。店から北へ向かう">
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i}>
          <line x1={px(0)} y1={px(i)} x2={px(4)} y2={px(i)} stroke="#6f7fc4" strokeWidth="2" />
          <line x1={px(i)} y1={px(0)} x2={px(i)} y2={px(4)} stroke="#6f7fc4" strokeWidth="2" />
        </g>
      ))}
      <text x={px(CHASE_START.x)} y={px(CHASE_START.y) + 4} textAnchor="middle" fontSize="20">🏪</text>
      <text x={px(CHASE_START.x) + 18} y={px(CHASE_START.y) + 20} fontSize="9" fill="#ffe2a0">店（北へ）</text>
      <text x={px(2)} y={10} textAnchor="middle" fontSize="10" fill="#b9c0e4">北 ↑</text>
      {CHASE_MARKS.map((m) => (
        <g key={m.name} className="chase-mark" onClick={() => onPick(!!m.ok, m.name)} style={{ cursor: 'pointer' }} role="button" aria-label={`${m.name}（${m.sym}）`}>
          <circle cx={px(m.x)} cy={px(m.y)} r="15" fill="#0b1233" stroke="#ffe2a0" strokeWidth="2" />
          <text x={px(m.x)} y={px(m.y) + 6} textAnchor="middle" fontSize="18" fill="#ffe2a0">{m.sym}</text>
        </g>
      ))}
    </svg>
  );
}

/** ゆがみマップ『いまからでも』。落とし物の謎を解いて、向きを決め、現実の道を歩いて追いかける */
export function ChaseScreen({ onExit }: Props) {
  const init = load();
  const [intro, setIntro] = useState(init === null);
  const [st, setSt] = useState<Saved>(init ?? { step: 0, sub: 'story', dirs: [] });
  const [hint, setHint] = useState(-1);
  const [msg, setMsg] = useState('');
  const [walked, setWalked] = useState(0);
  const [wstat, setWstat] = useState<'idle' | 'walking' | 'denied' | 'error'>('idle');
  const start = useRef<{ lat: number; lon: number } | null>(null);
  const watch = useRef<number | null>(null);

  function upd(p: Partial<Saved>) {
    setSt((prev) => {
      const next = { ...prev, ...p };
      save(next);
      return next;
    });
    setHint(-1);
    setMsg('');
  }
  function stopWatch() {
    if (watch.current != null && typeof navigator !== 'undefined' && navigator.geolocation) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
  }
  useEffect(() => stopWatch, []);
  const ok = walked >= CHASE_WALK_M;
  useEffect(() => {
    if (ok) stopWatch();
  }, [ok]);

  if (intro)
    return (
      <DialogueScreen
        lines={toLines(CHASE_INTRO)}
        neon
        onDone={() => {
          track('chase_start');
          upd({});
          setIntro(false);
        }}
      />
    );
  if (st.sub === 'after')
    return <DialogueScreen lines={toLines(CHASE_AFTER)} neon onDone={() => upd({ sub: 'epilogue' })} />;
  if (st.sub === 'epilogue')
    return (
      <DialogueScreen
        lines={toLines(CHASE_EPILOGUE)}
        neon
        onDone={() => {
          addPoints('chase:hana', 'deep');
          track('chase_clear');
          save(null);
          onExit();
        }}
      />
    );

  const last = st.sub === 'last';
  const step = CHASE_STEPS[Math.min(st.step, CHASE_STEPS.length - 1)];
  const hints = last ? CHASE_LAST_HINTS : step.hints;
  const dist = last ? 0 : st.sub === 'turn' || st.sub === 'story' ? step.dist : Math.max(0, step.dist - 100);

  function solved(dir?: string) {
    track('chase_solve', { step: st.step });
    upd({ sub: 'turn', dirs: dir ? [...st.dirs, dir] : st.dirs });
  }
  function beginWalk() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setWstat('error');
      return;
    }
    start.current = null;
    setWalked(0);
    setWstat('idle');
    upd({ sub: 'walk' });
    watch.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (pos.coords.accuracy > 100) return;
        const p = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        if (!start.current) start.current = p;
        setWalked(distanceM(start.current, p));
        setWstat('walking');
      },
      (err) => setWstat(err.code === err.PERMISSION_DENIED ? 'denied' : 'error'),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
  }
  function nextStep() {
    stopWatch();
    setWalked(0);
    setWstat('idle');
    if (st.step < CHASE_STEPS.length - 1) upd({ step: st.step + 1, sub: 'story' });
    else upd({ sub: 'last' });
  }

  return (
    <main className="screen escape" aria-label={CHASE_TITLE}>
      <header className="play-header">
        <button type="button" className="link" onClick={() => { stopWatch(); onExit(); }}>← 地図へ（ここまでは保存されます）</button>
      </header>
      <p className="eyebrow">ゆがみマップ ／ どろぼうを追う</p>
      <h1 className="rules-title">{last ? '最後「むかしの地図」★★★' : step.title}</h1>
      {!last && <p className="small" role="status">どろぼうまで：約{dist}m</p>}

      {(st.sub === 'story' || last) && (
        <p className="escape-text multiline">{last ? CHASE_LAST_STORY : step.story}</p>
      )}

      {st.sub === 'story' && st.step === 0 && (
        <section className="card w45" aria-label="こたえをえらぶ">
          <p className="small">おやつの絵は「3時のおやつ」。時計の12を正面にしたとき、3は、どっち？</p>
          <div className="board-chips">
            {['みぎ', 'ひだり', 'まっすぐ'].map((d) => (
              <button key={d} type="button" className="chip" onClick={() => (d === 'みぎ' ? solved('みぎ') : setMsg('足あとの光が、消えてしまった。……戻って、もう一度。'))}>{d}</button>
            ))}
          </div>
        </section>
      )}
      {st.sub === 'story' && st.step >= 1 && (
        <section className="card w45" aria-label="こたえを書く">
          <p className="label">ハナさんの「おかしのあいうえお」</p>
          <ul className="notes small">
            {CHASE_KEY.filter((_, i) => (st.step === 1 ? i < 3 : true)).map(([k, v]) => (
              <li key={k}>{k}＝{v}</li>
            ))}
            <li>濁点＝こんぺいとう2つぶ</li>
            {st.step === 2 && <li>小さい字＝小さく描いたおかし</li>}
          </ul>
          <p className="small">{st.step === 1 ? 'おかしを字に直して読もう。（ひらがな3文字）' : '空欄に入る言葉は？（ひらがな）'}</p>
          <AnswerBox
            answers={[st.step === 1 ? 'ひだり' : 'まっすぐ']}
            onOk={() => solved(st.step === 1 ? 'ひだり' : 'まっすぐ')}
            label="こたえ"
          />
        </section>
      )}
      {last && (
        <section className="card w45" aria-label="地図をたどる">
          <p className="small">店から、「{st.dirs.join(' → ') || 'みぎ → ひだり → まっすぐ'}」の順にたどって、着いた場所をタップする。</p>
          <GridMap
            onPick={(isOk, name) => {
              if (isOk) upd({ sub: 'after' });
              else setMsg(`${name}に着いた。……ここじゃないみたいだ。右と左は、進んでいる向きから見て。`);
            }}
          />
        </section>
      )}

      {st.sub === 'turn' && (
        <section className="card w45" aria-label="向きを決める">
          <p className="label">答えは「{st.dirs[st.dirs.length - 1]}」</p>
          <p className="small multiline">{step.clear}</p>
          <p className="small">現実の交差点で、その向きに曲がって、次の交差点まで{CHASE_WALK_M}mほど歩こう。</p>
          <ul className="notes small">
            <li>位置情報は、距離を数えるためだけに、この画面を開いている間だけ使います。保存も、サーバーへの送信もしません。</li>
            <li>歩きながらスマホを見ないでください。立ち止まって、安全な場所で操作してください。車・自転車に気をつけ、私有地には入らないでください。</li>
            <li>曲がった向きが合っているかは、アプリでは確かめません（試作）。</li>
          </ul>
          <button type="button" className="btn secondary" onClick={beginWalk}>歩きはじめる（位置情報を使う）</button>
          <button type="button" className="btn ghost" onClick={() => { track('chase_walk_skip'); nextStep(); }}>歩かずに進む（試作用）</button>
        </section>
      )}
      {st.sub === 'walk' && (
        <section className="card w45" aria-label="歩く">
          <p className="w45-rest" role="status" aria-live="polite">
            いま、{Math.min(Math.round(walked), CHASE_WALK_M)}m ／ {CHASE_WALK_M}m
            <progress className="w45-prog" max={CHASE_WALK_M} value={Math.min(walked, CHASE_WALK_M)} />
          </p>
          {wstat === 'denied' && <p className="feedback wrong" role="status">位置情報が許可されていません。設定で許可してください。</p>}
          {wstat === 'error' && <p className="feedback wrong" role="status">現在地を取得できませんでした。電波の良い場所で、もう一度試してください。</p>}
          <div className="actions">
            <button type="button" className="btn primary" disabled={!ok} onClick={nextStep}>次の落とし物へ</button>
            <button type="button" className="btn ghost" onClick={() => { track('chase_walk_skip'); nextStep(); }}>歩かずに進む（試作用）</button>
          </div>
        </section>
      )}

      {msg && <p className="feedback wrong" role="status">{msg}</p>}

      {(st.sub === 'story' || last) && (
        <>
          <div className="hint-spacer" aria-hidden="true" />
          <div className="hint-dock">
            {hint >= 0 && <p className="hint-msg" role="status">リュカ『{hints[hint]}』</p>}
            <button type="button" className="btn secondary hint-btn" onClick={() => { track('chase_hint'); setHint((h) => Math.min(h + 1, 2)); }}>
              💡 リュカにヒントをきく{hint >= 0 ? `（${hint + 1}/3）` : ''}
            </button>
          </div>
        </>
      )}
    </main>
  );
}
