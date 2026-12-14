import { useEffect, useRef, useState } from 'react';
import { track } from './analytics';
import { DialogueScreen } from './DialogueScreen';
import { EscapeScreen, type EscapeSave } from './EscapeScreen';
import { distanceM } from './mapgeo';
import { addPoints } from './rank';
import { toLines } from './script';
import { W45_FLOORS, W45_HOME, W45_INTRO, W45_STAIRS, W45_WALK_M } from './windows45';
import { freshW45, loadW45, markNoHintClear, saveW45, type W45State } from './w45state';

type Props = { onExit: () => void };

/**
 * 大きなゆがみ『四十五の窓』。5階から1階へ、階ごとに謎を解いて沈んでいく。
 * 階をおりるたびに、現実で150mほど歩く（試作では、歩かずにおりることもできる）。
 */
export function Windows45Screen({ onExit }: Props) {
  const [showIntro, setShowIntro] = useState(() => loadW45() === null);
  const [st, setSt] = useState<W45State>(() => loadW45() ?? freshW45());

  function update(patch: (s: W45State) => W45State) {
    setSt((prev) => {
      const next = patch(prev);
      saveW45(next);
      return next;
    });
  }

  if (showIntro)
    return (
      <DialogueScreen
        lines={toLines(W45_INTRO)}
        neon
        onDone={() => {
          track('w45_start');
          update((s) => s);
          setShowIntro(false);
        }}
      />
    );

  if (st.stage === 'stairs') {
    const sp = W45_STAIRS[Math.min(st.floor, W45_STAIRS.length - 1)];
    return (
      <StairsScreen
        key={st.floor}
        from={sp.from}
        to={sp.to}
        no={sp.no}
        onBack={onExit}
        onDown={() => update((s) => ({ ...s, floor: s.floor + 1, stage: 'play' }))}
      />
    );
  }

  if (st.stage === 'epilogue' || st.stage === 'done') {
    return (
      <HomeCallScreen
        done={st.stage === 'done'}
        hints={st.hints}
        onBack={onExit}
        onPressed={() => update((s) => ({ ...s, stage: 'done' }))}
      />
    );
  }

  const scene = W45_FLOORS[st.floor];
  const saved = st.floors[st.floor];
  const progressed = !!saved && (Object.keys(saved.flags).length > 0 || saved.bag.length > 0);
  return (
    <EscapeScreen
      key={st.floor}
      scene={scene}
      initial={saved ?? undefined}
      skipIntro={progressed}
      onBack={onExit}
      onChange={(s: EscapeSave) =>
        update((p) => {
          const floors = [...p.floors];
          floors[p.floor] = s;
          return { ...p, floors };
        })
      }
      onHint={(level) => {
        track('w45_hint', { floor: st.floor + 1, level });
        update((p) => ({ ...p, hints: p.hints + 1 }));
      }}
      onClear={() => {
        track('w45_floor_clear', { floor: st.floor + 1 });
        if (st.floor < W45_FLOORS.length - 1) {
          update((p) => ({ ...p, stage: 'stairs' }));
        } else {
          addPoints('big:windows45', 'deep');
          if (st.hints === 0) markNoHintClear();
          track('w45_clear', { hints: st.hints });
          update((p) => ({ ...p, stage: 'epilogue' }));
        }
      }}
    />
  );
}

type WalkStatus = 'idle' | 'asking' | 'walking' | 'denied' | 'unsupported' | 'error';

