export const neutralPose = Object.freeze({ x: 0.06, y: -0.035 });
// Remember the latest pointer orientation even when About is unmounted.
// This is session memory only; reloading starts with the neutral pose.
export const lastPointerPose = { ...neutralPose };

export function bindResonancePointer({ eventTarget, getViewport, isEnabled, onMove }) {
  const pointerMove = (event) => {
    if (!isEnabled() || (event.pointerType && event.pointerType !== 'mouse')) return;
    const { width, height } = getViewport();
    if (width <= 0 || height <= 0) return;
    const x = Math.max(0, Math.min(1, event.clientX / width));
    const y = Math.max(0, Math.min(1, event.clientY / height));
    lastPointerPose.y = neutralPose.y + (x - 0.5) * 0.12;
    lastPointerPose.x = neutralPose.x + (y - 0.5) * 0.08;
    onMove({ ...lastPointerPose });
  };
  // Capture sees movement over the header and controls, even if they stop bubbling.
  const options = { capture: true, passive: true };
  eventTarget.addEventListener('pointermove', pointerMove, options);
  // No leave/blur handler: exiting the page must retain the latest orientation.
  return () => eventTarget.removeEventListener('pointermove', pointerMove, options);
}
