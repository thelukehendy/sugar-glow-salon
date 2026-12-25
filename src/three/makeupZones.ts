import { FACE_POLYGONS, PolyPoint } from '../data/facePolygons';
import { MakeupToolId } from '../types';

export type ZoneKey =
  | 'faceSkin'
  | 'eyeshadow'
  | 'eyeliner'
  | 'lips'
  | 'blush'
  | 'highlighter';

export type MakeupZoneMasks = Record<ZoneKey, HTMLCanvasElement>;

function makeMaskCanvas(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

/**
 * Trace a smooth closed polygon path using quadratic midpoint curves
 * so facial contours look silky and organic (zero jagged edges!).
 */
function traceSmoothClosedPoly(
  ctx: CanvasRenderingContext2D,
  pts: PolyPoint[],
  size: number
): void {
  if (pts.length < 3) return;
  const n = pts.length;
  const mid = (i: number): [number, number] => {
    const a = pts[i % n];
    const b = pts[(i + 1) % n];
    return [((a[0] + b[0]) * 0.5) * size, ((a[1] + b[1]) * 0.5) * size];
  };
  ctx.beginPath();
  const [sx, sy] = mid(n - 1);
  ctx.moveTo(sx, sy);
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const [mx, my] = mid(i);
    ctx.quadraticCurveTo(p[0] * size, p[1] * size, mx, my);
  }
  ctx.closePath();
}

/**
 * Trace a smooth open polyline path (for winged upper eyeliner).
 */
function traceSmoothOpenLine(
  ctx: CanvasRenderingContext2D,
  pts: PolyPoint[],
  size: number
): void {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0] * size, pts[0][1] * size);
  for (let i = 1; i < pts.length - 1; i++) {
    const cx = pts[i][0] * size;
    const cy = pts[i][1] * size;
    const nx = ((pts[i][0] + pts[i + 1][0]) * 0.5) * size;
    const ny = ((pts[i][1] + pts[i + 1][1]) * 0.5) * size;
    ctx.quadraticCurveTo(cx, cy, nx, ny);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0] * size, last[1] * size);
}

function blurCopy(src: HTMLCanvasElement, size: number, blurPx: number): HTMLCanvasElement {
  if (blurPx <= 0) return src;
  const out = makeMaskCanvas(size);
  const ctx = out.getContext('2d');
  if (!ctx) return src;
  try {
    ctx.filter = `blur(${blurPx}px)`;
    ctx.drawImage(src, 0, 0);
    ctx.filter = 'none';
  } catch {
    ctx.drawImage(src, 0, 0);
  }
  return out;
}

function punchPolys(
  target: HTMLCanvasElement,
  polys: PolyPoint[][],
  size: number,
  featherPx = 2
): void {
  const punch = makeMaskCanvas(size);
  const pCtx = punch.getContext('2d');
  if (!pCtx) return;
  pCtx.fillStyle = '#000';
  for (const poly of polys) {
    traceSmoothClosedPoly(pCtx, poly, size);
    pCtx.fill();
  }
  const softPunch = featherPx > 0 ? blurCopy(punch, size, featherPx) : punch;
  const tCtx = target.getContext('2d');
  if (!tCtx) return;
  tCtx.save();
  tCtx.globalCompositeOperation = 'destination-out';
  tCtx.drawImage(softPunch, 0, 0);
  tCtx.restore();
}

function clipByMask(target: HTMLCanvasElement, clipMask: HTMLCanvasElement): void {
  const tCtx = target.getContext('2d');
  if (!tCtx) return;
  tCtx.save();
  tCtx.globalCompositeOperation = 'destination-in';
  tCtx.drawImage(clipMask, 0, 0);
  tCtx.restore();
}

/**
 * Builds pixel-perfect, soft-feathered 1024x1024 cosmetic zone masks using
 * MediaPipe 478-point facial landmark polygons for the given character!
 * Uses clean destination-out cutouts (ZERO even-odd diagonal slash artifacts!).
 */
