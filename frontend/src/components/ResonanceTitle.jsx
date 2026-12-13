import { useEffect, useRef, useState } from 'react';
import './resonance.css';

export default function ResonanceTitle({ introPhase = 'done', onIntroComplete, onAvailable }) {
  const title = useRef(null);
  const stage = useRef(null);
  const scene = useRef(null);
  const initialIntro = useRef(introPhase !== 'done');
  const complete = useRef(onIntroComplete);
  complete.current = onIntroComplete;
  const [status, setStatus] = useState('loading');
  const introDone = introPhase === 'done';

  useEffect(() => {
    if (!introDone) return;
    const element = title.current;
    let frame = 0;
    let scrollRange;
    let lastScale;
    const updateScale = () => {
      frame = 0;
      const progress = Math.min(1, Math.max(0, window.scrollY / scrollRange));
      const scale = 1 - progress * 0.25;
      if (scale === lastScale) return;
      lastScale = scale;
      element.style.setProperty('--resonance-scroll-scale', scale);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(updateScale);
    };
    const measure = () => {
      const { top, height } = element.getBoundingClientRect();
      // Finish near the lower edge of the lettering, while it is still visible.
      scrollRange = Math.max(1, window.scrollY + top + height * 0.8);
      schedule();
    };
    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', measure);
    };
  }, [introDone]);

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
    <div className="resonance" ref={title} data-ready={status === 'ready'} data-intro-phase={introPhase} data-status={status}>
      <h1 className="resonance__fallback">RESONANCE</h1>
      <div className="resonance__stage" ref={stage} aria-hidden="true" />
    </div>
  );
}
