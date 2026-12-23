import { useState } from 'react';
import { track } from './analytics';
import { DialogueScreen } from './DialogueScreen';
import { EscapeScreen, type EscapeSave } from './EscapeScreen';
import { addPoints } from './rank';
import type { Scenario } from './scenarios';
import { freshScen, loadScen, saveScen, type ScenState } from './scenstate';
import { toLines } from './script';

type Props = { sc: Scenario; onExit: () => void };

/** 大きなゆがみ（短い物語もの）。部屋ごとに謎を解いて、最後の核を直す */
export function ScenarioScreen({ sc, onExit }: Props) {
  const n = sc.scenes.length;
  const [showIntro, setShowIntro] = useState(() => loadScen(sc.id, n) === null);
  const [st, setSt] = useState<ScenState>(() => loadScen(sc.id, n) ?? freshScen(n));

  function update(patch: (s: ScenState) => ScenState) {
    setSt((prev) => {
      const next = patch(prev);
      saveScen(sc.id, next);
      return next;
    });
  }

  if (showIntro)
    return (
      <DialogueScreen
        lines={toLines(sc.intro)}
        neon
        onDone={() => {
          track('scn_start', { id: sc.id });
          update((s) => s);
          setShowIntro(false);
        }}
      />
    );

  if (st.stage !== 'play')
    return (
      <DialogueScreen
        lines={toLines(sc.epilogue)}
        neon
        onDone={() => {
          if (st.stage === 'epilogue') update((s) => ({ ...s, stage: 'done' }));
          onExit();
        }}
      />
    );

  const scene = sc.scenes[st.room];
  const saved = st.rooms[st.room];
  const progressed = !!saved && (Object.keys(saved.flags).length > 0 || saved.bag.length > 0);
  return (
    <EscapeScreen
      key={st.room}
      scene={scene}
      initial={saved ?? undefined}
      skipIntro={progressed}
      onBack={onExit}
      onChange={(s: EscapeSave) =>
        update((p) => {
          const rooms = [...p.rooms];
          rooms[p.room] = s;
          return { ...p, rooms };
        })
      }
      onHint={(level) => {
        track('scn_hint', { id: sc.id, room: st.room + 1, level });
        update((p) => ({ ...p, hints: p.hints + 1 }));
      }}
      onClear={() => {
        track('scn_room_clear', { id: sc.id, room: st.room + 1 });
        if (st.room < n - 1) {
          update((p) => ({ ...p, room: p.room + 1 }));
        } else {
          addPoints(sc.pointKey, 'deep');
          track('scn_clear', { id: sc.id, hints: st.hints });
          update((p) => ({ ...p, stage: 'epilogue' }));
        }
      }}
    />
  );
}
