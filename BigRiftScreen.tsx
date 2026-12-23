import { useState } from 'react';
import { track } from './analytics';
import { EscapeScreen } from './EscapeScreen';
import { TOWER } from './escape';
import { addPoints } from './rank';
import { ScenarioScreen } from './ScenarioScreen';
import { SCENARIOS, type Scenario } from './scenarios';
import { clearScen, loadScen } from './scenstate';
import { Windows45Screen } from './Windows45Screen';
import { W45_FLOORS, W45_TITLE, W45_WALK_M } from './windows45';
import { clearW45, hasNoHintClear, loadW45 } from './w45state';

type Props = { onBack: () => void };

type Status = 'idle' | 'asking' | 'ok' | 'denied' | 'unsupported' | 'error';

/**
 * 大きなゆがみに挑む（第1話クリアで解放）
 * 地図の上の、決まった場所に行かないと挑めないモード。いまは位置情報の確認と、ボタンだけ。
 * 位置情報は、ボタンを押したときに1回だけ確認します。保存も、サーバーへの送信もしません。
 */
export function BigRiftScreen({ onBack }: Props) {
  const [status, setStatus] = useState<Status>('idle');
  const [play, setPlay] = useState<null | 'tower' | 'w45' | string>(null);
  const [, bump] = useState(0);
  const [done, setDone] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  if (play === 'tower')
    return (
      <EscapeScreen
        scene={TOWER}
        onBack={() => setPlay(null)}
        onClear={() => {
          addPoints('big:tower', 'deep');
          track('bigrift_clear', { id: TOWER.id });
          setDone(true);
          setPlay(null);
        }}
      />
    );
  if (play === 'w45') return <Windows45Screen onExit={() => setPlay(null)} />;
  const scPlaying = SCENARIOS.find((x) => x.id === play);
  if (scPlaying) return <ScenarioScreen sc={scPlaying} onExit={() => setPlay(null)} />;

  const w45 = loadW45();
  const w45Label = w45 ? W45_FLOORS[w45.floor].world.split('（')[0] : '';

  function check() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('unsupported');
      return;
    }
    setStatus('asking');
    track('bigrift_location_check');
    navigator.geolocation.getCurrentPosition(
      () => setStatus('ok'),
      (err) => setStatus(err.code === err.PERMISSION_DENIED ? 'denied' : 'error'),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  }

  return (
    <main className="screen bigrift">
      <header className="play-header">
        <button type="button" className="link" onClick={onBack}>← ゆがみマップへ</button>
      </header>
      <p className="eyebrow">GREAT RIFT</p>
      <h1 className="rules-title">大きなゆがみに挑む</h1>
      <p className="story">
        街のあちこちに、ふつうのゆがみとは桁ちがいの「大きなゆがみ」がある。中は、きれいなファンタジーの世界。探して、拾って、使って、ウツロの仕掛けをほどいていく。
      </p>

      <section className="card">
        <p className="label">位置情報</p>
        <p className="small">
          大きなゆがみは、決まった場所に行かないと挑めません。そのために、位置情報の確認ができるようにします。
        </p>
        <ul className="notes small">
          <li>ボタンを押したときだけ、現在地を1回確認します。</li>
          <li>位置情報は、保存も、サーバーへの送信もしません。</li>
          <li>歩きながらスマホを見ないでください。立ち止まって、安全な場所で操作してください。</li>
        </ul>
        <button type="button" className="btn secondary" onClick={check} disabled={status === 'asking'}>
          {status === 'asking' ? '確認しています…' : '位置情報を確認する'}
        </button>
        {status === 'ok' && <p className="feedback ok" role="status">現在地を確認できました。（記録はしていません）</p>}
        {status === 'denied' && (
          <p className="feedback wrong" role="status">
            位置情報が許可されていません。ブラウザやスマホの設定で、このサイトの位置情報を許可してください。
          </p>
        )}
        {status === 'unsupported' && <p className="feedback wrong" role="status">この端末では、位置情報が使えません。</p>}
        {status === 'error' && <p className="feedback wrong" role="status">現在地を取得できませんでした。電波の良い場所で、もう一度試してください。</p>}
      </section>

      <section className="card">
        <p className="label">挑戦できる、大きなゆがみ</p>
        <ul className="reco">
          <li>
            <span className="badge">試作</span>
            <span className="reco-title">🗼 星のオルゴール塔{done ? '（クリア済み）' : ''}</span>
            <span className="muted small">本番では、決まった場所に行くと挑めます。いまは試作なので、場所の制限なしで遊べます。</span>
          </li>
        </ul>
        <button type="button" className="btn primary" onClick={() => { track('bigrift_start', { id: TOWER.id }); setPlay('tower'); }}>
          ゆがみに入る（試作）
        </button>
      </section>

      <section className="card" aria-label={W45_TITLE}>
        <p className="label">むずかしい、大きなゆがみ</p>
        <ul className="reco">
          <li>
            <span className="badge">試作・むずかしい</span>
            <span className="reco-title">🏚 {W45_TITLE}{w45?.stage === 'done' ? '（クリア済み）' : ''}</span>
            <span className="muted small">
              水たまりの底に沈んだ、団地。5階から1階へ、同じ部屋の5つの時代をおりていきます。謎解きに慣れた人向け（ヒントなしで60〜90分が想定。まだ測っていません）。階をおりるたびに、現実で{W45_WALK_M}mほど歩きます（試作では、歩かずにおりることもできます）。
            </span>
            {w45?.stage === 'done' && hasNoHintClear() && <span className="small" role="status">✨ ヒントなしクリア済み</span>}
          </li>
        </ul>
        {!w45 && (
          <button type="button" className="btn primary" onClick={() => { track('w45_open'); setPlay('w45'); }}>
            ゆがみに入る（試作）
          </button>
        )}
        {w45 && w45.stage !== 'done' && (
          <>
            <button type="button" className="btn primary" onClick={() => setPlay('w45')}>
              {w45.stage === 'epilogue' ? 'ただいまを言う' : `つづきから（${w45Label}${w45.stage === 'stairs' ? 'の階段' : ''}）`}
            </button>
          </>
        )}
        {w45 && w45.stage === 'done' && (
          <button type="button" className="btn secondary" onClick={() => setPlay('w45')}>
            ただいまを、もう一度
          </button>
        )}
        {w45 && !confirmReset && (
          <button type="button" className="btn ghost" onClick={() => setConfirmReset(true)}>はじめから、やりなおす</button>
        )}
        {w45 && confirmReset && (
          <div className="actions">
            <p className="small" role="status">ここまでの進みが消えます。よろしいですか？</p>
            <button type="button" className="btn secondary" onClick={() => { clearW45(); setConfirmReset(false); setPlay('w45'); }}>はい、はじめから</button>
            <button type="button" className="btn ghost" onClick={() => setConfirmReset(false)}>やめる</button>
          </div>
        )}
      </section>
      {SCENARIOS.map((sc: Scenario) => {
        const ss = loadScen(sc.id, sc.scenes.length);
        const finished = ss !== null && ss.stage !== 'play';
        return (
          <section className="card" key={sc.id} aria-label={sc.title}>
            <p className="label">{sc.badge.includes('むずかしい') ? 'むずかしい、大きなゆがみ' : '大きなゆがみ（30分ほど）'}</p>
            <ul className="reco">
              <li>
                <span className="badge">{sc.badge}</span>
                <span className="reco-title">{sc.icon} {sc.title}{finished ? '（クリア済み）' : ''}</span>
                <span className="muted small">{sc.blurb}</span>
              </li>
            </ul>
            {!ss && (
              <button type="button" className="btn primary" onClick={() => { track('scn_open', { id: sc.id }); setPlay(sc.id); }}>ゆがみに入る（試作）</button>
            )}
            {ss && !finished && (
              <button type="button" className="btn primary" onClick={() => setPlay(sc.id)}>つづきから（部屋{ss.room + 1}／{sc.scenes.length}）</button>
            )}
            {finished && (
              <button type="button" className="btn secondary" onClick={() => { clearScen(sc.id); bump((v) => v + 1); setPlay(sc.id); }}>もう一度あそぶ</button>
            )}
            {ss && !finished && (
              <button type="button" className="btn ghost" onClick={() => { clearScen(sc.id); bump((v) => v + 1); }}>はじめから、やりなおす</button>
            )}
          </section>
        );
      })}

    </main>
  );
}
