import { ChaseScreen, chaseInProgress } from './ChaseScreen';
import { RiftARScreen } from './RiftARScreen';
import { BigRiftScreen } from './BigRiftScreen';
import portalImg from './rift-portal.webp';
import { useEffect, useMemo, useRef, useState } from 'react';
import ryuka from './ryuka.webp';
import { DialogueScreen } from './DialogueScreen';
import { SubPuzzleCard } from './PuzzleCard';
import { toLines } from './script';
import { distanceM, project, tileUrl, unproject, TILE } from './mapgeo';
import {
  RIFT_INTRO, RIFT_MID, RIFT_OUTRO, WALK_BACK, WALK_CP, WALK_GOT, WALK_INTRO, WALK_OUTRO, deepInfo, loadMapSave, makePuzzle, pointsInBounds, riftKinds, saveMapSave,
  type MapPoint, type MapSave,
} from './rifts';
import { addPoints, markMission } from './rank';
import { track } from './analytics';

type Props = { dev: boolean; bigOpen: boolean; onBack: () => void };
type LL = { lat: number; lon: number };

const DEFAULT_POS: LL = { lat: 34.6724, lon: 135.5012 }; // 位置情報が使えないときの見える場所（大阪・心斎橋）
const NEAR_FIND = 60; // ？を開けられる距離(m)
const NEAR_SURFACE = 150;
const NEAR_DEEP = 100;
const AR_SHOW_M = 300; // ARでゆがみを探せる距離(m)
const WALK_M_PER_MIN = 70;

function seedOf(id: string): number {
  const [a, b] = id.split('_').map(Number);
  return a * 7919 + b;
}

type Walk = {
  p: MapPoint;
  line: LL[];
  cps: LL[];
  /** 最後に向かう場所（短い＝入口に戻る／長い＝一本道の先の核） */
  end: LL;
  oneWay: boolean;
  /** 0〜2 = 何個目の地点に向かうか、3 = 核へ戻る */
  i: number;
  sub: 'intro' | 'go' | 'story' | 'puzzle' | 'got' | 'back' | 'outro';
  real: boolean;
  len: number;
  min: number;
};

type Phase =
  | { t: 'map' }
  | { t: 'chase' }
  | { t: 'big' }
  | { t: 'riftar'; p: MapPoint }
  | { t: 'info'; p: MapPoint }
  | { t: 'deepinfo'; p: MapPoint }
  | { t: 'surface'; p: MapPoint }
  | { t: 'deep'; p: MapPoint; step: number };

/** ゆがみマップ：現在地（リュカ）・ゆがみ・？ポイントを、実際の地図の上に表示する */
/** パネルの上の「つまみ」。下へスライド（またはタップ）で縮め、縮んだ状態で上へスライド（またはタップ）で戻す */
function SheetGrip({ min, setMin, summary }: { min: boolean; setMin: (v: boolean) => void; summary: string }) {
  const start = useRef<number | null>(null);
  const moved = useRef(false);
  return (
    <button
      type="button"
      className="sheet-grip"
      aria-expanded={!min}
      aria-label={min ? 'パネルを開く（上へスライド）' : 'パネルを縮める（下へスライド）'}
      onPointerDown={(e) => {
        start.current = e.clientY;
        moved.current = false;
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (start.current === null) return;
        const dy = e.clientY - start.current;
        if (dy > 28) { setMin(true); moved.current = true; start.current = e.clientY; }
        else if (dy < -28) { setMin(false); moved.current = true; start.current = e.clientY; }
      }}
      onPointerUp={() => { start.current = null; }}
      onPointerCancel={() => { start.current = null; }}
      onClick={() => { if (!moved.current) setMin(!min); moved.current = false; }}
    >
      <span className="sheet-bar" aria-hidden="true" />
      <span className="sheet-label">{min ? `▲ 上へスライドして戻す　${summary}` : '▼ 下へスライドして、地図を見る'}</span>
    </button>
  );
}

