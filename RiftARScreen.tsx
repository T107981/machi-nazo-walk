import { useEffect, useRef, useState } from 'react';
import portal from './rift-portal.webp';
import { track } from './analytics';
import { markMission } from './rank';
import { bearingDeg } from './mapgeo';
import { distanceM } from './mapgeo';

type LL = { lat: number; lon: number };
type Props = {
  dev: boolean;
  name: string;
  target: LL;
  /** 現在地（地図画面の位置情報） */
  pos: LL;
  onBack: () => void;
  /** 0mに着いた（入口の前）。ルート選択へ */
  onArrive: () => void;
};

/** この距離（m）以内に来たら、ゆがみの前に着いたことにする（GPSの誤差があるので、ぴったり0mにはならない） */
export const AR_ARRIVE_M = 10;
/** この距離（m）の圏内に入ると、ゆがみが見え始める（見え始めはいちばん小さい） */
export const AR_SEE_M = 30;
const FAR_M = AR_SEE_M;
/** 画面の幅が、何度ぶんの向きか */
const FOV = 60;

const angleDiff = (a: number, b: number) => {
  let d = a - b;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
};

type Cam = 'idle' | 'starting' | 'on' | 'denied' | 'unsupported';

/**
 * ゆがみ探し（AR）。カメラ越しに、ゆがみのある方向を向くと「ゆがみ」が見える。
 * 遠いと小さく、近づくほど大きくなる。着いたら（約10m以内）、ルートの選択へ進む。
 * 方位は、スマホのコンパスで決める（本物のARではなく、方位と距離で置く疑似AR）。
 * カメラ映像は、この画面に表示するだけで、保存も送信もしません。
 */
