import { useState } from 'react';
import { DialogueScreen } from './DialogueScreen';
import { toLines } from './script';
import type { EscapeScene, Flags } from './escape';

type Props = { scene: EscapeScene; onClear: () => void; onBack: () => void };

/** 脱出ゲーム型の画面：ものを調べる／拾う／持ち物を使う／しるしを押す */
export function EscapeScreen({ scene, onClear, onBack }: Props) {
  const [phase, setPhase] = useState<'intro' | 'play' | 'outro'>('intro');
  const [flags, setFlags] = useState<Flags>({});
  const [bag, setBag] = useState<string[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [text, setText] = useState('まわりを調べてみよう。');
  const [codeFor, setCodeFor] = useState<string | null>(null);
  const [input, setInput] = useState<string[]>([]);
  const [hintLv, setHintLv] = useState(-1);

  if (phase === 'intro') return <DialogueScreen lines={toLines(scene.intro)} onDone={() => setPhase('play')} neon />;
  if (phase === 'outro') return <DialogueScreen lines={toLines(scene.outro)} onDone={onClear} neon />;

  const setFlag = (k: string) => setFlags((f) => ({ ...f, [k]: true }));

  function tapObject(id: string) {
    const o = scene.objects.find((x) => x.id === id)!;
    setCodeFor(null);
    setInput([]);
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
    setText(o.look(flags));
    if (o.code && !flags[o.code.flag]) setCodeFor(o.id);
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
      setTimeout(() => setPhase('outro'), 900);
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

      <div className="actions">
        <button type="button" className="btn secondary" onClick={() => { const lv = Math.min(hintLv + 1, 2); setHintLv(lv); setText(`リュカ『${scene.hint(flags, lv)}』`); }}>
          リュカにヒントをきく
        </button>
      </div>
    </main>
  );
}
