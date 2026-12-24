import { useState } from 'react';
import type { GameState, Story } from './types';
import homeImg from './home.jpg';
import menuImg from './menu.webp';
import { NOTICES, HELP_ITEMS } from './home-data';
import { track } from './analytics';
import { BIO_MAX, ICONS, loadProfile, saveProfile } from './profile';
import { MISSIONS, POINT_TABLE, addPoints, getRankInfo, markMission, missionStatus } from './rank';
import { loadMapSave } from './rifts';
import { GLOSSARY } from './glossary';

type Props = {
  story: Story;
  resume: GameState | null;
  onStartNew: () => void;
  onResume: () => void;
  onBack: () => void;
  codename: string | null;
  onEditName: () => void;
  onCommute: () => void;
  onDaily: () => void;
  onAR: () => void;
  onMap: () => void;
  onComm: () => void;
  onBoard: () => void;
  onCreator: () => void;
  dev: boolean;
  onDevClear: () => void;
  onDevWipe: () => void;
};

type View =
  | 'home' | 'notice' | 'cards' | 'shop' | 'help' | 'settings' | 'profile'
  | 'menu' | 'glossary' | 'main' | 'friend' | 'items' | 'daily' | 'dev';

// ホーム画像（941×1672）の上に置くボタンの位置。[x, y, 幅, 高さ]（画像のピクセル）
type Box = [number, number, number, number];
const W = 941;
const H = 1672;
const BOX: Record<string, Box> = {
  profile: [38, 42, 196, 200],
  daily: [30, 254, 152, 66],
  menu: [836, 46, 80, 76],
  main: [612, 826, 306, 304],
  area: [456, 1025, 304, 305],
  repair: [608, 1218, 310, 308],
  map: [0, 1125, 410, 547],
};
const DIAMOND = new Set(['main', 'area', 'repair', 'map']);
const ROUND = new Set(['profile', 'map']);

// メニュー画像（1024×1536）の中のボタン位置 [x, y, 幅, 高さ]
const MW = 1024;
const MH = 1536;
const MENU: Array<{ k: string; label: string; box: Box }> = [
  { k: 'cards', label: 'キーカード', box: [85, 22, 422, 250] },
  { k: 'items', label: 'アイテム', box: [517, 22, 421, 250] },
  { k: 'friend', label: 'フレンド', box: [85, 283, 422, 236] },
  { k: 'ryuka', label: 'リュカ（AR）', box: [517, 283, 421, 236] },
  { k: 'settings', label: '設定', box: [85, 530, 422, 223] },
  { k: 'notice', label: 'お知らせ', box: [517, 530, 421, 223] },
  { k: 'shop', label: 'ショップ', box: [85, 765, 422, 221] },
  { k: 'help', label: 'ヘルプ', box: [517, 765, 421, 221] },
  { k: 'comm', label: '通信', box: [85, 996, 422, 226] },
  { k: 'board', label: '掲示板', box: [517, 996, 421, 226] },
  { k: 'creator', label: '制作者モード', box: [85, 1235, 853, 252] },
];

function style(k: string): React.CSSProperties {
  const [x, y, w, h] = BOX[k];
  return {
    left: `${(x / W) * 100}%`,
    top: `${(y / H) * 100}%`,
    width: `${(w / W) * 100}%`,
    height: `${(h / H) * 100}%`,
  };
}

