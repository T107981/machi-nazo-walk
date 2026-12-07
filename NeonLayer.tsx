import { useEffect, useRef } from 'react';

/**
 * カメラ映像から「輪郭（エッジ）」を見つけて、ネオンの線として重ねる。
 * 建物かどうかを見分けているわけではなく、映像の中の「はっきりした境目」に線が出る（建物の縁・窓・看板などが多い）。
 * 映像は、この端末の中で処理するだけで、保存も送信もしません。
 */
const W = 120; // 処理する小さな画面の幅（小さいほど軽い）
const FPS = 10;

export function NeonLayer({ videoRef }: { videoRef: React.RefObject<HTMLVideoElement> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const work = document.createElement('canvas');
    const wctx = work.getContext('2d', { willReadFrequently: true });
    const out = canvasRef.current;
    const octx = out?.getContext('2d');
    if (!wctx || !octx || !out) return;
    let raf = 0;
    let last = 0;
    let t0 = performance.now();

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 1000 / FPS) return;
      last = now;
      const v = videoRef.current;
      if (!v || v.videoWidth === 0) return;
      const h = Math.max(1, Math.round((W * v.videoHeight) / v.videoWidth));
      if (work.width !== W || work.height !== h) {
        work.width = W;
        work.height = h;
        out.width = W;
        out.height = h;
      }
      wctx.drawImage(v, 0, 0, W, h);
      const src = wctx.getImageData(0, 0, W, h).data;
      const g = new Float32Array(W * h);
      for (let i = 0; i < W * h; i++) g[i] = 0.299 * src[i * 4] + 0.587 * src[i * 4 + 1] + 0.114 * src[i * 4 + 2];
      const img = octx.createImageData(W, h);
      const phase = ((now - t0) / 4000) % 1; // 色がゆっくり流れる
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
          const i = y * W + x;
          const gx = -g[i - W - 1] - 2 * g[i - 1] - g[i + W - 1] + g[i - W + 1] + 2 * g[i + 1] + g[i + W + 1];
          const gy = -g[i - W - 1] - 2 * g[i - W] - g[i - W + 1] + g[i + W - 1] + 2 * g[i + W] + g[i + W + 1];
          const mag = Math.sqrt(gx * gx + gy * gy);
          if (mag > 90) {
            const k = (y / h + x / W * 0.5 + phase) % 1;
            // 青緑 → 紫 → ピンク の順にめぐるネオン色
            const r = 120 + 135 * Math.sin(k * Math.PI * 2 + 2);
            const gc = 200 + 55 * Math.sin(k * Math.PI * 2);
            const b = 255;
            const o = i * 4;
            img.data[o] = Math.max(0, Math.min(255, r));
            img.data[o + 1] = Math.max(0, Math.min(255, gc * 0.7));
            img.data[o + 2] = b;
            img.data[o + 3] = Math.min(255, 120 + mag / 2);
          }
        }
      }
      octx.putImageData(img, 0, 0);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [videoRef]);

  return <canvas ref={canvasRef} className="neon-layer" aria-hidden="true" />;
}