export function buildMakeupZoneMasks(characterId: string, size = 1024): MakeupZoneMasks {
  const fp = FACE_POLYGONS[characterId] || FACE_POLYGONS.lily;
  const scale = size / 1024;

  // 1. FACE SKIN (smooth face oval minus exact eyes & exact outer lips via destination-out)
  const faceRaw = makeMaskCanvas(size);
  const fCtx = faceRaw.getContext('2d')!;
  fCtx.fillStyle = '#fff';
  traceSmoothClosedPoly(fCtx, fp.faceOval, size);
  fCtx.fill();
  const faceSkin = blurCopy(faceRaw, size, 5 * scale);
  punchPolys(faceSkin, [fp.leftEye, fp.rightEye, fp.outerLips], size, 3 * scale);

  // 2. EYESHADOW (exact upper lid polygons, soft feathered, clipped above eye midpoint so zero under-eye halo!)
  const shadowRaw = makeMaskCanvas(size);
  const sCtx = shadowRaw.getContext('2d')!;
  sCtx.fillStyle = '#fff';
  traceSmoothClosedPoly(sCtx, fp.leftLid, size);
  sCtx.fill();
  traceSmoothClosedPoly(sCtx, fp.rightLid, size);
  sCtx.fill();
  const eyeshadow = blurCopy(shadowRaw, size, 16 * scale);
  // Clip strictly above the lower-mid eye line so blur never wraps underneath the eyes!
  const eyeBottomCutoff = Math.max(
    fp.anchors.eyeCenterY + 0.004,
    (fp.leftEye.reduce((m, p) => m + p[1], 0) / fp.leftEye.length) + 0.006
  ) * size;
  const eClip = eyeshadow.getContext('2d')!;
  eClip.save();
  eClip.globalCompositeOperation = 'destination-out';
  eClip.fillStyle = '#000';
  eClip.fillRect(0, eyeBottomCutoff, size, size - eyeBottomCutoff);
  eClip.restore();
  punchPolys(eyeshadow, [fp.leftEye, fp.rightEye, fp.leftBrow, fp.rightBrow], size, 2.5 * scale);

  // 3. EYELINER (crisp tapered upper lash line + subtle outer cat-eye flick)
  const linerRaw = makeMaskCanvas(size);
  const lCtx = linerRaw.getContext('2d')!;
  lCtx.strokeStyle = '#fff';
  lCtx.lineWidth = Math.max(4, 6.5 * scale);
  lCtx.lineCap = 'round';
  lCtx.lineJoin = 'round';
  traceSmoothOpenLine(lCtx, fp.leftLiner, size);
  lCtx.stroke();
  traceSmoothOpenLine(lCtx, fp.rightLiner, size);
  lCtx.stroke();
  const eyeliner = blurCopy(linerRaw, size, 1.6 * scale);
  punchPolys(eyeliner, [fp.leftEye, fp.rightEye], size, 1.5 * scale);

  // 4. LIPS (exact Cupid's bow + outer corners + curved lower lip)
  const lipsRaw = makeMaskCanvas(size);
  const lpCtx = lipsRaw.getContext('2d')!;
  lpCtx.fillStyle = '#fff';
  traceSmoothClosedPoly(lpCtx, fp.outerLips, size);
  lpCtx.fill();
  const lips = blurCopy(lipsRaw, size, 2.4 * scale);

  // 5. BLUSH (airbrushed rosy ovals on apples of cheeks, clipped inside faceSkin!)
  const blushRaw = makeMaskCanvas(size);
  const bCtx = blushRaw.getContext('2d')!;
  bCtx.fillStyle = '#fff';
  traceSmoothClosedPoly(bCtx, fp.leftCheek, size);
  bCtx.fill();
  traceSmoothClosedPoly(bCtx, fp.rightCheek, size);
  bCtx.fill();
  const blush = blurCopy(blushRaw, size, 38 * scale);
  clipByMask(blush, faceSkin);

  // 6. HIGHLIGHTER (delicate cheekbone gleam + slim nose bridge/tip, zero brow blobs!)
  const hlRaw = makeMaskCanvas(size);
  const hCtx = hlRaw.getContext('2d')!;
  hCtx.fillStyle = '#fff';
  for (const poly of [
    fp.leftHighlight,
    fp.rightHighlight,
    fp.noseBridgeHighlight,
    fp.noseTipHighlight,
  ]) {
    traceSmoothClosedPoly(hCtx, poly, size);
    hCtx.fill();
  }
  const highlighter = blurCopy(hlRaw, size, 20 * scale);
  clipByMask(highlighter, faceSkin);

  return { faceSkin, eyeshadow, eyeliner, lips, blush, highlighter };
}

