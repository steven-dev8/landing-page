import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sampleEntrance, entranceCameraDistance } from '../src/components/resonanceEntrance.js';

test('the entrance settles into the unchanged full-size interactive pose', () => {
  const end = sampleEntrance(1);
  assert.equal(end.scale, 1);
  assert.ok(Math.abs(end.y) < 1e-10);
  assert.ok(Math.abs(end.rotationX) < 1e-10);
  assert.ok(Math.abs(end.rotationZ) < 1e-10);
  assert.deepEqual(sampleEntrance(10), end);
  // The final frames approach rest without a visible angular jump.
  const late = sampleEntrance(0.9).rotationX - sampleEntrance(0.8).rotationX;
  const final = end.rotationX - sampleEntrance(0.9).rotationX;
  assert.ok(final < late / 4);
  assert.ok(Math.abs(sampleEntrance(0.99).rotationX) < 0.0001);
});

test('the title grows in place with exactly one turn on a single axis', () => {
  assert.equal(sampleEntrance(0).scale, 0.3);
  assert.equal(sampleEntrance(0).rotationX, -Math.PI * 2);
  let previousRotation = -Infinity;
  let previousScale = 0;
  for (let step = 0; step <= 100; step++) {
    const pose = sampleEntrance(step / 100);
    assert.equal(pose.y, 0);
    assert.equal(pose.rotationZ, 0);
    assert.ok(pose.scale >= previousScale && pose.scale <= 1);
    assert.ok(pose.rotationX >= previousRotation);
    previousRotation = pose.rotationX;
    previousScale = pose.scale;
  }
});


test('all corners stay within the canvas throughout the entrance, including the lower right', () => {
  const word = new THREE.Box3(new THREE.Vector3(-3.5, -1.4, -0.2), new THREE.Vector3(3.5, 1.4, 0.2));
  const transform = new THREE.Object3D();
  for (const aspect of [390 / 220, 1440 / 619, 1920 / 680, 2560 / 680]) {
    const camera = new THREE.PerspectiveCamera(30, aspect, 0.1, 100);
    const resting = Math.max(7 / aspect, 3.1) / (2 * Math.tan(Math.PI / 12)) * 1.15;
    camera.position.y = 0.08;
    for (let step = 0; step <= 200; step++) {
      const pose = sampleEntrance(step / 200);
      transform.position.y = pose.y;
      transform.rotation.set(pose.rotationX, 0, pose.rotationZ);
      transform.scale.setScalar(pose.scale);
      transform.updateMatrixWorld();
      const bounds = word.clone().applyMatrix4(transform.matrixWorld);
      camera.position.z = entranceCameraDistance(bounds, aspect, camera.fov, resting);
      camera.updateMatrixWorld();
      for (const x of [bounds.min.x, bounds.max.x]) {
        for (const y of [bounds.min.y, bounds.max.y]) {
          for (const z of [bounds.min.z, bounds.max.z]) {
            const projected = new THREE.Vector3(x, y, z).project(camera);
            assert.ok(Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1,
              `Clipped at progress ${step / 200}, aspect ${aspect}`);
          }
        }
      }
    }
    assert.equal(entranceCameraDistance(word, aspect, camera.fov, resting), resting);
  }
});
