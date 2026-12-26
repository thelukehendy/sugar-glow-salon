import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  AccessoryId,
  Character,
  FaceLayerKey,
  MakeupToolId,
  RestorableStageState,
  SerializedFaceLayers,
  StampId,
  StepId,
  ZitSpot,
} from '../types';
import { FACE_POLYGONS } from '../data/facePolygons';
import {
  buildAccessoryGroups,
  buildContouredFaceGeometry,
  buildFairyDustPoints,
  buildMirrorFrameGroup,
} from '../three/faceMeshBuilder';
import { drawStamp } from '../three/stampPainter';
import {
  buildMakeupZoneMasks,
  drawZoneGuide,
  getZoneForTool,
  isPointInsideEye,
  isPointInsideFace,
  MakeupZoneMasks,
} from '../three/makeupZones';
import { soundEngine } from '../audio/soundEngine';

export interface FaceStage3DHandle {
  undoMakeup: () => void;
  clearMakeup: () => void;
  triggerMaskRinse: () => void;
  captureSnapshot: (maxWidth?: number, quality?: number, forceFullFrame?: boolean) => string;
  exportStageState: () => Promise<RestorableStageState>;
  resetView: () => void;
  getMetrics: () => {
    cleanPct: number;
    zitsTotal: number;
    zitsCleared: number;
    maskPct: number;
    makeupStrokes: number;
  };
}

export type FocusAreaId = 'full' | 'eyes' | 'cheeks' | 'lips';

interface FaceStage3DProps {
  character: Character;
  step: StepId;
  spinMode: boolean;
  zoom: number;
  focusArea?: FocusAreaId;
  panMode?: boolean;
  onZoomChange?: (zoom: number) => void;
  brushSize: number; // 22..58 canvas px
  selectedColor: string;
  activeMakeupTool: MakeupToolId;
  stayInLines?: boolean;
  zoneIntensity?: Record<'eyeshadow' | 'eyeliner' | 'blush' | 'highlighter' | 'lips', number>;
  selectedStamp: StampId;
  selectedStampUnlocked?: boolean;
  activeMaskColor: string;
  activeMaskShimmer?: boolean;
  cleanserPower: number;
  zitToolPower: number;
  maskPhase: 'apply' | 'soak' | 'done';
  activeAccessories: Record<AccessoryId, boolean>;
  hasSupplyForStep: boolean;
  onSupplyNeeded: () => void;
  onCleanProgress: (pct: number) => void;
  onZitProgress: (cleared: number, total: number) => void;
  onMaskProgress: (pct: number) => void;
  onMakeupAction: (tool: MakeupToolId) => void;
  onSpinUsed: () => void;
  onConsumeActiveSupply: () => void;
  autoSpinShowcase?: boolean;
  readOnly?: boolean;
  initialDraft?: RestorableStageState | null;
  onStateMutated?: () => void;
}

const PERSIST_LAYER_KEYS: FaceLayerKey[] = [
  'dirt',
  'maskPaint',
  'shadowPaint',
  'linerPaint',
  'blushPaint',
  'highlightPaint',
  'lipsPaint',
  'artOverlay',
  'sparkle',
  'gloss',
];

function canvasHasAlpha(canvas: HTMLCanvasElement): boolean {
  const probe = document.createElement('canvas');
  probe.width = 64;
  probe.height = 64;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  ctx.drawImage(canvas, 0, 0, 64, 64);
  const data = ctx.getImageData(0, 0, 64, 64).data;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > 4) return true;
  }
  return false;
}

function encodeCanvasPng(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

function drawBlobToCanvas(blob: Blob, target: HTMLCanvasElement): Promise<void> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const ctx = target.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, target.width, target.height);
        ctx.drawImage(img, 0, 0, target.width, target.height);
      }
      URL.revokeObjectURL(url);
      resolve();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve();
    };
    img.src = url;
  });
}

const TEX_SIZE = 1024;
const SAMPLE_SIZE = 128;

interface UndoSnapshot {
  shadowPaint: ImageData;
  linerPaint: ImageData;
  blushPaint: ImageData;
  highlightPaint: ImageData;
  lipsPaint: ImageData;
  artOverlay: ImageData;
  sparkle: ImageData;
  gloss: ImageData;
}

