import { useEffect, useMemo, useRef, useState } from 'react';
import ryuka from './ryuka.webp';
import { DialogueScreen } from './DialogueScreen';
import { SubPuzzleCard } from './PuzzleCard';
import { toLines } from './script';
import { distanceM, project, tileUrl, unproject, TILE } from './mapgeo';
import {
  RIFT_INTRO, RIFT_MID, RIFT_OUTRO, deepInfo, loadMapSave, makePuzzle, pointsInBounds, saveMapSave,
  type MapPoint, type MapSave,
} from './rifts';
import { addPoints } from './rank';
import { track } from './analytics';

type Props = { dev: boolean; onBack: () => void };
type LL = { lat: number; lon: number };

const DEFAULT_POS: LL = { lat: 34.6724, lon: 135.5012 }; // 位置情報が使えないときの見える場所（大阪・心斎橋）
const NEAR_FIND = 60; // ？を開けられる距離(m)
const NEAR_SURFACE = 150;
const NEAR_DEEP = 100;
const WALK_M_PER_MIN = 70;

function seedOf(id: string): number {
  const [a, b] = id.split('_').map(Number);
  return a * 7919 + b;
}

type Phase =
  | { t: 'map' }
  | { t: 'info'; p: MapPoint }
  | { t: 'deepinfo'; p: MapPoint }
  | { t: 'surface'; p: MapPoint }
  | { t: 'deep'; p: MapPoint; step: number };

