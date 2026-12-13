const clamp = (value) => Math.min(1, Math.max(0, value));

// Short panels finish while fully visible, including the last panel on mobile.
export function revealProgress(top, height, viewportHeight, remainingScroll = Infinity) {
  const start = viewportHeight * 0.9;
  const end = Math.min(viewportHeight * 0.65, Math.max(viewportHeight * 0.2, viewportHeight - height - 48));
  // The final short paragraph may never reach the usual threshold. Limit the
  // animation to the scroll distance that actually remains on the page.
  const reachableEnd = Math.max(end, top - Math.max(0, remainingScroll));
  return clamp((start - top) / Math.max(1, start - reachableEnd));
}

export function phaseProgress(progress, start, end) {
  return clamp((progress - start) / (end - start));
}
