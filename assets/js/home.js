const homeCanvas = document.querySelector("#home-particle-canvas");
const coreCanvas = document.querySelector("#core-canvas");
const homeGlow = document.querySelector(".home-pointer-glow");
const homeStage = document.querySelector("[data-home-stage]");
const homeShell = document.querySelector(".orbital-shell");
const homeBody = document.body;
const reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const lerp = (start, end, amount) => start + (end - start) * amount;

const stageMetrics = {
  x: window.innerWidth * 0.72,
  y: window.innerHeight * 0.44,
  radius: Math.min(window.innerWidth, window.innerHeight) * 0.18,
};

const pointerTarget = {
  x: window.innerWidth * 0.5,
  y: window.innerHeight * 0.42,
};

const pointerCurrent = {
  x: pointerTarget.x,
  y: pointerTarget.y,
};

let pointerActive = false;
let liveStageEnergy = 0.28;

const measureStage = () => {
  if (!homeShell) {
    return;
  }

  const shellRect = homeShell.getBoundingClientRect();
  stageMetrics.x = shellRect.left + shellRect.width * 0.5;
  stageMetrics.y = shellRect.top + shellRect.height * 0.5;
  stageMetrics.radius = Math.max(shellRect.width, shellRect.height) * 0.44;
};

const updateStartupSequence = () => {
  if (!homeBody.classList.contains("page-home")) {
    return;
  }

  const phases = [
    { delay: 70, className: "boot-grid" },
    { delay: 280, className: "boot-core" },
    { delay: 610, className: "boot-copy" },
    { delay: 980, className: "boot-ui" },
    { delay: 1260, className: "is-loaded" },
  ];

  phases.forEach(({ delay, className }) => {
    window.setTimeout(() => {
      homeBody.classList.add(className);
    }, delay);
  });
};

const updatePointerSystem = () => {
  if (!homeStage || !homeGlow) {
    return;
  }

  pointerCurrent.x = lerp(pointerCurrent.x, pointerTarget.x, 0.12);
  pointerCurrent.y = lerp(pointerCurrent.y, pointerTarget.y, 0.12);

  const stageDx = pointerCurrent.x - stageMetrics.x;
  const stageDy = pointerCurrent.y - stageMetrics.y;
  const stageDistance = Math.hypot(stageDx, stageDy);
  const stageInfluence = pointerActive ? clamp(1 - stageDistance / (stageMetrics.radius * 1.9), 0, 1) : 0;

  liveStageEnergy = lerp(liveStageEnergy, 0.24 + stageInfluence * 0.76, 0.08);

  const xRatio = pointerCurrent.x / window.innerWidth;
  const yRatio = pointerCurrent.y / window.innerHeight;
  const shiftX = (xRatio - 0.5) * 28;
  const shiftY = (yRatio - 0.5) * 22;
  const tiltX = (xRatio - 0.5) * 17;
  const tiltY = (yRatio - 0.5) * -17;

  document.documentElement.style.setProperty("--home-pointer-x", `${(xRatio * 100).toFixed(2)}%`);
  document.documentElement.style.setProperty("--home-pointer-y", `${(yRatio * 100).toFixed(2)}%`);
  document.documentElement.style.setProperty("--home-stage-glow-alpha", `${(0.16 + liveStageEnergy * 0.28).toFixed(3)}`);
  document.documentElement.style.setProperty("--home-stage-halo-opacity", `${(0.62 + liveStageEnergy * 0.32).toFixed(3)}`);
  document.documentElement.style.setProperty("--home-stage-halo-scale", `${(1 + liveStageEnergy * 0.1).toFixed(3)}`);
  document.documentElement.style.setProperty("--home-pointer-glow-alpha", `${(0.14 + liveStageEnergy * 0.26).toFixed(3)}`);
  document.documentElement.style.setProperty("--home-pointer-glow-scale", `${(1 + liveStageEnergy * 0.26).toFixed(3)}`);
  document.documentElement.style.setProperty("--home-stage-energy", `${liveStageEnergy.toFixed(3)}`);
  document.documentElement.style.setProperty("--home-stage-tilt-depth", `${(1 + liveStageEnergy * 0.03).toFixed(3)}`);
  document.documentElement.style.setProperty("--home-stage-panel-glow", `${(0.08 + liveStageEnergy * 0.24).toFixed(3)}`);
  document.documentElement.style.setProperty("--home-stage-panel-shift", `${(-liveStageEnergy * 1.8).toFixed(2)}px`);
  document.documentElement.style.setProperty("--home-stage-core-shift-x", `${(stageDx * 0.014).toFixed(2)}px`);
  document.documentElement.style.setProperty("--home-stage-core-shift-y", `${(stageDy * 0.01).toFixed(2)}px`);
  document.documentElement.style.setProperty("--home-shell-highlight-x", `${(24 + xRatio * 52).toFixed(2)}%`);
  document.documentElement.style.setProperty("--home-shell-highlight-y", `${(18 + yRatio * 40).toFixed(2)}%`);
  document.documentElement.style.setProperty("--home-hud-shift-x", `${((xRatio - 0.5) * 12).toFixed(2)}px`);
  document.documentElement.style.setProperty("--home-hud-shift-y", `${((yRatio - 0.5) * 10).toFixed(2)}px`);

  homeBody.classList.toggle("stage-engaged", stageInfluence > 0.28);

  homeStage.style.setProperty("--stage-tilt-x", `${tiltX.toFixed(2)}deg`);
  homeStage.style.setProperty("--stage-tilt-y", `${tiltY.toFixed(2)}deg`);
  homeStage.style.setProperty("--stage-shift-x", `${shiftX.toFixed(2)}px`);
  homeStage.style.setProperty("--stage-shift-y", `${shiftY.toFixed(2)}px`);

  homeGlow.style.opacity = pointerActive ? `${0.22 + liveStageEnergy * 0.46}` : "0";
  homeGlow.style.filter = `blur(${12 + liveStageEnergy * 22}px)`;
  homeGlow.style.transform =
    `translate(${pointerCurrent.x}px, ${pointerCurrent.y}px) translate(-50%, -50%) scale(${1 + liveStageEnergy * 0.26})`;

  window.requestAnimationFrame(updatePointerSystem);
};

