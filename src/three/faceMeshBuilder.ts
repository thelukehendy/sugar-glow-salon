import * as THREE from 'three';
import { AccessoryId, FaceLandmarks } from '../types';
import { FaceAnchors } from '../data/facePolygons';

function gauss(x: number, y: number, cx: number, cy: number, rx: number, ry: number): number {
  const dx = (x - cx) / rx;
  const dy = (y - cy) / ry;
  return Math.exp(-(dx * dx + dy * dy));
}

function uvToWorld(u: number, vTop: number, planeSize = 2.4): [number, number] {
  return [(u - 0.5) * planeSize, (0.5 - vTop) * planeSize];
}

/**
 * Builds a high-resolution contoured 3D face relief geometry mapped cleanly 1:1
 * with the portrait UVs (0..1), sculpted around each character's exact MediaPipe
 * anchors so spinning left/right reveals real 3D nose, cheeks, brow, lips, and chin!
 */
export function buildContouredFaceGeometry(
  landmarks: FaceLandmarks,
  anchors?: FaceAnchors
): THREE.BufferGeometry {
  const size = 2.4;
  const segs = 88;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;

  const eyeY = anchors ? anchors.eyeCenterY : landmarks.eyesY;
  const noseY = anchors ? anchors.noseTip[1] : landmarks.noseY;
  const mouthY = anchors ? anchors.mouthCenter[1] : landmarks.mouthY;
  const faceCenterY = anchors
    ? (anchors.foreheadTopY + anchors.chinY) * 0.5
    : landmarks.faceCenterY;
  const faceRx = anchors
    ? (anchors.faceRightX - anchors.faceLeftX) * 0.55
    : landmarks.faceRx;
  const faceRy = anchors
    ? (anchors.chinY - anchors.foreheadTopY) * 0.56
    : landmarks.faceRy;
  const eyeX = landmarks.eyeSpreadX;
  const cheekY = (eyeY + mouthY) * 0.52;
  const cheekX = faceRx * 0.56;

  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i);       // 0..1 left to right
    const vTop = 1 - uv.getY(i); // 0..1 top to bottom

    const headDome = gauss(u, vTop, 0.5, faceCenterY - 0.01, faceRx * 1.15, faceRy * 1.16);
    const neckSlope = gauss(u, vTop, 0.5, 0.9, 0.34, 0.16) * 0.16;
    const forehead = gauss(u, vTop, 0.5, faceCenterY - faceRy * 0.62, faceRx * 0.85, faceRy * 0.44) * 0.1;
    const brow =
      (gauss(u, vTop, 0.5 - eyeX, eyeY - 0.045, 0.07, 0.032) +
        gauss(u, vTop, 0.5 + eyeX, eyeY - 0.045, 0.07, 0.032)) *
      0.045;
    const eyeSockets =
      (gauss(u, vTop, 0.5 - eyeX, eyeY, 0.058, 0.04) +
        gauss(u, vTop, 0.5 + eyeX, eyeY, 0.058, 0.04)) *
      -0.06;
    const noseBridge = gauss(u, vTop, 0.5, (eyeY + noseY) * 0.52, 0.032, 0.075) * 0.115;
    const noseTip = gauss(u, vTop, 0.5, noseY + 0.008, 0.036, 0.03) * 0.14;
    const cheeks =
      (gauss(u, vTop, 0.5 - cheekX, cheekY, 0.09, 0.07) +
        gauss(u, vTop, 0.5 + cheekX, cheekY, 0.09, 0.07)) *
      0.095;
    const upperLip = gauss(u, vTop, 0.5, mouthY - 0.012, 0.072, 0.018) * 0.065;
    const lowerLip = gauss(u, vTop, 0.5, mouthY + 0.016, 0.068, 0.022) * 0.072;
    const chin = gauss(u, vTop, 0.5, mouthY + 0.095, 0.1, 0.055) * 0.07;

    const z =
      headDome * 0.42 +
      neckSlope +
      forehead +
      brow +
      eyeSockets +
      noseBridge +
      noseTip +
      cheeks +
      upperLip +
      lowerLip +
      chin -
      0.08;

    const edgeDist = Math.hypot((u - 0.5) * 1.9, (vTop - 0.5) * 1.9);
    const wrapBack = Math.max(0, edgeDist - 0.72) ** 2 * -0.22;

    pos.setZ(i, z + wrapBack);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the Candyland pastel gold & pink mirror frame + rounded back cameo
 */
