import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bindResonancePointer, lastPointerPose, neutralPose } from '../src/components/resonancePointer.js';

function setup() {
  const target = new EventTarget();
  const moves = [];
  let enabled = true;
  const dispose = bindResonancePointer({
    eventTarget: target,
    getViewport: () => ({ width: 1440, height: 900 }),
    isEnabled: () => enabled,
    onMove: (pose) => moves.push(pose),
  });
  return {
    target, moves, dispose,
    disable: () => { enabled = false; },
    move: (x, y, type = 'mouse') => {
      const event = new Event('pointermove');
      Object.assign(event, { clientX: x, clientY: y, pointerType: type });
      target.dispatchEvent(event);
    },
  };
}

test('maps header and bottom-of-page coordinates using the full viewport', () => {
  const s = setup();
  s.move(1440, 20); // Above the title, in the header.
  assert.ok(s.moves[0].x < neutralPose.x);
  assert.ok(s.moves[0].y > neutralPose.y);
  s.move(0, 900); // Below the title.
  assert.ok(s.moves[1].x > neutralPose.x);
  assert.ok(s.moves[1].y < neutralPose.y);
  s.dispose();
});

test('retains the last pose on exit, blur, and unmount', () => {
  const s = setup();
  s.move(1200, 100);
  const expected = { ...lastPointerPose };
  s.target.dispatchEvent(new Event('pointerleave'));
  s.target.dispatchEvent(new Event('blur'));
  s.dispose();
  s.move(0, 0);
  assert.equal(s.moves.length, 1);
  assert.deepEqual(lastPointerPose, expected);
});

test('ignores touch and reduced-motion input; clamps positions outside the viewport', () => {
  const s = setup();
  s.move(500, 500, 'touch');
  assert.equal(s.moves.length, 0);
  s.move(-100, 2000);
  assert.equal(s.moves[0].y, neutralPose.y - 0.06);
  assert.equal(s.moves[0].x, neutralPose.x + 0.04);
  s.disable();
  s.move(720, 450);
  assert.equal(s.moves.length, 1);
  s.dispose();
});
