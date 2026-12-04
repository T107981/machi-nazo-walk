import { useEffect, useState } from 'react';
import { STORY } from './story';
import type { GameState } from './types';
import { loadState, saveState, loadName, saveName } from './storage';
import { NameScreen } from './NameScreen';
import { createRemoteSession, updateRemoteSession } from './remote';
import { track } from './analytics';
import { TitleScreen } from './TitleScreen';
import { TopScreen } from './TopScreen';
import { HomeScreen } from './HomeScreen';
import { CommuteScreen } from './CommuteScreen';
import { DialogueScreen } from './DialogueScreen';
import { toLines, type Line } from './script';
import { PlayScreen } from './PlayScreen';
import { ClearScreen } from './ClearScreen';
import { DailyScreen } from './DailyScreen';
import { BigRiftScreen } from './BigRiftScreen';
import { ARScreen } from './ARScreen';
import { MapScreen } from './MapScreen';
import { CommScreen } from './CommScreen';
import { BoardScreen } from './BoardScreen';
import { CreatorScreen } from './CreatorScreen';
import { LoadingScreen } from './LoadingScreen';
import { isDev, wipeAll } from './dev';
import { resetEnergy } from './energy';
import kvImg from './kv.jpg';
import ryukaImg from './ryuka.webp';

const DEV = isDev();

type Screen = 'title' | 'home' | 'commute' | 'daily' | 'bigrift' | 'ar' | 'map' | 'comm' | 'board' | 'creator' | 'name' | 'rules' | 'dialogue' | 'play' | 'clear';
/** 会話画面の種類：謎の前 / 謎のあと / 結末 */
type Scene = 'intro' | 'outro' | 'ending';

/** 保存されていた進行状況が、今のストーリーで使えるか確認する */
function loadValidState(): GameState | null {
  const saved = loadState();
  if (!saved) return null;
  if (saved.storyId !== STORY.id) return null;
  if (saved.stageIndex < 0 || saved.stageIndex >= STORY.stages.length) return null;
  return saved;
}

/** Supabase へ進行状況を送る（失敗してもゲームは止まらない） */
function syncRemote(next: GameState): void {
  if (!next.sessionId) return;
  void updateRemoteSession(next.sessionId, {
    stagesCleared: next.stageIndex + (next.solved ? 1 : 0),
    hintsUsed: next.hintsTotal,
    wrongAnswers: next.wrongTotal,
    cleared: next.clearedAt !== null,
  });
}

/** いまの会話画面で流すセリフ */
function linesFor(scene: Scene, stageIndex: number, name: string): Line[] {
  return rawLines(scene, stageIndex).map((l) => ({ ...l, text: l.text.split('{name}').join(name) }));
}

function rawLines(scene: Scene, stageIndex: number): Line[] {
  const stage = STORY.stages[stageIndex];
  if (scene === 'ending') {
    return [...toLines(STORY.epilogue), ...toLines(STORY.next)];
  }
  if (scene === 'outro') return toLines(stage.reveal);
  // 第1話の最初だけ、導入から始める
  if (stageIndex === 0) return [...toLines(STORY.lead), ...toLines(stage.scene)];
  return toLines(stage.scene);
}

/** 会話ログ用：いまの場面より前に読んだ会話すべて */
function historyFor(scene: Scene, stageIndex: number, name: string): Line[] {
  const out: Line[] = [];
  for (let i = 0; i < stageIndex; i++) {
    out.push(...linesFor('intro', i, name), ...linesFor('outro', i, name));
  }
  if (scene === 'outro') out.push(...linesFor('intro', stageIndex, name));
  if (scene === 'ending') {
    out.push(...linesFor('intro', stageIndex, name));
  }
  return out;
}

