import * as THREE from 'three';

// A seated Maltese modeled from the reference photo, with ivory fur, dark eyes
// and the green jacket and blue-gray chest harness visible in the reference.
export function createMaltese() {
  const dog = new THREE.Group();
  dog.name = 'EnesMelisMaltese';
  dog.scale.setScalar(0.55);

  const rounded = new THREE.SphereGeometry(1, 24, 16);
  const wool = new THREE.MeshStandardMaterial({ color: 0xf8f2e6, roughness: 0.93 });
  const warmWool = new THREE.MeshStandardMaterial({ color: 0xede4d5, roughness: 0.92 });
  const jacket = new THREE.MeshStandardMaterial({ color: 0x354638, roughness: 0.89 });
  const jacketEdge = new THREE.MeshStandardMaterial({ color: 0x26332b, roughness: 0.9 });
  const harness = new THREE.MeshStandardMaterial({ color: 0x7192a5, roughness: 0.82 });
  const harnessEdge = new THREE.MeshStandardMaterial({ color: 0x4b6473, roughness: 0.86 });
  const nose = new THREE.MeshStandardMaterial({ color: 0x241c1a, roughness: 0.4, metalness: 0.02 });
  const eyes = new THREE.MeshStandardMaterial({ color: 0x1b1411, roughness: 0.16, metalness: 0.06 });
  const glint = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const furSurfaces = [];

  function oval(name, material, center, scale, tilt = 0, furDensity = 0) {
    const mesh = new THREE.Mesh(rounded, material);
    mesh.name = name;
    mesh.position.set(...center);
    mesh.scale.set(...scale);
    mesh.rotation.z = tilt;
    dog.add(mesh);
    if (furDensity) furSurfaces.push({ mesh, density: furDensity });
    return mesh;
  }

  oval('Jacket body', jacket, [0, 0.295, -0.08], [0.181, 0.229, 0.213]);
  oval('Jacket collar', jacketEdge, [0, 0.463, 0.052], [0.169, 0.081, 0.149]);
  oval('Chest harness trim', harnessEdge, [0, 0.32, 0.103], [0.126, 0.143, 0.044]);
  oval('Chest harness', harness, [0, 0.32, 0.119], [0.111, 0.129, 0.04]);
  oval('Harness badge', jacketEdge, [0, 0.32, 0.158], [0.045, 0.024, 0.006]);
  oval('Harness stitching', new THREE.MeshStandardMaterial({ color: 0xc58667, roughness: 1 }),
    [0, 0.321, 0.164], [0.023, 0.007, 0.002]);

  for (const side of [-1, 1]) {
    oval('Seated hindquarter', wool, [side * 0.134, 0.136, -0.124], [0.105, 0.128, 0.151], side * 0.2, 14);
    oval('Jacket sleeve', jacket, [side * 0.105, 0.182, 0.092], [0.072, 0.108, 0.079], side * 0.11);
    oval('Front paw', wool, [side * 0.103, 0.056, 0.143], [0.073, 0.055, 0.086], 0, 18);
  }
  oval('Curled tail', warmWool, [0.149, 0.225, -0.253], [0.076, 0.143, 0.076], -0.46, 25);

  oval('White crown', wool, [0, 0.653, 0.081], [0.176, 0.173, 0.142], 0.045, 155);
  oval('Lower jaw', warmWool, [0, 0.557, 0.197], [0.095, 0.064, 0.072], 0, 38);
  for (const side of [-1, 1]) {
    oval('Floppy ear', warmWool, [side * 0.154, 0.591, 0.095], [0.077, 0.132, 0.067], side * 0.24, 78);
    oval('Cheek', wool, [side * 0.087, 0.585, 0.179], [0.105, 0.090, 0.076], side * 0.18, 35);
    oval('Muzzle lobe', wool, [side * 0.041, 0.581, 0.232], [0.071, 0.055, 0.053], 0, 18);
    oval('Eye socket', warmWool, [side * 0.081, 0.657, 0.202], [0.054, 0.053, 0.039]);
    oval('Dark eye', eyes, [side * 0.081, 0.661, 0.231], [0.036, 0.042, 0.022], -side * 0.10);
    oval('Eye catchlight', glint, [side * 0.081 - 0.008, 0.674, 0.25], [0.008, 0.009, 0.004]);
  }
  oval('Mouth', nose, [0, 0.553, 0.253], [0.045, 0.008, 0.015], 0.02);
  oval('Nose', nose, [0, 0.615, 0.269], [0.057, 0.033, 0.037], 0.10);
  oval('Nose highlight', new THREE.MeshBasicMaterial({ color: 0x776e67 }),
    [-0.018, 0.628, 0.298], [0.018, 0.006, 0.003], 0.12);

  // One batched mesh supplies the swept, soft fur tips without individual draw calls.
  const count = furSurfaces.reduce((sum, surface) => sum + surface.density, 0);
  const fur = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6),
    new THREE.MeshStandardMaterial({ roughness: 0.96 }), count);
  fur.name = 'Maltese fur tips';
  let seed = 157;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const direction = new THREE.Vector3();
  const local = new THREE.Vector3();
  const strand = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();
  let index = 0;
  for (const { mesh, density } of furSurfaces) {
    mesh.updateMatrix();
    let accepted = 0;
    while (accepted < density) {
      const y = random() * 2 - 1;
      const azimuth = random() * Math.PI * 2;
      const ring = Math.sqrt(1 - y * y);
      local.set(ring * Math.cos(azimuth), y, ring * Math.sin(azimuth));
      strand.position.copy(local).applyMatrix4(mesh.matrix);
      // Keep the dark eyes and nose clear of intersecting fur.
      const px = strand.position.x, py = strand.position.y, pz = strand.position.z;
      if (pz > 0.185 && py > 0.61 && py < 0.708 && Math.abs(Math.abs(px) - 0.081) < 0.052) continue;
      if (pz > 0.25 && py > 0.585 && py < 0.647 && Math.abs(px) < 0.052) continue;
      const length = 0.017 + random() * (mesh.name === 'Floppy ear' ? 0.056 : 0.032);
      const width = 0.008 + random() * 0.013;
      direction.set(local.x * 0.43, -0.75 + local.y * 0.31, local.z * 0.25).normalize();
      strand.quaternion.setFromUnitVectors(up, direction);
      strand.position.addScaledVector(direction, length * 0.2);
      strand.scale.set(width, length, width * 0.74);
      strand.updateMatrix();
      fur.setMatrixAt(index, strand.matrix);
      color.copy(mesh.material.color).multiplyScalar(0.84 + random() * 0.19);
      fur.setColorAt(index, color);
      accepted++;
      index++;
    }
  }
  fur.computeBoundingSphere();
  dog.add(fur);

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.21, 28),
    new THREE.MeshBasicMaterial({ color: 0x161019, transparent: true, opacity: 0.24, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.007, -0.023);
  shadow.scale.set(1, 1.31, 1);
  dog.add(shadow);
  return dog;
}
