import { useState } from 'react';
import { DialogueScreen } from './DialogueScreen';
import { SubPuzzleCard } from './PuzzleCard';
import {
  CHAR_ICONS, SCENE_MAX, creatorPassword, loadWorks, newWork, saveWork, toParts, validateWork,
  type Char, type Scene, type Work,
} from './creator';

type Props = { codename: string | null; onBack: () => void };
type View = 'gate' | 'menu' | 'edit' | 'trial' | 'play';

const GATE_KEY = 'machi-nazo:creator-ok';

function gateOpen(): boolean {
  try {
    return sessionStorage.getItem(GATE_KEY) === '1';
  } catch {
    return false;
  }
}

/** 制作者モード：自分で謎を作る／みんなが作った謎をお試しする */
export function CreatorScreen({ codename, onBack }: Props) {
  const [view, setView] = useState<View>(gateOpen() ? 'menu' : 'gate');
  const [pass, setPass] = useState('');
  const [perr, setPerr] = useState('');
  const [work, setWork] = useState<Work>(() => newWork(codename ?? 'ナナシ'));
  const [works, setWorks] = useState<Work[]>(loadWorks);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [step, setStep] = useState(0);
  const [back, setBack] = useState<View>('trial');

  function update(patch: Partial<Work>) {
    setWork((w) => ({ ...w, ...patch }));
  }
  function setScene(i: number, s: Scene) {
    update({ scenes: work.scenes.map((x, j) => (j === i ? s : x)) });
  }
  function move(i: number, d: number) {
    const j = i + d;
    if (j < 0 || j >= work.scenes.length) return;
    const a = [...work.scenes];
    [a[i], a[j]] = [a[j], a[i]];
    update({ scenes: a });
  }
  function startPlay(w: Work, from: View) {
    setWork(w);
    setStep(0);
    setBack(from);
    setView('play');
  }

  if (view === 'gate') {
    return (
      <main className="screen">
        <header className="play-header"><button type="button" className="link" onClick={onBack}>← ホームへ</button></header>
        <p className="eyebrow">CREATOR</p>
        <h1 className="rules-title">制作者モード</h1>
        <p className="muted small">自分で謎を作って、投稿するためのモードです。合言葉を入れてください。</p>
        <form
          className="answer-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (pass === creatorPassword()) {
              try { sessionStorage.setItem(GATE_KEY, '1'); } catch { /* 何もしない */ }
              setView('menu');
            } else setPerr('合言葉がちがいます。');
          }}
        >
          <label className="label" htmlFor="cpass">合言葉</label>
          <input id="cpass" type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="off" />
          {perr && <p className="feedback wrong" role="alert">{perr}</p>}
          <button type="submit" className="btn primary" disabled={pass === ''}>入る</button>
        </form>
      </main>
    );
  }

  if (view === 'play') {
    const parts = toParts(work);
    const part = parts[step];
    const done = () => (step + 1 >= parts.length ? setView(back) : setStep(step + 1));
    if (!part) return null;
    if (part.t === 'dialogue') return <DialogueScreen key={`p${step}`} lines={part.lines} onDone={done} />;
    return (
      <main className="screen">
        <header className="play-header"><button type="button" className="link" onClick={() => setView(back)}>← やめる</button></header>
        <SubPuzzleCard key={step} label={work.title} puzzle={part.puzzle} onSolved={done} />
      </main>
    );
  }

  if (view === 'trial') {
    return (
      <main className="screen">
        <header className="play-header"><button type="button" className="link" onClick={() => setView('menu')}>← もどる</button></header>
        <p className="eyebrow">TRIAL</p>
        <h1 className="rules-title">お試しする</h1>
        <p className="muted small">みんなが作った謎です。いまは、この端末で作ったものとサンプルだけが並びます。</p>
        <ul className="works">
          {works.filter((w) => w.status === 'trial').map((w) => (
            <li key={w.id} className="card">
              <p className="hm-li-title">{w.title}</p>
              <p className="muted small">作者：{w.author} ／ 謎 {w.scenes.filter((s) => s.k === 'puzzle').length} 問</p>
              <button type="button" className="btn primary" onClick={() => startPlay(w, 'trial')}>遊ぶ</button>
            </li>
          ))}
        </ul>
      </main>
    );
  }

  if (view === 'menu') {
    return (
      <main className="screen">
        <header className="play-header"><button type="button" className="link" onClick={onBack}>← ホームへ</button></header>
        <p className="eyebrow">CREATOR</p>
        <h1 className="rules-title">制作者モード</h1>
        <div className="actions">
          <button type="button" className="btn primary" onClick={() => { setWork(newWork(codename ?? 'ナナシ')); setErr(''); setNote(''); setView('edit'); }}>最初から作る</button>
          <button type="button" className="btn secondary" onClick={() => { setWorks(loadWorks()); setView('trial'); }}>お試しする（みんなの作品）</button>
        </div>
        {works.some((w) => w.status === 'draft') && (
          <>
            <p className="label">書きかけの作品</p>
            <ul className="works">
              {works.filter((w) => w.status === 'draft').map((w) => (
                <li key={w.id} className="card">
                  <p className="hm-li-title">{w.title || '（タイトルなし）'}</p>
                  <button type="button" className="btn secondary" onClick={() => { setWork(w); setErr(''); setNote(''); setView('edit'); }}>つづきを作る</button>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>
    );
  }

  // ---- 編集 ----
  const charOpts: Array<{ id: string; name: string }> = [
    { id: 'narr', name: '地の文' }, { id: 'ryuka', name: 'リュカ' }, { id: 'mio', name: 'ミオ' },
    ...work.chars.map((c) => ({ id: c.id, name: `${c.icon} ${c.name}` })),
  ];
  return (
    <main className="screen creator-edit">
      <header className="play-header"><button type="button" className="link" onClick={() => { saveWork(work); setWorks(loadWorks()); setView('menu'); }}>← 保存してもどる</button></header>
      <h1 className="rules-title">謎を作る</h1>

      <label className="label" htmlFor="wt">タイトル</label>
      <input id="wt" value={work.title} maxLength={24} onChange={(e) => update({ title: e.target.value })} placeholder="例：消えた置き手紙" />

      <p className="label">キャラクター（最大3人）</p>
      <ul className="works">
        {work.chars.map((c, i) => (
          <li key={c.id} className="char-row">
            <select aria-label="アイコン" value={c.icon} onChange={(e) => update({ chars: work.chars.map((x, j) => (j === i ? { ...x, icon: e.target.value } : x)) })}>
              {CHAR_ICONS.map((ic) => <option key={ic}>{ic}</option>)}
            </select>
            <input aria-label="キャラの名前" value={c.name} maxLength={8} onChange={(e) => update({ chars: work.chars.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
            <button type="button" className="link" onClick={() => update({ chars: work.chars.filter((_, j) => j !== i) })}>削除</button>
          </li>
        ))}
      </ul>
      {work.chars.length < 3 && (
        <button type="button" className="btn ghost" onClick={() => update({ chars: [...work.chars, { id: `c${Date.now()}`, name: 'なまえ', icon: '☺' } as Char] })}>＋ キャラを足す</button>
      )}

      <p className="label">場面（{work.scenes.length}/{SCENE_MAX}）</p>
      <ol className="scenes">
        {work.scenes.map((s, i) => (
          <li key={i} className="card scene">
            {s.k === 'talk' ? (
              <>
                <select aria-label="話す人" value={s.who} onChange={(e) => setScene(i, { ...s, who: e.target.value })}>
                  {charOpts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
                <textarea aria-label="セリフ" rows={2} maxLength={80} value={s.text} onChange={(e) => setScene(i, { ...s, text: e.target.value })} placeholder="セリフ・文章" />
              </>
            ) : (
              <>
                <p className="eyebrow">謎</p>
                <input aria-label="謎のタイトル" value={s.title} maxLength={16} placeholder="謎のタイトル" onChange={(e) => setScene(i, { ...s, title: e.target.value })} />
                <textarea aria-label="問題文" rows={3} maxLength={160} value={s.question} placeholder="問題文" onChange={(e) => setScene(i, { ...s, question: e.target.value })} />
                <input aria-label="答え" value={s.answers} maxLength={40} placeholder="答え（別の言い方は、「、」で区切る）" onChange={(e) => setScene(i, { ...s, answers: e.target.value })} />
                {[0, 1, 2].map((h) => (
                  <input key={h} aria-label={`ヒント${h + 1}`} value={s.hints[h]} maxLength={60} placeholder={`ヒント${h + 1}`}
                    onChange={(e) => { const hs: [string, string, string] = [s.hints[0], s.hints[1], s.hints[2]]; hs[h] = e.target.value; setScene(i, { ...s, hints: hs }); }} />
                ))}
              </>
            )}
            <div className="scene-ctl">
              <button type="button" className="link" onClick={() => move(i, -1)} aria-label="上へ">↑</button>
              <button type="button" className="link" onClick={() => move(i, 1)} aria-label="下へ">↓</button>
              <button type="button" className="link" onClick={() => update({ scenes: work.scenes.filter((_, j) => j !== i) })}>削除</button>
            </div>
          </li>
        ))}
      </ol>
      {work.scenes.length < SCENE_MAX && (
        <div className="actions">
          <button type="button" className="btn secondary" onClick={() => update({ scenes: [...work.scenes, { k: 'talk', who: 'narr', text: '' }] })}>＋ 会話・文章</button>
          <button type="button" className="btn secondary" onClick={() => update({ scenes: [...work.scenes, { k: 'puzzle', title: '', question: '', answers: '', hints: ['', '', ''] }] })}>＋ 謎</button>
        </div>
      )}

      {err && <p className="feedback wrong" role="alert">{err}</p>}
      {note && <p className="feedback" role="status">{note}</p>}
      <div className="actions">
        <button type="button" className="btn ghost" onClick={() => { const e = validateWork(work); if (e) return setErr(e); setErr(''); startPlay(work, 'edit'); }}>試し読み（自分で確認）</button>
        <button type="button" className="btn ghost" onClick={() => { saveWork(work); setWorks(loadWorks()); setNote('保存しました。'); }}>下書きを保存</button>
        <button
          type="button"
          className="btn primary"
          onClick={() => {
            const e = validateWork(work);
            if (e) return setErr(e);
            setErr('');
            const w: Work = { ...work, status: 'trial' };
            saveWork(w);
            setWorks(loadWorks());
            startPlay(w, 'trial'); // 審査の仕組みができるまでは、押すとすぐ「お試し」に入る
          }}
        >
          審査に出す
        </button>
      </div>
      <p className="muted small">いまは審査の仕組みがないので、「審査に出す」を押すと、すぐ「お試し」に並んで遊べます。投稿は、この端末の中だけです。</p>
    </main>
  );
}
