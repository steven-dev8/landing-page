import { useEffect } from 'react';

function scrollsIndependently(element) {
  for (let node = element; node && node !== document.body; node = node.parentElement) {
    if (node.scrollHeight > node.clientHeight && /^(auto|scroll)$/.test(getComputedStyle(node).overflowY)) {
      return true;
    }
  }
  return false;
}

export default function useWheelGlide(enabled, snapSectionId) {
  useEffect(() => {
    if (!enabled) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let position = 0;
    let target = 0;
    let destination = 0;
    let gestureStart = 0;
    let velocity = 0;
    let lastTime = 0;
    let lastWheel = 0;
    let glide = 0;

    const withinPage = (top) => Math.max(0, Math.min(
      document.documentElement.scrollHeight - window.innerHeight,
      top,
    ));

    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      glide = 0;
      velocity = 0;
    };

    const update = (time) => {
      // Yield if an anchor, scrollbar or section animation moved the page.
      if (Math.abs(window.scrollY - position) > 2) {
        stop();
        return;
      }
      const elapsed = Math.max(0, time - lastTime);
      // A critically damped spring keeps the velocity continuous as the target moves.
      const frequency = 0.024;
      const displacement = position - target;
      const slope = velocity + frequency * displacement;
      const decay = Math.exp(-frequency * elapsed);
      const nextDisplacement = (displacement + slope * elapsed) * decay;
      velocity = (velocity - frequency * slope * elapsed) * decay;
      const finished = Math.abs(nextDisplacement) < 0.5 && Math.abs(velocity) < 0.02;
      position = finished ? target : target + nextDisplacement;
      lastTime = time;
      window.scrollTo({ top: position, behavior: 'instant' });
      if (finished) stop();
      else frame = requestAnimationFrame(update);
    };

    const onWheel = (event) => {
      if (event.defaultPrevented) {
        stop();
        return;
      }
      if (motion.matches || !event.cancelable || event.ctrlKey || event.shiftKey ||
        !event.deltaY || Math.abs(event.deltaX) >= Math.abs(event.deltaY) ||
        scrollsIndependently(event.target)) return;

      const step = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 :
        event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? window.innerHeight : 1;
      const distance = event.deltaY * step;
      const direction = Math.sign(distance);
      const now = performance.now();
      const reversed = frame && Math.sign(glide) !== direction;
      const sameGesture = frame && !reversed && now - lastWheel < 75;
      const previousGlide = sameGesture ? glide : 0;
      const nextGlide = direction * Math.min(36, Math.abs(previousGlide) + Math.abs(distance) * .32);
      if (!sameGesture) gestureStart = frame && !reversed ? target : window.scrollY;
      const start = sameGesture ? destination : gestureStart;
      destination = withinPage(start + distance + nextGlide - previousGlide);

      // Keep accumulating raw wheel distance so a longer gesture can scroll past the section.
      const section = document.getElementById(snapSectionId);
      const sectionTop = section ? window.scrollY + section.getBoundingClientRect().top : gestureStart;
      const snapDistance = Math.min(140, window.innerHeight * .15);
      const approaching = (sectionTop - gestureStart) * direction > 2;
      const next = approaching && Math.abs(destination - sectionTop) <= snapDistance ? sectionTop : destination;
      if (!frame && next === window.scrollY) return;

      event.preventDefault();
      lastWheel = now;
      glide = nextGlide;
      target = next;
      if (reversed) velocity = 0;
      if (!frame) {
        position = window.scrollY;
        lastTime = now;
        frame = requestAnimationFrame(update);
      }
    };

    const interruptions = ['pointerdown', 'touchstart', 'keydown', 'hashchange', 'resize'];
    window.addEventListener('wheel', onWheel, { passive: false });
    interruptions.forEach((event) => window.addEventListener(event, stop));
    motion.addEventListener('change', stop);
    return () => {
      stop();
      window.removeEventListener('wheel', onWheel);
      interruptions.forEach((event) => window.removeEventListener(event, stop));
      motion.removeEventListener('change', stop);
    };
  }, [enabled, snapSectionId]);
}
