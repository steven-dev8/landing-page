const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function carouselState(scrolled, travel, count) {
  const progress = travel > 0 ? clamp(scrolled / travel, 0, 1) : 0;
  return {
    progress,
    offset: progress * Math.max(0, travel),
    index: Math.round(progress * Math.max(0, count - 1)),
  };
}

export function carouselTarget(index, count, travel) {
  return count > 1 ? clamp(index, 0, count - 1) / (count - 1) * Math.max(0, travel) : 0;
}
