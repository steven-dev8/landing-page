import test from 'node:test';
import assert from 'node:assert/strict';
import { carouselState, carouselTarget } from '../src/components/projectsScroll.js';

test('the rail stays at its first card before the section is pinned', () => {
  assert.deepEqual(carouselState(-500, 1200, 3), { progress: 0, offset: 0, index: 0 });
});
test('vertical travel maps to the middle and last cards without overshooting', () => {
  assert.deepEqual(carouselState(600, 1200, 3), { progress: 0.5, offset: 600, index: 1 });
  assert.deepEqual(carouselState(1500, 1200, 3), { progress: 1, offset: 1200, index: 2 });
});
test('scrolling backwards reverses the rail and card counter', () => {
  const states = [1200, 900, 600, 300, 0].map(value => carouselState(value, 1200, 3));
  assert.ok(states.every((state, i) => i === 0 || state.offset < states[i - 1].offset));
  assert.deepEqual(states.map(state => state.index), [2, 2, 1, 1, 0]);
});
test('controls land on the requested card after viewport resizing', () => {
  for (const travel of [668, 1256, 1800]) {
    for (const index of [0, 1, 2]) {
      assert.equal(carouselState(carouselTarget(index, 3, travel), travel, 3).index, index);
    }
  }
  assert.equal(carouselTarget(-1, 3, 1200), 0);
  assert.equal(carouselTarget(10, 3, 1200), 1200);
});
test('an empty or single-card rail never produces invalid positions', () => {
  assert.deepEqual(carouselState(200, 0, 0), { progress: 0, offset: 0, index: 0 });
  assert.equal(carouselTarget(0, 1, 100), 0);
});
