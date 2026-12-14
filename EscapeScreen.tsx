import { useEffect, useState } from 'react';
import { DialogueScreen } from './DialogueScreen';
import { WidgetPanel } from './EscapeWidgets';
import { toLines } from './script';
import type { EscapeScene, Flags } from './escape';

export type EscapeSave = { flags: Flags; bag: string[] };

type Props = {
  scene: EscapeScene;
  onClear: () => void;
  onBack: () => void;
  /** 途中から再開するときの、進み具合 */
  initial?: EscapeSave;
  /** 進み具合が変わるたびに呼ばれる（保存用） */
  onChange?: (s: EscapeSave) => void;
  /** 最初の会話を飛ばす（再開のとき） */
  skipIntro?: boolean;
  /** ヒントを見たときに呼ばれる */
  onHint?: (level: number) => void;
};

/** 脱出ゲーム型の画面：ものを調べる／拾う／持ち物を使う／しるしを押す */
export function EscapeScreen({ scene, onClear, onBack, initial, onChange, skipIntro, onHint }: Props) {
  const [phase, setPhase] = useState<'intro' | 'play' | 'outro'>(skipIntro ? 'play' : 'intro');
  const [flags, setFlags] = useState<Flags>(initial?.flags ?? {});
  const [bag, setBag] = useState<string[]>(initial?.bag ?? []);
  const [sel, setSel] = useState<string | null>(null);
  const [text, setText] = useState(skipIntro ? 'つづきから。まわりを調べてみよう。' : 'まわりを調べてみよう。');
  const [codeFor, setCodeFor] = useState<string | null>(null);
  const [widgetFor, setWidgetFor] = useState<string | null>(null);
  const [input, setInput] = useState<string[]>([]);
  const [hintLv, setHintLv] = useState(-1);
  const [hintMsg, setHintMsg] = useState<string | null>(null);

  useEffect(() => {
    onChange?.({ flags, bag });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flags, bag]);

  // 進み具合が変わったら、ヒントは、やさしい段階からやり直す
  useEffect(() => {
    setHintLv(-1);
    setHintMsg(null);
  }, [flags]);

  // 謎が解けたら、少し間をおいて、その階の終わりの会話へ
  useEffect(() => {
    if (phase !== 'play' || !flags[scene.clearFlag]) return;
    const t = setTimeout(() => setPhase('outro'), 900);
    return () => clearTimeout(t);
  }, [phase, flags, scene.clearFlag]);

  if (phase === 'intro') return <DialogueScreen lines={toLines(scene.intro)} onDone={() => setPhase('play')} neon />;
  if (phase === 'outro') return <DialogueScreen lines={toLines(scene.outro)} onDone={onClear} neon />;

  const setFlag = (k: string) => setFlags((f) => ({ ...f, [k]: true }));

  function tapObject(id: string) {
    const o = scene.objects.find((x) => x.id === id)!;
    setCodeFor(null);
    setWidgetFor(null);
    setInput([]);
    if (!flags[`seen_${id}`]) setFlag(`seen_${id}`);
    if (sel) {
      const u = o.use?.find((x) => x.item === sel);
      if (u && !flags[u.flag]) {
        setFlag(u.flag);
        setText(u.text);
      } else {
        setText('……何も起きない。');
      }
      setSel(null);
      return;
    }
    if (o.take && !flags[o.take.flag]) {
      setFlag(o.take.flag);
      setBag((b) => [...b, o.take!.item]);
      setText(o.take.text);
      setHintLv(-1);
      return;
    }
    if (o.act && !flags[o.act.flag]) {
      setFlag(o.act.flag);
      setText(o.act.text);
      return;
    }
    if (o.widget && !flags[o.widget.flag]) {
      if (o.widget.need && !flags[o.widget.need]) {
        setText(o.widget.needText ?? '……いまは、まだ、できないみたいだ。');
        return;
      }
      setText(o.look(flags));
      setWidgetFor(o.id);
      return;
    }
    setText(o.look(flags));
    if (o.code && !flags[o.code.flag]) setCodeFor(o.id);
  }

  const wObj = widgetFor ? scene.objects.find((x) => x.id === widgetFor) : null;
  function solveWidget() {
    if (!wObj?.widget) return;
    setFlag(wObj.widget.flag);
    setText(wObj.widget.ok);
    setWidgetFor(null);
  }

  const obj = codeFor ? scene.objects.find((x) => x.id === codeFor) : null;

  function press(sym: string) {
    if (!obj?.code) return;
    const next = [...input, sym];
    if (next.length < obj.code.answer.length) return setInput(next);
    if (next.join('') === obj.code.answer) {
      setFlag(obj.code.flag);
      setText(obj.code.ok);
      setCodeFor(null);
      setInput([]);
    } else {
      setText(obj.code.ng);
      setInput([]);
    }
  }

  return (
    <main className="screen escape" aria-label={scene.title}>
      <header className="play-header">
        <button type="button" className="link" onClick={onBack}>← やめる</button>
      </header>
      <p className="eyebrow">{scene.world} ／ 大きなゆがみ</p>
      <h1 className="rules-title">{scene.title}</h1>

      <p className="escape-text multiline" role="status" aria-live="polite">{text}</p>

      <ul className="escape-objs" aria-label="調べられるもの">
        {scene.objects.map((o) => (
          <li key={o.id}>
            <button type="button" className={`escape-obj ${sel ? 'target' : ''}`} onClick={() => tapObject(o.id)}>
              <span className="escape-ico" aria-hidden="true">{o.icon}</span>
              <span>{o.name}</span>
            </button>
          </li>
        ))}
      </ul>

      {wObj?.widget && <WidgetPanel key={wObj.id} def={wObj.widget} onSolve={solveWidget} />}

      {obj?.code && (
        <section className="card" aria-label="しるしを押す">
          <p className="label">しるしを、順に押す（{input.length}/{obj.code.answer.length}）</p>
          <p className="escape-input" aria-live="polite">{input.join(' ') || '　'}</p>
          <div className="board-chips">
            {obj.code.options.map((s) => (
              <button key={s} type="button" className="chip escape-sym" onClick={() => press(s)}>{s}</button>
            ))}
          </div>
        </section>
      )}

      <section aria-label="持ち物">
        <p className="label">持ち物{sel ? '（つかう相手を選んでください）' : ''}</p>
        {bag.length === 0 ? (
          <p className="muted small">まだ何も持っていません。</p>
        ) : (
          <div className="board-chips">
            {bag.map((id) => {
              const it = scene.items.find((x) => x.id === id)!;
              return (
                <button key={id} type="button" className={`chip ${sel === id ? 'on' : ''}`} aria-pressed={sel === id} onClick={() => { setSel(sel === id ? null : id); setText(sel === id ? '' : `${it.note}\nどこに使う？ 調べたいものを選んでね。`); }}>
                  {it.icon} {it.name}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <div className="hint-spacer" aria-hidden="true" />
      <div className="hint-dock">
        {hintMsg && (
          <p className="hint-msg" role="status" aria-live="polite">
            <span>{hintMsg}</span>
            <button type="button" className="link" onClick={() => setHintMsg(null)} aria-label="ヒントを閉じる">×</button>
          </p>
        )}
        <button
          type="button"
          className="btn secondary hint-btn"
          onClick={() => {
            const lv = Math.min(hintLv + 1, 2);
            setHintLv(lv);
            onHint?.(lv);
            setHintMsg(`リュカ『${scene.hint(flags, lv)}』`);
          }}
        >
          💡 リュカにヒントをきく{hintLv >= 0 ? `（${hintLv + 1}/3）` : ''}
        </button>
      </div>
    </main>
  );
}
