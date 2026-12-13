import { useEffect, useRef, useState } from 'react';
import './resonance.css';

export default function ResonanceTitle({ introPhase = 'done', onIntroComplete, onAvailable }) {
  const stage = useRef(null);
  const scene = useRef(null);
  const initialIntro = useRef(introPhase !== 'done');
  const complete = useRef(onIntroComplete);
  complete.current = onIntroComplete;
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    let disposed = false;
    import('./resonanceScene.js').then(({ mountResonance }) => {
      if (disposed) return;
      scene.current = mountResonance(stage.current,
        () => { if (!disposed) setStatus('ready'); },
        () => { if (!disposed) setStatus('fallback'); },
        { intro: initialIntro.current, onComplete: () => complete.current?.() });
    }).catch(() => { if (!disposed) setStatus('fallback'); });
    return () => { disposed = true; scene.current?.(); scene.current = null; };
  }, []);

  useEffect(() => {
    if (status !== 'loading') onAvailable?.(true);
  }, [status, onAvailable]);

  useEffect(() => {
    if (introPhase === 'done') scene.current?.finishEntrance?.();
    else if (introPhase === 'resonance' && status === 'ready') scene.current?.playEntrance?.();
    if (introPhase === 'resonance' && status === 'fallback') {
      const timer = setTimeout(() => complete.current?.(), 900);
      return () => clearTimeout(timer);
    }
  }, [introPhase, status]);

  return (
    <div className="resonance" data-ready={status === 'ready'} data-intro-phase={introPhase} data-status={status}>
      <h1 className="resonance__fallback">RESONANCE</h1>
      <div className="resonance__stage" ref={stage} aria-hidden="true" />
    </div>
  );
}