const setupPointerEvents = () => {
  if (!homeStage) {
    return;
  }

  const resetPointer = () => {
    pointerActive = false;
    pointerTarget.x = window.innerWidth * 0.5;
    pointerTarget.y = window.innerHeight * 0.42;
  };

  measureStage();
  updatePointerSystem();

  window.addEventListener("resize", measureStage);
  window.addEventListener("scroll", measureStage, { passive: true });
  window.addEventListener("pointermove", (event) => {
    pointerActive = true;
    pointerTarget.x = event.clientX;
    pointerTarget.y = event.clientY;
  });
  window.addEventListener("blur", resetPointer);
  document.documentElement.addEventListener("mouseleave", resetPointer);
};

const setupParticleSystem = () => {
  if (!homeCanvas || reduceMotionQuery.matches) {
    return;
  }

  const context = homeCanvas.getContext("2d");

  if (!context) {
    return;
  }

  let width = 0;
  let height = 0;
  let particles = [];
  let streams = [];
  let fragments = [];

  const createParticle = () => {
    const layerRoll = Math.random();
    const layer = layerRoll > 0.76 ? "near" : layerRoll > 0.34 ? "mid" : "far";
    const depth = layer === "near" ? Math.random() * 0.9 + 1.35 : layer === "mid" ? Math.random() * 0.5 + 0.85 : Math.random() * 0.35 + 0.32;
    const size = layer === "near" ? Math.random() * 2.8 + 0.9 : layer === "mid" ? Math.random() * 1.7 + 0.55 : Math.random() * 1 + 0.25;
    const alpha = layer === "near" ? Math.random() * 0.34 + 0.12 : layer === "mid" ? Math.random() * 0.22 + 0.08 : Math.random() * 0.14 + 0.04;
    const shapeRoll = Math.random();
    const shape =
      layer === "near"
        ? shapeRoll > 0.74
          ? "square"
          : shapeRoll > 0.48
            ? "dash"
            : shapeRoll > 0.22
              ? "diamond"
              : "dot"
        : shapeRoll > 0.88
          ? "square"
          : shapeRoll > 0.64
            ? "dash"
            : "dot";

    const clustered = Math.random() < 0.24;
    const angle = Math.random() * Math.PI * 2;
    const distance = stageMetrics.radius * (0.55 + Math.random() * 1.25);
    const x = clustered ? stageMetrics.x + Math.cos(angle) * distance : Math.random() * width;
    const y = clustered ? stageMetrics.y + Math.sin(angle) * distance : Math.random() * height;

    return {
      x,
      y,
      vx: (Math.random() - 0.5) * 0.16,
      vy: (Math.random() - 0.5) * 0.16,
      size,
      alpha,
      depth,
      layer,
      phase: Math.random() * Math.PI * 2,
      twinkle: Math.random() * 1.8 + 0.35,
      drift: Math.random() * 0.8 + 0.18,
      shape,
    };
  };

  const createStream = () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    length: Math.random() * 90 + 30,
    speed: Math.random() * 0.4 + 0.16,
    alpha: Math.random() * 0.12 + 0.03,
  });

  const createFragment = () => ({
    x: stageMetrics.x + (Math.random() - 0.5) * stageMetrics.radius * 3.4,
    y: stageMetrics.y + (Math.random() - 0.5) * stageMetrics.radius * 2.8,
    length: Math.random() * 18 + 8,
    angle: Math.random() * Math.PI * 2,
    speed: Math.random() * 0.02 + 0.01,
    alpha: Math.random() * 0.16 + 0.04,
    drift: Math.random() * 0.5 + 0.14,
  });

  const resizeCanvas = () => {
    width = window.innerWidth;
    height = window.innerHeight;
    homeCanvas.width = width * window.devicePixelRatio;
    homeCanvas.height = height * window.devicePixelRatio;
    homeCanvas.style.width = `${width}px`;
    homeCanvas.style.height = `${height}px`;

    context.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);

    measureStage();
    particles = Array.from({ length: Math.max(240, Math.floor(window.innerWidth / 4.6)) }, createParticle);
    streams = Array.from({ length: Math.max(18, Math.floor(window.innerWidth / 95)) }, createStream);
    fragments = Array.from({ length: 26 }, createFragment);
  };

  const drawParticle = (particle, time) => {
    const dx = pointerCurrent.x - particle.x;
    const dy = pointerCurrent.y - particle.y;
    const pointerDistance = Math.hypot(dx, dy);
    const pointerInfluence = clamp(1 - pointerDistance / 180, 0, 1);
    const coreDistance = Math.hypot(stageMetrics.x - particle.x, stageMetrics.y - particle.y);
    const coreInfluence = clamp(1 - coreDistance / (stageMetrics.radius * 1.8), 0, 1);

    particle.x += particle.vx * particle.depth + Math.cos(time * particle.drift + particle.phase) * 0.14;
    particle.y += particle.vy * particle.depth + Math.sin(time * (particle.drift + 0.18) + particle.phase) * 0.14;

    if (pointerDistance < 200) {
      particle.x -= dx * 0.0035 * pointerInfluence * particle.depth;
      particle.y -= dy * 0.0035 * pointerInfluence * particle.depth;
    }

    particle.x += (pointerCurrent.x - window.innerWidth * 0.5) * 0.0007 * particle.depth;
    particle.y += (pointerCurrent.y - window.innerHeight * 0.5) * 0.0005 * particle.depth;

    if (particle.x < -40) particle.x = width + 40;
    if (particle.x > width + 40) particle.x = -40;
    if (particle.y < -40) particle.y = height + 40;
    if (particle.y > height + 40) particle.y = -40;

    const pulse = 0.56 + ((Math.sin(time * particle.twinkle + particle.phase) + 1) * 0.5) * 0.48;
    const alpha = particle.alpha * pulse + coreInfluence * (particle.layer === "near" ? 0.12 : 0.08);
    const color =
      particle.layer === "far"
        ? `rgba(132, 255, 180, ${alpha})`
        : particle.layer === "near"
          ? `rgba(213, 255, 99, ${alpha})`
          : `rgba(85, 255, 140, ${alpha})`;

    context.save();
    context.translate(particle.x, particle.y);
    context.shadowBlur = particle.layer === "near" ? 16 : particle.layer === "mid" ? 8 : 0;
    context.shadowColor = color;

    if (particle.shape === "square") {
      context.fillStyle = color;
      context.rotate(time * 0.25 + particle.phase);
      const squareSize = particle.size * (1.2 + pulse * 0.6);
      context.fillRect(-squareSize * 0.5, -squareSize * 0.5, squareSize, squareSize);
    } else if (particle.shape === "diamond") {
      context.fillStyle = color;
      context.rotate(time * 0.34 + particle.phase);
      const diamondSize = particle.size * (1.5 + pulse * 0.5);
      context.beginPath();
      context.moveTo(0, -diamondSize);
      context.lineTo(diamondSize, 0);
      context.lineTo(0, diamondSize);
      context.lineTo(-diamondSize, 0);
      context.closePath();
      context.fill();
    } else if (particle.shape === "dash") {
      context.strokeStyle = color;
      context.lineWidth = particle.layer === "near" ? 1.4 : 1;
      context.rotate(time * 0.18 + particle.phase);
      const dashLength = particle.size * (particle.layer === "near" ? 7 : 5);
      context.beginPath();
      context.moveTo(-dashLength * 0.5, 0);
      context.lineTo(dashLength * 0.5, 0);
      context.stroke();
    } else {
      context.beginPath();
      context.fillStyle = color;
      context.arc(0, 0, particle.size * pulse, 0, Math.PI * 2);
      context.fill();
    }

    context.restore();
  };

  const renderParticles = (timestamp) => {
    const time = timestamp * 0.001;

    context.clearRect(0, 0, width, height);
    context.globalCompositeOperation = "source-over";

    const stageGlow = context.createRadialGradient(
      stageMetrics.x,
      stageMetrics.y,
      stageMetrics.radius * 0.12,
      stageMetrics.x,
      stageMetrics.y,
      stageMetrics.radius * 1.45,
    );
    stageGlow.addColorStop(0, `rgba(85, 255, 140, ${0.14 + liveStageEnergy * 0.18})`);
    stageGlow.addColorStop(0.45, "rgba(85, 255, 140, 0.05)");
    stageGlow.addColorStop(1, "rgba(85, 255, 140, 0)");
    context.beginPath();
    context.fillStyle = stageGlow;
    context.arc(stageMetrics.x, stageMetrics.y, stageMetrics.radius * 1.45, 0, Math.PI * 2);
    context.fill();

    context.save();
    context.translate(stageMetrics.x, stageMetrics.y);
    context.strokeStyle = `rgba(55, 207, 134, ${0.06 + liveStageEnergy * 0.08})`;
    context.lineWidth = 1;
    context.setLineDash([9, 14]);
    context.lineDashOffset = -time * 24;
    context.beginPath();
    context.ellipse(0, 0, stageMetrics.radius * 0.92, stageMetrics.radius * 0.42, time * 0.18, 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([3, 18]);
    context.lineDashOffset = time * 18;
    context.strokeStyle = `rgba(213, 255, 99, ${0.05 + liveStageEnergy * 0.08})`;
    context.beginPath();
    context.ellipse(0, 0, stageMetrics.radius * 0.62, stageMetrics.radius * 1.06, time * -0.16, 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);
    context.restore();

    particles.forEach((particle, index) => {
      drawParticle(particle, time);

      if (particle.layer === "far" || index % 6 !== 0) {
        return;
      }

      for (let nextIndex = index + 1; nextIndex < particles.length; nextIndex += 8) {
        const other = particles[nextIndex];
        const distance = Math.hypot(particle.x - other.x, particle.y - other.y);

        if (distance > 90) {
          continue;
        }

        const stageBoost =
          clamp(1 - Math.hypot(stageMetrics.x - particle.x, stageMetrics.y - particle.y) / (stageMetrics.radius * 1.2), 0, 1) *
          (particle.layer === "near" ? 0.12 : 0.08);
        context.beginPath();
        context.strokeStyle = `rgba(55, 207, 134, ${0.02 + stageBoost + (0.06 - distance / 1500)})`;
        context.lineWidth = particle.layer === "near" ? 1.2 : 1;
        context.moveTo(particle.x, particle.y);
        context.lineTo(other.x, other.y);
        context.stroke();
      }
    });

    streams.forEach((stream) => {
      stream.y += stream.speed;
      if (stream.y - stream.length > height + 40) {
        stream.y = -stream.length;
        stream.x = Math.random() * width;
      }

      const distanceToCore = Math.abs(stream.x - stageMetrics.x);
      const coreBoost = clamp(1 - distanceToCore / (stageMetrics.radius * 1.8), 0, 1);
      context.beginPath();
      context.strokeStyle = `rgba(213, 255, 99, ${stream.alpha + coreBoost * 0.08})`;
      context.lineWidth = 1;
      context.moveTo(stream.x, stream.y - stream.length);
      context.lineTo(stream.x, stream.y);
      context.stroke();
    });

    fragments.forEach((fragment, index) => {
      fragment.angle += fragment.speed;
      fragment.x += Math.cos(fragment.angle + index) * fragment.drift * 0.2;
      fragment.y += Math.sin(fragment.angle + index * 0.7) * fragment.drift * 0.2;

      const coreDistance = Math.hypot(stageMetrics.x - fragment.x, stageMetrics.y - fragment.y);
      const opacity = fragment.alpha + clamp(1 - coreDistance / (stageMetrics.radius * 1.7), 0, 1) * 0.12;

      context.save();
      context.translate(fragment.x, fragment.y);
      context.rotate(fragment.angle);
      context.strokeStyle = `rgba(${index % 2 ? "213, 255, 99" : "55, 207, 134"}, ${opacity})`;
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(-fragment.length * 0.5, 0);
      context.lineTo(fragment.length * 0.5, 0);
      context.stroke();
      context.restore();
    });

    context.save();
    context.translate(stageMetrics.x, stageMetrics.y);
    for (let band = 0; band < 4; band += 1) {
      const rotation = time * (0.1 + band * 0.03) + band * 1.2;
      const radius = stageMetrics.radius * (0.9 + band * 0.18);
      context.beginPath();
      context.strokeStyle = `rgba(${band % 2 ? "213, 255, 99" : "55, 207, 134"}, ${0.02 + liveStageEnergy * 0.035})`;
      context.lineWidth = 1;
      context.arc(0, 0, radius, rotation, rotation + Math.PI / (6 - band * 0.6));
      context.stroke();
    }
    context.restore();

    const pointerGlow = context.createRadialGradient(pointerCurrent.x, pointerCurrent.y, 0, pointerCurrent.x, pointerCurrent.y, 200);
    pointerGlow.addColorStop(0, "rgba(85, 255, 140, 0.16)");
    pointerGlow.addColorStop(0.35, "rgba(85, 255, 140, 0.08)");
    pointerGlow.addColorStop(1, "rgba(85, 255, 140, 0)");
    context.beginPath();
    context.fillStyle = pointerGlow;
    context.arc(pointerCurrent.x, pointerCurrent.y, 200, 0, Math.PI * 2);
    context.fill();

    window.requestAnimationFrame(renderParticles);
  };

  resizeCanvas();
  window.requestAnimationFrame(renderParticles);
  window.addEventListener("resize", resizeCanvas);
};