/** 補正者の端末のホーム。一枚絵の上に、ボタンを重ねています */
export function HomeScreen({ story, resume, onStartNew, onResume, onBack, codename, onEditName, onCommute, onDaily, onAR, onMap, onComm, onBoard, onCreator, dev, onDevClear, onDevWipe }: Props) {
  const [view, setView] = useState<View>('home');
  const [asked, setAsked] = useState(false);
  const [profile, setProfile] = useState(loadProfile);
  const total = story.stages.length;
  const cleared = resume ? resume.stageIndex + (resume.solved ? 1 : 0) : 0;
  const hasCard = resume?.clearedAt != null;

  if (hasCard) addPoints('main:ep1', 'main');
  const rankInfo = getRankInfo();
  const mapSave = loadMapSave();

  function open(next: View) {
    track('home_tile', { tile: next });
    if (next === 'daily') markMission('login'); // 開くだけでOK（ログインボーナス）
    setView(next);
  }
  function go(k: string, label: string, onClick: () => void, locked = false) {
    const cls = `hh ${DIAMOND.has(k) ? 'dia' : ''} ${ROUND.has(k) ? 'rnd' : ''} ${locked ? 'locked' : ''}`;
    return (
      <button key={k} type="button" className={cls} style={style(k)} aria-label={label} aria-disabled={locked} onClick={onClick}>
        {locked && <span className="hh-lock">解放前</span>}
      </button>
    );
  }
  function updateProfile(next: typeof profile) {
    setProfile(next);
    saveProfile(next);
  }

  const mainTag = resume?.clearedAt ? 'クリア済み' : resume ? `つづきから ${cleared}/${total}` : 'NEW';

  return (
    <main className="home2" aria-label="ホーム">
      <div className="home2-bg" style={{ backgroundImage: `url(${homeImg})` }} aria-hidden="true" />
      <div className="home2-stage">
        <div className="home2-art" style={{ backgroundImage: `url(${homeImg})` }} aria-hidden="true" />
        <div className="home2-ext top" style={{ backgroundImage: `url(${homeImg})` }} aria-hidden="true" />
        <div className="home2-ext bot" style={{ backgroundImage: `url(${homeImg})` }} aria-hidden="true" />
        {go('profile', 'プロフィール', () => open('profile'))}
        <span className="hh-prof" style={style('profile')} aria-hidden="true">
          <span className="hh-prof-ico">{profile.icon}</span>
          <span className="hh-prof-name">{codename ?? '未登録'}</span>
        </span>
        {go('menu', 'メニューを開く（三本線）', () => open('menu'))}
        {go('main', 'メインストーリー', () => open('main'))}
        <span className="hh-tag" style={{ ...style('main'), pointerEvents: 'none' }} aria-hidden="true">{mainTag}</span>
        {go('area', '活動エリア', onCommute, !hasCard)}
        {go('repair', '修理屋', onDaily, !hasCard)}
        {go('map', 'ゆがみマップ', () => { track('home_tile', { tile: 'map' }); onMap(); })}
        {go('daily', 'デイリーミッション', () => open('daily'))}
        {dev && (
          <button type="button" className="hh-dev" onClick={() => open('dev')}>DEV</button>
        )}
      </div>

      {view === 'menu' && (
        <div className="hm-menu" role="dialog" aria-modal="true" aria-label="メニュー" onClick={() => setView('home')}>
          <div className="hm-menu-img" style={{ aspectRatio: `${MW} / ${MH}` }} onClick={(e) => e.stopPropagation()}>
            <img src={menuImg} alt="" />
            {MENU.map((m) => {
              const [x, y, w, h] = m.box;
              const act: Record<string, () => void> = {
                cards: () => open('cards'), items: () => open('items'), friend: () => open('friend'),
                ryuka: () => { track('home_tile', { tile: 'ar' }); onAR(); },
                settings: () => open('settings'), notice: () => open('notice'), shop: () => open('shop'), help: () => open('help'),
                comm: onComm, board: onBoard, creator: onCreator,
              };
              return (
                <button
                  key={m.k}
                  type="button"
                  className="hh"
                  aria-label={m.label}
                  style={{ left: `${(x / MW) * 100}%`, top: `${(y / MH) * 100}%`, width: `${(w / MW) * 100}%`, height: `${(h / MH) * 100}%` }}
                  onClick={act[m.k]}
                />
              );
            })}
          </div>
          <button type="button" className="hm-menu-extra" onClick={(e) => { e.stopPropagation(); open('glossary'); }}>用語集</button>
          <button type="button" className="hm-menu-close" onClick={() => setView('home')}>閉じる ✕</button>
        </div>
      )}

      {view !== 'home' && view !== 'menu' && (
        <div className="hm-sheet" role="dialog" aria-modal="true" onClick={() => setView('home')}>
          <section className="card hm-panel" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="link" onClick={() => setView('home')}>
              ← ホームへ
            </button>

            {view === 'glossary' && (
              <>
                <h2>用語集</h2>
                <dl className="glossary">
                  {GLOSSARY.map((t) => (
                    <div key={t.word}>
                      <dt>{t.word}</dt>
                      <dd>{t.mean}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}

            {view === 'main' && (
              <>
                <h2>メインストーリー</h2>
                <ul className="hm-eps">
                  <li className="hm-ep-row">
                    <div>
                      <p className="hm-ep-no">{story.episode}</p>
                      <p className="hm-ep">{story.title}</p>
                    </div>
                    {resume?.clearedAt ? (
                      <div className="hm-ep-btns">
                        <button type="button" className="btn secondary hm-ep-btn" onClick={onResume}>クリア済み</button>
                        <button type="button" className="btn primary hm-ep-btn" onClick={onStartNew}>もう一度あそぶ</button>
                      </div>
                    ) : resume ? (
                      <button type="button" className="btn primary hm-ep-btn" onClick={onResume}>つづきから（{cleared}/{total}）</button>
                    ) : (
                      <button type="button" className="btn primary hm-ep-btn" onClick={onStartNew}>はじめる</button>
                    )}
                  </li>
                  <li className="hm-ep-row soon">
                    <div>
                      <p className="hm-ep-no">第2話</p>
                      <p className="hm-ep">？？？</p>
                    </div>
                    <span className="badge">COMING SOON</span>
                  </li>
                </ul>
              </>
            )}

            {view === 'friend' && (
              <>
                <h2>フレンド</h2>
                <p className="small">フレンドの登録は、準備中です。</p>
                <p className="muted small">名前やメールアドレスは使わず、合言葉（招待コード）だけでつながる形を予定しています。</p>
                <span className="badge">準備中</span>
              </>
            )}

            {view === 'items' && (
              <>
                <h2>アイテム</h2>
                <p className="small">預かりもの：{mapSave.items} 個 <span className="muted">（ゆがみマップの？ポイントで拾えます）</span></p>
                {hasCard ? (
                  <ul className="hm-cards">
                    {story.stages.filter((s) => s.item).map((s) => (
                      <li key={s.item!.id} className="got">
                        <span className="hm-card-title">{s.item!.name}</span>
                        <span className="muted small">{s.item!.note}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted small">第1話で手に入るアイテムが、ここに並びます。</p>
                )}
              </>
            )}

            {view === 'daily' && (() => {
              const st = missionStatus();
              const info = getRankInfo();
              const doneN = st.filter((x) => x.done).length;
              return (
                <>
                  <h2>デイリーミッション</h2>
                  <p className="muted small">毎日、朝0時にリセットされます。達成すると、アジャスターランクのポイントが入ります。（今日 {doneN}／{MISSIONS.length}）</p>
                  <ul className="hm-list daily-list">
                    {MISSIONS.map((m, i) => (
                      <li key={m.id} className={st[i].done ? 'dm done' : 'dm'}>
                        <span className="dm-mark" aria-hidden="true">{st[i].done ? '✓' : '○'}</span>
                        <span className="dm-body">
                          <span className="hm-li-title">{m.label}</span>
                          <span className="muted small">{m.note}</span>
                        </span>
                        <span className="dm-pt">{st[i].done ? '達成' : `+${m.pts} pt`}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="small">いまのランク：{info.rank.id}（{info.rank.name}）／ {info.total} pt</p>
                </>
              );
            })()}

            {view === 'profile' && (
              <>
                <h2>プロフィール</h2>
                <div className="rank-box" aria-label="アジャスターランク">
                  <span className="rank-badge">{rankInfo.rank.id}</span>
                  <div className="rank-body">
                    <p className="rank-name">アジャスターランク：{rankInfo.rank.name}</p>
                    <div className="rank-bar" role="progressbar" aria-valuenow={Math.round(rankInfo.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                      <span style={{ width: `${Math.round(rankInfo.progress * 100)}%` }} />
                    </div>
                    <p className="muted small">
                      {rankInfo.total} pt{rankInfo.next ? `（次の「${rankInfo.next.name}」まであと ${rankInfo.next.min - rankInfo.total} pt）` : '（最高ランク）'}
                    </p>
                  </div>
                </div>
                <details className="rank-table">
                  <summary>ポイントのためかた</summary>
                  <ul className="small">
                    {POINT_TABLE.map((r) => (
                      <li key={r.tag}>{r.label}：+{r.pts} pt（{r.note}）　達成 {rankInfo.counts[r.tag]} 回</li>
                    ))}
                  </ul>
                </details>
                <p className="muted small">この端末の中だけに保存され、外には送られません。</p>
                <p className="label">コードネーム</p>
                <div className="actions">
                  <button type="button" className="btn secondary" onClick={onEditName}>
                    {codename ?? '未登録'}　✎ 変更する
                  </button>
                </div>
                <p className="label">アイコン</p>
                <div className="hm-icons">
                  {ICONS.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      className={`hm-icon ${profile.icon === ic ? 'on' : ''}`}
                      aria-pressed={profile.icon === ic}
                      onClick={() => updateProfile({ ...profile, icon: ic })}
                    >
                      {ic}
                    </button>
                  ))}
                </div>
                <label className="label" htmlFor="bio">ひとこと（{BIO_MAX}文字まで）</label>
                <input
                  id="bio"
                  className="input"
                  value={profile.bio}
                  maxLength={BIO_MAX}
                  placeholder="例：帰り道が好き"
                  onChange={(e) => updateProfile({ ...profile, bio: e.target.value })}
                />
                <p className="muted small">本名・連絡先・住所など、個人が分かることは書かないでください。</p>
              </>
            )}

            {view === 'settings' && (
              <>
                <h2>設定</h2>
                <ul className="hm-list">
                  <li>
                    <p className="hm-li-title">ARの自動オン</p>
                    <p className="small">会話中のARは、前回オンにしていると自動でオンになります。</p>
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => {
                        try { localStorage.removeItem('machi-nazo:ar-pref'); } catch { /* 何もしない */ }
                        setAsked(true);
                      }}
                    >
                      自動オンを解除する
                    </button>
                    {asked && <p className="feedback" role="status">解除しました。</p>}
                  </li>
                  <li>
                    <p className="hm-li-title">タイトルへ</p>
                    <button type="button" className="btn ghost" onClick={onBack}>タイトルへ戻る</button>
                  </li>
                </ul>
              </>
            )}

            {view === 'dev' && (
              <>
                <h2>DEV 開発モード</h2>
                <p className="muted small">?dev=0 で解除</p>
                <div className="actions">
                  <button type="button" className="btn secondary" onClick={() => { onDevClear(); setView('home'); }}>第1話をクリア済みにする</button>
                  <button type="button" className="btn ghost" onClick={onDevWipe}>保存データをすべて消す</button>
                </div>
              </>
            )}

          {view === 'notice' && (
            <>
              <h2>お知らせ</h2>
              <ul className="hm-list">
                {NOTICES.map((n) => (
                  <li key={n.id}>
                    <p className="muted small">{n.date}</p>
                    <p className="hm-li-title">{n.title}</p>
                    <p className="small">{n.body}</p>
                  </li>
                ))}
              </ul>
            </>
          )}

          {view === 'cards' && (
            <>
              <h2>キーカード</h2>
              <p className="muted small">各話の終わりに残るカードです。集めると、何かが分かるかもしれません。</p>
              <ul className="hm-cards">
                <li className={hasCard ? 'got' : ''}>
                  <span className="hm-card-no">{hasCard ? story.cardNo : 'No.???'}</span>
                  <span className="hm-card-title">{hasCard ? story.card : '？？？'}</span>
                  {hasCard && <span className="muted small">刻印：{story.cardEngraving}</span>}
                </li>
                <li>
                  <span className="hm-card-no">No.002</span>
                  <span className="hm-card-title">？？？</span>
                  <span className="badge">COMING SOON</span>
                </li>
              </ul>
            </>
          )}

          {view === 'shop' && (
            <>
              <h2>ショップ</h2>
              <p className="muted small">アイテムの回復や、チケットの購入ができる予定の場所です。</p>
              <div className="ticket">
                <div className="ticket-head">
                  <p className="ticket-name">補給パック</p>
                  <p className="points">
                    <span className="muted small">所持</span> 0 pt
                  </p>
                </div>
                <p className="muted small">いまは準備中です。お金はかかりません。</p>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => {
                    setAsked(true);
                    track('supply_interest', { story_id: story.id });
                  }}
                >
                  補給する
                </button>
                {asked && (
                  <p className="feedback" role="status">
                    この機能は準備中です。ご意見ありがとうございます！
                  </p>
                )}
              </div>
            </>
          )}

          {view === 'help' && (
            <>
              <h2>ヘルプ</h2>
              <ul className="hm-list">
                {HELP_ITEMS.map((h) => (
                  <li key={h.q}>
                    <p className="hm-li-title">{h.q}</p>
                    <p className="small">{h.a}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
          </section>
        </div>
      )}
    </main>
  );
}
