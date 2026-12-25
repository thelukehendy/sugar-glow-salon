import * as THREE from 'three';
import { AccessoryId, FaceLandmarks } from '../types';
import { CharacterFacePolygons, FaceAnchors, PolyPoint } from '../data/facePolygons';

function avgPoint(pts: PolyPoint[]): PolyPoint {
  let x = 0;
  let y = 0;
  for (const [px, py] of pts) {
    x += px;
    y += py;
  }
  return [x / Math.max(1, pts.length), y / Math.max(1, pts.length)];
}

function uvToWorld(u: number, vTop: number, planeSize = 2.4): [number, number] {
  return [(u - 0.5) * planeSize, (0.5 - vTop) * planeSize];
}

/**
 * Builds a razor-sharp flat HD Studio Vanity Mirror portrait plane mapped 1:1
 * with the portrait UVs (0..1) so faces keep 100% Pixar fidelity with zero distortion.
 */
export function buildContouredFaceGeometry(
  _landmarks: FaceLandmarks,
  _anchors?: FaceAnchors
): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(2.4, 2.4, 1, 1);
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
  rimMesh.position.z = -0.04;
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
    gem.position.set(x, y, 0.085);
    group.add(gem);
  });

  const backGeo = new THREE.BoxGeometry(2.38, 2.38, 0.06);
  const backMesh = new THREE.Mesh(backGeo, pinkCandyMat);
  backMesh.position.z = -0.14;
  group.add(backMesh);

  return group;
}

/**
 * Builds toggleable wearable accessories placed directly onto the flat HD mirror
 * using each character's exact MediaPipe anchors & eye polygons so tiaras, crowns,
 * bows, earrings, and glasses fit every age accurately!
 */
