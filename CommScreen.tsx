import { useState } from 'react';
import { getRankInfo } from './rank';

type Props = { codename: string | null; cleared: boolean; onBack: () => void };
type Msg = { from: 'mio' | 'me'; text: string };

/** 通信：作中のキャラと連絡をとる場所（いまはミオだけ） */
export function CommScreen({ codename, cleared, onBack }: Props) {
  const [open, setOpen] = useState(false);
  const name = codename ?? 'ナナシ';
  const info = getRankInfo();
  const [log, setLog] = useState<Msg[]>([
    { from: 'mio', text: cleared ? `${name}、おつかれさま。何かあったら、いつでも通信して。` : `${name}、聞こえる？最初のゆがみのこと、見ているわ。` },
  ]);

  const replies: Array<{ q: string; a: string }> = [
    { q: '謎のコツを教えて', a: 'ことばの「ずれ」や「逆さ」を疑ってみて。行き詰まったら、ヒントを使うのも立派な作戦よ。' },
    { q: 'ゆがみマップの使い方は？', a: '？ポイントには近づくと中身がわかるわ。ゆがみは、表面を繕うだけでも少し軽くなる。奥まで入るなら、ルート予測で時間を見てからね。' },
    { q: `いまのランクは？`, a: `いまは「${info.rank.name}」ランク、${info.total}pt。コツコツ積めば、ちゃんと上がるわ。` },
    { q: 'ありがとう', a: 'どういたしまして。無理は禁物よ。歩きながらは見ないでね。' },
  ];

  if (!open) {
    return (
      <main className="screen">
        <header className="play-header"><button type="button" className="link" onClick={onBack}>← ホームへ</button></header>
        <p className="eyebrow">COMMUNICATION</p>
        <h1 className="rules-title">通信</h1>
        <ul className="comm-list">
          <li><button type="button" className="comm-row" onClick={() => setOpen(true)}><span className="comm-av">ミ</span><span><strong>ミオ</strong><br /><span className="muted small">サポーター ／ {log[log.length - 1].text.slice(0, 18)}…</span></span></button></li>
          <li><div className="comm-row locked"><span className="comm-av">？</span><span><strong>？？？</strong><br /><span className="muted small">まだ連絡先がありません</span></span></div></li>
        </ul>
      </main>
    );
  }
  return (
    <main className="screen comm-chat">
      <header className="play-header"><button type="button" className="link" onClick={() => setOpen(false)}>← 通信一覧へ</button></header>
      <h1 className="rules-title">ミオ</h1>
      <ul className="chat" aria-label="ミオとの通信">
        {log.map((m, i) => (<li key={i} className={`bubble ${m.from}`}>{m.text}</li>))}
      </ul>
      <div className="chat-replies">
        {replies.map((r) => (
          <button key={r.q} type="button" className="chip" onClick={() => setLog((l) => [...l, { from: 'me', text: r.q }, { from: 'mio', text: r.a }])}>{r.q}</button>
        ))}
      </div>
    </main>
  );
}
