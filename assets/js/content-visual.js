const contentBody = document.body;
const reduceContentMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

if (contentBody.classList.contains("page-content-site")) {
  const canvas = document.createElement("canvas");
  canvas.className = "content-particle-canvas";
  canvas.setAttribute("aria-hidden", "true");

  const glow = document.createElement("div");
  glow.className = "content-pointer-glow";
  glow.setAttribute("aria-hidden", "true");

  contentBody.prepend(glow);
  contentBody.prepend(canvas);

  window.requestAnimationFrame(() => {
    contentBody.classList.add("is-loaded");
  });

  window.addEventListener("pointermove", (event) => {
    document.documentElement.style.setProperty("--content-pointer-x", `${(event.clientX / window.innerWidth) * 100}%`);
    document.documentElement.style.setProperty("--content-pointer-y", `${(event.clientY / window.innerHeight) * 100}%`);
    glow.style.transform = `translate(${event.clientX}px, ${event.clientY}px)`;
    glow.style.opacity = "1";
  });

  window.addEventListener("pointerleave", () => {
    glow.style.opacity = "0";
  });

  if (!reduceContentMotion.matches) {
    const context = canvas.getContext("2d");
    let width = 0;
    let height = 0;
    let particles = [];
    let pointerX = window.innerWidth * 0.5;
    let pointerY = window.innerHeight * 0.22;

    const createParticles = () =>
      Array.from({ length: Math.max(34, Math.floor(window.innerWidth / 30)) }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.12,
        vy: (Math.random() - 0.5) * 0.12,
        size: Math.random() * 1.2 + 0.5,
        alpha: Math.random() * 0.24 + 0.08,
      }));

    const resizeCanvas = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * window.devicePixelRatio;
      canvas.height = height * window.devicePixelRatio;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      if (context) {
        context.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);
      }

      particles = createParticles();
    };

    const renderParticles = () => {
      if (!context) {
        return;
      }

      context.clearRect(0, 0, width, height);

      particles.forEach((particle, index) => {
        const dx = pointerX - particle.x;
        const dy = pointerY - particle.y;
        const distance = Math.hypot(dx, dy);

        if (distance < 120) {
          particle.x -= dx * 0.001;
          particle.y -= dy * 0.001;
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
          const lineDistance = Math.hypot(particle.x - other.x, particle.y - other.y);

          if (lineDistance > 90) {
            continue;
          }

          context.beginPath();
          context.strokeStyle = `rgba(55, 207, 134, ${0.05 - lineDistance / 2200})`;
          context.lineWidth = 1;
          context.moveTo(particle.x, particle.y);
          context.lineTo(other.x, other.y);
          context.stroke();
        }
      });

      const glowGradient = context.createRadialGradient(pointerX, pointerY, 0, pointerX, pointerY, 90);
      glowGradient.addColorStop(0, "rgba(85, 255, 140, 0.05)");
      glowGradient.addColorStop(1, "rgba(85, 255, 140, 0)");
      context.beginPath();
      context.fillStyle = glowGradient;
      context.arc(pointerX, pointerY, 90, 0, Math.PI * 2);
      context.fill();

      window.requestAnimationFrame(renderParticles);
    };

    resizeCanvas();
    renderParticles();

    window.addEventListener("resize", resizeCanvas);
    window.addEventListener("pointermove", (event) => {
      pointerX = event.clientX;
      pointerY = event.clientY;
    });
  }
}
