import * as THREE from 'three';
import { createMaltese } from './maltese.mjs';
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js';

function makeTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeHeart() {
  const texture = makeTexture(1024, 768, (ctx) => {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(512, 682);
    ctx.bezierCurveTo(455, 616, 106, 422, 106, 250);
    ctx.bezierCurveTo(106, 75, 332, 34, 512, 222);
    ctx.bezierCurveTo(692, 34, 918, 75, 918, 250);
    ctx.bezierCurveTo(918, 422, 569, 616, 512, 682);
    ctx.closePath();
    ctx.shadowColor = '#ff29a0';
    for (const [width, blur, color] of [[25, 54, '#ee168f'], [12, 23, '#ff60c4'], [4, 9, '#ffe1f5']]) {
      ctx.lineWidth = width;
      ctx.shadowBlur = blur;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    ctx.font = '700 76px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#fff0f9';
    ctx.fillText('Enes', 320, 350);
    ctx.fillText('Melis', 704, 350);
  });
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }));
}

function makeDecals(chassis) {
  const texture = makeTexture(512, 192, (ctx) => {
    ctx.font = 'italic bold 143px "Brush Script MT", "Segoe Script", cursive';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#880a53';
    ctx.fillStyle = '#fff2fa';
    ctx.strokeText('Barbie', 254, 105, 475);
    ctx.fillText('Barbie', 254, 105, 475);
  });
  const material = new THREE.MeshBasicMaterial({
    map: texture, transparent: true, alphaTest: 0.04, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -4
  });
  const doors = [];
  chassis.updateWorldMatrix(true, true);
  chassis.traverse((mesh) => {
    const name = mesh.name.replace(/[_#]+/g, ' ');
    if (mesh.isMesh && /^Ext Door (FL|FR) Car Paint CarPaint 0$/i.test(name)) doors.push(mesh);
  });

  return doors.flatMap((door) => {
    const box = new THREE.Box3().setFromObject(door);
    const center = box.getCenter(new THREE.Vector3());
    const side = Math.sign(center.x);
    if (!side) return [];
    const origin = center.clone();
    origin.x = side > 0 ? box.max.x + 0.3 : box.min.x - 0.3;
    origin.y = THREE.MathUtils.lerp(box.min.y, box.max.y, 0.58);
    const ray = new THREE.Raycaster(origin, new THREE.Vector3(-side, 0, 0));
    const hit = ray.intersectObject(door, false)[0];
    if (!hit) return [];
    const width = Math.min(0.79, (box.max.z - box.min.z) * 0.84);
    const geometry = new DecalGeometry(door, hit.point, new THREE.Euler(0, side * Math.PI / 2, 0),
      new THREE.Vector3(width, width * 0.375, 0.25));
    geometry.applyMatrix4(door.matrixWorld.clone().invert());
    const decal = new THREE.Mesh(geometry, material);
    decal.name = 'BarbieDoorDecal';
    door.add(decal);
    return [decal];
  });
}

export function createBarbiePreset(scene, chassis) {
  const heart = makeHeart();
  heart.name = 'EnesMelisNeonHeart';
  scene.add(heart);
  const decals = makeDecals(chassis);
  const dog = createMaltese();
  const carBounds = new THREE.Box3().setFromObject(chassis);
  dog.position.set(carBounds.max.x + 0.28, 0.004, carBounds.max.z + 0.33);
  dog.visible = false;
  scene.add(dog);
  return {
    setVisible(visible, parked) {
      dog.visible = visible && parked;
      heart.visible = visible;
      for (const decal of decals) decal.visible = visible;
    },
    update(camera, parked) {
      dog.visible = heart.visible && parked;
      if (dog.visible) dog.rotation.y = Math.atan2(camera.position.x - dog.position.x, camera.position.z - dog.position.z);
      if (!heart.visible) return;
      // Stay behind the car as the driver switches or orbits cameras.
      const length = Math.max(0.01, Math.hypot(camera.position.x, camera.position.z));
      heart.position.set(-3.3 * camera.position.x / length, 1.82, -3.3 * camera.position.z / length);
      const width = Math.min(4.9, Math.max(2.65, camera.aspect * 3.35));
      heart.scale.set(width, width * 0.75, 1);
    }
  };
}
