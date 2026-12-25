import { StampId } from '../types';

// Crisp vector fairy stamps & gems drawn directly onto the 1024x1024 makeup & sparkle canvases
export function drawStamp(
  ctx: CanvasRenderingContext2D,
  sparkleCtx: CanvasRenderingContext2D,
  glossCtx: CanvasRenderingContext2D,
  stamp: StampId,
  x: number,
  y: number,
  size: number,
  color: string
): void {
  ctx.save();
  ctx.translate(x, y);

  sparkleCtx.save();
  sparkleCtx.translate(x, y);

  glossCtx.save();
  glossCtx.translate(x, y);

  switch (stamp) {
    case 'heartGem': {
      const s = size * 0.65;
      const drawHeart = (c: CanvasRenderingContext2D) => {
        c.beginPath();
        c.moveTo(0, s * 0.48);
        c.bezierCurveTo(-s * 1.15, -s * 0.2, -s * 0.75, -s * 1.05, 0, -s * 0.35);
        c.bezierCurveTo(s * 0.75, -s * 1.05, s * 1.15, -s * 0.2, 0, s * 0.48);
        c.closePath();
      };
      drawHeart(ctx);
      const grad = ctx.createRadialGradient(-s * 0.25, -s * 0.35, 1, 0, 0, s);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.35, color || '#ff5fa2');
      grad.addColorStop(1, '#c2185b');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = Math.max(1.5, size * 0.06);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.stroke();

      // specular dot
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath();
      ctx.ellipse(-s * 0.28, -s * 0.35, s * 0.16, s * 0.1, -0.5, 0, Math.PI * 2);
      ctx.fill();

      drawHeart(sparkleCtx);
      sparkleCtx.fillStyle = 'rgba(255, 180, 225, 0.75)';
      sparkleCtx.fill();

      drawHeart(glossCtx);
      glossCtx.fillStyle = '#0e0e0e'; // super shiny low roughness
      glossCtx.fill();
      break;
    }

    case 'diamondGem': {
      const s = size * 0.65;
      const drawDiamond = (c: CanvasRenderingContext2D) => {
        c.beginPath();
        c.moveTo(0, -s);
        c.lineTo(s * 0.78, 0);
        c.lineTo(0, s);
        c.lineTo(-s * 0.78, 0);
        c.closePath();
      };
      drawDiamond(ctx);
      const grad = ctx.createLinearGradient(-s, -s, s, s);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.45, color || '#9be7ff');
      grad.addColorStop(1, '#38bdf8');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = Math.max(1.5, size * 0.06);
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      // inner facet lines
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-s * 0.4, 0);
      ctx.lineTo(0, -s * 0.45);
      ctx.lineTo(s * 0.4, 0);
      ctx.lineTo(0, s * 0.45);
      ctx.closePath();
      ctx.stroke();

      drawDiamond(sparkleCtx);
      sparkleCtx.fillStyle = 'rgba(210, 248, 255, 0.85)';
      sparkleCtx.fill();

      drawDiamond(glossCtx);
      glossCtx.fillStyle = '#0a0a0a';
      glossCtx.fill();
      break;
    }

    case 'starGem': {
      const s = size * 0.72;
      const drawStar = (c: CanvasRenderingContext2D) => {
        c.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? s : s * 0.44;
          const a = (i * Math.PI) / 5 - Math.PI / 2;
          if (i === 0) c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        c.closePath();
      };
      drawStar(ctx);
      const grad = ctx.createRadialGradient(-s * 0.2, -s * 0.2, 1, 0, 0, s);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.5, color || '#ffe066');
      grad.addColorStop(1, '#f59e0b');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = Math.max(1.5, size * 0.05);
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      drawStar(sparkleCtx);
      sparkleCtx.fillStyle = 'rgba(255, 238, 150, 0.82)';
      sparkleCtx.fill();

      drawStar(glossCtx);
      glossCtx.fillStyle = '#0c0c0c';
      glossCtx.fill();
      break;
    }

    case 'butterfly': {
      const s = size * 0.9;
      ctx.fillStyle = color || '#d946ef';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;

      // Top wings
      [-1, 1].forEach((dir) => {
        ctx.beginPath();
        ctx.ellipse(dir * s * 0.42, -s * 0.22, s * 0.42, s * 0.28, dir * -0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Bottom wings
        ctx.beginPath();
        ctx.ellipse(dir * s * 0.3, s * 0.22, s * 0.28, s * 0.2, dir * 0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Wing sparkle dots
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(dir * s * 0.45, -s * 0.24, s * 0.09, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = color || '#d946ef';
      });
      // Body
      ctx.fillStyle = '#4c1d95';
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.09, s * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      // Sparkle
      sparkleCtx.fillStyle = 'rgba(255,210,255,0.5)';
      sparkleCtx.beginPath();
      sparkleCtx.arc(0, 0, s * 0.55, 0, Math.PI * 2);
      sparkleCtx.fill();
      break;
    }

    case 'rainbow': {
      const bands = ['#ff4d8d', '#ff9f43', '#ffe066', '#4ade80', '#38bdf8', '#c084fc'];
      const maxR = size * 0.9;
      ctx.lineCap = 'round';
      bands.forEach((b, i) => {
        ctx.strokeStyle = b;
        ctx.lineWidth = maxR * 0.12;
        ctx.beginPath();
        ctx.arc(0, maxR * 0.3, maxR - i * maxR * 0.11, Math.PI, 0, false);
        ctx.stroke();
      });
      // Tiny clouds at ends
      ctx.fillStyle = '#ffffff';
      [-maxR * 0.9, maxR * 0.9].forEach((cx) => {
        ctx.beginPath();
        ctx.arc(cx, maxR * 0.32, maxR * 0.18, 0, Math.PI * 2);
        ctx.fill();
      });
      break;
    }

    case 'crown': {
      const s = size * 0.72;
      ctx.beginPath();
      ctx.moveTo(-s * 0.85, s * 0.45);
      ctx.lineTo(-s * 0.95, -s * 0.35);
      ctx.lineTo(-s * 0.38, s * 0.05);
      ctx.lineTo(0, -s * 0.55);
      ctx.lineTo(s * 0.38, s * 0.05);
      ctx.lineTo(s * 0.95, -s * 0.35);
      ctx.lineTo(s * 0.85, s * 0.45);
      ctx.closePath();
      ctx.fillStyle = '#fbbf24';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#ff5fa2';
      ctx.beginPath();
      ctx.arc(0, s * 0.18, s * 0.14, 0, Math.PI * 2);
      ctx.fill();
      sparkleCtx.fillStyle = 'rgba(255,235,140,0.75)';
      sparkleCtx.beginPath();
      sparkleCtx.arc(0, 0, s * 0.5, 0, Math.PI * 2);
      sparkleCtx.fill();
      break;
    }

    case 'moon': {
      const s = size * 0.7;
      ctx.fillStyle = color || '#fde047';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(s * 0.34, -s * 0.16, s * 0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      sparkleCtx.fillStyle = 'rgba(255, 245, 175, 0.75)';
      sparkleCtx.beginPath();
      sparkleCtx.arc(-s * 0.2, 0, s * 0.5, 0, Math.PI * 2);
      sparkleCtx.fill();
      break;
    }

    case 'flower': {
      const s = size * 0.68;
      ctx.fillStyle = color || '#ff9ecf';
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * s * 0.48, Math.sin(a) * s * 0.48, s * 0.34, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#ffe066';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.28, 0, Math.PI * 2);
      ctx.fill();
      sparkleCtx.fillStyle = 'rgba(255,230,150,0.6)';
      sparkleCtx.beginPath();
      sparkleCtx.arc(0, 0, s * 0.28, 0, Math.PI * 2);
      sparkleCtx.fill();
      break;
    }

    case 'whiskers': {
      const s = size * 1.1;
      ctx.strokeStyle = color || '#3b0764';
      ctx.lineWidth = Math.max(2.5, size * 0.08);
      ctx.lineCap = 'round';
      [-1, 1].forEach((dir) => {
        [-0.22, 0, 0.22].forEach((ang, idx) => {
          ctx.beginPath();
          ctx.moveTo(dir * s * 0.12, idx * s * 0.08 - s * 0.08);
          ctx.lineTo(dir * s * 0.95, Math.sin(ang) * s * 0.9 + idx * s * 0.06 - s * 0.06);
          ctx.stroke();
        });
      });
      // Cute pink triangle nose
      ctx.fillStyle = '#ff6ea8';
      ctx.beginPath();
      ctx.moveTo(0, s * 0.14);
      ctx.lineTo(-s * 0.14, -s * 0.08);
      ctx.lineTo(s * 0.14, -s * 0.08);
      ctx.closePath();
      ctx.fill();
      break;
    }
  }

  ctx.restore();
  sparkleCtx.restore();
  glossCtx.restore();
}
