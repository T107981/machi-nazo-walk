import { useCallback, useEffect, useRef, useState } from 'react';

/** 画面の幅あたり、何度ぶんの向きの変化を、画面いっぱいに動かすか */
const FOV_DEG = 60;
/** リュカが、スマホの向きに追いつくまでの時間（秒）。大きいほど、ゆっくり追ってくる */
const TAU = 1.4;

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

/**
 * 疑似ARの動き：スマホの向きを変えると、リュカは一瞬その場に残り、
 * そのあとゆっくり追いかけてきて、最終的に画面のもとの位置（中央）へ戻ってくる。
 * 返す offset（px）を、リュカの位置に足して使う。
 */
export function useFollowOffset(active: boolean, flip: { x: boolean; y: boolean } = { x: false, y: false }) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [sensor, setSensor] = useState<'unknown' | 'on'>('unknown');
  const base = useRef<{ a: number; b: number } | null>(null);
  const cam = useRef({ y: 0, p: 0 });
  const anc = useRef({ y: 0, p: 0 });
  const flipRef = useRef(flip);
  flipRef.current = flip;

  const reset = useCallback(() => {
    base.current = null;
    cam.current = { y: 0, p: 0 };
    anc.current = { y: 0, p: 0 };
    setOffset({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    if (!active) {
      reset();
      return;
    }
    function onOrient(e: DeviceOrientationEvent) {
      if (e.alpha == null || e.beta == null) return;
      setSensor('on');
      if (!base.current) base.current = { a: e.alpha, b: e.beta };
      cam.current = { y: angleDiff(e.alpha, base.current.a), p: e.beta - base.current.b };
    }
    window.addEventListener('deviceorientation', onOrient);

    let raf = 0;
    let last = performance.now();
    const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const k = 1 - Math.exp(-dt / TAU);
      anc.current.y += angleDiff(cam.current.y, anc.current.y) * k;
      anc.current.p += (cam.current.p - anc.current.p) * k;
      const ppd = window.innerWidth / FOV_DEG;
      const f = flipRef.current;
      const ox = clamp((f.x ? -1 : 1) * angleDiff(cam.current.y, anc.current.y) * ppd, window.innerWidth * 0.9);
      const oy = clamp((f.y ? -1 : 1) * (cam.current.p - anc.current.p) * ppd, window.innerHeight * 0.9);
      setOffset((o) => (Math.abs(o.x - ox) < 0.3 && Math.abs(o.y - oy) < 0.3 ? o : { x: ox, y: oy }));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      window.removeEventListener('deviceorientation', onOrient);
      cancelAnimationFrame(raf);
    };
  }, [active, reset]);

  return { offset, sensor, reset };
}
