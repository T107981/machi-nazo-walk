import type { Story } from './types';

type Props = {
  story: Story;
  onStart: () => void;
  onBack: () => void;
};

/** はじめる前の注意。スマホ1画面に収まるように、短くまとめています */
export function TopScreen({ story, onStart, onBack }: Props) {
  const total = story.stages.length;

  return (
    <main className="screen top compact">
      <p className="eyebrow">KASANARIA</p>
      <h1 className="rules-title">はじめる前に</h1>

      <section className="card">
        <h2>遊び方</h2>
        <ul className="notes">
          <li>リュカとミオに案内されて、謎を1つずつ解きます（全{total}問・約30分）。</li>
          <li>謎を解くと「持ち物」が手に入り、あとの謎で使います。</li>
          <li>わからないときは、ヒントが3段階で使えます。</li>
        </ul>
      </section>

      <section className="card caution">
        <h2>安全のために</h2>
        <ul className="notes">
          <li>歩きながらスマホを見ない。立ち止まって、安全な場所で。</li>
          <li>車・自転車に気をつけ、私有地・立入禁止には入らない。</li>
          <li>暗い時間や天気の悪い日は、無理をしない。</li>
          <li>保存するのは、匿名ID・進み具合・ヒント回数だけ。名前・メール・位置情報は集めません。</li>
        </ul>
      </section>

      <div className="actions">
        <button type="button" className="btn primary" onClick={onStart}>物語をはじめる</button>
        <button type="button" className="btn ghost" onClick={onBack}>もどる</button>
      </div>
    </main>
  );
}