export function buildMirrorFrameGroup(): THREE.Group {
  const group = new THREE.Group();

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffe066,
    metalness: 0.36,
    roughness: 0.24,
    emissive: 0x995f00,
    emissiveIntensity: 0.34,
  });

  const pinkCandyMat = new THREE.MeshStandardMaterial({
    color: 0xff8ed4,
    metalness: 0.12,
    roughness: 0.2,
  });

  const rimShape = new THREE.Shape();
  const r = 1.24;
  const corner = 0.26;
  rimShape.moveTo(-r + corner, -r);
  rimShape.lineTo(r - corner, -r);
  rimShape.quadraticCurveTo(r, -r, r, -r + corner);
  rimShape.lineTo(r, r - corner);
  rimShape.quadraticCurveTo(r, r, r - corner, r);
  rimShape.lineTo(-r + corner, r);
  rimShape.quadraticCurveTo(-r, r, -r, r - corner);
  rimShape.lineTo(-r, -r + corner);
  rimShape.quadraticCurveTo(-r, -r, -r + corner, -r);

  const hole = new THREE.Path();
  const hr = 1.15;
  const hc = 0.22;
  hole.moveTo(-hr + hc, -hr);
  hole.lineTo(hr - hc, -hr);
  hole.quadraticCurveTo(hr, -hr, hr, -hr + hc);
  hole.lineTo(hr, hr - hc);
  hole.quadraticCurveTo(hr, hr, hr - hc, hr);
  hole.lineTo(-hr + hc, hr);
  hole.quadraticCurveTo(-hr, hr, -hr, hr - hc);
  hole.lineTo(-hr, -hr + hc);
  hole.quadraticCurveTo(-hr, -hr, -hr + hc, -hr);
  rimShape.holes.push(hole);

  const rimGeo = new THREE.ExtrudeGeometry(rimShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.04,
    bevelSegments: 4,
  });
  rimGeo.center();
  const rimMesh = new THREE.Mesh(rimGeo, goldMat);
  rimMesh.position.z = -0.14;
  group.add(rimMesh);

  const gemGeo = new THREE.SphereGeometry(0.055, 16, 16);
  const gemColors = [0xff7ec3, 0x93e5ff, 0xfff08a, 0xc4b5fd, 0x86efac];
  const positions: Array<[number, number]> = [
    [-1.19, 0.72], [-1.19, 0], [-1.19, -0.72],
    [1.19, 0.72], [1.19, 0], [1.19, -0.72],
    [-0.65, 1.19], [0, 1.19], [0.65, 1.19],
    [-0.65, -1.19], [0, -1.19], [0.65, -1.19],
  ];
  positions.forEach(([x, y], idx) => {
    const gem = new THREE.Mesh(
      gemGeo,
      new THREE.MeshStandardMaterial({
        color: gemColors[idx % gemColors.length],
        roughness: 0.12,
        metalness: 0.25,
      })
    );
    gem.position.set(x, y, -0.02);
    group.add(gem);
  });

  const backGeo = new THREE.BoxGeometry(2.38, 2.38, 0.06);
  const backMesh = new THREE.Mesh(backGeo, pinkCandyMat);
  backMesh.position.z = -0.25;
  group.add(backMesh);

  return group;
}

/**
 * Builds toggleable 3D wearable accessories placed directly using each character's
 * MediaPipe anchors so tiaras, crowns, bows, and earrings fit every age accurately!
 */