const drawPolygon = (context, sides, radius, rotation, strokeStyle, lineWidth = 1) => {
  context.beginPath();

  for (let side = 0; side <= sides; side += 1) {
    const angle = rotation + (Math.PI * 2 * side) / sides;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;

    if (side === 0) {
      context.moveTo(x, y);
    } else {
      context.lineTo(x, y);
    }
  }

  context.strokeStyle = strokeStyle;
  context.lineWidth = lineWidth;
  context.stroke();
};

const setupCoreCanvas = () => {
  if (!coreCanvas || reduceMotionQuery.matches) {
    return;
  }

  const context = coreCanvas.getContext("2d");

  if (!context) {
    return;
  }

  let width = 0;
  let height = 0;
  let deviceRatio = window.devicePixelRatio || 1;

  const resizeCore = () => {
    const rect = coreCanvas.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    deviceRatio = window.devicePixelRatio || 1;
    coreCanvas.width = width * deviceRatio;
    coreCanvas.height = height * deviceRatio;
    context.setTransform(deviceRatio, 0, 0, deviceRatio, 0, 0);
  };

  const renderCore = (timestamp) => {
    const time = timestamp * 0.001;
    const energy = 0.34 + liveStageEnergy * 0.66;
    const cx = width * 0.5;
    const cy = height * 0.5;
    const radius = Math.min(width, height) * 0.16;
    const pointerOffsetX = clamp((pointerCurrent.x - stageMetrics.x) / stageMetrics.radius, -1, 1) * radius * 0.22;
    const pointerOffsetY = clamp((pointerCurrent.y - stageMetrics.y) / stageMetrics.radius, -1, 1) * radius * 0.18;
    const perspectiveSkewX = clamp((pointerCurrent.x - stageMetrics.x) / stageMetrics.radius, -1, 1) * 0.12;
    const perspectiveSkewY = clamp((pointerCurrent.y - stageMetrics.y) / stageMetrics.radius, -1, 1) * 0.1;
    const glassRadius = radius * 1.54;

    context.clearRect(0, 0, width, height);
    context.save();
    context.translate(cx + pointerOffsetX, cy + pointerOffsetY);
    context.transform(1, perspectiveSkewY * 0.18, perspectiveSkewX * 0.16, 1, 0, 0);

    const outerGlow = context.createRadialGradient(0, 0, radius * 0.25, 0, 0, radius * 3);
    outerGlow.addColorStop(0, `rgba(216, 255, 124, ${0.3 + energy * 0.1})`);
    outerGlow.addColorStop(0.25, `rgba(85, 255, 140, ${0.18 + energy * 0.1})`);
    outerGlow.addColorStop(1, "rgba(85, 255, 140, 0)");
    context.fillStyle = outerGlow;
    context.beginPath();
    context.arc(0, 0, radius * 3, 0, Math.PI * 2);
    context.fill();

    const glassShell = context.createRadialGradient(-glassRadius * 0.32, -glassRadius * 0.42, glassRadius * 0.08, 0, 0, glassRadius * 1.05);
    glassShell.addColorStop(0, "rgba(255, 255, 255, 0.16)");
    glassShell.addColorStop(0.2, "rgba(255, 255, 255, 0.06)");
    glassShell.addColorStop(0.52, "rgba(55, 207, 134, 0.08)");
    glassShell.addColorStop(1, "rgba(0, 0, 0, 0)");
    context.fillStyle = glassShell;
    context.beginPath();
    context.arc(0, 0, glassRadius, 0, Math.PI * 2);
    context.fill();

    context.beginPath();
    context.strokeStyle = `rgba(255, 255, 255, ${0.08 + energy * 0.08})`;
    context.lineWidth = 1.1;
    context.arc(0, 0, glassRadius, Math.PI * 0.12, Math.PI * 1.82);
    context.stroke();

    context.beginPath();
    context.strokeStyle = `rgba(55, 207, 134, ${0.08 + energy * 0.1})`;
    context.lineWidth = 1;
    context.arc(0, 0, glassRadius * 0.92, Math.PI * 0.82, Math.PI * 1.72);
    context.stroke();

    context.save();
    context.beginPath();
    context.arc(0, 0, glassRadius * 0.98, 0, Math.PI * 2);
    context.clip();

    for (let filament = 0; filament < 5; filament += 1) {
      context.beginPath();
      context.strokeStyle = `rgba(${filament % 2 ? "213, 255, 99" : "55, 207, 134"}, ${0.05 + energy * 0.04})`;
      context.lineWidth = 1;
      context.moveTo(-radius * 1.3, (-0.68 + filament * 0.34) * radius);
      context.bezierCurveTo(
        -radius * 0.54,
        (-0.32 + filament * 0.12) * radius,
        radius * 0.42,
        (-0.56 + filament * 0.18) * radius,
        radius * 1.22,
        (-0.4 + filament * 0.2) * radius,
      );
      context.stroke();
    }
    context.restore();

    context.strokeStyle = `rgba(55, 207, 134, ${0.16 + energy * 0.18})`;
    context.lineWidth = 1;
    context.setLineDash([10, 12]);
    context.lineDashOffset = -time * 40;
    context.beginPath();
    context.arc(0, 0, radius * 1.9, 0, Math.PI * 2);
    context.stroke();

    context.setLineDash([4, 12]);
    context.lineDashOffset = time * 28;
    context.strokeStyle = `rgba(213, 255, 99, ${0.14 + energy * 0.18})`;
    context.beginPath();
    context.arc(0, 0, radius * 1.48, 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);

    for (let tick = 0; tick < 24; tick += 1) {
      const tickAngle = time * 0.12 + (Math.PI * 2 * tick) / 24;
      const outerX = Math.cos(tickAngle) * radius * 2.08;
      const outerY = Math.sin(tickAngle) * radius * 2.08;
      const innerX = Math.cos(tickAngle) * radius * 1.92;
      const innerY = Math.sin(tickAngle) * radius * 1.92;
      context.beginPath();
      context.strokeStyle = `rgba(${tick % 4 === 0 ? "213, 255, 99" : "55, 207, 134"}, ${0.1 + energy * 0.08})`;
      context.lineWidth = tick % 4 === 0 ? 1.4 : 1;
      context.moveTo(innerX, innerY);
      context.lineTo(outerX, outerY);
      context.stroke();
    }

    context.save();
    context.rotate(time * 0.32);
    drawPolygon(context, 6, radius * 1.34, Math.PI / 6, "rgba(85, 255, 140, 0.22)", 1.2);
    context.restore();

    context.save();
    context.rotate(-time * 0.24);
    context.scale(1, 0.76);
    drawPolygon(context, 6, radius * 1.76, Math.PI / 6, "rgba(213, 255, 99, 0.18)", 1);
    context.restore();

    for (let index = 0; index < 3; index += 1) {
      const progress = (time * 0.18 + index * 0.28) % 1;
      const ringRadius = radius * (0.78 + progress * 1.45);
      context.beginPath();
      context.strokeStyle = `rgba(85, 255, 140, ${(1 - progress) * 0.16})`;
      context.lineWidth = 1.1;
      context.arc(0, 0, ringRadius, 0, Math.PI * 2);
      context.stroke();
    }

    for (let meridian = 0; meridian < 3; meridian += 1) {
      context.save();
      context.rotate(time * 0.16 + meridian * (Math.PI / 3));
      context.scale(1, 0.58 + meridian * 0.08);
      context.beginPath();
      context.strokeStyle = `rgba(55, 207, 134, ${0.08 + energy * 0.1})`;
      context.lineWidth = 1;
      context.arc(0, 0, radius * (1.1 + meridian * 0.2), 0, Math.PI * 2);
      context.stroke();
      context.restore();
    }

    for (let latitude = 0; latitude < 3; latitude += 1) {
      const y = (-0.28 + latitude * 0.28) * radius;
      context.beginPath();
      context.strokeStyle = `rgba(213, 255, 99, ${0.06 + energy * 0.08})`;
      context.lineWidth = 1;
      context.ellipse(0, y, radius * 0.88, radius * (0.22 + latitude * 0.04), 0, 0, Math.PI * 2);
      context.stroke();
    }

    context.beginPath();
    context.strokeStyle = `rgba(255, 255, 255, ${0.04 + energy * 0.05})`;
    context.lineWidth = 1;
    context.ellipse(0, 0, glassRadius * 0.84, glassRadius * 0.54, Math.PI / 7, 0, Math.PI * 2);
    context.stroke();

    context.beginPath();
    context.strokeStyle = `rgba(55, 207, 134, ${0.06 + energy * 0.08})`;
    context.lineWidth = 1;
    context.ellipse(0, 0, glassRadius * 0.6, glassRadius * 0.92, -Math.PI / 5, 0, Math.PI * 2);
    context.stroke();

    for (let arcIndex = 0; arcIndex < 8; arcIndex += 1) {
      const angle = time * 0.8 + arcIndex * (Math.PI / 4);
      const arcRadius = radius * (1.06 + (arcIndex % 3) * 0.18);
      context.beginPath();
      context.strokeStyle = `rgba(${arcIndex % 2 ? "213, 255, 99" : "55, 207, 134"}, ${0.16 + energy * 0.18})`;
      context.lineWidth = 1.4;
      context.arc(0, 0, arcRadius, angle, angle + Math.PI / 4.5);
      context.stroke();
    }

    context.save();
    context.rotate(time * 0.46);
    for (let wedge = 0; wedge < 5; wedge += 1) {
      const start = wedge * (Math.PI * 2 / 5);
      context.beginPath();
      context.strokeStyle = `rgba(55, 207, 134, ${0.05 + energy * 0.08})`;
      context.lineWidth = 1.1;
      context.arc(0, 0, radius * 1.72, start, start + Math.PI / 9);
      context.stroke();
    }
    context.restore();

    const nucleus = context.createRadialGradient(-radius * 0.16, -radius * 0.22, radius * 0.08, 0, 0, radius * 0.98);
    nucleus.addColorStop(0, "rgba(255, 255, 255, 1)");
    nucleus.addColorStop(0.12, "rgba(242, 255, 180, 0.96)");
    nucleus.addColorStop(0.34, `rgba(154, 255, 169, ${0.82 + energy * 0.08})`);
    nucleus.addColorStop(0.68, `rgba(40, 199, 112, ${0.42 + energy * 0.14})`);
    nucleus.addColorStop(1, "rgba(0, 0, 0, 0)");
    context.fillStyle = nucleus;
    context.beginPath();
    context.arc(0, 0, radius, 0, Math.PI * 2);
    context.fill();

    context.beginPath();
    context.strokeStyle = `rgba(255, 255, 255, ${0.12 + energy * 0.06})`;
    context.lineWidth = 1;
    context.arc(0, 0, radius * 0.9, -Math.PI * 0.36, -Math.PI * 0.08);
    context.stroke();

    context.beginPath();
    context.strokeStyle = `rgba(213, 255, 99, ${0.1 + energy * 0.08})`;
    context.lineWidth = 1;
    context.moveTo(-radius * 0.72, 0);
    context.lineTo(radius * 0.72, 0);
    context.moveTo(0, -radius * 0.72);
    context.lineTo(0, radius * 0.72);
    context.stroke();

    context.beginPath();
    context.strokeStyle = `rgba(255, 255, 255, ${0.08 + energy * 0.06})`;
    context.lineWidth = 1;
    context.arc(-radius * 0.2, -radius * 0.22, radius * 0.18, Math.PI * 0.18, Math.PI * 1.18);
    context.stroke();

    for (let nodeIndex = 0; nodeIndex < 6; nodeIndex += 1) {
      const angle = time * 0.42 + nodeIndex * (Math.PI / 3);
      const nodeRadius = radius * 1.22;
      const x = Math.cos(angle) * nodeRadius;
      const y = Math.sin(angle) * nodeRadius;
      context.beginPath();
      context.fillStyle = `rgba(213, 255, 99, ${0.6 + Math.sin(time * 2 + nodeIndex) * 0.2})`;
      context.arc(x, y, 2.6 + (nodeIndex % 2), 0, Math.PI * 2);
      context.fill();

      context.beginPath();
      context.strokeStyle = "rgba(55, 207, 134, 0.16)";
      context.lineWidth = 1;
      context.moveTo(x * 0.78, y * 0.78);
      context.lineTo(x, y);
      context.stroke();
    }

    context.restore();
    window.requestAnimationFrame(renderCore);
  };

  resizeCore();
  window.requestAnimationFrame(renderCore);
  window.addEventListener("resize", resizeCore);
};

if (homeBody.classList.contains("page-home")) {
  updateStartupSequence();
  setupPointerEvents();
  setupParticleSystem();
  setupCoreCanvas();
}
