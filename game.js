/**
 * Windows 經典 3D 立體華麗彈珠台 (Space Cadet)
 * WebGL Three.js 真正 3D 立體渲染 + 高精度物理引擎 + 經典太空軍校生系統
 */
(() => {
  const {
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
  } = window.PinballPhysics;

  const audio = new window.PinballAudio();

  // DOM 參照
  const stageEl = document.getElementById("pinballStage");
  const hudCanvas = document.getElementById("hudOverlayCanvas");
  const hudCtx = hudCanvas.getContext("2d");

  const elScore = document.getElementById("scoreDisplay");
  const elHighScore = document.getElementById("highScoreDisplay");
  const elMultiplier = document.getElementById("multiplierDisplay");
  const elBallIndicators = document.getElementById("ballIndicators");
  const elClassicBallNum = document.getElementById("classicBallNum");
  const elDmd = document.getElementById("dmdMessage");
  const elRankName = document.getElementById("rankName");
  const elRankIcon = document.getElementById("rankIcon");
  const elFuelPercent = document.getElementById("fuelPercent");
  const elFuelBarFill = document.getElementById("fuelBarFill");
  const elMissionLights = document.getElementById("missionLights").children;

  // 行動版 HUD
  const elMobileScore = document.getElementById("mobileScore");
  const elMobileHigh = document.getElementById("mobileHighScore");
  const elMobileBalls = document.getElementById("mobileBalls");
  const elMobileMult = document.getElementById("mobileMultiplier");

  // 覆蓋層與按鈕
  const elOverlay = document.getElementById("gameOverlay");
  const elOverlayTitle = document.getElementById("overlayTitle");
  const elOverlaySubtitle = document.getElementById("overlaySubtitle");
  const elOverlayScoreBox = document.getElementById("overlayScoreBox");
  const elFinalScore = document.getElementById("finalScoreText");
  const elFinalRank = document.getElementById("finalRankText");
  const btnStartGame = document.getElementById("btnStartGame");
  const btnNewGame = document.getElementById("btnNewGame");
  const btnPause = document.getElementById("btnPause");
  const btnPauseTop = document.getElementById("btnPauseTop");
  const btnCameraTop = document.getElementById("btnCameraTop");
  const btnFullscreenTop = document.getElementById("btnFullscreenTop");
  const btnNudge = document.getElementById("btnNudge");
  const btnSound = document.getElementById("btnSound");
  const btnSoundTop = document.getElementById("btnSoundTop");
  const btnHelpTop = document.getElementById("btnHelpTop");
  const helpModal = document.getElementById("helpModal");
  const btnCloseHelp = document.getElementById("btnCloseHelp");

  // UI/UX 輔助元素（Toast、待發射引導、行動版折疊儀表板）
  const elToast = document.getElementById("uiToast");
  const elToastText = document.getElementById("uiToastText");
  const elLaunchHint = document.getElementById("launchHintPill");
  const btnToggleDashboard = document.getElementById("btnToggleDashboard");
  const elDashboardPanel = document.getElementById("dashboardPanel");

  // 觸控按鈕
  const touchLeft = document.getElementById("touchLeft");
  const touchRight = document.getElementById("touchRight");
  const touchPlunger = document.getElementById("touchPlunger");
  const touchPlungerFill = document.getElementById("touchPlungerFill");
  const touchNudge = document.getElementById("touchNudge");

  // 軍階定義（全數採用 Font Awesome 圖示）
  const RANKS = [
    { min: 0, name: "軍校生 Cadet", icon: "fa-shield-halved" },
    { min: 15000, name: "少尉 Ensign", icon: "fa-star-half-stroke" },
    { min: 40000, name: "中尉 Lieutenant", icon: "fa-star" },
    { min: 80000, name: "上尉 Captain", icon: "fa-medal" },
    { min: 150000, name: "指揮官 Commander", icon: "fa-jet-fighter-up" },
    { min: 250000, name: "星艦上將 Admiral", icon: "fa-crown" }
  ];

  const HIGH_SCORE_KEY = "win_3d_pinball_high_score_v1";

  // 2D 物理座標轉 3D 世界座標比例
  const SCALE = 0.025;
  const toWX = (x) => (x - TABLE_W / 2) * SCALE;
  const toWZ = (y) => (y - TABLE_H / 2) * SCALE;

  // 遊戲狀態
  let table = createTableLayout();
  let state = "ready"; // ready | playing | paused | gameover
  let score = 0;
  let highScore = Number(localStorage.getItem(HIGH_SCORE_KEY) || 0);
  let ballsLeft = 3;
  let ballNumber = 1;
  let extraBallAwarded = false;
  let multiplier = 1;
  let fuel = 100;
  let comboCount = 0;
  let comboTimer = 0;
  let dynamicCamera = false;

  // 輕推 / TILT 機制
  let nudgeCount = 0;
  let nudgeDecayTimer = 0;
  let tilted = false;
  let shakeTime = 0;
  let shakeMag = 0;

  // 彈珠與發射器狀態
  const ball = {
    x: 475,
    y: 760,
    vx: 0,
    vy: 0,
    r: BALL_RADIUS,
    inShooterLane: true
  };

  const plunger = {
    charging: false,
    power: 0,
    restY: 778,
    maxPull: 46
  };

  let popups = [];
  let wormholeLit = false;
  let dmdTimer = 0;

  // =========================================
  // Three.js 3D 立體華麗場景建構
  // =========================================
  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(40, 620 / 820, 0.1, 100);
  const BASE_CAM_POS = new THREE.Vector3(0, 27.2, 15.6);
  const CLASSIC_CAM_POS = BASE_CAM_POS.clone();
  const CLASSIC_CAM_TARGET = new THREE.Vector3(0, -0.1, 0.65);
  camera.position.copy(CLASSIC_CAM_POS);
  camera.lookAt(CLASSIC_CAM_TARGET);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;
  stageEl.appendChild(renderer.domElement);

  // 機台根群組（用於輕推震動）
  const cabinetGroup = new THREE.Group();
  scene.add(cabinetGroup);

  // 動態 3D 物件參照
  let ballMesh;
  let ballLight;
  let trailMeshes = [];
  let bumperMeshes = [];
  let slingshotMeshes = [];
  let rolloverMeshes = [];
  let targetMeshes = [];
  let wormholeOuterRing;
  let wormholeInnerRing;
  let flipperMeshes = {};
  let plungerHeadMesh;
  let plungerSpringMesh;
  let plungerGlowMesh;
  let gateMesh;
  let missionRingMeshes = [];
  let particles3D = [];

  /** 動態繪製超高解析度 Space Cadet 經典華麗桌板貼圖 */
  function createPlayfieldTexture() {
    const texCanvas = document.createElement("canvas");
    texCanvas.width = 1040;
    texCanvas.height = 1680;
    const c = texCanvas.getContext("2d");
    c.scale(2, 2); // 邏輯對齊 520 x 840

    // 1. 深邃太空藍底板
    const bg = c.createRadialGradient(240, 430, 30, 240, 430, 490);
    bg.addColorStop(0, "#1c3278");
    bg.addColorStop(0.45, "#111c4f");
    bg.addColorStop(0.82, "#090f2e");
    bg.addColorStop(1, "#040714");
    c.fillStyle = bg;
    c.fillRect(0, 0, 520, 840);

    // 2. 經典青藍色太空閃電脈絡（Lightning Veins）
    c.save();
    c.strokeStyle = "rgba(56, 189, 248, 0.24)";
    c.lineWidth = 2.2;
    const veins = [
      [[90, 220], [130, 255], [118, 290], [160, 330], [142, 375]],
      [[240, 518], [215, 465], [228, 430], [190, 385]],
      [[240, 518], [275, 470], [262, 428], [308, 390]],
      [[240, 518], [178, 520], [132, 495], [96, 515]],
      [[240, 518], [312, 512], [355, 488], [395, 512]],
      [[155, 210], [185, 245], [225, 232], [260, 260]],
      [[310, 215], [345, 250], [330, 295], [372, 330]],
      [[240, 518], [205, 585], [168, 612]],
      [[240, 518], [278, 585], [315, 612]]
    ];
    veins.forEach((pts) => {
      c.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? c.moveTo(p[0], p[1]) : c.lineTo(p[0], p[1])));
      c.stroke();
    });
    c.restore();

    // 太空星點與微光
    for (let i = 0; i < 190; i++) {
      const sx = (Math.sin(i * 127.1) * 0.5 + 0.5) * 445 + 18;
      const sy = (Math.sin(i * 311.7) * 0.5 + 0.5) * 795 + 20;
      const sr = i % 4 === 0 ? 1.8 : 1.0;
      c.fillStyle = i % 6 === 0 ? "rgba(56, 189, 248, 0.72)" : "rgba(255, 255, 255, 0.52)";
      c.beginPath();
      c.arc(sx, sy, sr, 0, Math.PI * 2);
      c.fill();
    }

    // 3. 左中經典太空戰機圖騰 + 綠色雙雷射光束
    c.save();
    c.strokeStyle = "#22c55e";
    c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(156, 354);
    c.lineTo(175, 422);
    c.moveTo(168, 350);
    c.lineTo(188, 418);
    c.stroke();

    c.translate(154, 342);
    c.rotate(-0.35);
    c.fillStyle = "#94a3b8";
    c.beginPath();
    c.moveTo(0, -18);
    c.lineTo(16, 12);
    c.lineTo(0, 6);
    c.lineTo(-16, 12);
    c.closePath();
    c.fill();
    c.strokeStyle = "#f8fafc";
    c.lineWidth = 1.5;
    c.stroke();
    c.fillStyle = "#ef4444";
    c.beginPath();
    c.arc(0, -2, 4, 0, Math.PI * 2);
    c.fill();
    c.restore();

    // 4. 中左紅色星爆星球彩繪（帶紅/橘/紫三色指示燈）
    c.save();
    const rx = 186;
    const ry = 438;
    const redStar = c.createRadialGradient(rx, ry, 4, rx, ry, 34);
    redStar.addColorStop(0, "#fca5a5");
    redStar.addColorStop(0.5, "#dc2626");
    redStar.addColorStop(1, "rgba(127, 29, 29, 0)");
    c.fillStyle = redStar;
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = (i * Math.PI) / 5;
      const rr = i % 2 === 0 ? 32 : 17;
      const px = rx + Math.cos(ang) * rr;
      const py = ry + Math.sin(ang) * rr;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.closePath();
    c.fill();
    c.strokeStyle = "#f87171";
    c.lineWidth = 1.5;
    c.stroke();
    c.restore();

    // 5. 右中經典小行星隕石群（Asteroids）
    [
      { x: 288, y: 382, r: 14 },
      { x: 312, y: 404, r: 11 },
      { x: 282, y: 428, r: 17 },
      { x: 306, y: 446, r: 9 }
    ].forEach((ast) => {
      c.save();
      c.fillStyle = "#475569";
      c.strokeStyle = "#94a3b8";
      c.lineWidth = 1.6;
      c.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = (i * Math.PI * 2) / 7;
        const rr = ast.r * (0.78 + ((i * 37) % 10) * 0.03);
        const px = ast.x + Math.cos(a) * rr;
        const py = ast.y + Math.sin(a) * rr;
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
      c.fill();
      c.stroke();
      // 隕石坑點
      c.fillStyle = "#1e293b";
      c.beginPath();
      c.arc(ast.x - 3, ast.y - 2, ast.r * 0.22, 0, Math.PI * 2);
      c.arc(ast.x + 4, ast.y + 3, ast.r * 0.16, 0, Math.PI * 2);
      c.fill();
      c.restore();
    });

    // 6. 右側紅紫火焰噴射軌跡 + 藍色發光三角箭頭
    c.save();
    c.beginPath();
    c.moveTo(278, 515);
    c.quadraticCurveTo(325, 465, 362, 385);
    c.lineTo(395, 405);
    c.quadraticCurveTo(360, 488, 304, 535);
    c.closePath();
    const flameGrad = c.createLinearGradient(280, 525, 390, 390);
    flameGrad.addColorStop(0, "rgba(239, 68, 68, 0.82)");
    flameGrad.addColorStop(0.55, "rgba(192, 38, 211, 0.72)");
    flameGrad.addColorStop(1, "rgba(244, 63, 94, 0.88)");
    c.fillStyle = flameGrad;
    c.fill();
    c.strokeStyle = "#fb7185";
    c.lineWidth = 2;
    c.stroke();
    c.restore();

    // 火焰軌跡上的藍色三角箭頭
    function drawArrowDecal(x, y, angle, color, size = 14) {
      c.save();
      c.translate(x, y);
      c.rotate(angle);
      c.beginPath();
      c.moveTo(0, -size);
      c.lineTo(size * 0.72, size * 0.75);
      c.lineTo(0, size * 0.35);
      c.lineTo(-size * 0.72, size * 0.75);
      c.closePath();
      c.fillStyle = color;
      c.shadowColor = color;
      c.shadowBlur = 8;
      c.fill();
      c.strokeStyle = "#ffffff";
      c.lineWidth = 1.4;
      c.stroke();
      c.restore();
    }

    drawArrowDecal(312, 485, 0.52, "#1d4ed8", 13);
    drawArrowDecal(336, 452, 0.48, "#2563eb", 13);
    drawArrowDecal(362, 418, 0.42, "#3b82f6", 13);

    // 黃色小三角指示燈列（中左與右中）
    drawArrowDecal(170, 486, -0.25, "#facc15", 10);
    drawArrowDecal(178, 514, -0.2, "#facc15", 10);
    drawArrowDecal(186, 542, -0.15, "#facc15", 10);

    // 7. 左側紫紅彩條紋能源跑道 + 紫色大箭頭（致敬截圖左下紫紅條紋）
    c.save();
    c.translate(122, 452);
    c.rotate(-0.36);
    const segColors = ["#a855f7", "#ef4444", "#f97316", "#c026d3", "#a3e635"];
    segColors.forEach((col, i) => {
      c.fillStyle = col;
      c.fillRect(-13, -52 + i * 20, 26, 16);
      c.strokeStyle = "#1e1b4b";
      c.lineWidth = 1.5;
      c.strokeRect(-13, -52 + i * 20, 26, 16);
    });
    // 底部紫色大箭頭
    c.fillStyle = "#c084fc";
    c.beginPath();
    c.moveTo(0, 86);
    c.lineTo(18, 56);
    c.lineTo(-18, 56);
    c.closePath();
    c.fill();
    c.strokeStyle = "#f5d0fe";
    c.stroke();
    c.restore();

    // 8. 擋板正上方標誌性的「紫紅色光芒星爆 (Starburst)」彩繪
    c.save();
    const sbX = 240;
    const sbY = 740;
    const rays = 11;
    c.beginPath();
    c.moveTo(sbX - 135, 835);
    for (let i = 0; i <= rays; i++) {
      const ang = Math.PI + (Math.PI * i) / rays;
      const rOut = i % 2 === 0 ? 168 : 78;
      c.lineTo(sbX + Math.cos(ang) * rOut, sbY + Math.sin(ang) * rOut);
    }
    c.lineTo(sbX + 135, 835);
    c.closePath();
    const sbGrad = c.createRadialGradient(sbX, sbY, 10, sbX, sbY - 40, 178);
    sbGrad.addColorStop(0, "rgba(232, 121, 249, 0.95)");
    sbGrad.addColorStop(0.45, "rgba(147, 51, 234, 0.72)");
    sbGrad.addColorStop(1, "rgba(59, 7, 100, 0)");
    c.fillStyle = sbGrad;
    c.fill();
    c.restore();

    // 9. 中央超華麗雙層發光星圖圓環（16 顆深藍外環 + 閃電青藍核心 + 9 顆紅橘黃內環 + 紅心）
    const mx = 240;
    const my = 548;
    // 外圈深色金屬環
    c.beginPath();
    c.arc(mx, my, 74, 0, Math.PI * 2);
    c.fillStyle = "rgba(10, 18, 48, 0.88)";
    c.fill();
    c.strokeStyle = "#38bdf8";
    c.lineWidth = 2.5;
    c.stroke();

    // 內圈青藍閃電星雲核心
    const coreGlow = c.createRadialGradient(mx, my, 4, mx, my, 52);
    coreGlow.addColorStop(0, "#ffffff");
    coreGlow.addColorStop(0.28, "#38bdf8");
    coreGlow.addColorStop(0.68, "#1d4ed8");
    coreGlow.addColorStop(1, "#0f172a");
    c.fillStyle = coreGlow;
    c.beginPath();
    c.arc(mx, my, 52, 0, Math.PI * 2);
    c.fill();

    // 放射狀閃電紋
    c.strokeStyle = "rgba(12, 74, 110, 0.75)";
    c.lineWidth = 1.6;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      c.beginPath();
      c.moveTo(mx + Math.cos(a) * 14, my + Math.sin(a) * 14);
      c.lineTo(mx + Math.cos(a + 0.08) * 32, my + Math.sin(a + 0.08) * 32);
      c.lineTo(mx + Math.cos(a) * 49, my + Math.sin(a) * 49);
      c.stroke();
    }

    // 16 顆外環深藍/亮藍圓燈珠
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI * 2) / 16 - Math.PI / 2;
      const lx = mx + Math.cos(a) * 63;
      const ly = my + Math.sin(a) * 63;
      const bright = i === 12 || i === 13 || i === 5;
      c.fillStyle = bright ? "#e0f2fe" : "#1e3a8a";
      c.beginPath();
      c.arc(lx, ly, 6.2, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = bright ? "#38bdf8" : "#60a5fa";
      c.lineWidth = 1.4;
      c.stroke();
    }

    // 9 顆內環紅橘黃圓燈珠
    const innerColors = ["#facc15", "#f59e0b", "#ea580c", "#dc2626", "#b91c1c", "#dc2626", "#ea580c", "#f59e0b", "#facc15"];
    for (let i = 0; i < 9; i++) {
      const a = (i * Math.PI * 2) / 9 - Math.PI / 2;
      const lx = mx + Math.cos(a) * 39;
      const ly = my + Math.sin(a) * 39;
      c.fillStyle = innerColors[i];
      c.beginPath();
      c.arc(lx, ly, 5.5, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = "#fef08a";
      c.lineWidth = 1.2;
      c.stroke();
    }

    // 正中央亮紅核心燈
    c.fillStyle = "#ef4444";
    c.beginPath();
    c.arc(mx, my, 8.5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#fef08a";
    c.beginPath();
    c.arc(mx, my, 3.8, 0, Math.PI * 2);
    c.fill();

    // 10. 經典紅色 X 警告標記 + 側邊黃色圓燈列
    c.save();
    c.translate(132, 608);
    c.strokeStyle = "#ef4444";
    c.lineWidth = 5;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(-7, -7);
    c.lineTo(7, 7);
    c.moveTo(7, -7);
    c.lineTo(-7, 7);
    c.stroke();
    c.restore();

    // 黃色圓燈點綴列
    [
      [115, 530], [118, 552], [122, 574],
      [365, 520], [362, 542], [358, 564]
    ].forEach(([lx, ly], idx) => {
      c.fillStyle = idx % 2 === 0 ? "#facc15" : "#a3e635";
      c.beginPath();
      c.arc(lx, ly, 5, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = "#fef9c3";
      c.lineWidth = 1;
      c.stroke();
    });

    // 11. 右側發射道古銅金屬底槽 + 暖白聚光光斑
    const laneGrad = c.createLinearGradient(454, 0, 496, 0);
    laneGrad.addColorStop(0, "#1c1917");
    laneGrad.addColorStop(0.5, "#5c3d28");
    laneGrad.addColorStop(1, "#181412");
    c.fillStyle = laneGrad;
    c.fillRect(454, 218, 42, 600);

    const specSpot = c.createRadialGradient(418, 480, 4, 418, 480, 58);
    specSpot.addColorStop(0, "rgba(255, 247, 237, 0.55)");
    specSpot.addColorStop(0.45, "rgba(180, 83, 9, 0.25)");
    specSpot.addColorStop(1, "rgba(0, 0, 0, 0)");
    c.fillStyle = specSpot;
    c.fillRect(350, 410, 140, 140);

    // 12. 頂部通道 A / B / C 彩繪標籤
    c.font = "900 18px Consolas, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    [
      { label: "A", x: 168 },
      { label: "B", x: 228 },
      { label: "C", x: 288 }
    ].forEach((item) => {
      c.fillStyle = "#fde047";
      c.fillText(item.label, item.x, 140);
    });

    const texture = new THREE.CanvasTexture(texCanvas);
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return texture;
  }

  /** 建立經典 Space Cadet「紅白/藍白尖刺太陽 + 深藍核心」反彈蘑菇頂蓋貼圖 */
  function createBumperCapTexture(starHex = "#dc2626", centerHex = "#1e3a8a") {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const g = c.getContext("2d");
    const cx = 128;
    const cy = 128;

    // 亮白外圈底色
    g.fillStyle = "#f8fafc";
    g.fillRect(0, 0, 256, 256);

    // 8 芒尖刺太陽星紋
    g.beginPath();
    const spikes = 8;
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i * Math.PI) / spikes;
      const r = i % 2 === 0 ? 124 : 66;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fillStyle = starHex;
    g.fill();

    // 內部白色星環
    g.beginPath();
    g.arc(cx, cy, 62, 0, Math.PI * 2);
    g.fillStyle = "#ffffff";
    g.fill();

    // 中心深藍核心圓
    g.beginPath();
    g.arc(cx, cy, 46, 0, Math.PI * 2);
    g.fillStyle = centerHex;
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = "#cbd5e1";
    g.stroke();

    return new THREE.CanvasTexture(c);
  }

  /** 建立紫白人字形條紋（Chevron）立體滑道貼圖 */
  function createStripeRampTexture() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const g = c.getContext("2d");
    g.fillStyle = "#7e22ce";
    g.fillRect(0, 0, 256, 128);

    g.fillStyle = "#e9d5ff";
    for (let x = -64; x < 320; x += 48) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 22, 0);
      g.lineTo(x + 54, 64);
      g.lineTo(x + 22, 128);
      g.lineTo(x, 128);
      g.lineTo(x + 32, 64);
      g.closePath();
      g.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3.5, 1);
    return tex;
  }

  /** 建構所有 3D 燈光、機台外殼、高架軌道與互動組件 */
  function build3DScene() {
    // 1. 柔和立體燈光系統（防止桌板過曝泛白，保留鮮明色彩對比）
    const ambient = new THREE.AmbientLight(0x9fb4e8, 0.78);
    scene.add(ambient);

    // 頂部暖白主聚光燈（營造立體陰影與金屬微高光）
    const topSpot = new THREE.SpotLight(0xfff5e4, 0.92, 70, Math.PI / 2.8, 0.65, 1);
    topSpot.position.set(1.2, 24, -3.0);
    topSpot.castShadow = true;
    topSpot.shadow.mapSize.width = 1024;
    topSpot.shadow.mapSize.height = 1024;
    topSpot.shadow.bias = -0.0005;
    scene.add(topSpot);

    // 柔和霓虹補光（點綴金屬邊緣，不沖淡桌板色彩）
    const purpleLight = new THREE.PointLight(0xa855f7, 0.42, 24);
    purpleLight.position.set(-5.8, 7.5, 3.5);
    cabinetGroup.add(purpleLight);

    const cyanLight = new THREE.PointLight(0x38bdf8, 0.38, 24);
    cyanLight.position.set(4.8, 7.5, -3.5);
    cabinetGroup.add(cyanLight);

    const warmRightLight = new THREE.PointLight(0xffb703, 0.35, 20);
    warmRightLight.position.set(6.2, 6.0, 4.5);
    cabinetGroup.add(warmRightLight);

    // 2. 桌板本體（Playfield：霧面絲絨印刷質感，杜絕過度反光泛白）
    const playfieldMat = new THREE.MeshStandardMaterial({
      map: createPlayfieldTexture(),
      roughness: 0.82,
      metalness: 0.05
    });
    const playfieldMesh = new THREE.Mesh(
      new THREE.BoxGeometry(TABLE_W * SCALE, 0.4, TABLE_H * SCALE),
      playfieldMat
    );
    playfieldMesh.position.set(0, -0.2, 0);
    playfieldMesh.receiveShadow = true;
    cabinetGroup.add(playfieldMesh);

    // 3. 經典銀灰金屬立體外框（Cabinet Bezel Frame：上下左右四邊完整立體包覆）
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xaab8cf,
      metalness: 0.62,
      roughness: 0.38
    });

    const fw = TABLE_W * SCALE;
    const fh = TABLE_H * SCALE;
    const frameThick = 0.55;
    const frameH = 1.35;

    // 左/右/上/下立體外框條（完整包覆頂部圓弧與底部邊緣）
    const topExtra = 0.55;
    const leftFrame = new THREE.Mesh(
      new THREE.BoxGeometry(frameThick, frameH, fh + frameThick * 2 + topExtra),
      frameMat
    );
    leftFrame.position.set(-fw / 2 - frameThick / 2, frameH / 2 - 0.35, -topExtra / 2);
    cabinetGroup.add(leftFrame);

    const rightFrame = new THREE.Mesh(
      new THREE.BoxGeometry(frameThick, frameH, fh + frameThick * 2 + topExtra),
      frameMat
    );
    rightFrame.position.set(fw / 2 + frameThick / 2, frameH / 2 - 0.35, -topExtra / 2);
    cabinetGroup.add(rightFrame);

    const topFrame = new THREE.Mesh(new THREE.BoxGeometry(fw + frameThick * 2, frameH, frameThick), frameMat);
    topFrame.position.set(0, frameH / 2 - 0.35, -fh / 2 - frameThick / 2 - topExtra);
    cabinetGroup.add(topFrame);

    const bottomFrame = new THREE.Mesh(new THREE.BoxGeometry(fw + frameThick * 2, 1.1, frameThick), frameMat);
    bottomFrame.position.set(0, 0.2, fh / 2 + frameThick / 2);
    cabinetGroup.add(bottomFrame);

    // 4. 所有靜態碰撞牆面轉為紅白黑三層經典立體護欄
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.45, roughness: 0.25 });
    const redTrimMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0x991b1b,
      emissiveIntensity: 0.55,
      roughness: 0.25
    });
    const blackCapMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.65, roughness: 0.3 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xc2783e, metalness: 0.85, roughness: 0.24 });
    const goldBandMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0x854d0e,
      emissiveIntensity: 0.45,
      metalness: 0.85,
      roughness: 0.2
    });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.12 });

    table.walls.forEach((seg) => {
      if (seg.type === "slingshot" || seg.type === "slingSide") return;
      const x1 = toWX(seg.x1);
      const z1 = toWZ(seg.y1);
      const x2 = toWX(seg.x2);
      const z2 = toWZ(seg.y2);
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 0.001) return;

      const isShooterWall = seg.x1 >= 450 && seg.x2 >= 450;
      const h = seg.type === "wall" ? 0.82 : 0.62;
      const thick = seg.type === "wall" ? 0.17 : 0.12;
      const mat = isShooterWall ? copperMat : seg.type === "divider" ? redTrimMat : wallMat;

      const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, h, thick), mat);
      mesh.position.set((x1 + x2) / 2, h / 2, (z1 + z2) / 2);
      mesh.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      cabinetGroup.add(mesh);

      // 非發射道的牆面加上經典紅白黑頂部飾條
      if (!isShooterWall && seg.type === "wall") {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, thick + 0.04), redTrimMat);
        trim.position.set((x1 + x2) / 2, h + 0.06, (z1 + z2) / 2);
        trim.rotation.y = mesh.rotation.y;
        cabinetGroup.add(trim);
      }
    });

    // 5. 華麗裝飾：右上古銅金立體高架管道 + 亮金色束環（還原截圖右側經典銅管）
    const copperCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(toWX(474), 0.78, toWZ(780)),
      new THREE.Vector3(toWX(474), 0.86, toWZ(260)),
      new THREE.Vector3(toWX(448), 1.08, toWZ(120)),
      new THREE.Vector3(toWX(340), 1.08, toWZ(42)),
      new THREE.Vector3(toWX(220), 0.94, toWZ(36))
    ]);
    const copperTube = new THREE.Mesh(
      new THREE.TubeGeometry(copperCurve, 48, 0.25, 14, false),
      new THREE.MeshStandardMaterial({
        color: 0xd98a4a,
        metalness: 0.88,
        roughness: 0.2
      })
    );
    copperTube.castShadow = true;
    cabinetGroup.add(copperTube);

    // 銅管上的金色與銀色束環
    [0.14, 0.34, 0.56, 0.72, 0.88].forEach((t, idx) => {
      const pt = copperCurve.getPoint(t);
      const tangent = copperCurve.getTangent(t);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.28, 0.06, 10, 20),
        idx % 2 === 0 ? goldBandMat : chromeMat
      );
      ring.position.copy(pt);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent);
      cabinetGroup.add(ring);
    });

    // 5b. 右上角黑紅金屬高架環形軌道 + 藍色發光金屬橋肋（高度還原截圖右上黑紅彎道）
    const innerTrackCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(toWX(352), 0.76, toWZ(116)),
      new THREE.Vector3(toWX(404), 0.84, toWZ(170)),
      new THREE.Vector3(toWX(412), 0.84, toWZ(248)),
      new THREE.Vector3(toWX(378), 0.74, toWZ(320))
    ]);
    const innerTrack = new THREE.Mesh(
      new THREE.TubeGeometry(innerTrackCurve, 28, 0.24, 10, false),
      blackCapMat
    );
    innerTrack.castShadow = true;
    cabinetGroup.add(innerTrack);

    const blueRibMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x2563eb,
      emissiveIntensity: 1.35,
      metalness: 0.5
    });
    [0.2, 0.42, 0.64, 0.84].forEach((t) => {
      const pt = innerTrackCurve.getPoint(t);
      const tan = innerTrackCurve.getTangent(t);
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.055, 8, 18), blueRibMat);
      rib.position.copy(pt);
      rib.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
      cabinetGroup.add(rib);
    });

    // 6. 華麗裝飾：左側紫色立體高架平台 + 3 顆藍白尖刺太陽小蘑菇 + 紫白人字紋 U 型高架滑梯
    const purpleDeckMat = new THREE.MeshStandardMaterial({
      color: 0x9362e8,
      emissive: 0x4c1d95,
      emissiveIntensity: 0.28,
      roughness: 0.32,
      metalness: 0.28
    });
    const purpleDeck = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.18, 4.3), purpleDeckMat);
    purpleDeck.position.set(toWX(42), 0.88, toWZ(492));
    purpleDeck.castShadow = true;
    cabinetGroup.add(purpleDeck);

    // 紫色高架平台上的 3 顆「藍白尖刺太陽」小蘑菇
    const blueCapTex = createBumperCapTexture("#1d4ed8", "#1e3a8a");
    const miniBumperPositions = [
      { x: 34, y: 506 },
      { x: 58, y: 520 },
      { x: 38, y: 542 }
    ];
    miniBumperPositions.forEach((mp) => {
      const mg = new THREE.Group();
      mg.position.set(toWX(mp.x), 0.96, toWZ(mp.y));
      const mBase = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.22, 0.22, 16),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
      );
      mBase.position.y = 0.11;
      mg.add(mBase);
      const mCap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.27, 0.28, 0.1, 18),
        new THREE.MeshStandardMaterial({ map: blueCapTex, roughness: 0.25 })
      );
      mCap.position.y = 0.26;
      mg.add(mCap);
      cabinetGroup.add(mg);
    });

    // 紫色平台上方 3 個紅白迷你滾過槽裝飾
    [32, 44, 56].forEach((sx) => {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.32), redTrimMat);
      slot.position.set(toWX(sx), 1.03, toWZ(456));
      cabinetGroup.add(slot);
    });

    // 寬大紫白人字形條紋 U 型高架滑梯
    const purpleRampCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(toWX(40), 1.0, toWZ(450)),
      new THREE.Vector3(toWX(48), 1.38, toWZ(362)),
      new THREE.Vector3(toWX(94), 1.48, toWZ(324)),
      new THREE.Vector3(toWX(142), 1.24, toWZ(368))
    ]);
    const purpleRamp = new THREE.Mesh(
      new THREE.TubeGeometry(purpleRampCurve, 32, 0.36, 12, false),
      new THREE.MeshStandardMaterial({
        map: createStripeRampTexture(),
        roughness: 0.28,
        metalness: 0.3
      })
    );
    purpleRamp.castShadow = true;
    cabinetGroup.add(purpleRamp);

    // 6b. 兩組經典黑紅頂蓋亮黃色三聯目標靶座裝飾（還原蘑菇附近經典黃靶銀行）
    function addYellowTargetBank(wx, wz, rotY) {
      const bank = new THREE.Group();
      bank.position.set(toWX(wx), 0, toWZ(wz));
      bank.rotation.y = rotY;
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.65, 0.38), blackCapMat);
      body.position.y = 0.33;
      body.castShadow = true;
      bank.add(body);
      const topTrim = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 0.42), redTrimMat);
      topTrim.position.y = 0.68;
      bank.add(topTrim);
      [-0.34, 0, 0.34].forEach((ox) => {
        const yFace = new THREE.Mesh(
          new THREE.BoxGeometry(0.26, 0.46, 0.08),
          new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xca8a04, emissiveIntensity: 0.55 })
        );
        yFace.position.set(ox, 0.32, 0.21);
        bank.add(yFace);
      });
      cabinetGroup.add(bank);
    }
    addYellowTargetBank(132, 224, 0.36);
    addYellowTargetBank(240, 424, -0.18);

    // 7. 單向閘門 3D 指示光柵
    gateMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.65, 2.3),
      new THREE.MeshStandardMaterial({
        color: 0x38f99a,
        emissive: 0x38f99a,
        emissiveIntensity: 0.75,
        transparent: true,
        opacity: 0.75
      })
    );
    gateMesh.position.set(toWX(454), 0.36, toWZ(172));
    cabinetGroup.add(gateMesh);

    // 8. 鍍鉻圓形金屬柱（Posts）
    const postGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.72, 16);
    table.posts.forEach((p) => {
      const m = new THREE.Mesh(postGeo, chromeMat);
      m.position.set(toWX(p.x), 0.36, toWZ(p.y));
      m.castShadow = true;
      cabinetGroup.add(m);
    });

    // 9. 三顆經典 Space Cadet 紅白尖刺太陽藍心立體反彈蘑菇（Pop Bumpers）
    const redSunCapTex = createBumperCapTexture("#dc2626", "#1e3a8a");
    const bumperGlowColors = [0x00f0ff, 0xff2a85, 0xffd166];

    bumperMeshes = table.bumpers.map((b, idx) => {
      const glowHex = bumperGlowColors[idx % bumperGlowColors.length];
      const group = new THREE.Group();
      group.position.set(toWX(b.x), 0, toWZ(b.y));

      const r3 = b.r * SCALE;
      // 底部發光霓虹環
      const ringMat = new THREE.MeshStandardMaterial({
        color: glowHex,
        emissive: glowHex,
        emissiveIntensity: 0.9,
        roughness: 0.2
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r3 * 0.96, 0.08, 12, 28), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.12;
      group.add(ring);

      // 經典亮白立體圓柱底座
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(r3 * 0.68, r3 * 0.82, 0.58, 24),
        new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.25, roughness: 0.28 })
      );
      base.position.y = 0.32;
      base.castShadow = true;
      group.add(base);

      // 經典「紅白尖刺太陽 + 深藍核心」立體圓頂帽蓋
      const capMat = new THREE.MeshStandardMaterial({
        map: redSunCapTex,
        emissive: glowHex,
        emissiveIntensity: 0.18,
        roughness: 0.2,
        metalness: 0.2
      });
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(r3 * 1.0, r3 * 1.06, 0.24, 24), capMat);
      cap.position.y = 0.72;
      cap.castShadow = true;
      group.add(cap);

      // 撞擊爆閃專屬點光源
      const light = new THREE.PointLight(glowHex, 0.45, 7.8);
      light.position.y = 1.25;
      group.add(light);

      cabinetGroup.add(group);
      return { group, capMat, ringMat, light };
    });

    // 10. 立體 3D 三角形彈跳墊（Slingshots）
    slingshotMeshes = table.slingshots.map((s) => {
      const shape = new THREE.Shape();
      shape.moveTo(toWX(s.points[0].x), -toWZ(s.points[0].y));
      shape.lineTo(toWX(s.points[1].x), -toWZ(s.points[1].y));
      shape.lineTo(toWX(s.points[2].x), -toWZ(s.points[2].y));
      shape.closePath();

      const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.58,
        bevelEnabled: true,
        bevelThickness: 0.08,
        bevelSize: 0.06,
        bevelSegments: 2
      });
      extrudeGeo.rotateX(-Math.PI / 2);

      const mat = new THREE.MeshStandardMaterial({
        color: 0x1e2b58,
        emissive: 0xff2a85,
        emissiveIntensity: 0.35,
        metalness: 0.6,
        roughness: 0.25
      });
      const mesh = new THREE.Mesh(extrudeGeo, mat);
      mesh.position.y = 0.05;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      cabinetGroup.add(mesh);

      // 彈跳斜邊亮紅霓虹燈條
      const pA = s.points[0];
      const pB = s.points[2];
      const x1 = toWX(pA.x), z1 = toWZ(pA.y);
      const x2 = toWX(pB.x), z2 = toWZ(pB.y);
      const len = Math.hypot(x2 - x1, z2 - z1);
      const stripMat = new THREE.MeshStandardMaterial({
        color: 0xff4d8d,
        emissive: 0xff2a85,
        emissiveIntensity: 1.1
      });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(len, 0.16, 0.1), stripMat);
      strip.position.set((x1 + x2) / 2, 0.68, (z1 + z2) / 2);
      strip.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
      cabinetGroup.add(strip);

      return { mat, stripMat };
    });

    // 11. 頂部滾過通道 A / B / C 立體發光燈座
    rolloverMeshes = table.rollovers.map((ro) => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x1e3a8a,
        emissive: 0x00f0ff,
        emissiveIntensity: 0.15,
        roughness: 0.25
      });
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.12, 20), mat);
      mesh.position.set(toWX(ro.x), 0.06, toWZ(ro.y));
      cabinetGroup.add(mesh);
      return { mat };
    });

    // 12. 側邊立體燃料目標靶（Drop Targets）
    targetMeshes = table.targets.map((t) => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xff6b35,
        emissive: 0xff6b35,
        emissiveIntensity: 0.6,
        roughness: 0.25,
        metalness: 0.4
      });
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(t.w * SCALE, 0.68, t.h * SCALE),
        mat
      );
      mesh.position.set(toWX(t.x + t.w / 2), 0.34, toWZ(t.y + t.h / 2));
      mesh.castShadow = true;
      cabinetGroup.add(mesh);
      return { mesh, mat };
    });

    // 13. 立體黑洞蟲洞（Wormhole）
    const whGroup = new THREE.Group();
    whGroup.position.set(toWX(table.wormhole.x), 0.08, toWZ(table.wormhole.y));

    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.08, 24),
      new THREE.MeshBasicMaterial({ color: 0x02030a })
    );
    whGroup.add(core);

    wormholeOuterRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.56, 0.07, 12, 32),
      new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0xa855f7, emissiveIntensity: 1.4 })
    );
    wormholeOuterRing.rotation.x = Math.PI / 2;
    whGroup.add(wormholeOuterRing);

    wormholeInnerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.34, 0.05, 10, 24),
      new THREE.MeshStandardMaterial({ color: 0x00f0ff, emissive: 0x00f0ff, emissiveIntensity: 1.3 })
    );
    wormholeInnerRing.rotation.x = Math.PI / 2;
    wormholeInnerRing.position.y = 0.08;
    whGroup.add(wormholeInnerRing);

    const whLight = new THREE.PointLight(0xa855f7, 0.9, 6);
    whLight.position.y = 0.8;
    whGroup.add(whLight);
    cabinetGroup.add(whGroup);

    // 14. 中央任務環 10 顆立體發光燈珠（隨倍率依序點亮）
    missionRingMeshes = [];
    for (let i = 0; i < 10; i++) {
      const ang = (i * Math.PI * 2) / 10 - Math.PI / 2;
      const mat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        emissive: 0xffd166,
        emissiveIntensity: 0.08
      });
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 12), mat);
      lamp.position.set(toWX(240 + Math.cos(ang) * 63), 0.1, toWZ(548 + Math.sin(ang) * 63));
      cabinetGroup.add(lamp);
      missionRingMeshes.push(mat);
    }

    // 15. 左右經典 Space Cadet 紅白立體擋板（Flippers）
    function createFlipperMesh(f) {
      const pivot = new THREE.Group();
      pivot.position.set(toWX(f.x), 0.34, toWZ(f.y));

      const len3 = f.length * SCALE;
      const rBase = f.baseRadius * SCALE;
      const rTip = f.tipRadius * SCALE;

      // 白色立體本體
      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        metalness: 0.4,
        roughness: 0.22
      });
      const body = new THREE.Mesh(new THREE.BoxGeometry(len3 * 0.72, 0.56, rBase * 1.7), bodyMat);
      body.position.x = len3 * 0.36;
      body.castShadow = true;
      pivot.add(body);

      // 亮紅橡膠前段
      const tipMat = new THREE.MeshStandardMaterial({
        color: 0xff3b5c,
        emissive: 0x991b1b,
        emissiveIntensity: 0.35,
        roughness: 0.3
      });
      const front = new THREE.Mesh(new THREE.BoxGeometry(len3 * 0.36, 0.58, rTip * 2.1), tipMat);
      front.position.x = len3 * 0.82;
      front.castShadow = true;
      pivot.add(front);

      // 樞軸圓柱 + 尖端圓柱
      const baseCyl = new THREE.Mesh(new THREE.CylinderGeometry(rBase, rBase, 0.6, 18), bodyMat);
      baseCyl.castShadow = true;
      pivot.add(baseCyl);

      const screw = new THREE.Mesh(new THREE.CylinderGeometry(rBase * 0.45, rBase * 0.45, 0.66, 14), chromeMat);
      pivot.add(screw);

      const tipCyl = new THREE.Mesh(new THREE.CylinderGeometry(rTip, rTip, 0.58, 16), tipMat);
      tipCyl.position.x = len3;
      tipCyl.castShadow = true;
      pivot.add(tipCyl);

      cabinetGroup.add(pivot);
      return pivot;
    }

    flipperMeshes.left = createFlipperMesh(table.flippers.left);
    flipperMeshes.right = createFlipperMesh(table.flippers.right);

    // 16. 發射器彈簧與立體金屬拉桿
    plungerHeadMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.74, 0.48, 0.26),
      chromeMat
    );
    plungerHeadMesh.position.set(toWX(475), 0.3, toWZ(plunger.restY));
    plungerHeadMesh.castShadow = true;
    cabinetGroup.add(plungerHeadMesh);

    plungerSpringMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 1.0, 12),
      copperMat
    );
    plungerSpringMesh.rotation.x = Math.PI / 2;
    plungerSpringMesh.position.set(toWX(475), 0.28, toWZ(800));
    cabinetGroup.add(plungerSpringMesh);

    plungerGlowMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.16, 1),
      new THREE.MeshBasicMaterial({ color: 0x00f0ff })
    );
    plungerGlowMesh.visible = false;
    cabinetGroup.add(plungerGlowMesh);

    // 17. 高光澤鍍鉻立體鋼珠（Chrome Steel Pinball）
    const ballGeo = new THREE.SphereGeometry(BALL_RADIUS * SCALE, 28, 28);
    const ballMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.96,
      roughness: 0.08,
      emissive: 0x1e3a8a,
      emissiveIntensity: 0.18
    });
    ballMesh = new THREE.Mesh(ballGeo, ballMat);
    ballMesh.castShadow = true;
    cabinetGroup.add(ballMesh);

    // 彈珠隨行微光
    ballLight = new THREE.PointLight(0x7dd3fc, 0.65, 5.2);
    cabinetGroup.add(ballLight);

    // 彈珠 3D 尾跡光點
    trailMeshes = [];
    for (let i = 0; i < 8; i++) {
      const tm = new THREE.Mesh(
        new THREE.SphereGeometry(BALL_RADIUS * SCALE * (0.25 + (i / 8) * 0.55), 10, 10),
        new THREE.MeshBasicMaterial({
          color: 0x00f0ff,
          transparent: true,
          opacity: (i + 1) * 0.045
        })
      );
      tm.visible = false;
      cabinetGroup.add(tm);
      trailMeshes.push(tm);
    }
  }

  /** 響應式同步 Three.js 與疊層 Canvas 尺寸（自動補償窄螢幕比例，確保整台彈珠台完整入鏡） */
  function resizeRenderer() {
    const w = stageEl.clientWidth || 620;
    const h = stageEl.clientHeight || 820;
    const aspect = w / h;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);

    // 根據寬高比自動拉遠或貼近，確保梯形機台最寬的左右下角永遠完整在畫面內
    const idealAspect = 0.8;
    const distScale = aspect < idealAspect ? idealAspect / Math.max(aspect, 0.45) : 1;
    CLASSIC_CAM_POS.copy(BASE_CAM_POS).multiplyScalar(distScale);
    if (!dynamicCamera) {
      camera.position.copy(CLASSIC_CAM_POS);
      camera.lookAt(CLASSIC_CAM_TARGET);
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    hudCanvas.width = w * dpr;
    hudCanvas.height = h * dpr;
    hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  build3DScene();
  resizeRenderer();
  window.addEventListener("resize", resizeRenderer);
  if (typeof ResizeObserver !== "undefined") {
    const stageObserver = new ResizeObserver(() => resizeRenderer());
    stageObserver.observe(stageEl);
  }

  /** 行動裝置輕微觸覺震動回饋 */
  function vibrate(ms = 12) {
    if (navigator.vibrate) {
      try { navigator.vibrate(ms); } catch (_) {}
    }
  }

  /** 顯示機台上方輕量狀態 Toast */
  let toastTimeout = null;
  function showToast(msg, iconClass = "fa-circle-info") {
    if (!elToast || !elToastText) return;
    elToast.innerHTML = `<i class="fa-solid ${iconClass}"></i><span>${msg}</span>`;
    elToast.classList.add("show");
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      elToast.classList.remove("show");
    }, 2200);
  }

  /** 按下鍵盤時同步點亮操作指南對應列 */
  function setKeyHintActive(hintName, active) {
    const item = document.querySelector(`.key-list li[data-key-hint="${hintName}"]`);
    if (item) item.classList.toggle("key-active", active);
  }

  /** 全螢幕模式切換 */
  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  document.addEventListener("fullscreenchange", () => {
    const isFs = Boolean(document.fullscreenElement);
    if (btnFullscreenTop) {
      btnFullscreenTop.classList.toggle("active", isFs);
      btnFullscreenTop.innerHTML = isFs
        ? `<i class="fa-solid fa-compress"></i>`
        : `<i class="fa-solid fa-expand"></i>`;
    }
    setTimeout(resizeRenderer, 80);
  });

  /** 產生 3D 立體爆裂火花粒子 */
  const particleGeo = new THREE.SphereGeometry(0.085, 6, 6);
  function spawnParticles3D(x, y, hexColor, count = 12) {
    const mat = new THREE.MeshBasicMaterial({ color: hexColor, transparent: true, opacity: 1 });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(particleGeo, mat.clone());
      m.position.set(toWX(x), 0.45, toWZ(y));
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.8 + Math.random() * 5.5;
      cabinetGroup.add(m);
      particles3D.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 3.2 + Math.random() * 4.2,
        vz: Math.sin(ang) * spd,
        life: 0.42 + Math.random() * 0.25,
        maxLife: 0.67
      });
    }
  }

  // =========================================
  // HUD 與遊戲邏輯
  // =========================================
  function setDmdMessage(msg, duration = 2.6) {
    elDmd.textContent = msg;
    dmdTimer = duration;
  }

  function getCurrentRank(sc) {
    let rank = RANKS[0];
    for (const r of RANKS) {
      if (sc >= r.min) rank = r;
    }
    return rank;
  }

  function formatScore(num) {
    return Math.floor(num).toLocaleString("en-US");
  }

  function updateHUD() {
    elScore.textContent = formatScore(score).padStart(7, "0");
    elHighScore.textContent = formatScore(highScore).padStart(7, "0");
    elMultiplier.textContent = `${multiplier}X`;
    elClassicBallNum.textContent = String(ballNumber);

    elMobileScore.textContent = formatScore(score);
    elMobileHigh.textContent = formatScore(highScore);
    elMobileBalls.textContent = String(ballsLeft);
    elMobileMult.textContent = `${multiplier}X`;

    elBallIndicators.innerHTML = "";
    const totalDots = Math.max(3, ballsLeft);
    for (let i = 0; i < totalDots; i++) {
      const dot = document.createElement("span");
      dot.className = "ball-dot" + (i >= ballsLeft ? " spent" : "");
      elBallIndicators.appendChild(dot);
    }

    const rank = getCurrentRank(score);
    elRankName.textContent = rank.name;
    elRankIcon.innerHTML = `<i class="fa-solid ${rank.icon}"></i>`;

    const f = Math.max(0, Math.min(100, Math.round(fuel)));
    elFuelPercent.textContent = `${f}%`;
    elFuelBarFill.style.width = `${f}%`;

    for (let i = 0; i < 3; i++) {
      elMissionLights[i].classList.toggle("lit", table.rollovers[i].lit);
    }
    elMissionLights[3].classList.toggle("lit", wormholeLit);

    // 同步 3D 中央任務燈環亮燈數
    missionRingMeshes.forEach((mat, idx) => {
      const lit = idx < multiplier;
      mat.emissiveIntensity = lit ? 1.4 : 0.08;
      mat.color.setHex(lit ? 0xffd166 : 0x334155);
    });
  }

  function addScore(basePoints, x, y, color = "#00f0ff") {
    if (tilted) return;
    const fuelBonus = fuel >= 70 ? 1.2 : 1;
    const gained = Math.round(basePoints * multiplier * fuelBonus);
    const prevRank = getCurrentRank(score);
    score += gained;

    if (score > highScore) {
      highScore = score;
      localStorage.setItem(HIGH_SCORE_KEY, String(highScore));
    }

    if (typeof x === "number" && typeof y === "number") {
      popups.push({
        wx: toWX(x),
        wy: 1.0,
        wz: toWZ(y),
        text: `+${gained}`,
        color,
        life: 0.9,
        maxLife: 0.9
      });
    }

    const newRank = getCurrentRank(score);
    if (newRank.name !== prevRank.name) {
      audio.playBonus();
      vibrate([20, 30, 20]);
      setDmdMessage(`晉升軍階！${newRank.name}`, 3.5);
      showToast(`晉升軍階：${newRank.name}`, newRank.icon);
    }

    if (!extraBallAwarded && score >= 50000) {
      extraBallAwarded = true;
      ballsLeft += 1;
      audio.playBonus();
      vibrate([30, 40, 30]);
      setDmdMessage("突破 50,000 分！獲得額外彈珠 +1", 4);
      showToast("獲得額外彈珠 +1！", "fa-circle-dot");
    }

    updateHUD();
  }

  function triggerShake(magnitude = 0.22, duration = 0.14) {
    shakeMag = Math.max(shakeMag, magnitude);
    shakeTime = Math.max(shakeTime, duration);
  }

  let trailHistory = [];

  function resetBallToShooter() {
    ball.x = 475;
    ball.y = plunger.restY - ball.r - 4;
    ball.vx = 0;
    ball.vy = 0;
    ball.inShooterLane = true;
    trailHistory = [];
    plunger.charging = false;
    plunger.power = 0;
    tilted = false;
    nudgeCount = 0;
    table.wormhole.captureTimer = 0;
    setDmdMessage("按住空白鍵或發射鈕蓄力，放開射出！", 3.5);
  }

  function startNewGame() {
    audio.ensureContext();
    audio.playStart();
    table = createTableLayout();
    score = 0;
    ballsLeft = 3;
    ballNumber = 1;
    extraBallAwarded = false;
    multiplier = 1;
    fuel = 100;
    comboCount = 0;
    comboTimer = 0;
    wormholeLit = false;
    popups = [];
    state = "playing";

    resetBallToShooter();
    elOverlay.classList.add("hidden");
    elOverlayScoreBox.classList.add("hidden");
    updatePauseUI();
    updateHUD();
  }

  function togglePause() {
    if (state === "playing") {
      state = "paused";
      elOverlayTitle.textContent = "GAME PAUSED";
      elOverlaySubtitle.textContent = "按 F3 / P 或點擊按鈕繼續遊戲";
      elOverlayScoreBox.classList.add("hidden");
      btnStartGame.innerHTML = `<i class="fa-solid fa-play"></i> 繼續遊戲`;
      elOverlay.classList.remove("hidden");
      setDmdMessage("Game Paused — F3 to Resume", 99);
      updatePauseUI();
    } else if (state === "paused") {
      state = "playing";
      elOverlay.classList.add("hidden");
      setDmdMessage("太空任務恢復進行！", 2);
      updatePauseUI();
    }
  }

  function updatePauseUI() {
    const isPaused = state === "paused";
    btnPause.innerHTML = isPaused
      ? `<i class="fa-solid fa-play"></i> 繼續`
      : `<i class="fa-solid fa-pause"></i> 暫停`;
    btnPauseTop.innerHTML = isPaused
      ? `<i class="fa-solid fa-play"></i>`
      : `<i class="fa-solid fa-pause"></i>`;
  }

  function toggleCameraMode() {
    dynamicCamera = !dynamicCamera;
    btnCameraTop.classList.toggle("active", dynamicCamera);
    const label = dynamicCamera ? "3D 動態追球視角" : "經典 Space Cadet 立體視角";
    setDmdMessage(`切換至：${label}`, 2.4);
    showToast(label, "fa-video");
  }

  function triggerGameOver() {
    state = "gameover";
    const rank = getCurrentRank(score);
    elOverlayTitle.textContent = "MISSION OVER";
    elOverlaySubtitle.textContent = "所有彈珠已耗盡，歡迎再戰！";
    elFinalScore.textContent = formatScore(score);
    elFinalRank.textContent = rank.name;
    elOverlayScoreBox.classList.remove("hidden");
    btnStartGame.innerHTML = `<i class="fa-solid fa-rotate-right"></i> 再玩一次`;
    elOverlay.classList.remove("hidden");
    setDmdMessage("遊戲結束！點擊再玩一次挑戰高分", 5);
  }

  function releasePlunger() {
    if (state !== "playing") return;
    if (ball.inShooterLane && ball.x > 454 && plunger.power > 0.05) {
      const launchSpeed = 880 + plunger.power * 620 + (Math.random() - 0.5) * 35;
      ball.vy = -launchSpeed;
      ball.vx = -12;
      audio.playLaunch(plunger.power);
      vibrate(22);
      spawnParticles3D(ball.x, ball.y + ball.r, 0x00f0ff, 14);
      setDmdMessage("彈珠發射！太空任務啟動", 2.2);
    }
    plunger.charging = false;
    plunger.power = 0;
  }

  function nudgeTable(dir = 0) {
    if (state !== "playing" || tilted || ball.inShooterLane) return;

    nudgeCount += 1;
    nudgeDecayTimer = 3.2;
    triggerShake(0.32, 0.16);
    vibrate(18);

    if (nudgeCount >= 3) {
      tilted = true;
      table.flippers.left.pressed = false;
      table.flippers.right.pressed = false;
      audio.playTilt();
      vibrate([40, 30, 40]);
      setDmdMessage("TILT！過度搖晃，本球擋板已鎖定", 4);
      showToast("TILT！擋板已暫時鎖定", "fa-triangle-exclamation");
      return;
    }

    audio.playNudge();
    const pushX = dir !== 0 ? dir * 135 : (Math.random() < 0.5 ? -1 : 1) * 115;
    ball.vx += pushX;
    ball.vy -= 140;
    setDmdMessage(`輕推機台！警告 (${nudgeCount}/3)`, 1.5);
  }

  function toggleSound() {
    const enabled = audio.toggle();
    const icon = enabled ? "fa-volume-high" : "fa-volume-xmark";
    btnSound.innerHTML = `<i class="fa-solid ${icon}"></i> ${enabled ? "音效開" : "已靜音"}`;
    btnSoundTop.innerHTML = `<i class="fa-solid ${icon}"></i>`;
    showToast(enabled ? "音效已開啟" : "音效已靜音", icon);
  }

  function setFlipper(side, pressed) {
    if (state !== "playing" || tilted) {
      table.flippers[side].pressed = false;
      return;
    }
    const f = table.flippers[side];
    if (pressed && !f.pressed) {
      audio.playFlipper();
      vibrate(10);
    }
    f.pressed = pressed;
  }

  // =========================================
  // 物理主更新迴圈
  // =========================================
  function updatePhysics(dt) {
    if (plunger.charging && ball.inShooterLane) {
      plunger.power = Math.min(1, plunger.power + dt * 1.15);
    }

    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      if (shakeTime === 0) shakeMag = 0;
    }
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) comboCount = 0;
    }
    if (nudgeDecayTimer > 0) {
      nudgeDecayTimer -= dt;
      if (nudgeDecayTimer <= 0) nudgeCount = 0;
    }
    if (dmdTimer > 0) {
      dmdTimer -= dt;
      if (dmdTimer <= 0 && state === "playing") {
        elDmd.textContent = tilted
          ? "TILT 鎖定中..."
          : `倍率 ${multiplier}X ｜ 燃料 ${Math.round(fuel)}%`;
      }
    }

    if (!ball.inShooterLane && fuel > 0) {
      fuel = Math.max(0, fuel - dt * 1.1);
    }

    table.bumpers.forEach((b) => (b.flash = Math.max(0, b.flash - dt * 4.5)));
    table.slingshots.forEach((s) => (s.flash = Math.max(0, s.flash - dt * 5)));
    table.targets.forEach((t) => (t.flash = Math.max(0, t.flash - dt * 4)));
    table.rollovers.forEach((r) => (r.cooldown = Math.max(0, r.cooldown - dt)));
    table.wormhole.spin += dt * 3.8;
    table.wormhole.cooldown = Math.max(0, table.wormhole.cooldown - dt);

    // 蟲洞吸住期間
    if (table.wormhole.captureTimer > 0) {
      table.wormhole.captureTimer -= dt;
      ball.x += (table.wormhole.x - ball.x) * Math.min(1, dt * 16);
      ball.y += (table.wormhole.y - ball.y) * Math.min(1, dt * 16);
      ball.vx = 0;
      ball.vy = 0;

      if (table.wormhole.captureTimer <= 0) {
        const angle = 0.25 + Math.random() * 0.65;
        const speed = 780 + Math.random() * 240;
        ball.vx = Math.cos(angle) * speed;
        ball.vy = Math.sin(angle) * speed;
        table.wormhole.cooldown = 1.6;
        spawnParticles3D(table.wormhole.x, table.wormhole.y, 0xc084fc, 18);
        triggerShake(0.26, 0.15);
        setDmdMessage("蟲洞跳躍完成！獲得獎勵分數", 2.2);
      }
      return;
    }

    // 子步進物理模擬
    const subDt = dt / SUB_STEPS;
    const flipSpeedUp = 21;
    const flipSpeedDown = 14;

    for (let step = 0; step < SUB_STEPS; step++) {
      ["left", "right"].forEach((side) => {
        const f = table.flippers[side];
        f.prevAngle = f.angle;
        const target = f.pressed ? f.activeAngle : f.restAngle;
        const diff = target - f.angle;
        const speed = f.pressed ? flipSpeedUp : flipSpeedDown;
        const maxDelta = speed * subDt;

        if (Math.abs(diff) <= maxDelta) f.angle = target;
        else f.angle += Math.sign(diff) * maxDelta;
        f.angularVelocity = (f.angle - f.prevAngle) / subDt;
      });

      ball.vy += GRAVITY * subDt;
      ball.vx *= 0.9997;
      ball.vy *= 0.9997;

      ball.x += ball.vx * subDt;
      ball.y += ball.vy * subDt;

      // 發射器拉桿頂端支撐
      if (ball.x > 454 && ball.y > 650) {
        const plungerTopY = plunger.restY + plunger.power * plunger.maxPull;
        if (ball.y + ball.r > plungerTopY) {
          ball.y = plungerTopY - ball.r;
          if (ball.vy > 0) ball.vy *= -0.15;
        }
      }

      if (ball.inShooterLane && ball.x < 444) {
        ball.inShooterLane = false;
      }

      // 單向閘門
      if (!ball.inShooterLane) {
        const gateSeg = { x1: 454, y1: 112, x2: 454, y2: 222, restitution: 0.65, type: "wall" };
        if (ball.vx > 0) collideBallSegment(ball, gateSeg);
      }

      // 牆面與三角形彈跳墊
      for (const seg of table.walls) {
        const res = collideBallSegment(ball, seg);
        if (res && res.type === "slingshot") {
          res.slingRef.flash = 1;
          audio.playSlingshot();
          addScore(350, res.cx, res.cy, "#ff4d8d");
          spawnParticles3D(res.cx, res.cy, 0xff2a85, 12);
          triggerShake(0.16, 0.09);
        }
      }

      // 金屬柱
      for (const post of table.posts) {
        collideBallCircle(ball, post.x, post.y, post.r, 0.72, 0);
      }

      // 反彈蘑菇
      for (const bumper of table.bumpers) {
        const res = collideBallCircle(ball, bumper.x, bumper.y, bumper.r, 0.9, 580);
        if (res) {
          bumper.flash = 1;
          comboCount += 1;
          comboTimer = 2.0;
          fuel = Math.min(100, fuel + 4);
          audio.playBumper(comboCount);
          addScore(bumper.points + comboCount * 50, bumper.x, bumper.y - bumper.r, bumper.color);
          spawnParticles3D(res.cx, res.cy, new THREE.Color(bumper.color).getHex(), 14);
          triggerShake(0.2, 0.1);
        }
      }

      // 側邊目標靶
      for (const target of table.targets) {
        const res = collideBallRect(ball, target);
        if (res) {
          target.flash = 1;
          if (!target.hit) {
            target.hit = true;
            fuel = Math.min(100, fuel + 12);
            audio.playTarget();
            addScore(600, target.x + target.w / 2, target.y, "#38f99a");
            spawnParticles3D(res.cx, res.cy, 0x38f99a, 10);

            const sideTargets = table.targets.filter((t) => t.side === target.side);
            if (sideTargets.every((t) => t.hit)) {
              fuel = 100;
              audio.playBonus();
              addScore(3000, 240, 440, "#ffd166");
              setDmdMessage("目標靶全清！燃料滿格 +3000", 2.8);
              setTimeout(() => {
                sideTargets.forEach((t) => (t.hit = false));
              }, 800);
            }
          }
        }
      }

      collideBallFlipper(ball, table.flippers.left);
      collideBallFlipper(ball, table.flippers.right);
      clampVelocity(ball);
    }

    // 滾過通道 A / B / C
    table.rollovers.forEach((ro, idx) => {
      const dx = ball.x - ro.x;
      const dy = ball.y - ro.y;
      if (dx * dx + dy * dy < (ball.r + ro.r) * (ball.r + ro.r) && ro.cooldown <= 0) {
        ro.cooldown = 0.65;
        ro.lit = true;
        fuel = Math.min(100, fuel + 10);
        audio.playRollover(idx);
        addScore(400, ro.x, ro.y, "#00f0ff");
        spawnParticles3D(ro.x, ro.y, 0x00f0ff, 10);

        if (table.rollovers.every((r) => r.lit)) {
          multiplier = Math.min(10, multiplier + 1);
          audio.playBonus();
          addScore(2500, 228, 130, "#ffd166");
          setDmdMessage(`A-B-C 全亮！分數倍率升級至 ${multiplier}X`, 3);
          table.rollovers.forEach((r) => (r.lit = false));
        }
        updateHUD();
      }
    });

    // 蟲洞感應
    if (table.wormhole.cooldown <= 0 && !ball.inShooterLane) {
      const dx = ball.x - table.wormhole.x;
      const dy = ball.y - table.wormhole.y;
      if (dx * dx + dy * dy < (table.wormhole.r + 4) * (table.wormhole.r + 4)) {
        table.wormhole.captureTimer = 0.55;
        wormholeLit = true;
        fuel = Math.min(100, fuel + 25);
        audio.playWormhole();
        addScore(2000, table.wormhole.x, table.wormhole.y - 20, "#c084fc");
        spawnParticles3D(table.wormhole.x, table.wormhole.y, 0xc084fc, 16);
        setDmdMessage("進入黑洞蟲洞！正在充能傳送...", 1.5);
        updateHUD();
      }
    }

    // 3D 尾跡歷史紀錄
    const spd = Math.hypot(ball.vx, ball.vy);
    if (spd > 240) {
      trailHistory.push({ x: toWX(ball.x), z: toWZ(ball.y) });
      if (trailHistory.length > trailMeshes.length) trailHistory.shift();
    } else if (trailHistory.length > 0) {
      trailHistory.shift();
    }

    // 掉球判定
    if (ball.y - ball.r > TABLE_H + 14) {
      audio.playDrain();
      ballsLeft -= 1;
      ballNumber += 1;
      multiplier = Math.max(1, multiplier - 1);
      updateHUD();

      if (ballsLeft <= 0) {
        triggerGameOver();
      } else {
        setDmdMessage(`彈珠掉落！剩餘 ${ballsLeft} 顆彈珠`, 2.6);
        resetBallToShooter();
      }
    }
  }

  // =========================================
  // 同步 3D 模型與渲染迴圈
  // =========================================
  const projVec = new THREE.Vector3();

  function sync3DAndRender(dt) {
    // 1. 機台震動偏移
    if (shakeTime > 0) {
      cabinetGroup.position.x = (Math.random() - 0.5) * shakeMag;
      cabinetGroup.position.z = (Math.random() - 0.5) * shakeMag;
    } else {
      cabinetGroup.position.x *= 0.8;
      cabinetGroup.position.z *= 0.8;
    }

    // 2. 攝影機平滑插值（經典立體視角 vs 動態追球視角）
    const targetCamPos = dynamicCamera
      ? new THREE.Vector3(toWX(ball.x) * 0.35, 16.5, toWZ(ball.y) * 0.32 + 12.2)
      : CLASSIC_CAM_POS;
    const targetLook = dynamicCamera
      ? new THREE.Vector3(toWX(ball.x) * 0.45, 0, toWZ(ball.y) * 0.48)
      : CLASSIC_CAM_TARGET;

    camera.position.lerp(targetCamPos, Math.min(1, dt * 5));
    camera.lookAt(targetLook);

    // 3. 同步鋼珠與隨行燈光
    const bx = toWX(ball.x);
    const bz = toWZ(ball.y);
    const br = BALL_RADIUS * SCALE;
    ballMesh.position.set(bx, br + 0.02, bz);
    ballMesh.rotation.z -= ball.vx * dt * 0.02;
    ballMesh.rotation.x += ball.vy * dt * 0.02;
    ballLight.position.set(bx, 1.15, bz);

    // 尾跡光點
    trailMeshes.forEach((tm, idx) => {
      const pt = trailHistory[idx];
      if (pt) {
        tm.visible = true;
        tm.position.set(pt.x, br, pt.z);
      } else {
        tm.visible = false;
      }
    });

    // 4. 同步左右 3D 擋板角度
    flipperMeshes.left.rotation.y = -table.flippers.left.angle;
    flipperMeshes.right.rotation.y = -table.flippers.right.angle;

    // 5. 同步反彈蘑菇 3D 彈跳縮放與爆閃燈光
    table.bumpers.forEach((b, idx) => {
      const bm = bumperMeshes[idx];
      const s = 1 + b.flash * 0.16;
      bm.group.scale.set(s, 1 + b.flash * 0.22, s);
      bm.capMat.emissiveIntensity = 0.22 + b.flash * 1.4;
      bm.ringMat.emissiveIntensity = 0.9 + b.flash * 1.8;
      bm.light.intensity = 0.4 + b.flash * 3.2;
    });

    // 6. 同步三角形彈跳墊閃光
    table.slingshots.forEach((s, idx) => {
      const sm = slingshotMeshes[idx];
      sm.mat.emissiveIntensity = 0.35 + s.flash * 1.8;
      sm.stripMat.emissiveIntensity = 1.1 + s.flash * 2.2;
    });

    // 7. 同步頂部滾過通道燈
    table.rollovers.forEach((ro, idx) => {
      rolloverMeshes[idx].mat.emissiveIntensity = ro.lit ? 1.8 : 0.15;
    });

    // 8. 同步側邊燃料目標靶（擊倒時下沉並轉為霓虹綠）
    table.targets.forEach((t, idx) => {
      const tm = targetMeshes[idx];
      const targetY = t.hit ? 0.14 : 0.34;
      tm.mesh.position.y += (targetY - tm.mesh.position.y) * Math.min(1, dt * 14);
      const col = t.flash > 0.2 ? 0xffffff : t.hit ? 0x38f99a : 0xff6b35;
      tm.mat.color.setHex(col);
      tm.mat.emissive.setHex(col);
      tm.mat.emissiveIntensity = t.hit || t.flash > 0 ? 1.4 : 0.55;
    });

    // 9. 同步蟲洞旋轉與單向閘門顏色
    wormholeOuterRing.rotation.z = table.wormhole.spin;
    wormholeInnerRing.rotation.z = -table.wormhole.spin * 1.5;

    const gateColor = ball.inShooterLane ? 0x38f99a : 0xff3b4e;
    gateMesh.material.color.setHex(gateColor);
    gateMesh.material.emissive.setHex(gateColor);

    // 10. 同步發射器拉桿與壓縮彈簧
    const plungerTopY = plunger.restY + plunger.power * plunger.maxPull;
    plungerHeadMesh.position.z = toWZ(plungerTopY);
    const springLen = Math.max(0.25, (816 - plungerTopY) * SCALE);
    plungerSpringMesh.scale.set(1, springLen, 1);
    plungerSpringMesh.position.z = toWZ((plungerTopY + 816) / 2);

    if (plunger.power > 0.02) {
      plungerGlowMesh.visible = true;
      const barLen = plunger.power * 3.0;
      plungerGlowMesh.scale.set(1, 1, barLen);
      plungerGlowMesh.position.set(toWX(489), 0.25, toWZ(775) - barLen / 2);
      plungerGlowMesh.material.color.setHex(
        plunger.power > 0.75 ? 0xff2a85 : plunger.power > 0.4 ? 0xffd166 : 0x38f99a
      );
    } else {
      plungerGlowMesh.visible = false;
    }

    // 同步 UI/UX 待發射引導膠囊與觸控蓄力進度條
    const waitingLaunch = state === "playing" && ball.inShooterLane && ball.x > 450;
    if (elLaunchHint) {
      elLaunchHint.classList.toggle("hidden", !waitingLaunch || plunger.charging);
    }
    if (touchPlunger) {
      touchPlunger.classList.toggle("ready-pulse", waitingLaunch && !plunger.charging);
    }
    if (touchPlungerFill) {
      touchPlungerFill.style.height = `${Math.round(plunger.power * 100)}%`;
    }

    // 11. 更新 3D 火花粒子
    for (let i = particles3D.length - 1; i >= 0; i--) {
      const p = particles3D[i];
      p.life -= dt;
      if (p.life <= 0) {
        cabinetGroup.remove(p.mesh);
        p.mesh.material.dispose();
        particles3D.splice(i, 1);
        continue;
      }
      p.vy -= 14 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.08, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.material.opacity = Math.max(0, p.life / p.maxLife);
    }

    // 12. 執行 WebGL 3D 渲染
    renderer.render(scene, camera);

    // 13. 繪製 2D 疊層浮動分數與 TILT 警告
    const w = stageEl.clientWidth || 560;
    const h = stageEl.clientHeight || 820;
    hudCtx.clearRect(0, 0, w, h);

    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.life -= dt;
      pop.wy += 1.6 * dt;
      if (pop.life <= 0) {
        popups.splice(i, 1);
        continue;
      }
      projVec.set(pop.wx, pop.wy, pop.wz).project(camera);
      const sx = (projVec.x * 0.5 + 0.5) * w;
      const sy = (-projVec.y * 0.5 + 0.5) * h;

      hudCtx.save();
      hudCtx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
      hudCtx.font = "900 18px Consolas, sans-serif";
      hudCtx.textAlign = "center";
      hudCtx.fillStyle = pop.color;
      hudCtx.shadowColor = "#000000";
      hudCtx.shadowBlur = 8;
      hudCtx.fillText(pop.text, sx, sy);
      hudCtx.restore();
    }

    if (tilted) {
      hudCtx.save();
      hudCtx.fillStyle = "rgba(255, 42, 85, 0.9)";
      hudCtx.font = "900 54px Consolas, sans-serif";
      hudCtx.textAlign = "center";
      hudCtx.shadowColor = "#ff2a85";
      hudCtx.shadowBlur = 24;
      hudCtx.fillText("TILT", w / 2, h * 0.52);
      hudCtx.restore();
    }
  }

  let lastTime = performance.now();
  function gameLoop(now) {
    const dt = Math.min(0.033, (now - lastTime) / 1000);
    lastTime = now;

    if (state === "playing") {
      updatePhysics(dt);
    } else {
      table.wormhole.spin += dt * 2.2;
    }
    sync3DAndRender(dt);
    requestAnimationFrame(gameLoop);
  }

  // =========================================
  // 鍵盤、滑鼠與觸控事件綁定
  // =========================================
  window.addEventListener("keydown", (e) => {
    const code = e.code;
    if (["Space", "ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp", "F3"].includes(code)) {
      e.preventDefault();
    }
    if (e.repeat) return;

    if (code === "KeyZ" || code === "ArrowLeft" || code === "ShiftLeft") {
      setFlipper("left", true);
      setKeyHintActive("left", true);
    } else if (code === "KeyM" || code === "Slash" || code === "ArrowRight" || code === "ShiftRight") {
      setFlipper("right", true);
      setKeyHintActive("right", true);
    } else if (code === "Space" || code === "ArrowDown" || code === "Enter") {
      setKeyHintActive("launch", true);
      if (state === "ready" || state === "gameover") {
        startNewGame();
      } else if (state === "playing" && ball.inShooterLane) {
        plunger.charging = true;
      }
    } else if (code === "KeyX") {
      setKeyHintActive("nudge", true);
      nudgeTable(-1);
    } else if (code === "Period") {
      setKeyHintActive("nudge", true);
      nudgeTable(1);
    } else if (code === "KeyV") {
      setKeyHintActive("camera", true);
      toggleCameraMode();
    } else if (code === "KeyP" || code === "F3" || code === "Escape") {
      setKeyHintActive("pause", true);
      if (!helpModal.classList.contains("hidden")) {
        helpModal.classList.add("hidden");
      } else {
        togglePause();
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    const code = e.code;
    if (code === "KeyZ" || code === "ArrowLeft" || code === "ShiftLeft") {
      setFlipper("left", false);
      setKeyHintActive("left", false);
    } else if (code === "KeyM" || code === "Slash" || code === "ArrowRight" || code === "ShiftRight") {
      setFlipper("right", false);
      setKeyHintActive("right", false);
    } else if (code === "Space" || code === "ArrowDown" || code === "Enter") {
      setKeyHintActive("launch", false);
      releasePlunger();
    } else if (code === "KeyX" || code === "Period") {
      setKeyHintActive("nudge", false);
    } else if (code === "KeyV") {
      setKeyHintActive("camera", false);
    } else if (code === "KeyP" || code === "F3" || code === "Escape") {
      setKeyHintActive("pause", false);
    }
  });

  // 直接在 3D 舞台點擊左右半邊或右側發射道
  stageEl.addEventListener("pointerdown", (e) => {
    if (state !== "playing") return;
    audio.ensureContext();
    const rect = stageEl.getBoundingClientRect();
    const ratioX = (e.clientX - rect.left) / rect.width;

    if (ratioX >= 0.84 && ball.inShooterLane) {
      plunger.charging = true;
      stageEl.dataset.activePointer = "plunger";
    } else if (ratioX < 0.48) {
      setFlipper("left", true);
      stageEl.dataset.activePointer = "left";
    } else {
      setFlipper("right", true);
      stageEl.dataset.activePointer = "right";
    }
  });

  window.addEventListener("pointerup", () => {
    const act = stageEl.dataset.activePointer;
    if (act === "plunger") releasePlunger();
    if (act === "left") setFlipper("left", false);
    if (act === "right") setFlipper("right", false);
    stageEl.dataset.activePointer = "";
  });

  // 觸控按鈕列
  function bindHoldButton(btn, onDown, onUp) {
    const start = (e) => {
      e.preventDefault();
      audio.ensureContext();
      btn.classList.add("active");
      onDown();
    };
    const end = (e) => {
      e.preventDefault();
      btn.classList.remove("active");
      onUp();
    };
    btn.addEventListener("pointerdown", start);
    btn.addEventListener("pointerup", end);
    btn.addEventListener("pointercancel", end);
    btn.addEventListener("pointerleave", (e) => {
      if (btn.classList.contains("active")) end(e);
    });
  }

  bindHoldButton(touchLeft, () => setFlipper("left", true), () => setFlipper("left", false));
  bindHoldButton(touchRight, () => setFlipper("right", true), () => setFlipper("right", false));
  bindHoldButton(
    touchPlunger,
    () => {
      if (state === "ready" || state === "gameover") {
        startNewGame();
      } else if (state === "playing" && ball.inShooterLane) {
        plunger.charging = true;
      }
    },
    () => releasePlunger()
  );

  touchNudge.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    nudgeTable(0);
  });

  // 控制列按鈕
  btnStartGame.addEventListener("click", () => {
    if (state === "paused") togglePause();
    else startNewGame();
  });
  btnNewGame.addEventListener("click", startNewGame);
  btnPause.addEventListener("click", togglePause);
  btnPauseTop.addEventListener("click", togglePause);
  btnCameraTop.addEventListener("click", toggleCameraMode);
  if (btnFullscreenTop) btnFullscreenTop.addEventListener("click", toggleFullscreen);
  btnNudge.addEventListener("click", () => nudgeTable(0));
  btnSound.addEventListener("click", toggleSound);
  btnSoundTop.addEventListener("click", toggleSound);

  // 行動版折疊太空儀表板切換
  if (btnToggleDashboard && elDashboardPanel) {
    btnToggleDashboard.addEventListener("click", () => {
      const expanded = elDashboardPanel.classList.toggle("expanded");
      btnToggleDashboard.setAttribute("aria-expanded", String(expanded));
      btnToggleDashboard.querySelector("span").innerHTML = expanded
        ? `<i class="fa-solid fa-sliders"></i> 收合太空儀表板與軍階資訊`
        : `<i class="fa-solid fa-sliders"></i> 展開太空儀表板與軍階資訊`;
    });
  }

  btnHelpTop.addEventListener("click", () => helpModal.classList.remove("hidden"));
  btnCloseHelp.addEventListener("click", () => helpModal.classList.add("hidden"));
  helpModal.addEventListener("click", (e) => {
    if (e.target === helpModal) helpModal.classList.add("hidden");
  });

  // =========================================
  // 左下角吉祥物自由拖曳功能（滑鼠 + 觸控皆支援）
  // =========================================
  function initDraggableMascot() {
    const mascot = document.getElementById("mascotWidget");
    if (!mascot) return;

    let isDragging = false;
    let offsetX = 0;
    let offsetY = 0;

    function clampPosition(left, top) {
      const w = mascot.offsetWidth;
      const h = mascot.offsetHeight;
      const maxX = Math.max(0, window.innerWidth - w);
      const maxY = Math.max(0, window.innerHeight - h);
      return {
        x: Math.max(0, Math.min(left, maxX)),
        y: Math.max(0, Math.min(top, maxY))
      };
    }

    mascot.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = mascot.getBoundingClientRect();
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;

      mascot.style.left = `${rect.left}px`;
      mascot.style.top = `${rect.top}px`;
      mascot.style.bottom = "auto";
      mascot.style.right = "auto";

      isDragging = true;
      mascot.classList.add("dragging");
      mascot.setPointerCapture(e.pointerId);
    });

    mascot.addEventListener("pointermove", (e) => {
      if (!isDragging) return;
      e.preventDefault();
      const pos = clampPosition(e.clientX - offsetX, e.clientY - offsetY);
      mascot.style.left = `${pos.x}px`;
      mascot.style.top = `${pos.y}px`;
    });

    const stopDrag = (e) => {
      if (!isDragging) return;
      isDragging = false;
      mascot.classList.remove("dragging");
      if (mascot.hasPointerCapture && mascot.hasPointerCapture(e.pointerId)) {
        mascot.releasePointerCapture(e.pointerId);
      }
    };

    mascot.addEventListener("pointerup", stopDrag);
    mascot.addEventListener("pointercancel", stopDrag);

    window.addEventListener("resize", () => {
      if (mascot.style.top && mascot.style.top !== "auto") {
        const rect = mascot.getBoundingClientRect();
        const pos = clampPosition(rect.left, rect.top);
        mascot.style.left = `${pos.x}px`;
        mascot.style.top = `${pos.y}px`;
      }
    });
  }

  // 初始化
  initDraggableMascot();
  updateHUD();
  requestAnimationFrame(gameLoop);
})();