export function buildAccessoryGroups(anchors?: FaceAnchors): Record<AccessoryId, THREE.Group> {
  const [, crownWorldY] = anchors ? uvToWorld(0.5, anchors.crownY) : [0, 0.56];
  const tiaraBaseY = crownWorldY + 0.025;
  const [earLX, earLY] = anchors ? uvToWorld(anchors.earLeft[0], anchors.earLeft[1]) : [-0.58, -0.08];
  const [earRX, earRY] = anchors ? uvToWorld(anchors.earRight[0], anchors.earRight[1]) : [0.58, -0.08];

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffe373,
    metalness: 0.38,
    roughness: 0.22,
    emissive: 0xa66a00,
    emissiveIntensity: 0.36,
  });

  const diamondMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x99eeff,
    emissiveIntensity: 0.35,
    metalness: 0.3,
    roughness: 0.06,
  });

  const pinkGemMat = new THREE.MeshStandardMaterial({
    color: 0xff4fa3,
    emissive: 0xff2a85,
    emissiveIntensity: 0.28,
    metalness: 0.25,
    roughness: 0.08,
  });

  // 1. GOLDEN PRINCESS TIARA
  const tiara = new THREE.Group();
  tiara.scale.set(0.92, 0.96, 0.94);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.026, 12, 36, Math.PI * 0.9), goldMat);
  band.rotation.z = Math.PI * 0.05;
  band.rotation.x = Math.PI * 0.30;
  band.position.set(0, tiaraBaseY, 0.06);
  tiara.add(band);

  const spires: Array<{ x: number; h: number; dy: number; z: number; pink?: boolean }> = [
    { x: 0, h: 0.26, dy: 0.22, z: 0.23, pink: true },
    { x: -0.17, h: 0.19, dy: 0.17, z: 0.20 },
    { x: 0.17, h: 0.19, dy: 0.17, z: 0.20 },
    { x: -0.32, h: 0.12, dy: 0.11, z: 0.12 },
    { x: 0.32, h: 0.12, dy: 0.11, z: 0.12 },
  ];
  spires.forEach((sp) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.052, sp.h, 8), goldMat);
    cone.position.set(sp.x, tiaraBaseY + sp.dy, sp.z);
    cone.rotation.z = -sp.x * 0.55;
    tiara.add(cone);

    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(sp.pink ? 0.045 : 0.034, 0),
      sp.pink ? pinkGemMat : diamondMat
    );
    gem.position.set(sp.x, tiaraBaseY + sp.dy + sp.h * 0.36, sp.z + 0.03);
    tiara.add(gem);
  });
  tiara.visible = false;

  // 2. CRYSTAL FAIRY FLOWER CROWN
  const flowerCrown = new THREE.Group();
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x6ee7b7, roughness: 0.45 });
  const vine = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.023, 10, 32, Math.PI * 0.95), stemMat);
  vine.rotation.z = Math.PI * 0.025;
  vine.rotation.x = Math.PI * 0.36;
  vine.position.set(0, tiaraBaseY, 0.15);
  flowerCrown.add(vine);

  const blossomPalette = [0xff8ed4, 0xfef08a, 0xc4b5fd, 0x7dd3fc, 0xffb3c6];
  for (let i = 0; i < 7; i++) {
    const t = -0.82 + (i / 6) * 1.64;
    const x = Math.sin(t) * 0.45;
    const z = Math.cos(t) * 0.18 + 0.18;
    const y = tiaraBaseY + 0.06 + (1 - Math.abs(t)) * 0.14;
    const flower = new THREE.Group();
    const pMat = new THREE.MeshStandardMaterial({
      color: blossomPalette[i % blossomPalette.length],
      roughness: 0.28,
      emissive: blossomPalette[i % blossomPalette.length],
      emissiveIntensity: 0.12,
    });
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), pMat);
      petal.scale.set(1, 0.65, 1);
      petal.position.set(Math.cos(a) * 0.052, Math.sin(a) * 0.052, 0);
      flower.add(petal);
    }
    const center = new THREE.Mesh(
      new THREE.SphereGeometry(0.03, 10, 10),
      i % 2 === 0 ? goldMat : diamondMat
    );
    center.position.z = 0.024;
    flower.add(center);
    flower.position.set(x, y, z);
    flower.lookAt(0, tiaraBaseY - 0.25, 2.2);
    flowerCrown.add(flower);
  }
  flowerCrown.visible = false;

  // 3. PINK CANDY BOW
  const bow = new THREE.Group();
  const bowMat = new THREE.MeshStandardMaterial({
    color: 0xff69b4,
    roughness: 0.18,
    metalness: 0.12,
    emissive: 0x450a28,
    emissiveIntensity: 0.15,
  });
  const leftLoop = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.048, 12, 24), bowMat);
  leftLoop.scale.set(1.25, 0.85, 0.7);
  leftLoop.position.set(-0.12, 0.02, 0);
  leftLoop.rotation.z = 0.22;
  const rightLoop = leftLoop.clone();
  rightLoop.position.x = 0.12;
  rightLoop.rotation.z = -0.22;
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.065, 14, 14), bowMat);
  knot.position.set(0, 0.01, 0.02);
  const knotGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), diamondMat);
  knotGem.position.set(0, 0.01, 0.08);
  bow.add(leftLoop, rightLoop, knot, knotGem);
  bow.position.set(0.36, tiaraBaseY + 0.14, 0.24);
  bow.rotation.z = -0.32;
  bow.rotation.y = 0.28;
  bow.visible = false;

  // 4. PEARL & HEART EARRINGS (anchored to exact earlobes!)
  const earrings = new THREE.Group();
  const pearlMat = new THREE.MeshStandardMaterial({
    color: 0xfff8f5,
    metalness: 0.28,
    roughness: 0.08,
    emissive: 0xffd6ec,
    emissiveIntensity: 0.12,
  });
  [[earLX, earLY], [earRX, earRY]].forEach(([x, y]) => {
    const drop = new THREE.Group();
    const stud = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 14), pearlMat);
    const link = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 8), goldMat);
    link.position.y = -0.07;
    const charm = new THREE.Mesh(new THREE.OctahedronGeometry(0.056, 0), pinkGemMat);
    charm.position.y = -0.145;
    charm.scale.set(0.95, 1.15, 0.55);
    drop.add(stud, link, charm);
    drop.position.set(x, y, 0.16);
    earrings.add(drop);
  });
  earrings.visible = false;

  // 5. CLEAR PINK CRYSTAL GLASSES (for Eleanor & everyone!)
  const glasses = new THREE.Group();
  const eyeCenterWorldY = anchors ? uvToWorld(0.5, anchors.eyeCenterY)[1] : 0.16;
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xffcce6,
    transparent: true,
    opacity: 0.72,
    roughness: 0.14,
    metalness: 0.12,
    emissive: 0xffb3d9,
    emissiveIntensity: 0.18,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.16,
    roughness: 0.05,
    metalness: 0.25,
  });
  [-0.24, 0.24].forEach((x) => {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.018, 12, 32), frameMat);
    rim.position.set(x, eyeCenterWorldY, 0.42);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.155, 28), lensMat);
    lens.position.set(x, eyeCenterWorldY, 0.418);
    glasses.add(rim, lens);
  });
  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.15, 10), frameMat);
  bridge.rotation.z = Math.PI / 2;
  bridge.position.set(0, eyeCenterWorldY + 0.02, 0.435);
  glasses.add(bridge);
  glasses.visible = false;

  return { bow, tiara, flowerCrown, earrings, glasses };
}

function makeSoftSparkleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.28, 'rgba(255,248,255,0.85)');
  grad.addColorStop(0.65, 'rgba(255,215,245,0.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  // Subtle 4-point star glint
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.ellipse(32, 32, 22, 2.5, 0, 0, Math.PI * 2);
  ctx.ellipse(32, 32, 2.5, 22, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Ambient 3D floating fairy dust sparkles with soft circular star sprites —
 * placed ONLY in an outer halo around the cameo frame so they never obscure faces!
 */
export function buildFairyDustPoints(): THREE.Points {
  const count = 48;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [
    new THREE.Color('#fff2b2'),
    new THREE.Color('#ffb3e6'),
    new THREE.Color('#b5f2ff'),
    new THREE.Color('#e0ccff'),
  ];

  let placed = 0;
  let guard = 0;
  while (placed < count && guard < 1000) {
    guard++;
    const x = (Math.random() - 0.5) * 4.5;
    const y = (Math.random() - 0.5) * 3.8;
    // Keep clear of the cameo face window!
    if (Math.hypot(x, y) < 1.48) continue;
    positions[placed * 3] = x;
    positions[placed * 3 + 1] = y;
    positions[placed * 3 + 2] = (Math.random() - 0.5) * 0.8 - 0.1;
    const c = palette[placed % palette.length];
    colors[placed * 3] = c.r;
    colors[placed * 3 + 1] = c.g;
    colors[placed * 3 + 2] = c.b;
    placed++;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.16,
    map: makeSoftSparkleTexture(),
    vertexColors: true,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  return new THREE.Points(geo, mat);
}
