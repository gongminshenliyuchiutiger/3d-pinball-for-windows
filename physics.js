/**
 * Windows 經典立體彈珠台 - 2D 高精度物理與幾何碰撞模組
 * 採用子步進（Sub-stepping）解算線段、圓形、旋轉擋板與單向閘門碰撞
 */
const PinballPhysics = (() => {
  const TABLE_W = 520;
  const TABLE_H = 840;
  const BALL_RADIUS = 11.5;
  const GRAVITY = 880; // px/s^2
  const MAX_SPEED = 1480;
  const SUB_STEPS = 8;

  /** 產生頂部圓弧牆面線段 */
  function buildArcSegments(cx, cy, radius, startAngle, endAngle, steps) {
    const segs = [];
    for (let i = 0; i < steps; i++) {
      const a1 = startAngle + ((endAngle - startAngle) * i) / steps;
      const a2 = startAngle + ((endAngle - startAngle) * (i + 1)) / steps;
      segs.push({
        x1: cx + Math.cos(a1) * radius,
        y1: cy + Math.sin(a1) * radius,
        x2: cx + Math.cos(a2) * radius,
        y2: cy + Math.sin(a2) * radius,
        restitution: 0.52,
        type: "wall"
      });
    }
    return segs;
  }

  /** 建立整張彈珠台的靜態幾何與互動元件配置 */
  function createTableLayout() {
    const walls = [];

    // 1. 頂部平滑半圓軌道（連接左外牆 x=24 到 右外牆 x=496）
    walls.push(...buildArcSegments(260, 200, 236, Math.PI, Math.PI * 2, 28));

    // 2. 左外牆與右外牆（發射道外牆）
    walls.push({ x1: 24, y1: 200, x2: 24, y2: 665, restitution: 0.55, type: "wall" });
    walls.push({ x1: 496, y1: 200, x2: 496, y2: 816, restitution: 0.45, type: "wall" });

    // 3. 發射道內牆與底部承板
    walls.push({ x1: 454, y1: 218, x2: 454, y2: 816, restitution: 0.55, type: "wall" });
    walls.push({ x1: 454, y1: 816, x2: 496, y2: 816, restitution: 0.25, type: "wall" });

    // 4. 頂部滾過通道（A / B / C）分隔導軌
    const dividerXs = [138, 198, 258, 318];
    dividerXs.forEach((dx) => {
      walls.push({ x1: dx, y1: 140, x2: dx, y2: 206, restitution: 0.65, type: "divider" });
    });

    // 5. 左側上弧導引壁（保護蟲洞區與引導球路）
    walls.push({ x1: 24, y1: 332, x2: 56, y2: 360, restitution: 0.65, type: "guide" });
    walls.push({ x1: 454, y1: 320, x2: 424, y2: 348, restitution: 0.65, type: "guide" });

    // 6. 左右下斜坡導引至擋板樞軸
    walls.push({ x1: 24, y1: 665, x2: 142, y2: 728, restitution: 0.48, type: "wall" });
    walls.push({ x1: 454, y1: 665, x2: 338, y2: 728, restitution: 0.48, type: "wall" });

    // 7. 內側導流護欄（Inlane 導軌，讓球順暢滾上擋板）
    walls.push({ x1: 56, y1: 552, x2: 56, y2: 646, restitution: 0.55, type: "guide" });
    walls.push({ x1: 56, y1: 646, x2: 142, y2: 702, restitution: 0.45, type: "guide" });
    walls.push({ x1: 424, y1: 552, x2: 424, y2: 646, restitution: 0.55, type: "guide" });
    walls.push({ x1: 424, y1: 646, x2: 338, y2: 702, restitution: 0.45, type: "guide" });

    // 8. 左側三角形彈跳墊（Slingshot）
    const leftSling = {
      id: "left",
      points: [
        { x: 86, y: 540 },
        { x: 86, y: 626 },
        { x: 146, y: 654 }
      ],
      flash: 0
    };
    walls.push({ x1: 86, y1: 540, x2: 86, y2: 626, restitution: 0.65, type: "slingSide" });
    walls.push({ x1: 86, y1: 626, x2: 146, y2: 654, restitution: 0.65, type: "slingSide" });
    walls.push({
      x1: 86,
      y1: 540,
      x2: 146,
      y2: 654,
      restitution: 1.15,
      kickSpeed: 640,
      type: "slingshot",
      slingRef: leftSling
    });

    // 9. 右側三角形彈跳墊（Slingshot）
    const rightSling = {
      id: "right",
      points: [
        { x: 394, y: 540 },
        { x: 394, y: 626 },
        { x: 334, y: 654 }
      ],
      flash: 0
    };
    walls.push({ x1: 394, y1: 540, x2: 394, y2: 626, restitution: 0.65, type: "slingSide" });
    walls.push({ x1: 394, y1: 626, x2: 334, y2: 654, restitution: 0.65, type: "slingSide" });
    walls.push({
      x1: 394,
      y1: 540,
      x2: 334,
      y2: 654,
      restitution: 1.15,
      kickSpeed: 640,
      type: "slingshot",
      slingRef: rightSling
    });

    // 10. 三顆經典能量反彈蘑菇（Pop Bumpers）
    const bumpers = [
      { id: 0, x: 174, y: 292, r: 27, color: "#00f0ff", flash: 0, points: 500 },
      { id: 1, x: 306, y: 292, r: 27, color: "#ff2a85", flash: 0, points: 500 },
      { id: 2, x: 240, y: 386, r: 29, color: "#ffd166", flash: 0, points: 750 }
    ];

    // 11. 圓形防卡金屬柱（Posts）
    const posts = [
      { x: 138, y: 140, r: 5 },
      { x: 198, y: 140, r: 5 },
      { x: 258, y: 140, r: 5 },
      { x: 318, y: 140, r: 5 },
      { x: 138, y: 206, r: 5 },
      { x: 198, y: 206, r: 5 },
      { x: 258, y: 206, r: 5 },
      { x: 318, y: 206, r: 5 },
      { x: 86, y: 540, r: 6 },
      { x: 394, y: 540, r: 6 },
      { x: 454, y: 218, r: 6 }
    ];

    // 12. 頂部三個滾過通道感應點（A / B / C）
    const rollovers = [
      { id: 0, label: "A", x: 168, y: 172, r: 16, lit: false, cooldown: 0 },
      { id: 1, label: "B", x: 228, y: 172, r: 16, lit: false, cooldown: 0 },
      { id: 2, label: "C", x: 288, y: 172, r: 16, lit: false, cooldown: 0 }
    ];

    // 13. 側邊燃料目標靶（Drop Targets）
    const targets = [
      { id: 0, side: "left", x: 46, y: 400, w: 12, h: 30, hit: false, flash: 0 },
      { id: 1, side: "left", x: 46, y: 444, w: 12, h: 30, hit: false, flash: 0 },
      { id: 2, side: "left", x: 46, y: 488, w: 12, h: 30, hit: false, flash: 0 },
      { id: 3, side: "right", x: 422, y: 382, w: 12, h: 30, hit: false, flash: 0 },
      { id: 4, side: "right", x: 422, y: 426, w: 12, h: 30, hit: false, flash: 0 },
      { id: 5, side: "right", x: 422, y: 470, w: 12, h: 30, hit: false, flash: 0 }
    ];

    // 14. 黑洞蟲洞傳送門
    const wormhole = {
      x: 90,
      y: 266,
      r: 22,
      cooldown: 0,
      captureTimer: 0,
      spin: 0
    };

    // 15. 左右雙擋板（Flippers）
    const flippers = {
      left: {
        side: "left",
        x: 142,
        y: 728,
        length: 84,
        baseRadius: 11,
        tipRadius: 7,
        restAngle: 0.46,
        activeAngle: -0.52,
        angle: 0.46,
        prevAngle: 0.46,
        angularVelocity: 0,
        pressed: false
      },
      right: {
        side: "right",
        x: 338,
        y: 728,
        length: 84,
        baseRadius: 11,
        tipRadius: 7,
        restAngle: Math.PI - 0.46,
        activeAngle: Math.PI + 0.52,
        angle: Math.PI - 0.46,
        prevAngle: Math.PI - 0.46,
        angularVelocity: 0,
        pressed: false
      }
    };

    return {
      walls,
      slingshots: [leftSling, rightSling],
      bumpers,
      posts,
      rollovers,
      targets,
      wormhole,
      flippers
    };
  }

  /** 點到線段最近點計算 */
  function closestPointOnSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0.00001) {
      t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));
    }
    return {
      x: x1 + t * dx,
      y: y1 + t * dy,
      t
    };
  }

  /** 彈珠與靜態線段碰撞解算 */
  function collideBallSegment(ball, seg) {
    const cp = closestPointOnSegment(ball.x, ball.y, seg.x1, seg.y1, seg.x2, seg.y2);
    const dx = ball.x - cp.x;
    const dy = ball.y - cp.y;
    const distSq = dx * dx + dy * dy;
    const minDist = ball.r;

    if (distSq >= minDist * minDist || distSq < 1e-8) return false;

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;

    // 推出重疊
    const overlap = minDist - dist;
    ball.x += nx * overlap;
    ball.y += ny * overlap;

    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      const restitution = seg.restitution ?? 0.55;
      ball.vx -= (1 + restitution) * vn * nx;
      ball.vy -= (1 + restitution) * vn * ny;

      // 如果是三角形彈跳墊（Slingshot），額外給予強烈反彈力道
      if (seg.type === "slingshot" && Math.abs(vn) > 65) {
        const kick = seg.kickSpeed || 600;
        ball.vx += nx * kick * 0.72;
        ball.vy += ny * kick * 0.72;
        return { hit: true, type: "slingshot", nx, ny, cx: cp.x, cy: cp.y, slingRef: seg.slingRef };
      }
      return { hit: true, type: seg.type || "wall", nx, ny, cx: cp.x, cy: cp.y };
    }
    return false;
  }

  /** 彈珠與圓形物體（蘑菇 / 金屬柱）碰撞解算 */
  function collideBallCircle(ball, cx, cy, cr, restitution = 0.65, kickSpeed = 0) {
    const dx = ball.x - cx;
    const dy = ball.y - cy;
    const distSq = dx * dx + dy * dy;
    const minDist = ball.r + cr;

    if (distSq >= minDist * minDist || distSq < 1e-8) return false;

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;

    // 推出重疊
    const overlap = minDist - dist;
    ball.x += nx * overlap;
    ball.y += ny * overlap;

    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      ball.vx -= (1 + restitution) * vn * nx;
      ball.vy -= (1 + restitution) * vn * ny;
    }

    if (kickSpeed > 0) {
      // 反彈蘑菇保證最低反彈速度，手感清脆有爆發力
      const currentOut = ball.vx * nx + ball.vy * ny;
      if (currentOut < kickSpeed) {
        ball.vx += nx * (kickSpeed - currentOut);
        ball.vy += ny * (kickSpeed - currentOut);
      }
    }

    return { hit: true, nx, ny, cx: cx + nx * cr, cy: cy + ny * cr };
  }

  /** 彈珠與旋轉擋板（Capsule 膠囊形狀 + 角速度衝量）碰撞解算 */
  function collideBallFlipper(ball, flipper) {
    const x1 = flipper.x;
    const y1 = flipper.y;
    const x2 = x1 + Math.cos(flipper.angle) * flipper.length;
    const y2 = y1 + Math.sin(flipper.angle) * flipper.length;

    const cp = closestPointOnSegment(ball.x, ball.y, x1, y1, x2, y2);
    const flipRadius = flipper.baseRadius + (flipper.tipRadius - flipper.baseRadius) * cp.t;
    const dx = ball.x - cp.x;
    const dy = ball.y - cp.y;
    const distSq = dx * dx + dy * dy;
    const minDist = ball.r + flipRadius;

    if (distSq >= minDist * minDist || distSq < 1e-8) return false;

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;

    // 推出重疊
    const overlap = minDist - dist;
    ball.x += nx * overlap;
    ball.y += ny * overlap;

    // 計算接觸點因擋板旋轉產生的切線速度
    const rx = cp.x - x1;
    const ry = cp.y - y1;
    const surfVx = -flipper.angularVelocity * ry;
    const surfVy = flipper.angularVelocity * rx;

    const relVx = ball.vx - surfVx;
    const relVy = ball.vy - surfVy;
    const relVn = relVx * nx + relVy * ny;

    if (relVn < 0) {
      const restitution = Math.abs(flipper.angularVelocity) > 2 ? 0.62 : 0.42;
      ball.vx -= (1 + restitution) * relVn * nx;
      ball.vy -= (1 + restitution) * relVn * ny;

      // 當擋板正在往上揮擊時，附加額外擊球衝量讓打擊感更紮實
      const swingingUp =
        (flipper.side === "left" && flipper.angularVelocity < -1) ||
        (flipper.side === "right" && flipper.angularVelocity > 1);
      if (swingingUp) {
        const lever = 0.45 + cp.t * 0.85;
        ball.vx += nx * 165 * lever + surfVx * 0.12;
        ball.vy += ny * 165 * lever + surfVy * 0.12;
      }
      return { hit: true, swingingUp, cx: cp.x, cy: cp.y };
    }
    return false;
  }

  /** 彈珠與矩形目標靶碰撞解算 */
  function collideBallRect(ball, rect) {
    const closestX = Math.max(rect.x, Math.min(ball.x, rect.x + rect.w));
    const closestY = Math.max(rect.y, Math.min(ball.y, rect.y + rect.h));
    const dx = ball.x - closestX;
    const dy = ball.y - closestY;
    const distSq = dx * dx + dy * dy;

    if (distSq >= ball.r * ball.r || distSq < 1e-8) return false;

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = ball.r - dist;
    ball.x += nx * overlap;
    ball.y += ny * overlap;

    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      ball.vx -= 1.72 * vn * nx;
      ball.vy -= 1.72 * vn * ny;
    }
    return { hit: true, cx: closestX, cy: closestY };
  }

  /** 限制最大球速避免極端能量爆炸 */
  function clampVelocity(ball) {
    const speedSq = ball.vx * ball.vx + ball.vy * ball.vy;
    if (speedSq > MAX_SPEED * MAX_SPEED) {
      const scale = MAX_SPEED / Math.sqrt(speedSq);
      ball.vx *= scale;
      ball.vy *= scale;
    }
  }

  return {
    TABLE_W,
    TABLE_H,
    BALL_RADIUS,
    GRAVITY,
    SUB_STEPS,
    createTableLayout,
    collideBallSegment,
    collideBallCircle,
    collideBallFlipper,
    collideBallRect,
    clampVelocity
  };
})();

window.PinballPhysics = PinballPhysics;