export function MapScreen({ dev, bigOpen, onBack }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 390, h: 600 });
  const [z, setZ] = useState(17);
  const [pos, setPos] = useState<LL>(DEFAULT_POS);
  const [gps, setGps] = useState<'wait' | 'ok' | 'denied' | 'unavailable' | 'timeout' | 'none'>('wait');
  const [acc, setAcc] = useState(0);
  const [retry, setRetry] = useState(0);
  const [routeLine, setRouteLine] = useState<LL[] | null>(null);
  const [routeStat, setRouteStat] = useState<{ len: number; min: number; real: boolean; why: string } | null>(null);
  const [walk, setWalk] = useState<Walk | null>(null);
  const [kind, setKind] = useState<'short' | 'long'>('short');
  const [routeBusy, setRouteBusy] = useState(false);
  const [center, setCenter] = useState<LL>(DEFAULT_POS);
  const [follow, setFollow] = useState(true);
  const [save, setSave] = useState<MapSave>(loadMapSave);
  const [phase, setPhase] = useState<Phase>({ t: 'map' });
  const [msg, setMsg] = useState('');
  const [route, setRoute] = useState(false);
  // 下のパネル（ゆがみの情報・ルート選択・歩く案内）を、下へ縮めて地図を見えるようにする
  const [sheetMin, setSheetMin] = useState(false);
  const sheetKey = `${phase.t}:${'p' in phase ? phase.p.id : ''}:${walk ? `${walk.sub}${walk.i}` : ''}`;
  useEffect(() => {
    setSheetMin(false);
  }, [sheetKey]);
  // ルート予測を出したら、地図が見えるように、パネルを縮める。消したら、元に戻す
  useEffect(() => {
    setSheetMin(route && !!routeLine);
  }, [route, routeLine]);
  // 開発モードでは、最初から「テレポートON・距離制限なし」にする（地図をタップすると、リュカがそこへ移動する）
  const [teleport, setTeleport] = useState(dev);
  const [noLimit, setNoLimit] = useState(dev);
  const tpRef = useRef(dev);
  useEffect(() => { tpRef.current = teleport; }, [teleport]);
  useEffect(() => { markMission('map'); }, []); // デイリーミッション：ゆがみマップを開く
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

  // 現在地：まず素早く1回（精度ひかえめ）、そのあと動きを見守る（精度高め）
  useEffect(() => {
    if (!navigator.geolocation) {
      setGps('none');
      return;
    }
    setGps('wait');
    let got = false;
    const onPos = (p: GeolocationPosition) => {
      if (tpRef.current) return; // テレポート中は、実際の位置情報で上書きしない
      got = true;
      setGps('ok');
      setAcc(Math.round(p.coords.accuracy));
      setPos({ lat: p.coords.latitude, lon: p.coords.longitude });
    };
    const onErr = (e: GeolocationPositionError) => {
      if (got) return; // 一度とれていれば、一時的な失敗は気にしない
      setGps(e.code === 1 ? 'denied' : e.code === 2 ? 'unavailable' : 'timeout');
    };
    navigator.geolocation.getCurrentPosition(onPos, onErr, { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 });
    const id = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 10000, timeout: 40000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [retry]);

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
  const basePoints = useMemo(() => {
    const a = unproject(cpx.x - size.w / 2 - 60, cpx.y + size.h / 2 + 60, z);
    const b = unproject(cpx.x + size.w / 2 + 60, cpx.y - size.h / 2 - 60, z);
    return pointsInBounds(a.lat, a.lon, b.lat, b.lon);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Math.round(cpx.x / 80), Math.round(cpx.y / 80), z, size.w, size.h]);

  // 開発モード：ゆがみの位置を動かす（動かした位置は、この端末に保存）
  const [riftMov, setRiftMov] = useState<Record<string, MapPoint>>(() => {
    if (!dev) return {};
    try { return JSON.parse(localStorage.getItem('machi-nazo:dev:riftmov') || '{}'); } catch { return {}; }
  });
  const [moveMode, setMoveMode] = useState(false);
  const [moveSel, setMoveSel] = useState<string | null>(null);
  function putRift(p: MapPoint, at: { lat: number; lon: number }) {
    const next = { ...riftMov, [p.id]: { ...p, lat: at.lat, lon: at.lon } };
    setRiftMov(next);
    try { localStorage.setItem('machi-nazo:dev:riftmov', JSON.stringify(next)); } catch { /* 保存できなくても続けられる */ }
  }
  const points = useMemo(() => {
    const ids = Object.keys(riftMov);
    if (!ids.length) return basePoints;
    const out = basePoints.map((p) => riftMov[p.id] ?? p);
    for (const id of ids) if (!out.some((p) => p.id === id)) out.push(riftMov[id]);
    return out;
  }, [basePoints, riftMov]);
  /** 自分の北に、n メートルの所へ置く（選んだゆがみ、なければ いちばん近いゆがみ） */
  function placeNorth(n: number) {
    const rifts = points.filter((p) => effKind(p) === 'rift');
    const t = (moveSel && rifts.find((p) => p.id === moveSel)) || [...rifts].sort((a, b) => distanceM(pos, a) - distanceM(pos, b))[0];
    if (!t) { setMsg('近くにゆがみが見つかりません。地図を動かして、ゆがみを表示してください。'); return; }
    putRift(t, { lat: pos.lat + n / 111320, lon: pos.lon });
    setMoveSel(null);
    setMoveMode(false);
    setTeleport(false);
    setMsg(`${t.name} を、自分の北 ${n}m に置いて固定しました（テレポートはOFF）。実際のカメラで見るには、そのゆがみの近くで「ARで探す」を押してください。`);
  }
  function resetRifts() {
    setRiftMov({}); setMoveSel(null);
    try { localStorage.removeItem('machi-nazo:dev:riftmov'); } catch { /* 無視 */ }
    setMsg('ゆがみの位置を、元に戻しました。');
  }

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

  function clearRoute() {
    setRoute(false);
    setRouteLine(null);
    setRouteStat(null);
    setRouteBusy(false);
  }

  /** 道路データから、道に沿ったルートを調べる。上から順に試し、だめなら直線の目安にする */
  async function fetchRoute(stops: LL[]): Promise<{ line: LL[]; snapped: LL[]; len: number; min: number; real: boolean; why: string }> {
    const custom = import.meta.env?.VITE_ROUTE_URL as string | undefined;
    const providers: Array<{ name: string; base: string }> = [
      ...(custom ? [{ name: '指定サーバー', base: custom }] : []),
      { name: '歩き用', base: 'https://routing.openstreetmap.de/routed-foot/route/v1/driving' },
      { name: '車道ベース', base: 'https://router.project-osrm.org/route/v1/driving' },
    ];
    const coords = stops.map((s) => `${s.lon.toFixed(6)},${s.lat.toFixed(6)}`).join(';');
    const why: string[] = [];
    for (const pv of providers) {
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 12000);
        const res = await fetch(`${pv.base}/${coords}?overview=full&geometries=geojson`, { signal: ctl.signal });
        clearTimeout(timer);
        const j = (await res.json()) as {
          code?: string;
          routes?: Array<{ distance: number; duration: number; geometry: { coordinates: number[][] } }>;
          waypoints?: Array<{ location: [number, number] }>;
        };
        const r = j.routes?.[0];
        if (!res.ok || j.code !== 'Ok' || !r || r.geometry.coordinates.length < 2) throw new Error(`${res.status} ${j.code ?? ''}`);
        const snapped = (j.waypoints ?? []).map((w) => ({ lat: w.location[1], lon: w.location[0] }));
        return {
          line: r.geometry.coordinates.map(([lon, lat]) => ({ lat, lon })),
          snapped: snapped.length === stops.length ? snapped : stops,
          len: r.distance,
          min: Math.max(1, Math.round(Math.max(r.duration / 60, r.distance / 90))),
          real: true,
          why: pv.name === '車道ベース' ? '（車道ベースの目安です）' : '',
        };
      } catch (e) {
        why.push(`${pv.name}:${e instanceof Error ? e.message : '通信できず'}`);
      }
    }
    let len = 0;
    for (let i = 1; i < stops.length; i++) len += distanceM(stops[i - 1], stops[i]);
    return { line: stops, snapped: stops, len, min: Math.round(len / WALK_M_PER_MIN), real: false, why: why.join(' / ') };
  }

  /** 短い＝入口から出て、3つの地点を回って、入口へ戻る輪っか／長い＝入口から、奥の核へ向かう一本道（どちらも半径150m以内） */
  function loopStops(p: MapPoint): LL[] {
    const mLat = 1 / 111000;
    const mLon = 1 / (111000 * Math.cos((p.lat * Math.PI) / 180));
    if (kind === 'long') {
      const ang = (seedOf(p.id) % 360) * (Math.PI / 180);
      const D = 140;
      const at = (f: number, side: number): LL => ({
        lat: p.lat + (Math.sin(ang) * D * f + Math.cos(ang) * side) * mLat,
        lon: p.lon + (Math.cos(ang) * D * f - Math.sin(ang) * side) * mLon,
      });
      return [p, at(0.25, 25), at(0.5, -25), at(0.75, 20), at(1, 0)];
    }
    const R = 65;
    const wps: LL[] = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.8;
      wps.push({ lat: p.lat + Math.sin(a) * R * mLat, lon: p.lon + Math.cos(a) * R * mLon });
    }
    return [p, ...wps, p];
  }

  async function predictRoute(p: MapPoint) {
    setRoute(true);
    setRouteBusy(true);
    const st = loopStops(p);
    const r = await fetchRoute([pos, ...st.slice(1)]);
    setRouteLine(r.line);
    setRouteStat({ len: r.len, min: r.min, real: r.real, why: r.why });
    setRouteBusy(false);
  }

  async function startWalk(p: MapPoint) {
    setRouteBusy(true);
    const r = await fetchRoute(loopStops(p));
    setRouteBusy(false);
    setRoute(false);
    setRouteLine(null);
    setRouteStat(null);
    setWalk({ p, line: r.line, cps: r.snapped.slice(1, 4), end: r.snapped[4], oneWay: kind === 'long', i: 0, sub: 'intro', real: r.real, len: r.len, min: r.min });
    setPhase({ t: 'map' });
  }

  function effKind(p: MapPoint): 'rift' | 'unknown' | 'taken' {
    if (p.kind === 'rift') return 'rift';
    if (!save.found.includes(p.id)) return 'unknown';
    return p.hidden === 'rift' ? 'rift' : 'taken';
  }
  const dist = (p: MapPoint) => Math.round(distanceM(pos, p));
  const allowed = (p: MapPoint, lim: number) => noLimit || dist(p) <= lim;

  function tapPoint(p: MapPoint) {
    if (dev && moveMode) {
      if (effKind(p) === 'rift') { setMoveSel(p.id); setMsg(`${p.name} を選びました。動かしたい場所の地図をタップしてください。`); }
      return;
    }
    setMsg('');
    clearRoute();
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
    if (d && !d.moved && dev && moveMode) {
      const t = points.find((q) => q.id === moveSel);
      if (t) {
        const r = boxRef.current!.getBoundingClientRect();
        putRift(t, unproject(cpx.x + (e.clientX - r.left) - size.w / 2, cpx.y + (e.clientY - r.top) - size.h / 2, z));
        // 置いたら固定する（動かないようにして、実際のカメラで見られる）
        setMoveSel(null);
        setMoveMode(false);
        setTeleport(false);
        setMsg(`${t.name} をここに固定しました。実際に歩いて近づくと、ARで見られます（テレポートはOFFにしました）。動かしたいときは、もう一度「ゆがみを置く・動かす」をONにしてください。`);
      } else {
        // 何も選んでいないときは、タップした所に、新しいゆがみを置く
        const r = boxRef.current!.getBoundingClientRect();
        const at = unproject(cpx.x + (e.clientX - r.left) - size.w / 2, cpx.y + (e.clientY - r.top) - size.h / 2, z);
        const tpl = points.find((q) => q.kind === 'rift') ?? basePoints[0];
        if (!tpl) { setMsg('地図を少し動かして、ゆがみを表示してから、もう一度タップしてください。'); return; }
        const np: MapPoint = { ...tpl, id: `dev:${Date.now()}`, kind: 'rift', hidden: 'rift', lat: at.lat, lon: at.lon };
        putRift(np, at);
        setMoveSel(null);
        setMoveMode(false);
        setTeleport(false);
        setMsg('新しいゆがみを置いて、固定しました。実際に歩いて近づくと、ARで見られます（テレポートはOFFにしました）。動かしたいときは、もう一度「ゆがみを置く・動かす」をONにして、ゆがみをタップしてください。');
      }
      return;
    }
    if (d && !d.moved && teleport) {
      const r = boxRef.current!.getBoundingClientRect();
      const p = unproject(cpx.x + (e.clientX - r.left) - size.w / 2, cpx.y + (e.clientY - r.top) - size.h / 2, z);
      setPos(p);
      setGps('none');
    }
  }

  // ---------- 遊ぶ画面 ----------
  if (phase.t === 'big') return <BigRiftScreen onBack={() => setPhase({ t: 'map' })} />;
  if (phase.t === 'riftar') {
    const p = phase.p;
    return (
      <RiftARScreen
        dev={dev}
        name={p.name}
        target={p}
        pos={pos}
        onBack={() => setPhase({ t: 'map' })}
        onArrive={() => setPhase({ t: 'deepinfo', p })}
      />
    );
  }
  if (phase.t === 'chase') return <ChaseScreen onExit={() => setPhase({ t: 'map' })} />;
  if (phase.t === 'surface') {
    const p = phase.p;
    return (
      <main className="screen">
        <header className="play-header"><button type="button" className="link" onClick={() => setPhase({ t: 'map' })}>← 地図へ</button></header>
        <p className="muted small">ゆがみの表面を繕う</p>
        <SubPuzzleCard
          label={p.name}
          puzzle={makePuzzle(seedOf(p.id), 'rule', 0)}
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
    const kinds = riftKinds(seed);
    const step = phase.step;
    const next = () => setPhase({ t: 'deep', p, step: step + 1 });
    if (step === 0) return <DialogueScreen key="d0" lines={toLines(RIFT_INTRO(p.name, p.feeling, p.world.name))} neon onDone={next} />;
    if (step === 2 || step === 4) return <DialogueScreen key={`d${step}`} lines={toLines(RIFT_MID)} onDone={next} neon />;
    if (step === 6)
      return (
        <DialogueScreen
          key="d6"
          neon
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

  // ---------- ルートを歩く：会話と謎の画面 ----------
  if (walk && walk.sub !== 'go') {
    const w = walk;
    const seed = seedOf(w.p.id);
    const kinds = riftKinds(seed);
    const set = (patch: Partial<Walk>) => setWalk({ ...w, ...patch });
    if (w.sub === 'intro') return <DialogueScreen key="wi" lines={toLines(WALK_INTRO(w.p.name, w.p.world.name, w.oneWay))} onDone={() => set({ sub: 'go' })} neon />;
    if (w.sub === 'story') return <DialogueScreen key={`ws${w.i}`} lines={toLines(WALK_CP[w.i])} onDone={() => set({ sub: 'puzzle' })} neon />;
    if (w.sub === 'puzzle')
      return (
        <main className="screen">
          <header className="play-header"><button type="button" className="link" onClick={() => set({ sub: 'go' })}>← 地図へ（あとで続ける）</button></header>
          <SubPuzzleCard key={`wp${w.i}`} label={`${w.p.world.name}　第${w.i + 1}階層`} puzzle={makePuzzle(seed, kinds[w.i], w.i + 1)} onSolved={() => set({ sub: 'got' })} />
        </main>
      );
    if (w.sub === 'got')
      return <DialogueScreen key={`wg${w.i}`} lines={toLines(WALK_GOT(w.i + 1) + (w.i === 2 ? '\n\n' + WALK_BACK(w.oneWay) : ''))} onDone={() => set({ i: w.i + 1, sub: 'go' })} neon />;
    return (
      <DialogueScreen
        key="wo"
        neon
        lines={toLines(WALK_OUTRO(w.p.name))}
        onDone={() => {
          addPoints(`deep:${w.p.id}`, 'deep');
          commit({ ...save, cleared: { ...save.cleared, [w.p.id]: 'd' } });
          setMsg('一周して、ゆがみを根本から解決した！（+40 ポイント）');
          track('rift_walk_clear');
          setWalk(null);
        }}
      />
    );
  }

  // ---------- 地図 ----------
  const nearRift = points
    .filter((p) => effKind(p) === 'rift' && (dev || dist(p) <= AR_SHOW_M))
    .sort((a, b) => dist(a) - dist(b))[0] ?? null;
  const selected = phase.t === 'info' || phase.t === 'deepinfo' ? phase.p : null;
  const mpp = (156543.03392 * Math.cos((center.lat * Math.PI) / 180)) / 2 ** z;
  return (
    <main className="mapscreen" aria-label="ゆがみマップ">
      <header className="map-top">
        <button type="button" className="dlg-btn" onClick={onBack}>← ホームへ</button>
        <span className="map-title">ゆがみマップ</span>
        <span className="dlg-btn" aria-label="預かりもの">預かりもの {save.items}</span>
      </header>
      <button
        type="button"
        className="big-btn"
        disabled={!bigOpen}
        onClick={() => { track('home_tile', { tile: 'bigrift' }); setPhase({ t: 'big' }); }}
      >
        🗺 長距離のゆがみ（大きなゆがみ）{bigOpen ? '' : '：第1話クリアで解放'}
      </button>
      <button type="button" className="chase-btn" onClick={() => { track('chase_open'); setPhase({ t: 'chase' }); }}>
        🏃 どろぼうを追う『いまからでも』{chaseInProgress() ? '（つづき）' : '（試作）'}
      </button>

      {nearRift && (
        <button type="button" className="rift-near-btn" onClick={() => { track('rift_ar_open'); setPhase({ t: 'riftar', p: nearRift }); }}>
          <img src={portalImg} alt="" /> 近くにゆがみ（約{dist(nearRift)}m）ARで探す
        </button>
      )}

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

        {route && selected && routeLine && (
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
              points={(routeLine ?? []).map((q) => `${toScreen(q).x},${toScreen(q).y}`).join(' ')}
              fill="none"
              stroke="#ffe2a0"
              strokeWidth="3"
              strokeDasharray="2 7"
              strokeLinecap="round"
            />
          </svg>
        )}

        {walk && (
          <svg className="map-svg" width={size.w} height={size.h}>
            <polyline points={walk.line.map((q) => `${toScreen(q).x},${toScreen(q).y}`).join(' ')} fill="none" stroke="#ffe2a0" strokeWidth="4" strokeDasharray="2 7" strokeLinecap="round" />
          </svg>
        )}
        {walk && walk.oneWay && (
          <div className="mp rift" style={{ left: toScreen(walk.end).x, top: toScreen(walk.end).y, pointerEvents: 'none' }} aria-label="核">◆</div>
        )}
        {walk && walk.cps.map((c, i) => {
          const s = toScreen(c);
          return (
            <div key={`cp${i}`} className={`mp cp ${i < walk.i ? 'done' : i === walk.i ? 'next' : ''}`} style={{ left: s.x, top: s.y }} aria-label={`地点${i + 1}`}>
              {i + 1}
            </div>
          );
        })}

        {points.map((p) => {
          const k = effKind(p);
          const s = toScreen(p);
          if (s.x < -30 || s.y < -30 || s.x > size.w + 30 || s.y > size.h + 30) return null;
          const done = save.cleared[p.id];
          return (
            <button
              key={p.id}
              type="button"
              className={`mp ${k} ${done ? 'done' : ''} ${moveSel === p.id && moveMode ? 'sel' : ''}`}
              style={{ left: s.x, top: s.y }}
              aria-label={k === 'rift' ? `ゆがみ ${p.name}` : k === 'unknown' ? '？ポイント' : '拾い済み'}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => tapPoint(p)}
            >
              {k === 'rift' ? <img className="mp-portal" src={portalImg} alt="" /> : k === 'unknown' ? '？' : '✓'}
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

      {gps === 'ok' ? (
        <p className="map-note small" role="status">現在地を取得中（誤差 約{acc}m）</p>
      ) : (
        <div className="map-note" role="status">
          {gps === 'wait' && <p>現在地を探しています…（許可のメッセージが出たら「許可」を選んでください）</p>}
          {gps === 'denied' && <p>位置情報が許可されていません。アドレスバーの左のアイコン →「このサイトの権限」→ 位置情報を「許可」にしてください。Windowsは、設定 → プライバシーとセキュリティ → 位置情報 も「オン」にしてください。</p>}
          {gps === 'unavailable' && <p>現在地を特定できませんでした。パソコンは、Wi-Fiや位置情報サービスがオフだと失敗しやすいです。スマホで開くと、うまくいきやすいです。</p>}
          {gps === 'timeout' && <p>現在地の取得に時間がかかっています。屋内だと遅いことがあります。</p>}
          {gps === 'none' && <p>この端末では、位置情報が使えません。</p>}
          {gps !== 'wait' && <p>いまは仮の場所（大阪・心斎橋）で表示しています。</p>}
          <button type="button" className="chip" onClick={() => setRetry((v) => v + 1)}>現在地をとりなおす</button>
        </div>
      )}
      {msg && phase.t === 'map' && <p className="map-note" role="status">{msg}</p>}

      {dev && (
        <div className="map-dev">
          <button type="button" className={`dlg-btn ${teleport ? 'on' : ''}`} onClick={() => setTeleport((v) => !v)}>
            テレポート{teleport ? 'ON（空いた所をタップ）' : 'OFF（実際の位置）'}
          </button>
          <button type="button" className={`dlg-btn ${noLimit ? 'on' : ''}`} onClick={() => setNoLimit((v) => !v)}>
            距離制限なし{noLimit ? 'ON' : 'OFF'}
          </button>
          <button type="button" className={`dlg-btn ${moveMode ? 'on' : ''}`} onClick={() => { setMoveMode((v) => !v); if (!moveMode) setTeleport(false); }}>
            ゆがみを置く・動かす{moveMode ? 'ON（ゆがみ→場所の順にタップ）' : 'OFF'}
          </button>
          {moveMode && (
            <>
              <button type="button" className="dlg-btn" onClick={() => { setMoveSel(null); setMsg('選択をはずしました。地図をタップすると、新しいゆがみを置きます。'); }}>選択をはずす（次は新しく置く）</button>
              <button type="button" className="dlg-btn" onClick={() => placeNorth(100)}>自分の北100mへ</button>
              <button type="button" className="dlg-btn" onClick={() => placeNorth(25)}>北25mへ</button>
              <button type="button" className="dlg-btn" onClick={() => placeNorth(8)}>北8mへ</button>
              <button type="button" className="dlg-btn" onClick={resetRifts}>位置を元に戻す</button>
            </>
          )}
        </div>
      )}

      {walk && walk.sub === 'go' && (() => {
        const target = walk.i < 3 ? walk.cps[walk.i] : walk.end;
        const d = Math.round(distanceM(pos, target));
        const near = noLimit || d <= (walk.i < 3 ? 40 : 60);
        return (
          <section className={`map-sheet ${sheetMin ? 'min' : ''}`} aria-label="ルートを歩く">
            <SheetGrip min={sheetMin} setMin={setSheetMin} summary={`${walk.i < 3 ? `第${walk.i + 1}階層へ` : walk.oneWay ? '核へ向かう' : '核（入口）へ戻る'} ／ あと約 ${d}m`} />
            <p className="eyebrow">ルートを歩いて解く ／ {walk.p.name}</p>
            <p className="small">
              {walk.real ? '地図の点線が、道に沿った予測ルートです。' : '道路データを取得できなかったため、点線は目安の直線です。'}
              全体 約{Math.round(walk.len)}m・歩いて約{walk.min}分
            </p>
            <h2 className="stage-title">{walk.i < 3 ? `第${walk.i + 1}階層（地点 ${walk.i + 1} / 3）へ` : walk.oneWay ? 'この先の核へ向かう' : '核（入口）へ戻る'}</h2>
            <p className="small">{near ? 'ここに着いたよ！' : `あと約 ${d}m`}</p>
            <div className="actions">
              <button
                type="button"
                className="btn primary"
                disabled={!near}
                onClick={() => setWalk({ ...walk, sub: walk.i < 3 ? 'story' : 'outro' })}
              >
                {walk.i < 3 ? 'この地点で謎を解く' : 'ゆがみの核を修復する'}
              </button>
              <button type="button" className="btn ghost" onClick={() => setWalk(null)}>中断する</button>
            </div>
            <p className="muted small">歩きながらスマホを見ないでください。立ち止まって、安全な場所で。</p>
          </section>
        );
      })()}

      {!walk && selected && (
        <section className={`map-sheet ${sheetMin ? 'min' : ''}`} aria-label="ゆがみの情報">
            <SheetGrip min={sheetMin} setMin={setSheetMin} summary={`${selected.name}${phase.t === 'deepinfo' && route && routeStat ? ` ／ 予測ルート 約${Math.round(routeStat.len)}m・歩いて約${routeStat.min}分` : ` ／ 現在地から ${dist(selected)}m`}`} />
          <p className="eyebrow">ゆがみ ／ 現在地から {dist(selected)}m</p>
          <h2 className="stage-title">{selected.name}</h2>
          <p className="small">ゆがみの世界：{selected.world.icon} {selected.world.name}（全{selected.world.floors}階層）</p>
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
              <button type="button" className="btn secondary" onClick={() => setPhase({ t: 'riftar', p: selected })}>
                📷 ARでゆがみを探す（方向と距離）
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
                  <div><dt>移動予測範囲</dt><dd>半径 {info.radius}m以内</dd></div>
                </dl>
                <div className="board-chips" role="group" aria-label="ルートの長さ">
                  <button type="button" className={`chip ${kind === 'short' ? 'on' : ''}`} aria-pressed={kind === 'short'} onClick={() => { setKind('short'); clearRoute(); }}>短めのルート（入口へ戻る・半径約65m）</button>
                  <button type="button" className={`chip ${kind === 'long' ? 'on' : ''}`} aria-pressed={kind === 'long'} onClick={() => { setKind('long'); clearRoute(); }}>長めのルート（一本道・約140m先の核へ）</button>
                </div>
                {routeBusy && <p className="small" role="status">道に沿ったルートを調べています…</p>}
                {route && routeStat && (
                  <p className="small" role="status">
                    {routeStat.real ? `道に沿った予測ルート${routeStat.why}` : '目安の直線ルート（道路データを取得できませんでした）'}：約 {Math.round(routeStat.len)}m ／ 歩いて約 {routeStat.min} 分（謎の時間は別）。地図の点線が目安です。
                    {!routeStat.real && routeStat.why && <span className="muted"> 理由：{routeStat.why}</span>}
                  </p>
                )}
                {!ok && <p className="muted small">入るには、あと約 {dist(selected) - NEAR_DEEP}m 近づく必要があります。</p>}
                <div className="actions">
                  <button type="button" className="btn secondary" disabled={routeBusy} onClick={() => (route ? clearRoute() : void predictRoute(selected))}>
                    {route ? 'ルート予測を消す' : 'ルート予測'}
                  </button>
                  <button
                    type="button"
                    className="btn primary"
                    disabled={!ok}
                    onClick={() => {
                      clearRoute();
                      setPhase({ t: 'deep', p: selected, step: 0 });
                    }}
                  >
                    入る（その場で3問）
                  </button>
                  <button type="button" className="btn primary" disabled={!ok || routeBusy} onClick={() => void startWalk(selected)}>
                    ルートを歩いて解く（{kind === 'long' ? '長め・一本道' : '短め・一周'}）
                  </button>
                  <button type="button" className="btn ghost" onClick={() => { clearRoute(); setPhase({ t: 'info', p: selected }); }}>もどる</button>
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