export default function App() {
  const [state, setState] = useState<GameState | null>(loadValidState);
  const [screen, setScreen] = useState<Screen>('title');
  const [scene, setScene] = useState<Scene>('intro');
  const [name, setName] = useState<string | null>(loadName);
  // 名前画面のあと、ゲームを始めるのか・ホームへ戻るのか
  const [afterName, setAfterName] = useState<'start' | 'home'>('start');
  const [ready, setReady] = useState(false);

  // 起動時：画像を読み込んでから、タイトルを出す（最低でも少しだけローディングを見せる）
  useEffect(() => {
    let alive = true;
    const load = (src: string) =>
      new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => resolve();
        img.onerror = () => resolve();
        img.src = src;
      });
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    void Promise.race([Promise.all([load(kvImg), load(ryukaImg), wait(1300)]), wait(5000)]).then(
      () => alive && setReady(true),
    );
    return () => {
      alive = false;
    };
  }, []);

  // 進行状況を端末内に保存（再読み込みしても続きから遊べる）
  useEffect(() => {
    if (state) saveState(state);
  }, [state]);

  // 画面や問題が切り替わったら、いちばん上へ戻す
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen, scene, state?.stageIndex]);

  function commit(next: GameState) {
    setState(next);
    syncRemote(next);
  }

  function startGame() {
    const next: GameState = {
      storyId: STORY.id,
      sessionId: null,
      mode: 'anywhere',
      stageIndex: 0,
      solved: false,
      hintsShown: 0,
      hintsTotal: 0,
      wrongTotal: 0,
      startedAt: new Date().toISOString(),
      clearedAt: null,
    };
    setState(next);
    setScene('intro');
    setScreen('dialogue');
    track('game_start', { mode: next.mode, story_id: STORY.id });

    // 保存先の行IDは、取れたときだけあとから反映する
    void createRemoteSession(STORY.id, next.mode).then((id) => {
      if (!id) return;
      setState((prev) =>
        prev && prev.startedAt === next.startedAt ? { ...prev, sessionId: id } : prev,
      );
    });
  }

  /** タイトルをタップしたとき：初回は第1話が自動で始まる。クリア後はホームへ */
  function handleTitleStart() {
    if (!state) {
      // 開発モードでは、第1話を飛ばしてホームへ（ホームの DEV パネルから試せる）
      setScreen(DEV ? 'home' : 'rules');
    } else if (!state.clearedAt) {
      resumeGame();
    } else {
      setScreen('home');
    }
  }

  function resumeGame() {
    if (!state) return;
    const isFinal = state.stageIndex === STORY.stages.length - 1;
    const introUnread = !state.solved && !state.introSeen;
    if (state.clearedAt) {
      setScreen('clear');
    } else if (introUnread) {
      // この謎の前の会話を、まだ読み終えていないとき
      setScene('intro');
      setScreen('dialogue');
    } else if (state.solved && !isFinal) {
      // 正解した直後に閉じていた場合は、正解後の会話から
      setScene('outro');
      setScreen('dialogue');
    } else {
      setScreen('play');
    }
  }

  function handleWrong() {
    if (!state) return;
    commit({ ...state, wrongTotal: state.wrongTotal + 1 });
  }

  function handleHint() {
    if (!state) return;
    const stage = STORY.stages[state.stageIndex];
    if (state.hintsShown >= stage.hints.length) return;
    track('hint_used', { stage_index: state.stageIndex + 1, story_id: STORY.id });
    commit({
      ...state,
      hintsShown: state.hintsShown + 1,
      hintsTotal: state.hintsTotal + 1,
    });
  }

  function handleAlly() {
    if (!state) return;
    commit({ ...state, allyUsed: true });
  }

  function handleSolved() {
    if (!state) return;
    const stage = STORY.stages[state.stageIndex];
    const isFinal = state.stageIndex === STORY.stages.length - 1;
    track('stage_clear', {
      stage_index: state.stageIndex + 1,
      stage_id: stage.id,
      story_id: STORY.id,
    });

    if (!isFinal) {
      commit({ ...state, solved: true });
      setScene('outro');
      setScreen('dialogue');
      return;
    }

    // 最終ステージの正解 = クリア。画面を閉じても記録が残るよう、ここで確定する
    const clearedAt = new Date().toISOString();
    const minutes = Math.max(
      1,
      Math.round((new Date(clearedAt).getTime() - new Date(state.startedAt).getTime()) / 60000),
    );
    track('game_clear', {
      mode: state.mode,
      hints_used: state.hintsTotal,
      wrong_answers: state.wrongTotal,
      duration_min: minutes,
      story_id: STORY.id,
    });
    commit({ ...state, solved: true, clearedAt });
    // 結末の会話へ（読み終わるとクリア画面）
    setScene('ending');
    setScreen('dialogue');
  }

  /** 会話画面を読み終えたとき */
  function handleDialogueDone() {
    if (!state) return;
    if (scene === 'ending') {
      setScreen('clear');
    } else if (scene === 'outro') {
      commit({
        ...state,
        stageIndex: state.stageIndex + 1,
        solved: false,
        hintsShown: 0,
        allyUsed: false,
        introSeen: false,
      });
      setScene('intro');
      // 次の謎の前の会話へ（画面は 'dialogue' のまま）
    } else {
      commit({ ...state, introSeen: true });
      setScreen('play');
    }
  }

  const codename = name ?? 'ナナシ';

  /** 開発用：第1話をクリア済みにして、あとの機能を試せるようにする */
  function devClear() {
    const now = new Date().toISOString();
    setState({
      storyId: STORY.id,
      sessionId: null,
      mode: 'anywhere',
      stageIndex: STORY.stages.length - 1,
      solved: true,
      hintsShown: 0,
      hintsTotal: 0,
      wrongTotal: 0,
      startedAt: now,
      clearedAt: now,
    });
    resetEnergy();
  }

  function devWipe() {
    wipeAll();
    window.location.reload();
  }

  if (!ready) return <LoadingScreen />;

  return (
    <div className="app">
      {screen === 'title' && <TitleScreen onStart={handleTitleStart} />}
      {screen === 'home' && (
        <HomeScreen
          story={STORY}
          resume={state}
          onResume={resumeGame}
          onStartNew={() => setScreen('rules')}
          codename={name}
          onCommute={() => setScreen('commute')}
          onDaily={() => setScreen('daily')}
          onBigRift={() => setScreen('bigrift')}
          onAR={() => setScreen('ar')}
          onMap={() => setScreen('map')}
          onComm={() => setScreen('comm')}
          onBoard={() => setScreen('board')}
          onCreator={() => setScreen('creator')}
          dev={DEV}
          onDevClear={devClear}
          onDevWipe={devWipe}
          onEditName={() => {
            setAfterName('home');
            setScreen('name');
          }}
          onBack={() => setScreen('title')}
        />
      )}
      {screen === 'commute' && <CommuteScreen name={codename} dev={DEV} onBack={() => setScreen('home')} />}
      {screen === 'daily' && <DailyScreen onBack={() => setScreen('home')} />}
      {screen === 'bigrift' && <BigRiftScreen onBack={() => setScreen('home')} />}
      {screen === 'ar' && <ARScreen dev={DEV} onBack={() => setScreen('home')} />}
      {screen === 'map' && <MapScreen dev={DEV} onBack={() => setScreen('home')} />}
      {screen === 'comm' && <CommScreen codename={name} cleared={state?.clearedAt != null} onBack={() => setScreen('home')} />}
      {screen === 'board' && <BoardScreen codename={name} onBack={() => setScreen('home')} />}
      {screen === 'creator' && <CreatorScreen codename={name} onBack={() => setScreen('home')} />}
      {screen === 'name' && (
        <NameScreen
          initial={name}
          canCancel={afterName === 'home'}
          onSubmit={(n) => {
            saveName(n);
            setName(n);
            if (afterName === 'start') startGame();
            else setScreen('home');
          }}
          onCancel={() => setScreen('home')}
        />
      )}
      {screen === 'rules' && (
        <TopScreen
          story={STORY}
          onStart={() => {
            if (name) {
              startGame();
            } else {
              setAfterName('start');
              setScreen('name');
            }
          }}
          onBack={() => setScreen('title')}
        />
      )}
      {screen === 'dialogue' && state && (
        <DialogueScreen
          key={`${scene}-${state.stageIndex}`}
          lines={linesFor(scene, state.stageIndex, codename)}
          history={historyFor(scene, state.stageIndex, codename)}
          onDone={handleDialogueDone}
        />
      )}
      {screen === 'play' && state && (
        <PlayScreen
          key={state.stageIndex}
          story={STORY}
          state={state}
          onWrong={handleWrong}
          onSolved={handleSolved}
          onHint={handleHint}
          onAlly={handleAlly}
          onBack={() => setScreen('title')}
        />
      )}
      {screen === 'clear' && state && (
        <ClearScreen story={STORY} state={state} onHome={() => setScreen('home')} />
      )}
    </div>
  );
}
