import { useEffect, useRef, useState } from 'react';
import { WinterSceneSvg } from './WinterBackdrop';

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * 3D Christmas village behind the page. The three.js code is loaded on demand; until it is ready a
 * still render of the same scene shows (public/xmas/scene.webp), and the flat SVG scene is used only
 * when WebGL is missing.
 */
export function WinterBackdrop3D() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>(() => (hasWebGL() ? 'loading' : 'failed'));

  useEffect(() => {
    if (state === 'failed') return;
    let disposed = false;
    let handle: { dispose: () => void } | null = null;
    const animate = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    import('./winterScene3d')
      .then(({ startWinterScene }) => {
        if (disposed || !canvasRef.current) return;
        return startWinterScene(canvasRef.current, {
          animate,
          onReady: () => !disposed && setState('ready'),
        }).then((h) => {
          if (disposed) h.dispose();
          else handle = h;
        });
      })
      .catch((err) => {
        console.warn('3D winter scene unavailable, using the flat one.', err);
        if (!disposed) setState('failed');
      });

    const canvas = canvasRef.current;
    const onLost = (e: Event) => {
      e.preventDefault();
      setState('failed');
    };
    canvas?.addEventListener('webglcontextlost', onLost);
    return () => {
      disposed = true;
      canvas?.removeEventListener('webglcontextlost', onLost);
      handle?.dispose();
    };
    // run once; state changes only move between loading/ready/failed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className={`xmas-backdrop ${state === 'failed' ? '' : 'is-3d'}`} aria-hidden="true">
      {state === 'failed' && <WinterSceneSvg />}
      {state !== 'failed' && <canvas ref={canvasRef} className={`xmas-3d-canvas ${state === 'ready' ? 'ready' : ''}`} />}
      <div className="xmas-backdrop-shade" />
    </div>
  );
}
