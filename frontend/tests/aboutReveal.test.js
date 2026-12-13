import test from 'node:test';
import assert from 'node:assert/strict';
import { revealProgress, phaseProgress } from '../src/components/aboutReveal.js';

test('off-screen panels are hidden and panels above the viewport stay complete', () => {
  assert.equal(revealProgress(900, 500, 900), 0);
  assert.equal(revealProgress(-500, 500, 900), 1);
});

test('the last short mobile panel finishes before reaching the end of the page', () => {
  const viewport = 844;
  const panelHeight = 390;
  const pageBottomPadding = 48;
  assert.equal(revealProgress(viewport - panelHeight - pageBottomPadding, panelHeight, viewport), 1);
});

test('scrolling backward reverses the reveal without resetting its phases', () => {
  const positions = [800, 700, 600, 500, 400, 300, 200];
  const values = positions.map((top) => revealProgress(top, 550, 900));
  assert.ok(values.every((value, index) => index === 0 || value >= values[index - 1]));
  assert.ok(values[2] > 0 && values[2] < 1);
  assert.equal(phaseProgress(0.05, 0.12, 0.64), 0);
  assert.equal(phaseProgress(0.9, 0.12, 0.64), 1);
});


test('a short last paragraph finishes with the available scroll distance', () => {
  const viewport = 568;
  const height = 80;
  const finalTop = viewport - height - 56;
  assert.equal(revealProgress(finalTop, height, viewport, 0), 1);
  const values = [80, 60, 40, 20, 0].map((remaining) =>
    revealProgress(finalTop + remaining, height, viewport, remaining));
  assert.ok(values.every((value, index) => index === 0 || value >= values[index - 1]));
  assert.ok(values[2] > 0 && values[2] < 1);
});

test('ample remaining scroll preserves the existing reveal timing', () => {
  for (const top of [800, 600, 400, 200]) {
    assert.equal(revealProgress(top, 500, 900, 1500), revealProgress(top, 500, 900));
  }
});
