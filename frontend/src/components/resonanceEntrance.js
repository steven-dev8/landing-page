export const ENTRANCE_DURATION = 1500;

// Grow in place with one turn on one axis, easing into the interactive pose.
export function sampleEntrance(progress) {
  const t = Math.max(0, Math.min(1, progress));
  // A gentle start and a slightly longer slowdown, with zero final velocity and acceleration.
  const ease = 1 - (1 - t) ** 3.35 * (1 + 3.35 * t);
  return {
    scale: 0.3 + 0.7 * ease,
    y: 0,
    rotationX: -Math.PI * 2 * (1 - ease),
    rotationZ: 0,
  };
}

// The rotating word has a larger projected footprint than its resting pose.
// Fit its current world bounds, including depth, inside the canvas with a margin.
export function entranceCameraDistance(bounds, aspect, verticalFov, restingDistance, centerY = 0.08) {
  const tanHalfFov = Math.tan(verticalFov * Math.PI / 360);
  const horizontal = Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x));
  const vertical = Math.max(Math.abs(bounds.min.y - centerY), Math.abs(bounds.max.y - centerY));
  const fitDistance = bounds.max.z + Math.max(horizontal / aspect, vertical) * 1.08 / tanHalfFov;
  return Math.max(restingDistance, fitDistance);
}