export const FaceStage3D = React.forwardRef<FaceStage3DHandle, FaceStage3DProps>(
  (
    {
      character,
      step,
      spinMode,
      zoom,
      focusArea = 'full',
      panMode = false,
      onZoomChange,
      brushSize,
      selectedColor,
      activeMakeupTool,
      stayInLines = true,
      zoneIntensity = { eyeshadow: 1, eyeliner: 1, blush: 1, highlighter: 1, lips: 1 },
      selectedStamp,
      selectedStampUnlocked = true,
      activeMaskColor,
      activeMaskShimmer,
      cleanserPower,
      zitToolPower,
      maskPhase,
      activeAccessories,
      hasSupplyForStep,
      onSupplyNeeded,
      onCleanProgress,
      onZitProgress,
      onMaskProgress,
      onMakeupAction,
      onSpinUsed,
      onConsumeActiveSupply,
      autoSpinShowcase = false,
      readOnly = false,
      initialDraft = null,
      onStateMutated,
    },
    ref
  ) => {
    const shellRef = useRef<HTMLDivElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const initialDraftRef = useRef<RestorableStageState | null>(initialDraft);
    initialDraftRef.current = initialDraft;
    const [loadingPortrait, setLoadingPortrait] = useState(true);
    const [portraitError, setPortraitError] = useState<string | null>(null);
    const [retryTick, setRetryTick] = useState(0);
    const [cursorPos, setCursorPos] = useState<{ x: number; y: number; visible: boolean }>({
      x: 0,
      y: 0,
      visible: false,
    });
    const [particles, setParticles] = useState<
      Array<{ id: number; x: number; y: number; emoji: string }>
    >([]);

    const propsRef = useRef({
      step,
      spinMode,
      zoom,
      panMode,
      onZoomChange,
      brushSize,
      selectedColor,
      activeMakeupTool,
      stayInLines,
      zoneIntensity,
      selectedStamp,
      selectedStampUnlocked,
      activeMaskColor,
      activeMaskShimmer,
      cleanserPower,
      zitToolPower,
      maskPhase,
      hasSupplyForStep,
      autoSpinShowcase,
      readOnly,
      onSupplyNeeded,
      onCleanProgress,
      onZitProgress,
      onMaskProgress,
      onMakeupAction,
      onSpinUsed,
      onConsumeActiveSupply,
      onStateMutated,
    });
    useEffect(() => {
      propsRef.current = {
        step,
        spinMode,
        zoom,
        panMode,
        onZoomChange,
        brushSize,
        selectedColor,
        activeMakeupTool,
        stayInLines,
        zoneIntensity,
        selectedStamp,
        selectedStampUnlocked,
        activeMaskColor,
        activeMaskShimmer,
        cleanserPower,
        zitToolPower,
        maskPhase,
        hasSupplyForStep,
        autoSpinShowcase,
        readOnly,
        onSupplyNeeded,
        onCleanProgress,
        onZitProgress,
        onMaskProgress,
        onMakeupAction,
        onSpinUsed,
        onConsumeActiveSupply,
        onStateMutated,
      };
    });

    // Dedicated per-zone paint canvases — composited in a SINGLE soft-masked pass inside recompose()!
    const layersRef = useRef<{
      base: HTMLCanvasElement;
      dirt: HTMLCanvasElement;
      maskPaint: HTMLCanvasElement;
      shadowPaint: HTMLCanvasElement;
      linerPaint: HTMLCanvasElement;
      blushPaint: HTMLCanvasElement;
      highlightPaint: HTMLCanvasElement;
      lipsPaint: HTMLCanvasElement;
      artOverlay: HTMLCanvasElement;
      layerScratch: HTMLCanvasElement;
      sparkle: HTMLCanvasElement;
      gloss: HTMLCanvasElement;
      composite: HTMLCanvasElement;
      sample: HTMLCanvasElement;
      sampleSkin: HTMLCanvasElement;
    } | null>(null);

    const zonesRef = useRef<MakeupZoneMasks | null>(null);

    const texturesRef = useRef<{
      colorMap: THREE.CanvasTexture;
      emissiveMap: THREE.CanvasTexture;
      roughnessMap: THREE.CanvasTexture;
    } | null>(null);

    const sceneRefs = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      faceRoot: THREE.Group;
      faceMesh: THREE.Mesh;
      accessories: Record<AccessoryId, THREE.Group>;
      dust: THREE.Points;
    } | null>(null);

    const stateRef = useRef({
      yaw: 0,
      pitch: 0,
      targetYaw: 0,
      targetPitch: 0,
      panX: 0,
      panY: 0,
      targetPanX: 0,
      targetPanY: 0,
      targetZoom: 1.0,
      currentZoom: 1.0,
      baseZ: 4.4,
      pinchStartDist: 0,
      pinchStartZoom: 1,
      pinchLastMid: null as { x: number; y: number } | null,
      activePointers: new Map<number, { x: number; y: number; ts: number }>(),
      lastNativeTouchAt: 0,
      dirty: false,
      isDragging: false,
      isSpinDrag: false,
      lastPointer: { x: 0, y: 0 },
      lastUV: null as { u: number; v: number } | null,
      totalInitialDirt: 1,
      cleanPct: 0,
      maskPct: 0,
      maskGlowBoost: 0,
      zits: [] as ZitSpot[],
      makeupStrokes: 0,
      undoStack: [] as UndoSnapshot[],
      guideUntilMs: 0,
      suppressGuide: false,
      consumedSupplyForStep: {
        clean: false,
        zits: false,
        mask: false,
      },
      particleSeq: 0,
      lastParticleAt: 0,
      lastGlitterAt: 0,
      lastMetricScanAt: 0,
      rinseAnimating: false,
      rinseAlpha: 1,
      skinSamplePixels: null as Uint8ClampedArray | null,
    });

    const spawnBurst = (clientX: number, clientY: number, emoji: string, throttleMs = 110) => {
      const now = performance.now();
      if (now - stateRef.current.lastParticleAt < throttleMs) return;
      stateRef.current.lastParticleAt = now;
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const id = ++stateRef.current.particleSeq;
      setParticles((prev) => [...prev.slice(-14), { id, x, y, emoji }]);
      window.setTimeout(() => {
        setParticles((prev) => prev.filter((p) => p.id !== id));
      }, 650);
    };

    const makeCanvas = (w = TEX_SIZE, h = TEX_SIZE) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    };

    const hexToRgba = (color: string, alpha: number): string => {
      const a = Math.max(0, Math.min(1, alpha));
      const trimmed = color.trim();
      const rgbMatch = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
      if (rgbMatch) {
        return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${a})`;
      }
      let hex = trimmed.replace('#', '');
      if (hex.length === 3) {
        hex = hex
          .split('')
          .map((ch) => ch + ch)
          .join('');
      }
      if (hex.length !== 6) return `rgba(255, 130, 190, ${a})`;
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      return `rgba(${r}, ${g}, ${b}, ${a})`;
    };

    const paintDirtLayer = (ctx: CanvasRenderingContext2D, char: Character) => {
      ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
      const fp = FACE_POLYGONS[char.id];
      const cx = TEX_SIZE * 0.5;
      const cy = TEX_SIZE * (fp ? (fp.anchors.foreheadTopY + fp.anchors.chinY) * 0.5 : char.landmarks.faceCenterY);
      const rx = TEX_SIZE * (fp ? (fp.anchors.faceRightX - fp.anchors.faceLeftX) * 0.44 : char.landmarks.faceRx * 0.9);
      const ry = TEX_SIZE * (fp ? (fp.anchors.chinY - fp.anchors.foreheadTopY) * 0.42 : char.landmarks.faceRy * 0.85);

      const smudges = [
        { dx: -0.45, dy: 0.22, r: 85, c: 'rgba(176, 124, 88, 0.55)' },
        { dx: 0.44, dy: 0.18, r: 82, c: 'rgba(166, 118, 86, 0.52)' },
        { dx: -0.06, dy: -0.52, r: 92, c: 'rgba(170, 120, 90, 0.50)' },
        { dx: 0.24, dy: -0.46, r: 72, c: 'rgba(205, 132, 158, 0.45)' },
        { dx: -0.05, dy: 0.08, r: 66, c: 'rgba(162, 114, 82, 0.48)' },
        { dx: 0.04, dy: 0.54, r: 74, c: 'rgba(164, 118, 86, 0.48)' },
        { dx: -0.28, dy: 0.44, r: 62, c: 'rgba(195, 128, 160, 0.42)' },
      ];

      smudges.forEach((s) => {
        const x = cx + s.dx * rx;
        const y = cy + s.dy * ry;
        const g = ctx.createRadialGradient(x, y, 8, x, y, s.r);
        g.addColorStop(0, s.c);
        g.addColorStop(0.6, s.c.replace(/0\.\d+\)/, '0.26)'));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, s.r, 0, Math.PI * 2);
        ctx.fill();
      });

      for (let i = 0; i < 24; i++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 0.15 + Math.random() * 0.68;
        const u = (cx + Math.cos(ang) * rx * dist) / TEX_SIZE;
        const v = (cy + Math.sin(ang) * ry * dist) / TEX_SIZE;
        // Keep crumbs safely clear of both eye interiors AND upper/lower lash rims!
        if (
          isPointInsideEye(u, v, char.id) ||
          isPointInsideEye(u, v - 0.018, char.id) ||
          isPointInsideEye(u, v + 0.016, char.id) ||
          isPointInsideEye(u - 0.012, v, char.id) ||
          isPointInsideEye(u + 0.012, v, char.id)
        ) {
          continue;
        }
        if (!isPointInsideFace(u, v, char.id)) continue;
        ctx.fillStyle = i % 4 === 0 ? 'rgba(235, 120, 175, 0.7)' : 'rgba(145, 96, 68, 0.65)';
        ctx.beginPath();
        ctx.arc(u * TEX_SIZE, v * TEX_SIZE, 4 + Math.random() * 7, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const generateZits = (char: Character): ZitSpot[] => {
      const [minZ, maxZ] = char.zitCountRange;
      const count = minZ + Math.floor(Math.random() * (maxZ - minZ + 1));
      const fp = FACE_POLYGONS[char.id];
      const candidates: Array<{ u: number; v: number }> = fp
        ? [
            { u: fp.leftCheek[0][0] * 0.5 + fp.leftCheek[10][0] * 0.5, v: fp.leftCheek[0][1] },
            { u: fp.rightCheek[0][0] * 0.5 + fp.rightCheek[10][0] * 0.5, v: fp.rightCheek[0][1] },
            { u: 0.48, v: fp.anchors.foreheadTopY + 0.05 },
            { u: 0.55, v: fp.anchors.foreheadTopY + 0.065 },
            { u: 0.51, v: fp.anchors.mouthCenter[1] + (fp.anchors.chinY - fp.anchors.mouthCenter[1]) * 0.48 },
            { u: fp.anchors.noseTip[0] + 0.025, v: fp.anchors.noseTip[1] - 0.008 },
          ]
        : [
            { u: 0.5 - char.landmarks.cheekX * 0.85, v: char.landmarks.cheekY },
            { u: 0.5 + char.landmarks.cheekX * 0.85, v: char.landmarks.cheekY },
            { u: 0.48, v: char.landmarks.faceCenterY - 0.14 },
          ];

      for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
      }
      return candidates.slice(0, count).map((pt, i) => ({
        id: `zit_${i}`,
        u: pt.u + (Math.random() - 0.5) * 0.018,
        v: pt.v + (Math.random() - 0.5) * 0.014,
        radius: 15 + Math.random() * 4,
        cleared: false,
        healAnim: 0,
      }));
    };

    const measureAlphaSum = (source: HTMLCanvasElement, sample: HTMLCanvasElement): number => {
      const sctx = sample.getContext('2d');
      if (!sctx) return 0;
      sctx.clearRect(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
      sctx.drawImage(source, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
      const data = sctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
      let sum = 0;
      for (let i = 3; i < data.length; i += 4) sum += data[i];
      return sum;
    };

    const measureMaskCoverage = (
      maskPaint: HTMLCanvasElement,
      sample: HTMLCanvasElement
    ): number => {
      const skinData = stateRef.current.skinSamplePixels;
      const sctx = sample.getContext('2d');
      if (!sctx || !skinData) return 0;
      sctx.clearRect(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
      sctx.drawImage(maskPaint, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
      const data = sctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
      let inside = 0;
      let painted = 0;
      for (let i = 3; i < data.length; i += 4) {
        if (skinData[i] < 120) continue;
        inside++;
        if (data[i] > 55) painted++;
      }
      return inside ? Math.min(100, Math.round((painted / inside) * 112)) : 100;
    };

    /**
     * Draw a paint canvas masked ONCE through `zoneMask` onto `destCtx`
     * with clean blend mode & opacity — preserves soft feathered Gaussian edges!
     */
    const compositeMaskedLayer = (
      destCtx: CanvasRenderingContext2D,
      scratch: HTMLCanvasElement,
      paint: HTMLCanvasElement,
      zoneMask: HTMLCanvasElement,
      blend: GlobalCompositeOperation,
      alpha: number
    ) => {
      if (alpha <= 0.005) return;
      const sc = scratch.getContext('2d');
      if (!sc) return;
      sc.save();
      sc.globalCompositeOperation = 'source-over';
      sc.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
      sc.drawImage(paint, 0, 0);
      sc.globalCompositeOperation = 'destination-in';
      sc.drawImage(zoneMask, 0, 0);
      sc.restore();

      destCtx.save();
      destCtx.globalCompositeOperation = blend;
      destCtx.globalAlpha = alpha;
      destCtx.drawImage(scratch, 0, 0);
      destCtx.restore();
    };

    const recompose = () => {
      const layers = layersRef.current;
      const textures = texturesRef.current;
      const zones = zonesRef.current;
      if (!layers || !textures || !zones) return;

      const ctx = layers.composite.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
      // 1. Base portrait
      ctx.drawImage(layers.base, 0, 0);

      // 2. Healthy post-mask glowing skin sheen
      if (stateRef.current.maskGlowBoost > 0.01) {
        const g = ctx.createRadialGradient(
          TEX_SIZE * 0.5,
          TEX_SIZE * 0.46,
          40,
          TEX_SIZE * 0.5,
          TEX_SIZE * 0.46,
          TEX_SIZE * 0.25
        );
        g.addColorStop(0, `rgba(255, 244, 248, ${0.14 * stateRef.current.maskGlowBoost})`);
        g.addColorStop(1, 'rgba(255, 255, 255, 0)');
        const sc = layers.layerScratch.getContext('2d');
        if (sc) {
          sc.save();
          sc.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
          sc.fillStyle = g;
          sc.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
          sc.globalCompositeOperation = 'destination-in';
          sc.drawImage(zones.faceSkin, 0, 0);
          sc.restore();
          ctx.drawImage(layers.layerScratch, 0, 0);
        }
      }

      // 3. Dirt layer (Step 1)
      ctx.drawImage(layers.dirt, 0, 0);

      // 4. Cute cartoon blemishes (Step 2)
      for (const z of stateRef.current.zits) {
        if (z.cleared && z.healAnim <= 0) continue;
        const x = z.u * TEX_SIZE;
        const y = z.v * TEX_SIZE;
        const r = z.radius * (z.cleared ? 1 + (1 - z.healAnim) * 0.7 : 1);
        ctx.save();
        ctx.globalAlpha = z.cleared ? z.healAnim : 1;
        const g = ctx.createRadialGradient(x - r * 0.25, y - r * 0.25, 2, x, y, r * 1.45);
        g.addColorStop(0, z.cleared ? '#fff8b8' : '#ffd1dc');
        g.addColorStop(0.35, z.cleared ? '#fde047' : '#ff6b8a');
        g.addColorStop(0.75, z.cleared ? 'rgba(255,224,102,0.2)' : 'rgba(235, 92, 120, 0.5)');
        g.addColorStop(1, 'rgba(255, 107, 138, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r * 1.45, 0, Math.PI * 2);
        ctx.fill();
        if (!z.cleared) {
          ctx.fillStyle = 'rgba(255,255,255,0.68)';
          ctx.beginPath();
          ctx.arc(x - r * 0.22, y - r * 0.22, r * 0.22, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 5. Face mask layer (Step 3) — SINGLE-PASS masked against MediaPipe faceSkin!
      if (stateRef.current.rinseAlpha > 0.01) {
        compositeMaskedLayer(
          ctx,
          layers.layerScratch,
          layers.maskPaint,
          zones.faceSkin,
          'source-over',
          stateRef.current.rinseAlpha * 0.84
        );
      }

      // 6. Step 4 Airbrushed Per-Zone Makeup (single-pass soft feathered mask per zone!)
      const p = propsRef.current;
      const shadowZone = p.stayInLines ? zones.eyeshadow : zones.faceSkin;
      const linerZone = p.stayInLines ? zones.eyeliner : zones.faceSkin;
      const blushZone = p.stayInLines ? zones.blush : zones.faceSkin;
      const hlZone = p.stayInLines ? zones.highlighter : zones.faceSkin;
      const lipsZone = p.stayInLines ? zones.lips : zones.faceSkin;

      // Eyeshadow: vivid silky pigment clearly visible on all skin tones!
      const zInt = p.zoneIntensity;
      compositeMaskedLayer(
        ctx,
        layers.layerScratch,
        layers.shadowPaint,
        shadowZone,
        'multiply',
        Math.min(1, 0.78 * zInt.eyeshadow)
      );
      compositeMaskedLayer(
        ctx,
        layers.layerScratch,
        layers.shadowPaint,
        shadowZone,
        'source-over',
        Math.min(1, 0.62 * zInt.eyeshadow)
      );

      // Eyeliner: crisp upper lash line + delicate subtle wing
      compositeMaskedLayer(
        ctx,
        layers.layerScratch,
        layers.linerPaint,
        linerZone,
        'source-over',
        Math.min(1, 0.98 * zInt.eyeliner)
      );

      // Blush: rich soft rosy feathered apples of cheeks
      compositeMaskedLayer(
        ctx,
        layers.layerScratch,
        layers.blushPaint,
        blushZone,
        'multiply',
        Math.min(1, 0.68 * zInt.blush)
      );
      compositeMaskedLayer(
        ctx,
        layers.layerScratch,
        layers.blushPaint,
        blushZone,
        'source-over',
        Math.min(1, 0.44 * zInt.blush)
      );

      // Highlighter: luminous dewy gleam clearly visible without opaque patches!
      compositeMaskedLayer(
        ctx,
        layers.layerScratch,
        layers.highlightPaint,
        hlZone,
        'screen',
        Math.min(1, 0.68 * zInt.highlighter)
      );
      compositeMaskedLayer(
        ctx,
        layers.layerScratch,
        layers.highlightPaint,
        hlZone,
        'source-over',
        Math.min(1, 0.20 * zInt.highlighter)
      );

      // Lips: vivid glossy tint keeping lip creases & smile lines
      compositeMaskedLayer(
        ctx,
        layers.layerScratch,
        layers.lipsPaint,
        lipsZone,
        'multiply',
        Math.min(1, 0.76 * zInt.lips)
      );
      compositeMaskedLayer(
        ctx,
        layers.layerScratch,
        layers.lipsPaint,
        lipsZone,
        'source-over',
        Math.min(1, 0.56 * zInt.lips)
      );

      // Glitter & Stamps: crisp overlay clipped strictly inside faceSkin
      compositeMaskedLayer(ctx, layers.layerScratch, layers.artOverlay, zones.faceSkin, 'source-over', 1.0);

      // 7. Whisper-soft temporary fairy guide (fades out cleanly after 1.4s or when painting!)
      const nowMs = performance.now();
      if (
        p.step === 'makeup' &&
        p.stayInLines &&
        !p.spinMode &&
        !p.readOnly &&
        !stateRef.current.suppressGuide &&
        nowMs < stateRef.current.guideUntilMs
      ) {
        const remain = (stateRef.current.guideUntilMs - nowMs) / 500;
        const fade = Math.max(0, Math.min(1, remain));
        drawZoneGuide(ctx, p.activeMakeupTool, character.id, fade, TEX_SIZE);
      }

      textures.colorMap.needsUpdate = true;
      textures.emissiveMap.needsUpdate = true;
      textures.roughnessMap.needsUpdate = true;
      stateRef.current.dirty = false;
    };

    const pushUndoSnapshot = () => {
      const l = layersRef.current;
      if (!l) return;
      const snap: UndoSnapshot = {
        shadowPaint: l.shadowPaint.getContext('2d')!.getImageData(0, 0, TEX_SIZE, TEX_SIZE),
        linerPaint: l.linerPaint.getContext('2d')!.getImageData(0, 0, TEX_SIZE, TEX_SIZE),
        blushPaint: l.blushPaint.getContext('2d')!.getImageData(0, 0, TEX_SIZE, TEX_SIZE),
        highlightPaint: l.highlightPaint.getContext('2d')!.getImageData(0, 0, TEX_SIZE, TEX_SIZE),
        lipsPaint: l.lipsPaint.getContext('2d')!.getImageData(0, 0, TEX_SIZE, TEX_SIZE),
        artOverlay: l.artOverlay.getContext('2d')!.getImageData(0, 0, TEX_SIZE, TEX_SIZE),
        sparkle: l.sparkle.getContext('2d')!.getImageData(0, 0, TEX_SIZE, TEX_SIZE),
        gloss: l.gloss.getContext('2d')!.getImageData(0, 0, TEX_SIZE, TEX_SIZE),
      };
      const stack = stateRef.current.undoStack;
      stack.push(snap);
      if (stack.length > 14) stack.shift();
    };

    const applyAtUV = (u: number, v: number, isClickStart: boolean, clientX: number, clientY: number) => {
      const p = propsRef.current;
      const layers = layersRef.current;
      const zones = zonesRef.current;
      if (!layers || !zones || p.readOnly) return;

      const x = u * TEX_SIZE;
      const y = v * TEX_SIZE;

      if (p.step === 'clean') {
        if (!p.hasSupplyForStep && !stateRef.current.consumedSupplyForStep.clean) {
          p.onSupplyNeeded();
          return;
        }
        if (!stateRef.current.consumedSupplyForStep.clean) {
          stateRef.current.consumedSupplyForStep.clean = true;
          p.onConsumeActiveSupply();
        }

        const ctx = layers.dirt.getContext('2d');
        if (!ctx) return;
        const r = Math.max(76, p.brushSize * 2.15 * p.cleanserPower);
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(0.58, 'rgba(0,0,0,1)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        soundEngine.playBubble();
        spawnBurst(clientX, clientY, '🫧', 120);
        stateRef.current.dirty = true;

        const now = performance.now();
        if (now - stateRef.current.lastMetricScanAt > 140 || isClickStart) {
          stateRef.current.lastMetricScanAt = now;
          const remaining = measureAlphaSum(layers.dirt, layers.sample);
          let pct = Math.min(
            100,
            Math.max(0, Math.round((1 - remaining / Math.max(1, stateRef.current.totalInitialDirt)) * 118))
          );
          if (pct >= 94) {
            ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
            pct = 100;
          }
          if (pct > stateRef.current.cleanPct) {
            stateRef.current.cleanPct = pct;
            p.onCleanProgress(pct);
          }
        }
        return;
      }

      if (p.step === 'zits') {
        const hitRadius = (52 * p.zitToolPower) / TEX_SIZE;
        let clearedAny = false;
        for (const z of stateRef.current.zits) {
          if (z.cleared) continue;
          const d = Math.hypot(u - z.u, v - z.v);
          if (d <= hitRadius + z.radius / TEX_SIZE) {
            if (!p.hasSupplyForStep && !stateRef.current.consumedSupplyForStep.zits) {
              p.onSupplyNeeded();
              return;
            }
            if (!stateRef.current.consumedSupplyForStep.zits) {
              stateRef.current.consumedSupplyForStep.zits = true;
              p.onConsumeActiveSupply();
            }
            z.cleared = true;
            z.healAnim = 1.0;
            clearedAny = true;
            soundEngine.playZitPop();
            spawnBurst(clientX, clientY, '⭐', 40);
          }
        }
        if (clearedAny) {
          const clearedCount = stateRef.current.zits.filter((z) => z.cleared).length;
          p.onZitProgress(clearedCount, stateRef.current.zits.length);
          stateRef.current.dirty = true;
        }
        return;
      }

      if (p.step === 'mask') {
        if (p.maskPhase !== 'apply') return;
        if (!p.hasSupplyForStep && !stateRef.current.consumedSupplyForStep.mask) {
          p.onSupplyNeeded();
          return;
        }
        if (!stateRef.current.consumedSupplyForStep.mask) {
          stateRef.current.consumedSupplyForStep.mask = true;
          p.onConsumeActiveSupply();
        }

        const ctx = layers.maskPaint.getContext('2d');
        if (!ctx) return;
        // Uniform smooth creamy coat — solid inner core eliminates zebra/scanline striping!
        const r = Math.max(66, p.brushSize * 1.85);
        const solidColor = p.activeMaskColor.replace(/rgba?\(([^)]+),\s*[\d.]+\)/, 'rgb($1)');
        ctx.save();
        ctx.globalAlpha = 1.0;
        const g = ctx.createRadialGradient(x, y, r * 0.72, x, y, r);
        g.addColorStop(0, hexToRgba(solidColor, 1));
        g.addColorStop(0.84, hexToRgba(solidColor, 1));
        g.addColorStop(1, hexToRgba(solidColor, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();

        if (p.activeMaskShimmer && Math.random() > 0.58) {
          ctx.globalAlpha = 0.85;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(
            x + (Math.random() - 0.5) * r * 0.8,
            y + (Math.random() - 0.5) * r * 0.8,
            2 + Math.random() * 3,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
        ctx.restore();

        soundEngine.playBrush();
        spawnBurst(clientX, clientY, '✨', 150);
        stateRef.current.dirty = true;

        const now = performance.now();
        if (now - stateRef.current.lastMetricScanAt > 170 || isClickStart) {
          stateRef.current.lastMetricScanAt = now;
          const pct = measureMaskCoverage(layers.maskPaint, layers.sample);
          if (pct > stateRef.current.maskPct) {
            stateRef.current.maskPct = pct;
            // Smooth out final coat once nearly full so it looks like silky frosting!
            if (pct >= 90) {
              ctx.save();
              ctx.globalAlpha = 1.0;
              ctx.fillStyle = solidColor;
              ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
              ctx.restore();
            }
            p.onMaskProgress(pct);
          }
        }
        return;
      }

      if (p.step === 'makeup') {
        // Hide the temporary guide smoothly the moment the player starts painting!
        stateRef.current.guideUntilMs = 0;

        const tool = p.activeMakeupTool;
        const sCtx = layers.sparkle.getContext('2d')!;
        const gCtx = layers.gloss.getContext('2d')!;

        if (tool === 'stamp') {
          if (!isClickStart) return;
          // Strict lock guard so locked stamps (e.g. Heart Gem when unowned) can NEVER be stamped!
          if (!p.selectedStampUnlocked) {
            p.onSupplyNeeded();
            return;
          }
          if (isPointInsideEye(u, v, character.id) || !isPointInsideFace(u, v, character.id)) {
            return;
          }
          pushUndoSnapshot();
          const aCtx = layers.artOverlay.getContext('2d')!;
          drawStamp(
            aCtx,
            sCtx,
            gCtx,
            p.selectedStamp,
            x,
            y,
            p.brushSize * 1.1,
            p.selectedColor
          );
          soundEngine.playGemPlace();
          spawnBurst(clientX, clientY, '💎', 20);
          stateRef.current.makeupStrokes += 1;
          stateRef.current.dirty = true;
          p.onMakeupAction(tool);
          return;
        }

        if (isClickStart) {
          pushUndoSnapshot();
          stateRef.current.makeupStrokes += 1;
          p.onMakeupAction(tool);
        }

        if (tool === 'eraser') {
          const allPaint = [
            layers.shadowPaint,
            layers.linerPaint,
            layers.blushPaint,
            layers.highlightPaint,
            layers.lipsPaint,
            layers.artOverlay,
            layers.sparkle,
          ];
          const r = p.brushSize * 0.95;
          allPaint.forEach((cv) => {
            const c = cv.getContext('2d')!;
            c.save();
            c.globalCompositeOperation = 'destination-out';
            const g = c.createRadialGradient(x, y, 2, x, y, r);
            g.addColorStop(0, 'rgba(0,0,0,0.96)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            c.fillStyle = g;
            c.beginPath();
            c.arc(x, y, r, 0, Math.PI * 2);
            c.fill();
            c.restore();
          });
          gCtx.save();
          const rg = gCtx.createRadialGradient(x, y, 2, x, y, r);
          rg.addColorStop(0, '#c8c8c8');
          rg.addColorStop(1, 'rgba(200,200,200,0)');
          gCtx.fillStyle = rg;
          gCtx.beginPath();
          gCtx.arc(x, y, r, 0, Math.PI * 2);
          gCtx.fill();
          gCtx.restore();
          stateRef.current.dirty = true;
          return;
        }

        const paintSoftDab = (canvas: HTMLCanvasElement, radius: number, alpha: number) => {
          const c = canvas.getContext('2d')!;
          c.save();
          c.globalAlpha = alpha;
          // Use SAME RGB with zero alpha at the outer stop so overlapping strokes
          // NEVER create pale/white halo rings or crease lines!
          const g = c.createRadialGradient(x, y, 0, x, y, radius);
          g.addColorStop(0, hexToRgba(p.selectedColor, 1));
          g.addColorStop(0.42, hexToRgba(p.selectedColor, 0.78));
          g.addColorStop(0.76, hexToRgba(p.selectedColor, 0.24));
          g.addColorStop(1, hexToRgba(p.selectedColor, 0));
          c.fillStyle = g;
          c.beginPath();
          c.arc(x, y, radius, 0, Math.PI * 2);
          c.fill();
          c.restore();
        };

        if (tool === 'eyeshadow') {
          paintSoftDab(layers.shadowPaint, p.brushSize * 1.35, Math.min(0.95, 0.82 * p.zoneIntensity.eyeshadow));
          soundEngine.playBrush();
        } else if (tool === 'eyeliner') {
          const c = layers.linerPaint.getContext('2d')!;
          c.save();
          c.globalAlpha = Math.min(1, 0.96 * p.zoneIntensity.eyeliner);
          c.fillStyle = p.selectedColor;
          c.beginPath();
          c.arc(x, y, Math.max(9, p.brushSize * 0.48), 0, Math.PI * 2);
          c.fill();
          c.restore();
          soundEngine.playBrush();
        } else if (tool === 'blush') {
          paintSoftDab(layers.blushPaint, p.brushSize * 1.9, Math.min(0.92, 0.76 * p.zoneIntensity.blush));
          soundEngine.playBrush();
        } else if (tool === 'highlighter') {
          const c = layers.highlightPaint.getContext('2d')!;
          const r = p.brushSize * 1.5;
          c.save();
          c.globalAlpha = Math.min(0.95, 0.84 * p.zoneIntensity.highlighter);
          const g = c.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, 'rgba(255, 250, 240, 0.95)');
          g.addColorStop(0.45, hexToRgba(p.selectedColor, 0.72));
          g.addColorStop(0.78, hexToRgba(p.selectedColor, 0.22));
          g.addColorStop(1, hexToRgba(p.selectedColor, 0));
          c.fillStyle = g;
          c.beginPath();
          c.arc(x, y, r, 0, Math.PI * 2);
          c.fill();
          c.restore();
          soundEngine.playBrush();
        } else if (tool === 'lips') {
          paintSoftDab(layers.lipsPaint, p.brushSize * 1.05, Math.min(0.95, 0.86 * p.zoneIntensity.lips));
          // Glossy wet shine clipped to lips zone!
          const lZone = zones[getZoneForTool('lips', p.stayInLines)];
          const sc = layers.layerScratch.getContext('2d')!;
          sc.save();
          sc.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
          sc.fillStyle = '#141414';
          sc.beginPath();
          sc.arc(x, y, p.brushSize * 0.95, 0, Math.PI * 2);
          sc.fill();
          sc.globalCompositeOperation = 'destination-in';
          sc.drawImage(lZone, 0, 0);
          sc.restore();
          gCtx.drawImage(layers.layerScratch, 0, 0);
          soundEngine.playBrush();
        } else if (tool === 'glitter') {
          // Throttle delicate fairy dust so dragging sprinkles magic instead of opaque white snow!
          const nowG = performance.now();
          if (!isClickStart && nowG - stateRef.current.lastGlitterAt < 85) return;
          stateRef.current.lastGlitterAt = nowG;
          const aCtx = layers.artOverlay.getContext('2d')!;
          const count = isClickStart ? 3 : 2;
          for (let i = 0; i < count; i++) {
            const ang = Math.random() * Math.PI * 2;
            const dist = Math.random() * p.brushSize * 0.95;
            const gx = x + Math.cos(ang) * dist;
            const gy = y + Math.sin(ang) * dist;
            if (isPointInsideEye(gx / TEX_SIZE, gy / TEX_SIZE, character.id)) continue;
            const sr = 2.0 + Math.random() * 2.8;
            [aCtx, sCtx].forEach((ctx) => {
              ctx.save();
              ctx.translate(gx, gy);
              ctx.globalAlpha = 0.85;
              ctx.fillStyle = i === 0 ? '#ffffff' : p.selectedColor;
              ctx.beginPath();
              for (let k = 0; k < 8; k++) {
                const rad = k % 2 === 0 ? sr * 1.5 : sr * 0.38;
                const a = (k * Math.PI) / 4;
                if (k === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
                else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
              }
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            });
          }
          soundEngine.playGemPlace();
          spawnBurst(clientX, clientY, '✨', 140);
        }

        stateRef.current.dirty = true;
      }
    };

    useImperativeHandle(ref, () => ({
      undoMakeup: () => {
        const l = layersRef.current;
        const snap = stateRef.current.undoStack.pop();
        if (!l || !snap) return;
        l.shadowPaint.getContext('2d')!.putImageData(snap.shadowPaint, 0, 0);
        l.linerPaint.getContext('2d')!.putImageData(snap.linerPaint, 0, 0);
        l.blushPaint.getContext('2d')!.putImageData(snap.blushPaint, 0, 0);
        l.highlightPaint.getContext('2d')!.putImageData(snap.highlightPaint, 0, 0);
        l.lipsPaint.getContext('2d')!.putImageData(snap.lipsPaint, 0, 0);
        l.artOverlay.getContext('2d')!.putImageData(snap.artOverlay, 0, 0);
        l.sparkle.getContext('2d')!.putImageData(snap.sparkle, 0, 0);
        l.gloss.getContext('2d')!.putImageData(snap.gloss, 0, 0);
        soundEngine.playPop(0.85);
        stateRef.current.dirty = true;
        propsRef.current.onStateMutated?.();
      },
      clearMakeup: () => {
        const l = layersRef.current;
        if (!l) return;
        pushUndoSnapshot();
        [
          l.shadowPaint,
          l.linerPaint,
          l.blushPaint,
          l.highlightPaint,
          l.lipsPaint,
          l.artOverlay,
          l.sparkle,
        ].forEach((cv) => cv.getContext('2d')?.clearRect(0, 0, TEX_SIZE, TEX_SIZE));
        const gCtx = l.gloss.getContext('2d');
        if (gCtx) {
          gCtx.fillStyle = '#c8c8c8';
          gCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
        }
        soundEngine.playPop(0.75);
        stateRef.current.dirty = true;
        propsRef.current.onStateMutated?.();
      },
      triggerMaskRinse: () => {
        stateRef.current.rinseAnimating = true;
        stateRef.current.rinseAlpha = 1;
        stateRef.current.maskGlowBoost = 1;
        soundEngine.playStepFanfare();
        propsRef.current.onStateMutated?.();
      },
      resetView: () => {
        stateRef.current.targetYaw = 0;
        stateRef.current.targetPitch = 0;
        stateRef.current.targetPanX = 0;
        stateRef.current.targetPanY = 0;
        stateRef.current.targetZoom = 1.0;
      },
      captureSnapshot: (maxWidth = 640, quality = 0.85, forceFullFrame = false) => {
        const refs = sceneRefs.current;
        if (!refs) return '';
        const prevPos = refs.camera.position.clone();
        const prevQuat = refs.camera.quaternion.clone();
        if (forceFullFrame) {
          refs.camera.position.set(0, 0, stateRef.current.baseZ);
          refs.camera.lookAt(0, 0, 0);
          refs.camera.updateMatrixWorld();
        }
        stateRef.current.suppressGuide = true;
        recompose();
        refs.renderer.render(refs.scene, refs.camera);
        const src = refs.renderer.domElement;
        const out = document.createElement('canvas');
        const ratio = src.height / Math.max(1, src.width);
        out.width = maxWidth;
        out.height = Math.round(maxWidth * ratio);
        const ctx = out.getContext('2d');
        if (ctx) {
          const bg = ctx.createLinearGradient(0, 0, out.width, out.height);
          bg.addColorStop(0, '#ffd6ec');
          bg.addColorStop(0.5, '#fff0fa');
          bg.addColorStop(1, '#d8f4ff');
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, out.width, out.height);
          ctx.drawImage(src, 0, 0, out.width, out.height);
        }
        if (forceFullFrame) {
          refs.camera.position.copy(prevPos);
          refs.camera.quaternion.copy(prevQuat);
          refs.camera.updateMatrixWorld();
        }
        stateRef.current.suppressGuide = false;
        recompose();
        return ctx ? out.toDataURL('image/jpeg', quality) : '';
      },
      exportStageState: async (): Promise<RestorableStageState> => {
        const l = layersRef.current;
        const st = stateRef.current;
        const layers: SerializedFaceLayers = {};
        if (l) {
          const hasLipsOrArt = canvasHasAlpha(l.lipsPaint) || canvasHasAlpha(l.artOverlay);
          for (const key of PERSIST_LAYER_KEYS) {
            if (key === 'gloss') {
              layers[key] = hasLipsOrArt ? await encodeCanvasPng(l.gloss) : null;
            } else {
              layers[key] = canvasHasAlpha(l[key]) ? await encodeCanvasPng(l[key]) : null;
            }
          }
        }
        return {
          layers,
          cleanPct: st.cleanPct,
          maskPct: st.maskPct,
          maskGlowBoost: st.maskGlowBoost,
          rinseAlpha: st.rinseAlpha,
          zits: st.zits.map((z) => ({ ...z })),
          makeupStrokes: st.makeupStrokes,
          consumedSupplyForStep: { ...st.consumedSupplyForStep },
        };
      },
      getMetrics: () => ({
        cleanPct: stateRef.current.cleanPct,
        zitsTotal: stateRef.current.zits.length,
        zitsCleared: stateRef.current.zits.filter((z) => z.cleared).length,
        maskPct: stateRef.current.maskPct,
        makeupStrokes: stateRef.current.makeupStrokes,
      }),
    }));

    // Initialize Three.js Scene + Canvases ONCE per character
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      let cancelled = false;
      setLoadingPortrait(true);
      setPortraitError(null);

      const base = makeCanvas();
      const dirt = makeCanvas();
      const maskPaint = makeCanvas();
      const shadowPaint = makeCanvas();
      const linerPaint = makeCanvas();
      const blushPaint = makeCanvas();
      const highlightPaint = makeCanvas();
      const lipsPaint = makeCanvas();
      const artOverlay = makeCanvas();
      const layerScratch = makeCanvas();
      const sparkle = makeCanvas();
      const gloss = makeCanvas();
      const composite = makeCanvas();
      const sample = makeCanvas(SAMPLE_SIZE, SAMPLE_SIZE);
      const sampleSkin = makeCanvas(SAMPLE_SIZE, SAMPLE_SIZE);

      // Build MediaPipe pixel-perfect soft-feathered zone masks!
      const zones = buildMakeupZoneMasks(character.id, TEX_SIZE);
      zonesRef.current = zones;

      // Downsample faceSkin once for fast accurate Step 3 coverage measurement
      const skCtx = sampleSkin.getContext('2d');
      if (skCtx) {
        skCtx.drawImage(zones.faceSkin, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
        stateRef.current.skinSamplePixels = skCtx.getImageData(
          0,
          0,
          SAMPLE_SIZE,
          SAMPLE_SIZE
        ).data;
      }

      // Pre-fill base/composite with pastel peach so mesh never flashes black
      [base, composite].forEach((cv) => {
        const c = cv.getContext('2d');
        if (c) {
          c.fillStyle = '#fce6df';
          c.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
        }
      });

      const gCtx = gloss.getContext('2d');
      if (gCtx) {
        gCtx.fillStyle = '#c8c8c8';
        gCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
      }

      layersRef.current = {
        base,
        dirt,
        maskPaint,
        shadowPaint,
        linerPaint,
        blushPaint,
        highlightPaint,
        lipsPaint,
        artOverlay,
        layerScratch,
        sparkle,
        gloss,
        composite,
        sample,
        sampleSkin,
      };

      stateRef.current.yaw = 0;
      stateRef.current.pitch = 0;
      stateRef.current.targetYaw = 0;
      stateRef.current.targetPitch = 0;
      stateRef.current.cleanPct = 0;
      stateRef.current.maskPct = 0;
      stateRef.current.maskGlowBoost = 0;
      stateRef.current.rinseAlpha = 1;
      stateRef.current.rinseAnimating = false;
      stateRef.current.makeupStrokes = 0;
      stateRef.current.undoStack = [];
      stateRef.current.consumedSupplyForStep = { clean: false, zits: false, mask: false };

      const width = container.clientWidth || 560;
      const height = container.clientHeight || 560;

      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      // updateStyle=false prevents stamping inline pixel dimensions that push flex/grid siblings offscreen!
      renderer.setSize(width, height, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const halfTan = Math.tan(THREE.MathUtils.degToRad(34 * 0.5));
      const computeBaseZ = (w: number, h: number) => {
        const aspect = w / Math.max(1, h);
        // Fit the 2.52-wide mirror tightly across both mobile portrait & desktop!
        const zV = 1.32 / halfTan;
        const zH = 1.30 / (halfTan * Math.max(0.45, aspect));
        return Math.max(zV, zH);
      };
      stateRef.current.baseZ = computeBaseZ(width, height);
      stateRef.current.currentZoom = 1.0;
      stateRef.current.targetZoom = propsRef.current.zoom || 1.0;
      stateRef.current.panX = 0;
      stateRef.current.panY = 0;
      stateRef.current.targetPanX = 0;
      stateRef.current.targetPanY = 0;

      const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 30);
      camera.position.set(0, 0, stateRef.current.baseZ);

      scene.add(new THREE.AmbientLight(0xfff5fb, 1.32));
      const keyLight = new THREE.DirectionalLight(0xfff7ee, 1.55);
      keyLight.position.set(2.4, 2.8, 4.5);
      scene.add(keyLight);

      const rimPink = new THREE.DirectionalLight(0xff9ad5, 0.85);
      rimPink.position.set(-3.2, 1.0, 2.2);
      scene.add(rimPink);

      const rimMint = new THREE.DirectionalLight(0x9eeeff, 0.65);
      rimMint.position.set(3.2, -1.6, 2.0);
      scene.add(rimMint);

      const faceRoot = new THREE.Group();
      scene.add(faceRoot);

      const colorMap = new THREE.CanvasTexture(composite);
      colorMap.colorSpace = THREE.SRGBColorSpace;
      colorMap.anisotropy = 4;

      const emissiveMap = new THREE.CanvasTexture(sparkle);
      emissiveMap.colorSpace = THREE.SRGBColorSpace;

      const roughnessMap = new THREE.CanvasTexture(gloss);
      texturesRef.current = { colorMap, emissiveMap, roughnessMap };

      const facePoly = FACE_POLYGONS[character.id];
      const anchors = facePoly?.anchors;
      const faceGeo = buildContouredFaceGeometry(character.landmarks, anchors);
      const faceMat = new THREE.MeshStandardMaterial({
        map: colorMap,
        emissiveMap,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.65,
        roughnessMap,
        roughness: 1.0,
        metalness: 0.04,
      });
      const faceMesh = new THREE.Mesh(faceGeo, faceMat);
      faceRoot.add(faceMesh);

      faceRoot.add(buildMirrorFrameGroup());

      const accessories = buildAccessoryGroups(anchors, character.landmarks, facePoly);
      Object.values(accessories).forEach((grp) => faceRoot.add(grp));

      const dust = buildFairyDustPoints();
      scene.add(dust);

      sceneRefs.current = {
        renderer,
        scene,
        camera,
        faceRoot,
        faceMesh,
        accessories,
        dust,
      };

      // Load portrait image (skip crossOrigin for same-origin URLs so cached portraits load instantaneously)
      const img = new Image();
      if (character.portraitUrl.startsWith('http')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = async () => {
        if (cancelled) return;
        const bCtx = base.getContext('2d');
        if (bCtx) {
          bCtx.fillStyle = '#fce6df';
          bCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
          bCtx.drawImage(img, 0, 0, TEX_SIZE, TEX_SIZE);
        }

        const draft = initialDraftRef.current;
        if (draft) {
          const canvasMap: Record<FaceLayerKey, HTMLCanvasElement> = {
            dirt,
            maskPaint,
            shadowPaint,
            linerPaint,
            blushPaint,
            highlightPaint,
            lipsPaint,
            artOverlay,
            sparkle,
            gloss,
          };
          const decodeJobs: Promise<void>[] = [];
          for (const key of PERSIST_LAYER_KEYS) {
            const blob = draft.layers[key];
            if (blob) {
              decodeJobs.push(drawBlobToCanvas(blob, canvasMap[key]));
            }
          }
          await Promise.all(decodeJobs);
          if (cancelled) return;

          const st = stateRef.current;
          st.cleanPct = draft.cleanPct;
          st.maskPct = draft.maskPct;
          st.maskGlowBoost = draft.maskGlowBoost;
          st.rinseAlpha = draft.rinseAlpha;
          st.rinseAnimating = false;
          st.makeupStrokes = draft.makeupStrokes;
          st.consumedSupplyForStep = { ...draft.consumedSupplyForStep };
          const restoredZits = (draft.zits || []).map((z) => ({ ...z }));
          st.zits = restoredZits;

          if (draft.layers.dirt) {
            const rem = measureAlphaSum(dirt, sample);
            const approxRatio = Math.max(0.08, 1 - draft.cleanPct / 118);
            st.totalInitialDirt = rem > 0 ? Math.max(rem / approxRatio, rem) : 1;
          } else {
            st.totalInitialDirt = 1;
          }

          const cleared = restoredZits.filter((z) => z.cleared).length;
          propsRef.current.onCleanProgress(draft.cleanPct);
          propsRef.current.onZitProgress(cleared, restoredZits.length);
          propsRef.current.onMaskProgress(draft.maskPct);
        } else {
          const dCtx = dirt.getContext('2d');
          if (dCtx) {
            paintDirtLayer(dCtx, character);
            stateRef.current.totalInitialDirt = measureAlphaSum(dirt, sample);
          }
          const zits = generateZits(character);
          stateRef.current.zits = zits;
          propsRef.current.onZitProgress(0, zits.length);
        }

        stateRef.current.dirty = true;
        recompose();
        setPortraitError(null);
        setLoadingPortrait(false);
      };
      img.onerror = () => {
        if (cancelled) return;
        setLoadingPortrait(false);
        setPortraitError(`Could not load ${character.name}'s portrait. Please tap Retry!`);
      };
      img.src = character.portraitUrl;

      const ro = new ResizeObserver(() => {
        const w = Math.max(120, container.clientWidth);
        const h = Math.max(120, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        stateRef.current.baseZ = computeBaseZ(w, h);
        renderer.setSize(w, h, false);
      });
      ro.observe(container);

      let rafId = 0;
      const clock = new THREE.Clock();
      const animate = () => {
        rafId = requestAnimationFrame(animate);
        const dt = Math.min(0.05, clock.getDelta());
        const t = clock.elapsedTime;
        const nowMs = performance.now();

        const st = stateRef.current;
        const desiredZ = Math.max(1.0, Math.min(2.6, propsRef.current.zoom));
        st.targetZoom = desiredZ;
        st.currentZoom += (st.targetZoom - st.currentZoom) * 0.18;
        const maxPan = Math.max(0, 1.15 * (1 - 1 / st.currentZoom));
        st.targetPanX = Math.max(-maxPan, Math.min(maxPan, st.targetPanX));
        st.targetPanY = Math.max(-maxPan, Math.min(maxPan, st.targetPanY));
        st.panX += (st.targetPanX - st.panX) * 0.18;
        st.panY += (st.targetPanY - st.panY) * 0.18;

        camera.position.x = st.panX;
        camera.position.y = st.panY;
        camera.position.z = st.baseZ / st.currentZoom;
        camera.lookAt(st.panX, st.panY, 0);

        // Keep HD Studio Vanity Mirror flat at (0, 0, 0) for zero face distortion;
        // shimmer the key light subtly so glitter, lip gloss & tiara gems twinkle!
        faceRoot.rotation.set(0, 0, 0);
        faceRoot.position.y = 0;
        keyLight.position.x = 2.0 + Math.sin(t * 1.1) * 0.85;
        keyLight.position.y = 2.5 + Math.cos(t * 0.8) * 0.45;

        dust.rotation.y = Math.sin(t * 0.12) * 0.08;
        dust.position.y = Math.sin(t * 0.65) * 0.06;

        let animNeedsRecompose = false;
        for (const z of stateRef.current.zits) {
          if (z.cleared && z.healAnim > 0) {
            z.healAnim = Math.max(0, z.healAnim - dt * 2.4);
            animNeedsRecompose = true;
          }
        }

        if (stateRef.current.rinseAnimating) {
          stateRef.current.rinseAlpha = Math.max(0, stateRef.current.rinseAlpha - dt * 1.15);
          animNeedsRecompose = true;
          if (stateRef.current.rinseAlpha <= 0) {
            stateRef.current.rinseAnimating = false;
          }
        }

        // Smooth fade-out of the temporary makeup guide
        if (
          propsRef.current.step === 'makeup' &&
          propsRef.current.stayInLines &&
          nowMs < stateRef.current.guideUntilMs + 120
        ) {
          animNeedsRecompose = true;
        }

        if (stateRef.current.dirty || animNeedsRecompose) {
          recompose();
        }

        renderer.render(scene, camera);
      };
      animate();

      return () => {
        cancelled = true;
        cancelAnimationFrame(rafId);
        ro.disconnect();
        renderer.dispose();
        faceGeo.dispose();
        faceMat.dispose();
        colorMap.dispose();
        emissiveMap.dispose();
        roughnessMap.dispose();
      };
    }, [character.id, retryTick]);

    useEffect(() => {
      const refs = sceneRefs.current;
      if (!refs) return;
      (Object.keys(refs.accessories) as AccessoryId[]).forEach((accId) => {
        refs.accessories[accId].visible = Boolean(activeAccessories[accId]);
      });
      // Tuck plump Pink Bow cleanly on upper-right side hair when worn with the Golden Tiara
      // so there is zero overlap with the tiara's rightmost pearl spike!
      const bow = refs.accessories.bow;
      if (bow.userData.baseX === undefined) {
        bow.userData.baseX = bow.position.x;
        bow.userData.baseY = bow.position.y;
        bow.userData.baseRotZ = bow.rotation.z;
      }
      if (activeAccessories.tiara && activeAccessories.bow) {
        bow.position.x = (bow.userData.baseX as number) + 0.17;
        bow.position.y = (bow.userData.baseY as number) - 0.11;
        bow.rotation.z = -0.62;
        bow.scale.setScalar(0.84);
      } else {
        bow.position.x = bow.userData.baseX as number;
        bow.position.y = bow.userData.baseY as number;
        bow.rotation.z = bow.userData.baseRotZ as number;
        bow.scale.setScalar(1.0);
      }
    }, [activeAccessories]);

    useEffect(() => {
      if (step === 'makeup' && maskPhase === 'done' && stateRef.current.rinseAlpha > 0) {
        stateRef.current.rinseAnimating = false;
        stateRef.current.rinseAlpha = 0;
        stateRef.current.dirty = true;
      }
    }, [step, maskPhase]);

    // Show whisper-soft dotted guide briefly (1.4s) when switching tools; refresh live on strength changes!
    useEffect(() => {
      if (step === 'makeup' && stayInLines && !spinMode && !readOnly) {
        stateRef.current.guideUntilMs = performance.now() + 1400;
      } else {
        stateRef.current.guideUntilMs = 0;
      }
      stateRef.current.dirty = true;
    }, [step, activeMakeupTool, stayInLines, spinMode, readOnly]);

    useEffect(() => {
      stateRef.current.dirty = true;
    }, [zoneIntensity]);

    // Apply MediaPipe-targeted camera framing whenever focusArea preset changes
    useEffect(() => {
      const anchors = FACE_POLYGONS[character.id]?.anchors;
      const eyeY = anchors ? anchors.eyeCenterY : character.landmarks.eyesY;
      const mouthY = anchors ? anchors.mouthCenter[1] : character.landmarks.mouthY;
      const cheekY = (eyeY + mouthY) * 0.52;

      if (focusArea === 'full') {
        stateRef.current.targetPanX = 0;
        stateRef.current.targetPanY = 0;
        propsRef.current.onZoomChange?.(1.0);
      } else if (focusArea === 'eyes') {
        stateRef.current.targetPanX = 0;
        stateRef.current.targetPanY = (0.5 - eyeY) * 2.4;
        propsRef.current.onZoomChange?.(2.05);
      } else if (focusArea === 'cheeks') {
        stateRef.current.targetPanX = 0;
        stateRef.current.targetPanY = (0.5 - cheekY) * 2.4;
        propsRef.current.onZoomChange?.(1.75);
      } else if (focusArea === 'lips') {
        stateRef.current.targetPanX = 0;
        stateRef.current.targetPanY = (0.5 - mouthY) * 2.4;
        propsRef.current.onZoomChange?.(2.25);
      }
    }, [focusArea, character.id]);

    // Desktop trackpad / mouse wheel zoom
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        const nextZoom = Math.max(1.0, Math.min(2.6, propsRef.current.zoom * factor));
        propsRef.current.onZoomChange?.(parseFloat(nextZoom.toFixed(2)));
        if (nextZoom <= 1.02) {
          stateRef.current.targetPanX = 0;
          stateRef.current.targetPanY = 0;
        }
      };
      el.addEventListener('wheel', onWheel, { passive: false });
      return () => el.removeEventListener('wheel', onWheel);
    }, []);

    const getFaceUV = (clientX: number, clientY: number): { u: number; v: number } | null => {
      const refs = sceneRefs.current;
      const container = containerRef.current;
      if (!refs || !container) return null;
      const rect = container.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(ndc, refs.camera);
      const hits = raycaster.intersectObject(refs.faceMesh, false);
      if (!hits.length || !hits[0].uv) return null;
      return { u: hits[0].uv.x, v: 1 - hits[0].uv.y };
    };

    const interpolatePaintTo = (clientX: number, clientY: number) => {
      const uv = getFaceUV(clientX, clientY);
      if (!uv) {
        stateRef.current.lastUV = null;
        return;
      }
      const prev = stateRef.current.lastUV;
      if (prev) {
        const dist = Math.hypot(uv.u - prev.u, uv.v - prev.v);
        const steps = Math.min(32, Math.max(1, Math.ceil(dist / 0.007)));
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          applyAtUV(
            prev.u + (uv.u - prev.u) * t,
            prev.v + (uv.v - prev.v) * t,
            false,
            clientX,
            clientY
          );
        }
      } else {
        applyAtUV(uv.u, uv.v, false, clientX, clientY);
      }
      stateRef.current.lastUV = uv;
    };

    // Native non-passive touch listeners for rock-solid iOS Safari single-finger wipe/paint vs 2-finger pinch!
    useEffect(() => {
      const el = shellRef.current;
      if (!el) return;

      const isInteractiveTarget = (target: EventTarget | null) =>
        target instanceof Element && Boolean(target.closest('button'));

      const startSingleTouch = (touch: Touch) => {
        const st = stateRef.current;
        const p = propsRef.current;
        st.pinchLastMid = null;
        if (p.readOnly) return;
        st.isDragging = true;
        st.isSpinDrag = p.panMode;
        st.lastPointer = { x: touch.clientX, y: touch.clientY };
        if (p.panMode) return;
        const uv = getFaceUV(touch.clientX, touch.clientY);
        if (uv) {
          st.lastUV = uv;
          applyAtUV(uv.u, uv.v, true, touch.clientX, touch.clientY);
        }
      };

      const onTouchStart = (e: TouchEvent) => {
        if (isInteractiveTarget(e.target)) return;
        e.preventDefault();
        soundEngine.init();
        const st = stateRef.current;
        st.lastNativeTouchAt = performance.now();
        st.activePointers.clear();

        if (e.touches.length >= 2) {
          const t0 = e.touches[0];
          const t1 = e.touches[1];
          st.pinchStartDist = Math.max(
            10,
            Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY)
          );
          st.pinchStartZoom = propsRef.current.zoom;
          st.pinchLastMid = {
            x: (t0.clientX + t1.clientX) * 0.5,
            y: (t0.clientY + t1.clientY) * 0.5,
          };
          st.isDragging = false;
          st.isSpinDrag = false;
          st.lastUV = null;
          return;
        }

        if (e.touches.length === 1) {
          startSingleTouch(e.touches[0]);
        }
      };

      const onTouchMove = (e: TouchEvent) => {
        if (isInteractiveTarget(e.target)) return;
        e.preventDefault();
        const st = stateRef.current;
        st.lastNativeTouchAt = performance.now();
        const rect = containerRef.current?.getBoundingClientRect();

        if (e.touches.length >= 2 && rect) {
          const t0 = e.touches[0];
          const t1 = e.touches[1];
          const dist = Math.max(
            10,
            Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY)
          );
          const mid = {
            x: (t0.clientX + t1.clientX) * 0.5,
            y: (t0.clientY + t1.clientY) * 0.5,
          };
          const nextZoom = Math.max(
            1.0,
            Math.min(2.6, st.pinchStartZoom * (dist / Math.max(10, st.pinchStartDist)))
          );
          propsRef.current.onZoomChange?.(parseFloat(nextZoom.toFixed(2)));
          if (st.pinchLastMid) {
            const worldPerPx =
              2.4 / Math.max(180, Math.min(rect.width, rect.height)) / nextZoom;
            st.targetPanX -= (mid.x - st.pinchLastMid.x) * worldPerPx;
            st.targetPanY += (mid.y - st.pinchLastMid.y) * worldPerPx;
          }
          st.pinchLastMid = mid;
          return;
        }

        if (e.touches.length === 1) {
          const touch = e.touches[0];
          if (!st.isDragging) {
            // Smoothly handle 2-finger -> 1-finger transition
            if (propsRef.current.readOnly) return;
            st.pinchLastMid = null;
            st.isDragging = true;
            st.isSpinDrag = propsRef.current.panMode;
            st.lastPointer = { x: touch.clientX, y: touch.clientY };
            st.lastUV = null;
          }
          if (st.isSpinDrag && rect) {
            const dx = touch.clientX - st.lastPointer.x;
            const dy = touch.clientY - st.lastPointer.y;
            st.lastPointer = { x: touch.clientX, y: touch.clientY };
            const worldPerPx =
              2.4 /
              Math.max(180, Math.min(rect.width, rect.height)) /
              Math.max(1, propsRef.current.zoom);
            st.targetPanX -= dx * worldPerPx;
            st.targetPanY += dy * worldPerPx;
            return;
          }
          interpolatePaintTo(touch.clientX, touch.clientY);
        }
      };

      const onTouchEnd = (e: TouchEvent) => {
        const st = stateRef.current;
        st.lastNativeTouchAt = performance.now();
        const wasPainting = st.isDragging && !st.isSpinDrag;
        if (e.touches.length === 0) {
          st.isDragging = false;
          st.isSpinDrag = false;
          st.lastUV = null;
          st.pinchLastMid = null;
          st.activePointers.clear();
          if (wasPainting) propsRef.current.onStateMutated?.();
        } else if (e.touches.length === 1) {
          st.pinchLastMid = null;
          st.isDragging = false;
          st.isSpinDrag = false;
          st.lastUV = null;
        }
      };

      el.addEventListener('touchstart', onTouchStart, { passive: false });
      el.addEventListener('touchmove', onTouchMove, { passive: false });
      el.addEventListener('touchend', onTouchEnd, { passive: false });
      el.addEventListener('touchcancel', onTouchEnd, { passive: false });
      return () => {
        el.removeEventListener('touchstart', onTouchStart);
        el.removeEventListener('touchmove', onTouchMove);
        el.removeEventListener('touchend', onTouchEnd);
        el.removeEventListener('touchcancel', onTouchEnd);
      };
    }, [character.id]);

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      const st = stateRef.current;
      const now = performance.now();
      if (e.pointerType === 'touch' && now - st.lastNativeTouchAt < 600) {
        return;
      }

      soundEngine.init();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures on WebKit/synthetic events
      }

      // Prune stale pointers so a missed pointerup never traps the stage in pinch mode
      for (const [id, info] of st.activePointers.entries()) {
        if (now - info.ts > 2500) st.activePointers.delete(id);
      }
      if (e.isPrimary && e.pointerType === 'mouse') {
        st.activePointers.clear();
      }
      st.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, ts: now });

      // Two-finger pinch-to-zoom & pan on non-native pointer devices
      if (st.activePointers.size >= 2) {
        const pts = Array.from(st.activePointers.values());
        st.pinchStartDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        st.pinchStartZoom = propsRef.current.zoom;
        st.pinchLastMid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
        st.isDragging = false;
        st.isSpinDrag = false;
        st.lastUV = null;
        return;
      }

      const p = propsRef.current;
      if (p.readOnly) return;

      const isPanAction = p.panMode || e.button === 1 || e.button === 2;
      st.isDragging = true;
      st.isSpinDrag = isPanAction;
      st.lastPointer = { x: e.clientX, y: e.clientY };

      if (isPanAction) return;

      const uv = getFaceUV(e.clientX, e.clientY);
      if (uv) {
        st.lastUV = uv;
        applyAtUV(uv.u, uv.v, true, e.clientX, e.clientY);
      }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const st = stateRef.current;
      const now = performance.now();
      if (e.pointerType === 'touch' && now - st.lastNativeTouchAt < 600) {
        return;
      }

      if (st.activePointers.has(e.pointerId)) {
        st.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, ts: now });
      }

      const rect = containerRef.current?.getBoundingClientRect();
      if (rect && e.pointerType === 'mouse') {
        setCursorPos({
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          visible: true,
        });
      }

      // Two-finger pinch zoom & drag pan
      if (st.activePointers.size >= 2 && rect) {
        const pts = Array.from(st.activePointers.values());
        const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const mid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
        const nextZoom = Math.max(
          1.0,
          Math.min(2.6, st.pinchStartZoom * (dist / Math.max(10, st.pinchStartDist)))
        );
        propsRef.current.onZoomChange?.(parseFloat(nextZoom.toFixed(2)));
        if (st.pinchLastMid) {
          const worldPerPx = (2.4 / Math.max(180, Math.min(rect.width, rect.height))) / nextZoom;
          st.targetPanX -= (mid.x - st.pinchLastMid.x) * worldPerPx;
          st.targetPanY += (mid.y - st.pinchLastMid.y) * worldPerPx;
        }
        st.pinchLastMid = mid;
        return;
      }

      if (!st.isDragging) return;

      // Single-finger / mouse pan when Move mode is active
      if (st.isSpinDrag && rect) {
        const dx = e.clientX - st.lastPointer.x;
        const dy = e.clientY - st.lastPointer.y;
        st.lastPointer = { x: e.clientX, y: e.clientY };
        const worldPerPx = (2.4 / Math.max(180, Math.min(rect.width, rect.height))) / Math.max(1, propsRef.current.zoom);
        st.targetPanX -= dx * worldPerPx;
        st.targetPanY += dy * worldPerPx;
        return;
      }

      interpolatePaintTo(e.clientX, e.clientY);
    };

    const handlePointerUp = (e?: React.PointerEvent<HTMLDivElement>) => {
      const st = stateRef.current;
      const wasPainting = st.isDragging && !st.isSpinDrag;
      if (e) st.activePointers.delete(e.pointerId);
      else st.activePointers.clear();
      if (st.activePointers.size < 2) {
        st.pinchLastMid = null;
      }
      st.isDragging = false;
      st.isSpinDrag = false;
      st.lastUV = null;
      if (wasPainting) propsRef.current.onStateMutated?.();
    };

    const cursorEmoji = panMode
      ? '✋'
      : readOnly
        ? '✨'
        : step === 'clean'
          ? '🫧'
          : step === 'zits'
            ? '🪄'
            : step === 'mask'
              ? '🖌️'
              : activeMakeupTool === 'stamp'
                ? '💎'
                : activeMakeupTool === 'eraser'
                  ? '🧼'
                  : '✨';

    return (
      <div
        ref={shellRef}
        className={`face-stage-shell ${panMode || readOnly ? 'mode-spin' : 'mode-paint'}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={(e) => {
          handlePointerUp(e);
          setCursorPos((c) => ({ ...c, visible: false }));
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div ref={containerRef} className="face-stage-canvas" />

        {loadingPortrait && (
          <div className="stage-loading">
            <div className="stage-spinner">🍭</div>
            <span>Sprinkling magic dust...</span>
          </div>
        )}

        {portraitError && !loadingPortrait && (
          <div className="stage-loading" style={{ padding: 24, textAlign: 'center' }}>
            <div style={{ fontSize: '2.4rem' }}>🥺</div>
            <span>{portraitError}</span>
            <button
              type="button"
              className="candy-btn btn-sm"
              style={{ marginTop: 10 }}
              onClick={() => setRetryTick((n) => n + 1)}
            >
              🔄 Retry Portrait
            </button>
          </div>
        )}

        <div className="particle-layer" aria-hidden="true">
          {particles.map((pt) => (
            <span
              key={pt.id}
              className="sparkle-pop"
              style={{ left: pt.x, top: pt.y }}
            >
              {pt.emoji}
            </span>
          ))}
        </div>

        {cursorPos.visible && !readOnly && (
          <div
            className="brush-cursor"
            style={{
              left: cursorPos.x,
              top: cursorPos.y,
              width: spinMode ? 44 : Math.max(26, brushSize * 0.85),
              height: spinMode ? 44 : Math.max(26, brushSize * 0.85),
              borderColor: step === 'makeup' ? selectedColor : '#ffffff',
            }}
          >
            <span>{cursorEmoji}</span>
          </div>
        )}
      </div>
    );
  }
);

FaceStage3D.displayName = 'FaceStage3D';