/** ゆがみマップ：現在地（リュカ）・ゆがみ・？ポイントを、実際の地図の上に表示する */
export function MapScreen({ dev, onBack }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 390, h: 600 });
  const [z, setZ] = useState(17);
  const [pos, setPos] = useState<LL>(DEFAULT_POS);
  const [gps, setGps] = useState<'wait' | 'ok' | 'denied' | 'none'>('wait');
  const [center, setCenter] = useState<LL>(DEFAULT_POS);
  const [follow, setFollow] = useState(true);
  const [save, setSave] = useState<MapSave>(loadMapSave);
  const [phase, setPhase] = useState<Phase>({ t: 'map' });
  const [msg, setMsg] = useState('');
  const [route, setRoute] = useState(false);
  const [teleport, setTeleport] = useState(false);
  const [noLimit, setNoLimit] = useState(false);
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);

  function commit(next: MapSave) {
    setSave(next);
    saveMapSave(next);
  }

  // 画面サイズ
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const upd = () => setSize({ w: el.clientWidth || 390, h: el.clientHeight || 600 });
    upd();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(upd) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [phase.t]);

  // 現在地
  useEffect(() => {
    if (!navigator.geolocation) {
      setGps('none');
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (p) => {
        setGps('ok');
        setPos({ lat: p.coords.latitude, lon: p.coords.longitude });
      },
      () => setGps('denied'),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  // 追従
  useEffect(() => {
    if (follow) setCenter(pos);
  }, [pos, follow]);

  const cpx = project(center.lat, center.lon, z);
  const toScreen = (ll: LL) => {
    const p = project(ll.lat, ll.lon, z);
    return { x: p.x - cpx.x + size.w / 2, y: p.y - cpx.y + size.h / 2 };
  };

  // 見える範囲のポイント
  const points = useMemo(() => {
    const a = unproject(cpx.x - size.w / 2 - 60, cpx.y + size.h / 2 + 60, z);
    const b = unproject(cpx.x + size.w / 2 + 60, cpx.y - size.h / 2 - 60, z);
    return pointsInBounds(a.lat, a.lon, b.lat, b.lon);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Math.round(cpx.x / 80), Math.round(cpx.y / 80), z, size.w, size.h]);

  // タイル
  const tiles: Array<{ key: string; src: string; left: number; top: number }> = [];
  {
    const x0 = Math.floor((cpx.x - size.w / 2) / TILE);
    const x1 = Math.floor((cpx.x + size.w / 2) / TILE);
    const y0 = Math.floor((cpx.y - size.h / 2) / TILE);
    const y1 = Math.floor((cpx.y + size.h / 2) / TILE);
    const n = 2 ** z;
    for (let tx = x0; tx <= x1; tx++)
      for (let ty = y0; ty <= y1; ty++) {
        if (ty < 0 || ty >= n) continue;
        tiles.push({
          key: `${z}/${tx}/${ty}`,
          src: tileUrl(z, ((tx % n) + n) % n, ty),
          left: tx * TILE - cpx.x + size.w / 2,
          top: ty * TILE - cpx.y + size.h / 2,
        });
      }
  }

  function effKind(p: MapPoint): 'rift' | 'unknown' | 'taken' {
    if (p.kind === 'rift') return 'rift';
    if (!save.found.includes(p.id)) return 'unknown';
    return p.hidden === 'rift' ? 'rift' : 'taken';
  }
  const dist = (p: MapPoint) => Math.round(distanceM(pos, p));
  const allowed = (p: MapPoint, lim: number) => noLimit || dist(p) <= lim;

  function tapPoint(p: MapPoint) {
    setMsg('');
    setRoute(false);
    const k = effKind(p);
    if (k === 'taken') {
      setMsg('ここの預かりものは、もう拾いました。');
      return;
    }
    if (k === 'unknown') {
      if (!allowed(p, NEAR_FIND)) {
        setMsg(`？ポイント。あと約 ${Math.max(0, dist(p) - NEAR_FIND)}m 近づくと、中身がわかるよ。`);
        return;
      }
      const found = [...save.found, p.id];
      addPoints(`find:${p.id}`, 'find');
      if (p.hidden === 'item') {
        commit({ ...save, found, items: save.items + 1 });
        setMsg('預かりものを拾った！（アイテムに入ったよ。修理屋で直せる）');
        track('map_find_item');
      } else {
        commit({ ...save, found });
        setMsg('まだ見つかっていなかった「ゆがみ」だった！もう一度タップしてみよう。');
        track('map_find_rift');
      }
      return;
    }
    setPhase({ t: 'info', p });
  }

  // 地図のドラッグ
  function onDown(e: React.PointerEvent) {
    drag.current = { x: e.clientX, y: e.clientY, cx: cpx.x, cy: cpx.y, moved: false };
  }
  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
    d.moved = true;
    setFollow(false);
    setCenter(unproject(d.cx - dx, d.cy - dy, z));
  }
  function onUp(e: React.PointerEvent) {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved && teleport) {
      const r = boxRef.current!.getBoundingClientRect();
      const p = unproject(cpx.x + (e.clientX - r.left) - size.w / 2, cpx.y + (e.clientY - r.top) - size.h / 2, z);
      setPos(p);
      setGps('none');
    }
  }

  // ---------- 遊ぶ画面 ----------
  if (phase.t === 'surface') {
    const p = phase.p;
    return (
      <main className="screen">
        <header className="play-header"><button type="button" className="link" onClick={() => setPhase({ t: 'map' })}>← 地図へ</button></header>
        <p className="muted small">ゆがみの表面を繕う</p>
        <SubPuzzleCard
          label={p.name}
          puzzle={makePuzzle(seedOf(p.id), 'rev', 0)}
          onSolved={() => {
            addPoints(`surface:${p.id}`, 'surface');
            if (save.cleared[p.id] !== 'd') commit({ ...save, cleared: { ...save.cleared, [p.id]: 's' } });
            setMsg('表面を繕った！ほんの少し、にごりが薄くなったよ。（+10 ポイント）');
            track('rift_surface_clear');
            setPhase({ t: 'map' });
          }}
        />
      </main>
    );
  }
  if (phase.t === 'deep') {
    const p = phase.p;
    const seed = seedOf(p.id);
    const kinds = ['rev', 'shift', 'seq'] as const;
    const step = phase.step;
    const next = () => setPhase({ t: 'deep', p, step: step + 1 });
    if (step === 0) return <DialogueScreen key="d0" lines={toLines(RIFT_INTRO(p.name, p.feeling))} onDone={next} />;
    if (step === 2 || step === 4) return <DialogueScreen key={`d${step}`} lines={toLines(RIFT_MID)} onDone={next} />;
    if (step === 6)
      return (
        <DialogueScreen
          key="d6"
          lines={toLines(RIFT_OUTRO(p.name))}
          onDone={() => {
            addPoints(`deep:${p.id}`, 'deep');
            commit({ ...save, cleared: { ...save.cleared, [p.id]: 'd' } });
            setMsg('ゆがみを根本から解決した！（+40 ポイント）');
            track('rift_deep_clear');
            setPhase({ t: 'map' });
          }}
        />
      );
    const idx = step === 1 ? 0 : step === 3 ? 1 : 2;
    return (
      <main className="screen">
        <header className="play-header"><button type="button" className="link" onClick={() => setPhase({ t: 'map' })}>← 中断して地図へ</button></header>
        <SubPuzzleCard key={step} label={`ゆがみの奥 ${idx + 1} / 3`} puzzle={makePuzzle(seed, kinds[idx], idx + 1)} onSolved={next} />
      </main>
    );
  }

  // ---------- 地図 ----------
  const selected = phase.t === 'info' || phase.t === 'deepinfo' ? phase.p : null;
  const mpp = (156543.03392 * Math.cos((center.lat * Math.PI) / 180)) / 2 ** z;
  let routePts: LL[] = [];
  let routeLen = 0;
  if (route && selected) {
    const info = deepInfo(selected);
    const loop: LL[] = [];
    const R = (info.radius * 0.6) / 111000;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.6;
      const j = 0.75 + ((seedOf(selected.id) * (i + 3)) % 5) / 10;
      loop.push({ lat: selected.lat + Math.sin(a) * R * j, lon: selected.lon + (Math.cos(a) * R * j) / Math.cos((selected.lat * Math.PI) / 180) });
    }
    routePts = [pos, ...loop, loop[0], selected];
    for (let i = 1; i < routePts.length; i++) routeLen += distanceM(routePts[i - 1], routePts[i]);
  }

  return (
    <main className="mapscreen" aria-label="ゆがみマップ">
      <header className="map-top">
        <button type="button" className="dlg-btn" onClick={onBack}>← ホームへ</button>
        <span className="map-title">ゆがみマップ</span>
        <span className="dlg-btn" aria-label="預かりもの">預かりもの {save.items}</span>
      </header>

      <div
        ref={boxRef}
        className="map-box"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => (drag.current = null)}
      >
        {tiles.map((t) => (
          <img key={t.key} className="map-tile" src={t.src} alt="" draggable={false} style={{ left: t.left, top: t.top }} />
        ))}
        <div className="map-shade" />

        {route && selected && (
          <svg className="map-svg" width={size.w} height={size.h}>
            <circle
              cx={toScreen(selected).x}
              cy={toScreen(selected).y}
              r={deepInfo(selected).radius / mpp}
              fill="rgba(255,214,128,0.12)"
              stroke="#ffe2a0"
              strokeDasharray="6 6"
            />
            <polyline
              points={routePts.map((q) => `${toScreen(q).x},${toScreen(q).y}`).join(' ')}
              fill="none"
              stroke="#ffe2a0"
              strokeWidth="3"
              strokeDasharray="2 7"
              strokeLinecap="round"
            />
          </svg>
        )}

        {points.map((p) => {
          const k = effKind(p);
          const s = toScreen(p);
          if (s.x < -30 || s.y < -30 || s.x > size.w + 30 || s.y > size.h + 30) return null;
          const done = save.cleared[p.id];
          return (
            <button
              key={p.id}
              type="button"
              className={`mp ${k} ${done ? 'done' : ''}`}
              style={{ left: s.x, top: s.y }}
              aria-label={k === 'rift' ? `ゆがみ ${p.name}` : k === 'unknown' ? '？ポイント' : '拾い済み'}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => tapPoint(p)}
            >
              {k === 'rift' ? '◆' : k === 'unknown' ? '？' : '✓'}
            </button>
          );
        })}

        <div className="mp-me" style={{ left: toScreen(pos).x, top: toScreen(pos).y }} aria-label="現在地のリュカ">
          <img src={ryuka} alt="" />
        </div>

        <div className="map-ctl" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" className="dlg-btn" onClick={() => setZ((v) => Math.min(18, v + 1))} aria-label="拡大">＋</button>
          <button type="button" className="dlg-btn" onClick={() => setZ((v) => Math.max(14, v - 1))} aria-label="縮小">－</button>
          <button type="button" className="dlg-btn" onClick={() => { setFollow(true); setCenter(pos); }} aria-label="現在地へ">◎</button>
        </div>
        <p className="map-attr">© OpenStreetMap contributors</p>
      </div>

      {gps !== 'ok' && (
        <p className="map-note" role="status">
          {gps === 'wait' ? '現在地を探しています…（許可のメッセージが出たら「許可」を選んでください）' : '現在地を使えないため、仮の場所（大阪・心斎橋）で表示しています。位置情報を許可すると、あなたの場所に切り替わります。'}
        </p>
      )}
      {msg && phase.t === 'map' && <p className="map-note" role="status">{msg}</p>}

      {dev && (
        <div className="map-dev">
          <button type="button" className={`dlg-btn ${teleport ? 'on' : ''}`} onClick={() => setTeleport((v) => !v)}>
            テレポート{teleport ? 'ON（地図をタップ）' : 'OFF'}
          </button>
          <button type="button" className={`dlg-btn ${noLimit ? 'on' : ''}`} onClick={() => setNoLimit((v) => !v)}>
            距離制限なし{noLimit ? 'ON' : 'OFF'}
          </button>
        </div>
      )}

      {selected && (
        <section className="map-sheet" aria-label="ゆがみの情報">
          <p className="eyebrow">ゆがみ ／ 現在地から {dist(selected)}m</p>
          <h2 className="stage-title">{selected.name}</h2>
          <p className="muted small">{selected.feeling}</p>

          {phase.t === 'info' && (
            <div className="actions">
              <button
                type="button"
                className="btn secondary"
                onClick={() => {
                  if (!allowed(selected, NEAR_SURFACE)) return setMsg(`表面を繕うには、あと約 ${dist(selected) - NEAR_SURFACE}m 近づいてね。`), setPhase({ t: 'map' });
                  setPhase({ t: 'surface', p: selected });
                }}
              >
                表面を繕う（1問・すぐ終わる）
              </button>
              <button type="button" className="btn primary" onClick={() => setPhase({ t: 'deepinfo', p: selected })}>
                ゆがみの中へ入る（根本から解決）
              </button>
              <button type="button" className="btn ghost" onClick={() => setPhase({ t: 'map' })}>とじる</button>
            </div>
          )}

          {phase.t === 'deepinfo' && (() => {
            const info = deepInfo(selected);
            const ok = allowed(selected, NEAR_DEEP);
            return (
              <>
                <dl className="map-info">
                  <div><dt>所要時間</dt><dd>約 {info.minutes} 分</dd></div>
                  <div><dt>難易度</dt><dd>{info.stars}</dd></div>
                  <div><dt>移動予測範囲</dt><dd>半径 約 {info.radius}m</dd></div>
                </dl>
                {route && (
                  <p className="small" role="status">
                    予測ルート：約 {Math.round(routeLen)}m ／ 歩いて約 {Math.round(routeLen / WALK_M_PER_MIN)} 分（謎の時間は別）。地図の点線が目安です。
                  </p>
                )}
                {!ok && <p className="muted small">入るには、あと約 {dist(selected) - NEAR_DEEP}m 近づく必要があります。</p>}
                <div className="actions">
                  <button type="button" className="btn secondary" onClick={() => setRoute((v) => !v)}>
                    {route ? 'ルート予測を消す' : 'ルート予測'}
                  </button>
                  <button
                    type="button"
                    className="btn primary"
                    disabled={!ok}
                    onClick={() => {
                      setRoute(false);
                      setPhase({ t: 'deep', p: selected, step: 0 });
                    }}
                  >
                    入る
                  </button>
                  <button type="button" className="btn ghost" onClick={() => { setRoute(false); setPhase({ t: 'info', p: selected }); }}>もどる</button>
                </div>
                <p className="muted small">歩きながらスマホを見ないでください。立ち止まって、安全な場所で。</p>
              </>
            );
          })()}
        </section>
      )}
    </main>
  );
}