export function getZoneForTool(
  tool: MakeupToolId,
  stayInLines: boolean
): ZoneKey {
  if (!stayInLines) return 'faceSkin';
  switch (tool) {
    case 'eyeshadow':
      return 'eyeshadow';
    case 'eyeliner':
      return 'eyeliner';
    case 'lips':
      return 'lips';
    case 'blush':
      return 'blush';
    case 'highlighter':
      return 'highlighter';
    case 'glitter':
    case 'stamp':
    case 'eraser':
    default:
      return 'faceSkin';
  }
}

function pointInPoly(u: number, v: number, poly: PolyPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isPointInsideEye(u: number, v: number, characterId: string): boolean {
  const fp = FACE_POLYGONS[characterId] || FACE_POLYGONS.lily;
  return pointInPoly(u, v, fp.leftEye) || pointInPoly(u, v, fp.rightEye);
}

export function isPointInsideFace(u: number, v: number, characterId: string): boolean {
  const fp = FACE_POLYGONS[characterId] || FACE_POLYGONS.lily;
  return pointInPoly(u, v, fp.faceOval);
}

/**
 * Draws a whisper-soft, temporary fairy shimmer outline on the active makeup zone.
 * Automatically fades away via `opacity` (0..1) so it NEVER clutters finished makeup!
 */
export function drawZoneGuide(
  ctx: CanvasRenderingContext2D,
  tool: MakeupToolId,
  characterId: string,
  opacity: number,
  size = 1024
): void {
  if (opacity <= 0.02 || tool === 'glitter' || tool === 'stamp' || tool === 'eraser') return;
  const fp = FACE_POLYGONS[characterId] || FACE_POLYGONS.lily;

  ctx.save();
  ctx.globalAlpha = Math.min(0.45, opacity * 0.45);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.lineWidth = 2.4;
  ctx.setLineDash([7, 8]);
  ctx.shadowColor = 'rgba(255, 110, 184, 0.7)';
  ctx.shadowBlur = 6;

  if (tool === 'eyeshadow') {
    traceSmoothClosedPoly(ctx, fp.leftLid, size);
    ctx.stroke();
    traceSmoothClosedPoly(ctx, fp.rightLid, size);
    ctx.stroke();
  } else if (tool === 'eyeliner') {
    traceSmoothOpenLine(ctx, fp.leftLiner, size);
    ctx.stroke();
    traceSmoothOpenLine(ctx, fp.rightLiner, size);
    ctx.stroke();
  } else if (tool === 'lips') {
    traceSmoothClosedPoly(ctx, fp.outerLips, size);
    ctx.stroke();
  } else if (tool === 'blush') {
    traceSmoothClosedPoly(ctx, fp.leftCheek, size);
    ctx.stroke();
    traceSmoothClosedPoly(ctx, fp.rightCheek, size);
    ctx.stroke();
  } else if (tool === 'highlighter') {
    traceSmoothClosedPoly(ctx, fp.leftHighlight, size);
    ctx.stroke();
    traceSmoothClosedPoly(ctx, fp.rightHighlight, size);
    ctx.stroke();
    traceSmoothClosedPoly(ctx, fp.noseBridgeHighlight, size);
    ctx.stroke();
  }

  ctx.restore();
}
