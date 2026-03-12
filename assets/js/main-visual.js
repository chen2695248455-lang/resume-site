const mainCanvas = document.querySelector("#main-particle-canvas");
const mainGlow = document.querySelector(".main-pointer-glow");
const mainDisplay = document.querySelector("[data-main-display]");
const mainBody = document.body;
const reduceMainMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

if (mainBody.classList.contains("page-main-site")) {
  window.requestAnimationFrame(() => {
    mainBody.classList.add("is-loaded");
  });
}

if (mainDisplay && mainGlow) {
  const updateDisplayPointer = (event) => {
    const x = event.clientX / window.innerWidth;
    const y = event.clientY / window.innerHeight;
    const rotateX = (y - 0.5) * -12;
    const rotateY = (x - 0.5) * 10;

    document.documentElement.style.setProperty("--main-pointer-x", `${x * 100}%`);
    document.documentElement.style.setProperty("--main-pointer-y", `${y * 100}%`);
    mainDisplay.style.setProperty("--main-tilt-x", `${rotateX}deg`);
    mainDisplay.style.setProperty("--main-tilt-y", `${rotateY}deg`);
    mainDisplay.style.setProperty("--main-shift-x", `${(x - 0.5) * 18}px`);
    mainDisplay.style.setProperty("--main-shift-y", `${(y - 0.5) * 14}px`);
    mainGlow.style.transform = `translate(${event.clientX}px, ${event.clientY}px)`;
    mainGlow.style.opacity = "1";
  };

  window.addEventListener("pointermove", updateDisplayPointer);
  window.addEventListener("pointerleave", () => {
    mainDisplay.style.setProperty("--main-tilt-x", "0deg");
    mainDisplay.style.setProperty("--main-tilt-y", "0deg");
    mainDisplay.style.setProperty("--main-shift-x", "0px");
    mainDisplay.style.setProperty("--main-shift-y", "0px");
    mainGlow.style.opacity = "0";
  });
}

if (mainCanvas && !reduceMainMotionQuery.matches) {
  const context = mainCanvas.getContext("2d");
  let width = 0;
  let height = 0;
  let particles = [];
  let pointerX = window.innerWidth * 0.62;
  let pointerY = window.innerHeight * 0.38;

  const makeParticles = () =>
    Array.from({ length: Math.max(48, Math.floor(window.innerWidth / 24)) }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.18,
      vy: (Math.random() - 0.5) * 0.18,
      size: Math.random() * 1.6 + 0.7,
      alpha: Math.random() * 0.34 + 0.1,
    }));

  const resizeCanvas = () => {
    width = window.innerWidth;
    height = window.innerHeight;
    mainCanvas.width = width * window.devicePixelRatio;
    mainCanvas.height = height * window.devicePixelRatio;
    mainCanvas.style.width = `${width}px`;
    mainCanvas.style.height = `${height}px`;

    if (context) {
      context.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);
    }

    particles = makeParticles();
  };

  const renderFrame = () => {
    if (!context) {
      return;
    }

    context.clearRect(0, 0, width, height);

    particles.forEach((particle, index) => {
      const dx = pointerX - particle.x;
      const dy = pointerY - particle.y;
      const distance = Math.hypot(dx, dy);

      if (distance < 150) {
        particle.x -= dx * 0.0013;
        particle.y -= dy * 0.0013;
      }

      particle.x += particle.vx;
      particle.y += particle.vy;

      if (particle.x < -20) particle.x = width + 20;
      if (particle.x > width + 20) particle.x = -20;
      if (particle.y < -20) particle.y = height + 20;
      if (particle.y > height + 20) particle.y = -20;

      context.beginPath();
      context.fillStyle = `rgba(85, 255, 140, ${particle.alpha})`;
      context.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      context.fill();

      for (let next = index + 1; next < particles.length; next += 1) {
        const other = particles[next];
        const lineDx = particle.x - other.x;
        const lineDy = particle.y - other.y;
        const lineDistance = Math.hypot(lineDx, lineDy);

        if (lineDistance > 100) {
          continue;
        }

        context.beginPath();
        context.strokeStyle = `rgba(55, 207, 134, ${0.08 - lineDistance / 1600})`;
        context.lineWidth = 1;
        context.moveTo(particle.x, particle.y);
        context.lineTo(other.x, other.y);
        context.stroke();
      }
    });

    const glow = context.createRadialGradient(pointerX, pointerY, 0, pointerX, pointerY, 120);
    glow.addColorStop(0, "rgba(85, 255, 140, 0.08)");
    glow.addColorStop(1, "rgba(85, 255, 140, 0)");
    context.beginPath();
    context.fillStyle = glow;
    context.arc(pointerX, pointerY, 120, 0, Math.PI * 2);
    context.fill();

    window.requestAnimationFrame(renderFrame);
  };

  resizeCanvas();
  renderFrame();

  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("pointermove", (event) => {
    pointerX = event.clientX;
    pointerY = event.clientY;
  });
}