/** 踊り場。階数ではなく、数字が灯っている。おりるには、現実で歩く */
function StairsScreen({ from, to, no, onDown, onBack }: { from: string; to: string; no: string; onDown: () => void; onBack: () => void }) {
  const [status, setStatus] = useState<WalkStatus>('idle');
  const [walked, setWalked] = useState(0);
  const start = useRef<{ lat: number; lon: number } | null>(null);
  const watch = useRef<number | null>(null);
  const ok = walked >= W45_WALK_M;

  useEffect(
    () => () => {
      if (watch.current != null && typeof navigator !== 'undefined' && navigator.geolocation) navigator.geolocation.clearWatch(watch.current);
    },
    [],
  );
  useEffect(() => {
    if (ok && watch.current != null) {
      navigator.geolocation.clearWatch(watch.current);
      watch.current = null;
    }
  }, [ok]);

  function begin() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('unsupported');
      return;
    }
    setStatus('asking');
    start.current = null;
    setWalked(0);
    track('w45_walk_start');
    watch.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (pos.coords.accuracy > 100) return;
        const p = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        if (!start.current) start.current = p;
        setWalked(distanceM(start.current, p));
        setStatus('walking');
      },
      (err) => setStatus(err.code === err.PERMISSION_DENIED ? 'denied' : 'error'),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
  }

  return (
    <main className="screen escape stairs" aria-label="階段">
      <header className="play-header">
        <button type="button" className="link" onClick={onBack}>← やめる（ここまでは保存されます）</button>
      </header>
      <p className="eyebrow">大きなゆがみ ／ {from} → {to}</p>
      <h1 className="rules-title">踊り場</h1>
      <p className="story">階段をおりる。踊り場の壁に、数字が灯っている。</p>
      <p className="w45-no" aria-label={`踊り場の数字 ${no}`}>{no}</p>
      <p className="muted small">リュカ『この数字、覚えておこうぜ。階数じゃ、ないよな。』</p>
      <section className="card">
        <p className="label">もっと沈むには</p>
        <p className="small">ゆがみの底へ沈むには、現実で、{W45_WALK_M}mほど歩きます。歩きはじめた場所から、{W45_WALK_M}mはなれると、階段をおりられます。</p>
        <ul className="notes small">
          <li>位置情報は、距離を数えるためだけに、この画面を開いている間だけ使います。保存も、サーバーへの送信もしません。</li>
          <li>歩きながらスマホを見ないでください。立ち止まって、安全な場所で操作してください。</li>
        </ul>
        <button type="button" className="btn secondary" onClick={begin} disabled={status === 'asking' || status === 'walking' || ok}>
          {status === 'asking' ? '位置情報を確認しています…' : status === 'walking' ? '歩いて、はなれよう' : '歩きはじめる（位置情報を使う）'}
        </button>
        {(status === 'walking' || ok) && (
          <p className="w45-rest" role="status" aria-live="polite">
            いま、{Math.min(Math.round(walked), W45_WALK_M)}m ／ {W45_WALK_M}m
            <progress className="w45-prog" max={W45_WALK_M} value={Math.min(walked, W45_WALK_M)} />
          </p>
        )}
        {status === 'denied' && <p className="feedback wrong" role="status">位置情報が許可されていません。ブラウザやスマホの設定で、許可してください。</p>}
        {status === 'unsupported' && <p className="feedback wrong" role="status">この端末では、位置情報が使えません。</p>}
        {status === 'error' && <p className="feedback wrong" role="status">現在地を取得できませんでした。電波の良い場所で、もう一度試してください。</p>}
      </section>
      <div className="actions">
        <button type="button" className="btn primary" disabled={!ok} onClick={onDown}>階段をおりる</button>
        <button type="button" className="btn ghost" onClick={() => { track('w45_walk_skip'); onDown(); }}>歩かずにおりる（試作用）</button>
      </div>
    </main>
  );
}

/** ゆがみを出たあと。家に着いたら、ボタンを押す（位置情報は使わない） */
function HomeCallScreen({ done, hints, onBack, onPressed }: { done: boolean; hints: number; onBack: () => void; onPressed: () => void }) {
  const [talk, setTalk] = useState(false);
  if (talk)
    return (
      <DialogueScreen
        lines={toLines(W45_HOME)}
        onDone={() => {
          onBack();
        }}
      />
    );
  return (
    <main className="screen escape" aria-label="ただいま">
      <header className="play-header">
        <button type="button" className="link" onClick={onBack}>← ゆがみの一覧へ</button>
      </header>
      <p className="eyebrow">大きなゆがみ ／ {done ? 'クリア済み' : 'おまけ'}</p>
      <h1 className="rules-title">四十五の窓</h1>
      <p className="story">
        {done ? 'あかりの「明日も行こう」は、もとの持ち主へ戻りました。' : 'ゆがみは、ほどけました。家に着いたら、ボタンを押してみてください。'}
      </p>
      {hints === 0 && <p className="badge" role="status">✨ ヒントなしでクリア</p>}
      <section className="card">
        <p className="label">いえに ついたら</p>
        <p className="small">位置情報は使いません。だれもいなくても、いいんです。</p>
        <button
          type="button"
          className="btn primary"
          onClick={() => {
            track('w45_home_call');
            onPressed();
            setTalk(true);
          }}
        >
          ただいま
        </button>
      </section>
    </main>
  );
}
