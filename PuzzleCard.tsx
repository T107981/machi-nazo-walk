import { useState, type FormEvent } from 'react';
import { isCorrect } from './normalize';
import type { SubPuzzle } from './commute';

/** 1問ぶんの謎カード（回答・ヒント・正解表示）。きまりの表（石碑）や、選択肢（犯人選び）にも対応 */
export function SubPuzzleCard({ label, puzzle, onSolved }: { label: string; puzzle: SubPuzzle; onSolved: () => void }) {
  const [answer, setAnswer] = useState('');
  const [wrong, setWrong] = useState(0);
  const [hints, setHints] = useState(0);
  const [ok, setOk] = useState(false);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (answer.trim() === '') return;
    if (isCorrect(answer, puzzle.answers)) setOk(true);
    else setWrong((n) => n + 1);
  }
  function pick(text: string) {
    if (isCorrect(text, puzzle.answers)) setOk(true);
    else setWrong((n) => n + 1);
  }

  return (
    <section className="card puzzle">
      <p className="eyebrow">{label}</p>
      <h2 className="stage-title">{puzzle.title}</h2>
      <p className="question multiline">{puzzle.question}</p>
      {puzzle.board && (
        <div className="board" role="img" aria-label="石碑に刻まれたきまり">
          {puzzle.board.map((row, i) => (
            <div key={i} className={`board-row${row.ask ? ' ask' : ''}`}>
              <span className="board-l">
                {row.keys ? row.l.split(' ').map((k, j) => <span key={j} className="keycap">{k}</span>) : row.l}
              </span>
              <span className="board-eq">＝</span>
              <span className="board-r">{row.r}</span>
            </div>
          ))}
        </div>
      )}
      {ok ? (
        <div className="reveal" role="status">
          <p className="correct">正解！</p>
          <button type="button" className="btn primary" onClick={onSolved}>つづきへ</button>
        </div>
      ) : (
        <>
          {puzzle.choices ? (
            <div className="choices">
              {puzzle.choices.map((c) => (
                <button key={c.label} type="button" className="choice" onClick={() => pick(c.label)}>
                  {c.icon && <span className="ci" aria-hidden="true">{c.icon}</span>}
                  <span>
                    <span className="cl">{c.label}</span>
                    {c.note && <span className="cn">{c.note}</span>}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="answer-form">
              <label htmlFor="subans" className="label">こたえ</label>
              <input id="subans" type="text" lang="ja" value={answer} onChange={(e) => setAnswer(e.target.value)}
                autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
              <button type="submit" className="btn primary" disabled={answer.trim() === ''}>回答する</button>
            </form>
          )}
          {wrong > 0 && <p key={wrong} className="feedback wrong" role="status">おしい！ちがうみたい。もう一度考えてみよう。</p>}
          {hints > 0 && (
            <ul className="hints">
              {puzzle.hints.slice(0, hints).map((h, i) => (
                <li key={i}><span className="hint-no">ヒント{i + 1}</span>{h}</li>
              ))}
            </ul>
          )}
          <button type="button" className="btn secondary" onClick={() => setHints((n) => n + 1)} disabled={hints >= 3}>
            {hints >= 3 ? 'ヒントはすべて表示しました' : `ヒントを見る（${hints}/3）`}
          </button>
        </>
      )}
    </section>
  );
}