export function buildAccessoryGroups(
  anchors?: FaceAnchors,
  landmarks?: FaceLandmarks,
  facePoly?: CharacterFacePolygons
): Record<AccessoryId, THREE.Group> {
  const [, crownWorldY] = anchors ? uvToWorld(0.5, anchors.crownY) : [0, 0.56];
  const tiaraBaseY = crownWorldY - 0.01;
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

  // 1. GOLDEN PRINCESS TIARA (parametric curve so every spire welds flush into the band!)
  const tiara = new THREE.Group();
  const bandHalfW = 0.39;
  const bandPoint = (t: number) =>
    new THREE.Vector3(
      t * bandHalfW,
      tiaraBaseY + 0.055 * (1 - t * t),
      0.085 + 0.04 * (1 - t * t)
    );
  const bandCurve = new THREE.CatmullRomCurve3(
    [-1, -0.7, -0.35, 0, 0.35, 0.7, 1].map((t) => bandPoint(t))
  );
  const band = new THREE.Mesh(new THREE.TubeGeometry(bandCurve, 32, 0.026, 12, false), goldMat);
  tiara.add(band);

  const spireSpecs: Array<{ t: number; h: number; r: number; pink?: boolean }> = [
    { t: 0, h: 0.24, r: 0.052, pink: true },
    { t: -0.44, h: 0.17, r: 0.044 },
    { t: 0.44, h: 0.17, r: 0.044 },
    { t: -0.82, h: 0.11, r: 0.036 },
    { t: 0.82, h: 0.11, r: 0.036 },
  ];
  spireSpecs.forEach((sp) => {
    const base = bandPoint(sp.t);
    const tiltZ = -sp.t * 0.24;
    const holder = new THREE.Group();
    holder.position.copy(base);
    holder.rotation.z = tiltZ;

    // Sink cone base slightly inside the band tube so there is zero floating gap!
    const cone = new THREE.Mesh(new THREE.ConeGeometry(sp.r, sp.h, 12), goldMat);
    cone.position.set(0, sp.h * 0.40, 0);
    holder.add(cone);

    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(sp.pink ? 0.042 : 0.03, 0),
      sp.pink ? pinkGemMat : diamondMat
    );
    gem.position.set(0, sp.h * 0.86, 0.018);
    holder.add(gem);

    // Base jewel bead on center band
    if (sp.pink) {
      const centerBead = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 12), pinkGemMat);
      centerBead.position.set(0, 0.004, 0.028);
      holder.add(centerBead);
    }

    tiara.add(holder);
  });
  tiara.visible = false;

  // 2. CRYSTAL FAIRY FLOWER CROWN
  const flowerCrown = new THREE.Group();
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x6ee7b7, roughness: 0.45 });
  const vineCurve = new THREE.CatmullRomCurve3(
    [-1, -0.65, -0.32, 0, 0.32, 0.65, 1].map(
      (t) =>
        new THREE.Vector3(
          t * 0.41,
          tiaraBaseY + 0.07 * (1 - t * t),
          0.08 + 0.035 * (1 - t * t)
        )
    )
  );
  const vine = new THREE.Mesh(new THREE.TubeGeometry(vineCurve, 32, 0.022, 10, false), stemMat);
  flowerCrown.add(vine);

  const blossomPalette = [0xff8ed4, 0xfef08a, 0xc4b5fd, 0x7dd3fc, 0xffb3c6];
  for (let i = 0; i < 7; i++) {
    const t = -0.9 + (i / 6) * 1.8;
    const p = vineCurve.getPoint((t + 1) * 0.5);
    const flower = new THREE.Group();
    const pMat = new THREE.MeshStandardMaterial({
      color: blossomPalette[i % blossomPalette.length],
      roughness: 0.28,
      emissive: blossomPalette[i % blossomPalette.length],
      emissiveIntensity: 0.12,
    });
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), pMat);
      petal.scale.set(1, 0.65, 1);
      petal.position.set(Math.cos(a) * 0.048, Math.sin(a) * 0.048, 0);
      flower.add(petal);
    }
    const center = new THREE.Mesh(
      new THREE.SphereGeometry(0.028, 10, 10),
      i % 2 === 0 ? goldMat : diamondMat
    );
    center.position.z = 0.022;
    flower.add(center);
    flower.position.set(p.x, p.y + 0.015, p.z + 0.02);
    flowerCrown.add(flower);
  }
  flowerCrown.visible = false;

  // 3. PINK CANDY BOW (plump satin ribbon loops with center knot & gem)
  const bow = new THREE.Group();
  const bowMat = new THREE.MeshStandardMaterial({
    color: 0xff69b4,
    roughness: 0.24,
    metalness: 0.08,
    emissive: 0x5c0f38,
    emissiveIntensity: 0.16,
  });
  const bowInnerMat = new THREE.MeshStandardMaterial({
    color: 0xe64998,
    roughness: 0.3,
    metalness: 0.08,
  });
  const makeRibbonLoop = (sign: number) => {
    const g = new THREE.Group();
    const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 16), bowMat);
    lobe.scale.set(1.38, 0.78, 0.42);
    lobe.position.set(sign * 0.125, 0.015, 0);
    lobe.rotation.z = sign * -0.18;
    const pleat = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 12), bowInnerMat);
    pleat.scale.set(1.15, 0.32, 0.35);
    pleat.position.set(sign * 0.095, 0.015, 0.036);
    pleat.rotation.z = sign * -0.18;
    g.add(lobe, pleat);
    return g;
  };
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.058, 16, 14), bowMat);
  knot.scale.set(0.95, 1.08, 0.65);
  knot.position.set(0, 0.01, 0.025);
  const knotGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.028, 0), diamondMat);
  knotGem.position.set(0, 0.01, 0.068);
  bow.add(makeRibbonLoop(-1), makeRibbonLoop(1), knot, knotGem);
  bow.position.set(0.32, tiaraBaseY + 0.09, 0.11);
  bow.rotation.z = -0.28;
  bow.visible = false;

  // 4. PEARL & HEART EARRINGS (anchored flush to exact earlobes!)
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
    const stud = new THREE.Mesh(new THREE.SphereGeometry(0.038, 14, 14), pearlMat);
    const link = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.095, 8), goldMat);
    link.position.y = -0.068;
    const charm = new THREE.Mesh(new THREE.OctahedronGeometry(0.052, 0), pinkGemMat);
    charm.position.y = -0.14;
    charm.scale.set(0.95, 1.15, 0.52);
    drop.add(stud, link, charm);
    drop.position.set(x, y, 0.09);
    earrings.add(drop);
  });
  earrings.visible = false;

  // 5. CLEAR PINK CRYSTAL GLASSES (dynamically centered over each character's actual eyes!)
  const glasses = new THREE.Group();
  const fallbackY = anchors ? anchors.eyeCenterY : (landmarks?.eyesY ?? 0.44);
  const fallbackSpread = landmarks?.eyeSpreadX ?? 0.1;
  const eyeLUV: PolyPoint = facePoly?.leftEye?.length
    ? avgPoint(facePoly.leftEye)
    : [0.5 - fallbackSpread, fallbackY];
  const eyeRUV: PolyPoint = facePoly?.rightEye?.length
    ? avgPoint(facePoly.rightEye)
    : [0.5 + fallbackSpread, fallbackY];

  const [rawLX, rawLY] = uvToWorld(eyeLUV[0], eyeLUV[1]);
  const [rawRX, rawRY] = uvToWorld(eyeRUV[0], eyeRUV[1]);
  // Ensure L is negative X and R is positive X
  const [eyeLX, eyeLY, eyeRX, eyeRY] =
    rawLX <= rawRX ? [rawLX, rawLY, rawRX, rawRY] : [rawRX, rawRY, rawLX, rawLY];
  const eyeDist = Math.max(0.32, Math.hypot(eyeRX - eyeLX, eyeRY - eyeLY));
  const rimRadius = Math.max(0.115, Math.min(0.165, eyeDist * 0.34));
  const midX = (eyeLX + eyeRX) * 0.5;
  const midY = (eyeLY + eyeRY) * 0.5;
  const eyeAngle = Math.atan2(eyeRY - eyeLY, eyeRX - eyeLX);

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xffb8de,
    transparent: true,
    opacity: 0.82,
    roughness: 0.14,
    metalness: 0.15,
    emissive: 0xff80c8,
    emissiveIntensity: 0.16,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.11,
    roughness: 0.05,
    metalness: 0.2,
  });

  const glassZ = 0.095;
  [[eyeLX, eyeLY], [eyeRX, eyeRY]].forEach(([x, y]) => {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(rimRadius, 0.015, 12, 36), frameMat);
    rim.position.set(x, y, glassZ);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(rimRadius - 0.008, 32), lensMat);
    lens.position.set(x, y, glassZ - 0.004);
    glasses.add(rim, lens);
  });

  // Curved bridge connecting inner rims seamlessly
  const bridgeLen = Math.max(0.04, eyeDist - rimRadius * 1.92);
  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, bridgeLen, 10), frameMat);
  bridge.rotation.z = Math.PI / 2 + eyeAngle;
  bridge.position.set(midX, midY + rimRadius * 0.18, glassZ + 0.006);
  glasses.add(bridge);

  // Subtle translucent pink temple arms receding toward the ears
  const faceEdgeHalfW = anchors
    ? (anchors.faceRightX - anchors.faceLeftX) * 1.2
    : Math.max(eyeDist * 0.9, 0.42);
  const armLenL = Math.max(0.06, Math.abs(-faceEdgeHalfW - (eyeLX - rimRadius)));
  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.008, armLenL, 8), frameMat);
  armL.rotation.z = Math.PI / 2;
  armL.position.set(eyeLX - rimRadius - armLenL * 0.45, eyeLY + rimRadius * 0.15, glassZ - 0.02);
  glasses.add(armL);

  const armLenR = Math.max(0.06, Math.abs(faceEdgeHalfW - (eyeRX + rimRadius)));
  const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.008, armLenR, 8), frameMat);
  armR.rotation.z = Math.PI / 2;
  armR.position.set(eyeRX + rimRadius + armLenR * 0.45, eyeRY + rimRadius * 0.15, glassZ - 0.02);
  glasses.add(armR);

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