export function RiftARScreen({ dev, name, target, pos, onBack, onArrive }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cam, setCam] = useState<Cam>('idle');
  // 映像の状態：wait=つなぎ中／playing=再生中／blocked=つながったが再生されない（iPhoneで、自動再生が止められたとき）
  const [vid, setVid] = useState<'wait' | 'playing' | 'blocked'>('wait');
  const [camErr, setCamErr] = useState('');
  const [vidInfo, setVidInfo] = useState('');
  const [heading, setHeading] = useState<number | null>(null);
  const [pitch, setPitch] = useState(0);
  const [simD, setSimD] = useState<number | null>(null);
  const [simH, setSimH] = useState(0);
  const [showDev, setShowDev] = useState(false);
  const [size, setSize] = useState({ w: 390, h: 800 });
  const arrived = useRef(false);
  const smooth = useRef<number | null>(null);

  const realD = distanceM(pos, target);
  const d = dev && simD !== null ? simD : realD;
  const bearing = bearingDeg(pos, target);
  const useSimH = dev && heading === null;
  const h = useSimH ? simH : heading;
  const rel = h === null ? 0 : angleDiff(bearing, h);

  function stop() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }
  useEffect(() => stop, []);
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  // カメラ映像を video に流し込む。video 要素は cam が 'on' になって描画されてから現れるので、
  // 描画の完了を待ってから（effect で）つなぐ。以前は requestAnimationFrame で流していたが、
  // 描画より先に走ると video が無く、映像が届かず真っ暗になることがあった。
  // iPhone（Safari・iPhoneのChrome）は、自動再生を止めることがある。その場合は、画面をタップして再生を始められる。
  useEffect(() => {
    if (cam !== 'on') return;
    const v = videoRef.current;
    const stream = streamRef.current;
    if (!v || !stream) return;
    setVid('wait');
    setCamErr('');
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.setAttribute('autoplay', '');
    if (v.srcObject !== stream) v.srcObject = stream;
    const onPlaying = () => {
      setVid('playing');
      setVidInfo(`${v.videoWidth}×${v.videoHeight}`);
    };
    const play = () => {
      void v.play().then(onPlaying).catch((e: unknown) => {
        setVid('blocked');
        setCamErr(e instanceof Error ? e.name : String(e));
      });
    };
    play();
    v.addEventListener('loadedmetadata', play);
    v.addEventListener('playing', onPlaying);
    // 1.5秒たっても再生が始まらないときは、タップで始めてもらう
    const t = window.setTimeout(() => {
      if (v.paused || v.readyState < 2 || v.videoWidth === 0) setVid((x) => (x === 'playing' ? x : 'blocked'));
    }, 1500);
    return () => {
      window.clearTimeout(t);
      v.removeEventListener('loadedmetadata', play);
      v.removeEventListener('playing', onPlaying);
    };
  }, [cam]);

  function tapPlay() {
    const v = videoRef.current;
    if (!v) return;
    v.muted = true;
    void v.play().then(() => {
      setVid('playing');
      setVidInfo(`${v.videoWidth}×${v.videoHeight}`);
    }).catch((e: unknown) => setCamErr(e instanceof Error ? e.name : String(e)));
  }

  // デイリーミッション：ARでゆがみを探す
  useEffect(() => {
    if (cam === 'on' || dev) markMission('ar');
  }, [cam, dev]);

  // 着いたら、ルート選択へ
  useEffect(() => {
    if (cam !== 'on' && !dev) return;
    if (d <= AR_ARRIVE_M && !arrived.current) {
      arrived.current = true;
      track('rift_ar_arrive');
      const t = setTimeout(() => {
        stop();
        onArrive();
      }, 1200);
      return () => clearTimeout(t);
    }
  }, [d, cam, dev, onArrive]);

  // コンパス
  useEffect(() => {
    if (cam !== 'on') return;
    function put(raw: number) {
      const prev = smooth.current;
      const v = prev === null ? raw : (prev + angleDiff(raw, prev) * 0.25 + 360) % 360;
      smooth.current = v;
      setHeading((prevH) => (prevH !== null && Math.abs(angleDiff(v, prevH)) < 0.6 ? prevH : v));
    }
    function onOrient(e: DeviceOrientationEvent & { webkitCompassHeading?: number }) {
      if (e.beta != null) {
        const pv = Math.round(e.beta - 90);
        setPitch((prevP) => (prevP === pv ? prevP : pv));
      }
      if (typeof e.webkitCompassHeading === 'number') {
        put(e.webkitCompassHeading); // iPhone：北を0度にした向き
        return;
      }
      if (e.alpha == null || e.beta == null || e.gamma == null) return;
      // Android：北基準の値（absolute）のときだけ使う。カメラ（背面）が向いている方位を求める
      if (!e.absolute && e.type !== 'deviceorientationabsolute') return;
      const r = Math.PI / 180;
      const a = e.alpha * r;
      const b = e.beta * r;
      const g = e.gamma * r;
      const zx = Math.cos(a) * Math.sin(g) + Math.sin(a) * Math.sin(b) * Math.cos(g);
      const zy = Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.sin(b) * Math.cos(g);
      put(((Math.atan2(-zx, -zy) / r) + 360) % 360);
    }
    const abs = onOrient as unknown as EventListener;
    window.addEventListener('deviceorientationabsolute', abs);
    window.addEventListener('deviceorientation', abs);
    return () => {
      window.removeEventListener('deviceorientationabsolute', abs);
      window.removeEventListener('deviceorientation', abs);
    };
  }, [cam]);

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) return setCam('unsupported');
    setCam('starting');
    try {
      const DOE = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
      if (typeof DOE?.requestPermission === 'function') {
        try {
          await DOE.requestPermission();
        } catch {
          // 許可されなくても、カメラは使える（方位はわからない）
        }
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      streamRef.current = stream;
      setSimD(null);
      setCam('on');
      track('rift_ar_start');
    } catch (e) {
      setCamErr(e instanceof Error ? e.name : String(e));
      setCam('denied');
    }
  }

  if (cam !== 'on' && !dev) {
    return (
      <main className="screen ar-intro" aria-label="ゆがみ探し（AR）">
        <header className="play-header">
          <button type="button" className="link" onClick={onBack}>← 地図へ</button>
        </header>
        <p className="eyebrow">ゆがみ探し（AR）</p>
        <h1 className="rules-title">{name}を、探す</h1>
        <p className="story">カメラ越しに、ゆがみのある方向を向いてみよう。30m以内に近づくと、ゆがみが見え始めるよ。近づくほど大きくなるよ。</p>
        <section className="card caution">
          <h2>使う前に</h2>
          <ul className="notes">
            <li>カメラとスマホの向きのセンサー（コンパス）を使います。映像は、画面に表示するだけで、保存も送信もしません。</li>
            <li>歩きながら使わないでください。立ち止まって、周りに気をつけて使ってください。道路・車・自転車に気をつけ、私有地には入らないでください。</li>
            <li>方位は、スマホの磁気センサーを使うため、ずれることがあります（試作）。</li>
          </ul>
        </section>
        {cam === 'denied' && <p className="feedback wrong" role="status">カメラを使えませんでした。ブラウザやスマホの設定で、このサイトのカメラを許可してください。{camErr && <span className="muted">（原因：{camErr}）</span>}</p>}
        {cam === 'unsupported' && <p className="feedback wrong" role="status">この端末では、カメラが使えません。</p>}
        <div className="actions">
          <button type="button" className="btn primary" onClick={start} disabled={cam === 'starting'}>
            {cam === 'starting' ? '起動しています…' : 'カメラを起動する'}
          </button>
        </div>
      </main>
    );
  }

  // 大きさ：遠い＝小さく、近い＝大きく
  const f = 1 - Math.min(1, Math.max(0, d / FAR_M));
  const hPx = size.h * (0.14 + 0.72 * Math.pow(f, 1.4));
  const wPx = hPx * (640 / 1054);
  const ppd = size.w / FOV;
  const x = size.w / 2 + rel * ppd;
  const y = size.h * 0.5 + pitch * ppd * 0.8;
  const visible = h !== null && d <= AR_SEE_M && Math.abs(rel) < FOV / 2 + 12;
  const arrow = h === null ? '' : rel > 0 ? '▶' : '◀';

  return (
    <main className="ar" aria-label="ゆがみ探し（AR）">
      {cam === 'on' && <video ref={videoRef} className="ar-video" playsInline muted autoPlay />}
      {cam === 'on' && vid !== 'playing' && (
        <button type="button" className="rift-tapplay" onClick={tapPlay}>
          {vid === 'wait' ? 'カメラをつないでいます…' : 'タップして、カメラの映像を表示する'}
          {camErr && <small>（{camErr}）</small>}
        </button>
      )}
      {cam !== 'on' && <div className="ar-video ar-fake" />}
      {visible && (
        <img
          className="rift-portal"
          src={portal}
          alt="ゆがみ"
          style={{ width: wPx, height: hPx, left: x - wPx / 2, top: y - hPx / 2, opacity: 0.55 + 0.45 * f }}
        />
      )}
      <div className="ar-top">
        <button type="button" className="dlg-btn" onClick={() => { stop(); onBack(); }}>地図へ</button>
        <span className="dlg-btn" role="status" aria-live="polite">{name} ／ あと約{Math.max(0, Math.round(d))}m</span>
      </div>
      {!visible && h !== null && d > AR_SEE_M && (
        <p className="rift-dir" role="status">
          <span className="rift-arrow" style={{ transform: `rotate(${rel}deg)` }} aria-hidden="true">↑</span>
          ゆがみは、あと約{Math.round(d)}m。{AR_SEE_M}m以内に入ると見え始めるよ。矢印の方向へ。
        </p>
      )}
      {!visible && h !== null && d <= AR_SEE_M && (
        <p className="rift-dir" role="status">{arrow} ゆがみは、{rel > 0 ? '右' : '左'}のほう（約{Math.round(Math.abs(rel))}°）</p>
      )}
      {h === null && <p className="rift-dir" role="status">向きのセンサーが使えないため、方向がわかりません。許可を確認してください。</p>}
      {d <= AR_ARRIVE_M && <p className="rift-arrive" role="status">ゆがみの前に着いた！ルートを選ぼう…</p>}
      {d > AR_ARRIVE_M && <p className="ar-hint">{d > AR_SEE_M ? `ゆがみの${AR_SEE_M}m圏内に入ると、見え始めます。` : 'ゆがみの方向を向くと見えるよ。近づくほど、大きくなる。'}</p>}
      {dev && cam !== 'on' && (
        <button type="button" className="btn primary rift-cam-big" onClick={start} disabled={cam === 'starting'}>
          📷 カメラを起動する（実際のカメラで見る）{cam === 'denied' ? `（失敗：${camErr || '許可してください'}）` : ''}
        </button>
      )}
      {dev && cam === 'on' && <span className="dlg-btn rift-vid-info">映像：{vid === 'playing' ? `再生中 ${vidInfo}` : vid === 'wait' ? 'つなぎ中' : '再生待ち'}</span>}
      {dev && cam === 'on' && (
        <button type="button" className="dlg-btn rift-cam-btn" onClick={() => setShowDev((v) => !v)}>
          調整{showDev ? 'を閉じる' : '（距離・向き）'}
        </button>
      )}
      {dev && (cam !== 'on' || showDev) && (
        <div className="ar-dev rift-dev">
          <label className="dlg-btn">
            距離 {Math.round(d)}m
            <input type="range" min={0} max={300} value={Math.round(simD ?? realD)} onChange={(e) => setSimD(Number(e.target.value))} aria-label="距離（試作用）" />
          </label>
          <label className="dlg-btn">
            向き
            <input type="range" min={0} max={359} value={Math.round(simH)} onChange={(e) => setSimH(Number(e.target.value))} aria-label="向き（試作用）" />
          </label>
          <span className="dlg-btn">方位 {Math.round(bearing)}°</span>
        </div>
      )}
    </main>
  );
}
