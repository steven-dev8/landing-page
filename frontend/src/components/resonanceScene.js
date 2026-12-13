import * as THREE from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import typeface from '../assets/helvetiker-bold.json';
import { ENTRANCE_DURATION, sampleEntrance, entranceCameraDistance } from './resonanceEntrance.js';
import { bindResonancePointer, neutralPose, lastPointerPose } from './resonancePointer.js';

// Animate the opening once; afterwards render only on resize or pointer movement.
export function mountResonance(host, onReady, onFailure, { intro = false, onComplete = () => {} } = {}) {
  let renderer;
  let frame = 0;
  let resizeObserver;
  let visibilityObserver;
  let destroyed = false;
  let renderingFailed = false;
  let visible = true;
  const disposables = new Set();
  const own = (resource) => { disposables.add(resource); return resource; };
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  let removeListeners = () => {};

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(frame);
    resizeObserver?.disconnect();
    visibilityObserver?.disconnect();
    removeListeners();
    for (const resource of disposables) resource.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
    renderer?.domElement.remove();
  }

  const fail = () => {
    if (destroyed) return;
    onFailure();
    destroy();
  };

  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    // Some mobile GPUs create a context but reject a shader. Fall back after
    // the current draw has returned, rather than disposing an active renderer.
    renderer.debug.onShaderError = () => {
      if (renderingFailed) return;
      renderingFailed = true;
      queueMicrotask(fail);
    };
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    const group = new THREE.Group();
    const entranceGroup = new THREE.Group();
    entranceGroup.add(group);
    entranceGroup.visible = !intro;
    scene.add(entranceGroup);
    let entrancePending = intro;
    let entranceStart = null;
    let restingCameraDistance = 1;
    const entranceBounds = new THREE.Box3();
    const frameEntrance = () => {
      entranceBounds.setFromObject(entranceGroup);
      camera.position.z = entranceCameraDistance(
        entranceBounds, camera.aspect, camera.fov, restingCameraDistance);
    };

    // Reflections come from a studio environment, with neutral silver light panels.
    const studio = new RoomEnvironment();
    const panelGeometry = new THREE.PlaneGeometry(10, 5);
    const panelMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.6, 2.6), side: THREE.DoubleSide });
    const panel = new THREE.Mesh(panelGeometry, panelMaterial);
    panel.position.set(-5, 2, 6);
    panel.lookAt(0, 0, 0);
    studio.add(panel);
    // Narrow studio strips produce crisp highlights across the chrome faces.
    const stripMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 4, 4), side: THREE.DoubleSide });
    const stripGeometry = new THREE.PlaneGeometry(12, 0.8);
    for (const [x, y, z, angle] of [[0, 4, 7, -0.3], [3, -2, 5, 0.2]]) {
      const strip = new THREE.Mesh(stripGeometry, stripMaterial);
      strip.position.set(x, y, z);
      strip.lookAt(0, 0, 0);
      strip.rotateZ(angle);
      studio.add(strip);
    }
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = own(pmrem.fromScene(studio, 0.035));
    scene.environment = environment.texture;
    studio.dispose();
    pmrem.dispose();

    scene.add(new THREE.HemisphereLight(0xffffff, 0x393b44, 1));
    const key = new THREE.DirectionalLight(0xffffff, 3.3);
    key.position.set(-3, 5, 7);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xe5eaff, 2.4);
    rim.position.set(4, -1, 4);
    scene.add(rim);

    const front = own(new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 1, roughness: 0.085,
      clearcoat: 1, clearcoatRoughness: 0.045, envMapIntensity: 1.85,
    }));
    // Shade the vertical chrome band per fragment, not per triangulated vertex.
    // This keeps the broad letter faces smooth instead of showing diagonal facets.
    front.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vChromeHeight;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvChromeHeight = position.y;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vChromeHeight;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float chromeY = clamp((vChromeHeight + 1.0) / 2.0, 0.0, 1.0);
          float chromeBand = smoothstep(0.12, 0.42, chromeY) * (1.0 - smoothstep(0.78, 1.0, chromeY));
          diffuseColor.rgb *= mix(vec3(0.28, 0.30, 0.34), vec3(0.96, 0.98, 1.0), chromeBand);
        `);
    };
    const edge = own(new THREE.MeshPhysicalMaterial({
      color: 0xdde0e8, metalness: 1, roughness: 0.1,
      clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 2.1,
    }));
    const font = new FontLoader().parse(typeface);
    const meshes = [];
    let cursor = 0;


    for (const letter of 'RESONANCE') {
      const geometry = own(new TextGeometry(letter, {
        font, size: 1, depth: 0.22, curveSegments: 24,
        bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.022, bevelSegments: 6,
      }));
      geometry.computeBoundingBox();
      const bounds = geometry.boundingBox;
      const height = bounds.max.y - bounds.min.y;
      const width = bounds.max.x - bounds.min.x;
      geometry.translate(-bounds.min.x, -height / 2, -0.11);
      geometry.scale(0.83, 1.85, 1);
      const mesh = new THREE.Mesh(geometry, [front, edge]);
      mesh.position.x = cursor;
      group.add(mesh);
      meshes.push({ mesh, width: width * 0.83 });
      cursor += width * 0.83 + 0.075;
    }
    const totalWidth = cursor - 0.075;
    const halfWidth = totalWidth / 2;
    const archRise = 0.85;
    const archAt = (x) => archRise * (1 - (x / halfWidth) ** 2) - archRise / 2;
    const normal = new THREE.Vector3();
    for (const { mesh, width } of meshes) {
      mesh.position.x -= halfWidth;
      const positions = mesh.geometry.attributes.position;
      const normals = mesh.geometry.attributes.normal;
      // Bend the actual geometry into one continuous arch, not a staircase
      // of raised letters. Transform normals too, preserving polished bevels.
      for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i) + mesh.position.x;
        const slope = -2 * archRise * x / (halfWidth * halfWidth);
        positions.setY(i, positions.getY(i) + archAt(x));
        normal.fromBufferAttribute(normals, i);
        normal.x -= slope * normal.y;
        normal.normalize();
        normals.setXYZ(i, normal.x, normal.y, normal.z);
      }
      positions.needsUpdate = normals.needsUpdate = true;
      mesh.geometry.computeBoundingBox();
      mesh.geometry.computeBoundingSphere();
      mesh.rotation.y = ((mesh.position.x + width / 2) / halfWidth) * 0.11;
    }

    // Small optical highlights on selected bevels, with transparent surroundings.
    const flareCanvas = document.createElement('canvas');
    flareCanvas.width = flareCanvas.height = 128;
    const ctx = flareCanvas.getContext('2d');
    const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(0.08, 'rgba(240,245,255,0.7)');
    glow.addColorStop(0.35, 'rgba(210,220,255,0.12)');
    glow.addColorStop(1, 'rgba(210,220,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(64, 6); ctx.lineTo(66, 60); ctx.lineTo(122, 64); ctx.lineTo(66, 67);
    ctx.lineTo(64, 122); ctx.lineTo(62, 67); ctx.lineTo(6, 64); ctx.lineTo(62, 60);
    ctx.closePath(); ctx.fill();
    const flare = own(new THREE.CanvasTexture(flareCanvas));
    const sparkleMaterial = own(new THREE.SpriteMaterial({
      map: flare, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      toneMapped: false, rotation: Math.PI / 6,
    }));
    for (const [index, upper, size] of [[0, true, 0.42], [2, false, 0.28], [4, true, 0.4], [8, false, 0.34]]) {
      const { mesh, width } = meshes[index];
      const sprite = new THREE.Sprite(sparkleMaterial);
      const x = mesh.position.x + width * (upper ? 0.22 : 0.85);
      sprite.position.set(x, archAt(x) + (upper ? 0.93 : -0.88), 0.18);
      sprite.scale.setScalar(size);
      group.add(sprite);
    }

    const target = { ...(reducedMotion.matches ? neutralPose : lastPointerPose) };
    group.rotation.set(target.x, target.y, 0);
    const resetEntrance = () => {
      entrancePending = false;
      entranceStart = null;
      entranceGroup.visible = true;
      entranceGroup.position.set(0, 0, 0);
      entranceGroup.rotation.set(0, 0, 0);
      entranceGroup.scale.setScalar(1);
      camera.position.z = restingCameraDistance;
    };
    const applyEntrance = (progress) => {
      const pose = sampleEntrance(progress);
      entranceGroup.position.y = pose.y;
      entranceGroup.rotation.set(pose.rotationX, 0, pose.rotationZ);
      entranceGroup.scale.setScalar(pose.scale);
    };
    const render = (now) => {
      frame = 0;
      if (destroyed || renderingFailed || !visible || document.hidden) return;
      if (entranceStart !== null) {
        const progress = Math.min(1, (now - entranceStart) / ENTRANCE_DURATION);
        applyEntrance(progress);
        if (progress === 1) { resetEntrance(); onComplete(); }
      }
      group.rotation.x += (target.x - group.rotation.x) * 0.12;
      group.rotation.y += (target.y - group.rotation.y) * 0.12;
      if (entranceStart !== null) frameEntrance();
      renderer.render(scene, camera);
      if (entranceStart !== null || Math.abs(target.x - group.rotation.x) + Math.abs(target.y - group.rotation.y) > 0.0001) requestRender();
    };
    const requestRender = () => { if (!frame && !destroyed) frame = requestAnimationFrame(render); };
    destroy.playEntrance = () => {
      if (!entrancePending || entranceStart !== null || destroyed) return;
      entranceGroup.visible = true;
      if (reducedMotion.matches) { resetEntrance(); onComplete(); }
      else { entranceStart = performance.now(); applyEntrance(0); }
      requestRender();
    };
    destroy.finishEntrance = () => {
      if (destroyed || !entrancePending) return;
      resetEntrance();
      requestRender();
    };
    const resize = () => {
      if (destroyed || renderingFailed) return;
      const { width, height } = host.getBoundingClientRect();
      if (!width || !height) return;
      camera.aspect = width / height;
      const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
      camera.position.set(0, 0.08, Math.max(totalWidth / (2 * Math.tan(halfFov) * camera.aspect), 3.1 / (2 * Math.tan(halfFov))) * 1.15);
      restingCameraDistance = camera.position.z;
      if (entranceStart !== null) frameEntrance();
      camera.lookAt(0, 0.08, 0);
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      renderer.render(scene, camera);
      if (!renderingFailed) onReady();
    };
    const unbindPointer = bindResonancePointer({
      eventTarget: window,
      getViewport: () => ({ width: window.innerWidth, height: window.innerHeight }),
      isEnabled: () => !reducedMotion.matches && finePointer.matches,
      onMove: (pose) => { Object.assign(target, pose); requestRender(); },
    });
    const preferenceChange = () => {
      if (reducedMotion.matches && entrancePending) { resetEntrance(); onComplete(); }
      Object.assign(target, reducedMotion.matches ? neutralPose : lastPointerPose);
      group.rotation.set(target.x, target.y, 0);
      requestRender();
    };
    // Resume drawing without resetting orientation when returning to the tab.
    const onVisibilityChange = () => { if (!document.hidden) requestRender(); };
    const contextLost = (event) => { event.preventDefault(); fail(); };
    document.addEventListener('visibilitychange', onVisibilityChange);
    reducedMotion.addEventListener('change', preferenceChange);
    renderer.domElement.addEventListener('webglcontextlost', contextLost);
    removeListeners = () => {
      unbindPointer();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reducedMotion.removeEventListener('change', preferenceChange);
      renderer.domElement.removeEventListener('webglcontextlost', contextLost);
    };
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    visibilityObserver = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) requestRender(); });
    visibilityObserver.observe(host);
    resize();
    return destroy;
  } catch (error) {
    destroy();
    onFailure();
    console.warn('RESONANCE: using the static title.', error);
    return () => {};
  }
}
