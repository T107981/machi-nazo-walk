import { useState } from 'react';
import { TAGS, POST_MAX, addPost, loadPosts, reportPost, type BoardTag, type Post } from './board';
import { searchNorm } from './moderation';

type Props = { codename: string | null; onBack: () => void };

const QUICK = ['ゆがみ', '駅', '傘', '？ポイント', '預かりもの'];

/** 掲示板：ゆがみに関する情報を書き込む・探す */
export function BoardScreen({ codename, onBack }: Props) {
  const [posts, setPosts] = useState<Post[]>(loadPosts);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<BoardTag | 'all'>('all');
  const [writing, setWriting] = useState(false);
  const [wTag, setWTag] = useState<BoardTag>('ゆがみ情報');
  const [text, setText] = useState('');
  const [err, setErr] = useState('');

  const nq = searchNorm(query);
  const shown = posts.filter((p) => (tag === 'all' || p.tag === tag) && (nq === '' || searchNorm(p.text + p.tag).includes(nq)));

  function submit() {
    const r = addPost(codename ?? 'ナナシ', wTag, text);
    if (!r.ok) return setErr(r.reason);
    setErr('');
    setText('');
    setWriting(false);
    setPosts(loadPosts());
  }

  return (
    <main className="screen board">
      <header className="play-header"><button type="button" className="link" onClick={onBack}>← ホームへ</button></header>
      <p className="eyebrow">BOARD</p>
      <h1 className="rules-title">掲示板</h1>
      <p className="muted small">ゆがみの情報を、書き込んだり探したりする場所です。いまは、この端末の中だけに保存されます（みんなに公開する機能は、準備中）。</p>

      <form className="board-search" onSubmit={(e) => { e.preventDefault(); setQuery(q); }}>
        <input type="search" aria-label="キーワード検索" placeholder="キーワードで探す" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="submit" className="btn secondary">検索</button>
      </form>
      <div className="board-chips">
        {QUICK.map((w) => (
          <button key={w} type="button" className="chip" onClick={() => { setQ(w); setQuery(w); }}>{w}</button>
        ))}
        {query && <button type="button" className="chip" onClick={() => { setQ(''); setQuery(''); }}>✕ 解除</button>}
      </div>
      <div className="board-chips" role="group" aria-label="カテゴリ">
        {(['all', ...TAGS] as const).map((t) => (
          <button key={t} type="button" className={`chip ${tag === t ? 'on' : ''}`} aria-pressed={tag === t} onClick={() => setTag(t)}>
            {t === 'all' ? 'すべて' : t}
          </button>
        ))}
      </div>

      {!writing ? (
        <button type="button" className="btn primary" onClick={() => setWriting(true)}>書き込む</button>
      ) : (
        <section className="card">
          <label className="label" htmlFor="wtag">カテゴリ</label>
          <select id="wtag" value={wTag} onChange={(e) => setWTag(e.target.value as BoardTag)}>
            {TAGS.map((t) => <option key={t}>{t}</option>)}
          </select>
          <label className="label" htmlFor="wtext">本文（{POST_MAX}文字まで）</label>
          <textarea id="wtext" rows={3} maxLength={POST_MAX} value={text} onChange={(e) => setText(e.target.value)} placeholder="例：駅の東口のあたりに、？ポイントがあったよ" />
          <p className="muted small">名前・連絡先・住所・URLなど、個人が分かることは書けません。ひどい言葉は自動でブロックされます。</p>
          {err && <p className="feedback wrong" role="alert">{err}</p>}
          <div className="actions">
            <button type="button" className="btn primary" onClick={submit}>投稿する</button>
            <button type="button" className="btn ghost" onClick={() => { setWriting(false); setErr(''); }}>やめる</button>
          </div>
        </section>
      )}

      <ul className="board-list" aria-label="投稿">
        {shown.length === 0 && <li className="muted small">見つかりませんでした。</li>}
        {shown.map((p) => (
          <li key={p.id} className="board-post">
            <p className="small"><span className="badge">{p.tag}</span> <strong>{p.name}</strong> <span className="muted">{new Date(p.ts).toLocaleDateString('ja-JP')}</span></p>
            <p className="multiline">{p.text}</p>
            <button type="button" className="link small" onClick={() => { reportPost(p.id); setPosts(loadPosts()); }}>通報して隠す</button>
          </li>
        ))}
      </ul>
    </main>
  );
}
