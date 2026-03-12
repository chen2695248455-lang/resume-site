const particleCanvas = document.querySelector("#particle-canvas");
const spotlight = document.querySelector("[data-spotlight]");
const topicButtons = document.querySelectorAll("[data-topic-button]");
const detailKicker = document.querySelector("[data-topic-kicker]");
const detailTitle = document.querySelector("[data-topic-title]");
const detailBody = document.querySelector("[data-topic-body]");
const detailList = document.querySelector("[data-topic-list]");
const tiltCards = document.querySelectorAll("[data-tilt]");
const demoButtons = document.querySelectorAll("[data-demo-target]");

const topicContent = {
  learning: {
    kicker: "学习路径",
    title: "AI 学习路径生成器",
    body:
      "把入门认知、工具选择、实践顺序和输出方式串起来，帮助新手少走弯路。",
    points: ["适合新手的起步顺序", "从工具理解到场景实践", "后续可扩成问答式引导"],
  },
  workflow: {
    kicker: "提效工作流",
    title: "AI 提效流程实验",
    body:
      "围绕信息整理、写作、表达和执行，把 AI 放进真实流程里，而不是只做单次演示。",
    points: ["拆解常见高频场景", "预留节点给后续 API 接入", "适合扩展成互动流程图"],
  },
  monetization: {
    kicker: "变现方向",
    title: "AI 变现方向选择器",
    body:
      "结合个人品牌、内容服务和轻产品思路，展示不同变现路径的侧重点和适用人群。",
    points: ["个人 IP 路线", "轻服务与内容咨询", "后续可扩展成决策向导"],
  },
};

if (spotlight) {
  window.addEventListener("pointermove", (event) => {
    spotlight.style.left = `${event.clientX}px`;
    spotlight.style.top = `${event.clientY}px`;
  });
}

topicButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const nextTopic = topicContent[button.dataset.topicButton];

    topicButtons.forEach((item) => item.classList.remove("is-active"));
    button.classList.add("is-active");

    if (!nextTopic || !detailKicker || !detailTitle || !detailBody || !detailList) {
      return;
    }

    detailKicker.textContent = nextTopic.kicker;
    detailTitle.textContent = nextTopic.title;
    detailBody.textContent = nextTopic.body;
    detailList.innerHTML = nextTopic.points.map((point) => `<li>${point}</li>`).join("");
  });
});

demoButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const nextTopicKey = button.dataset.demoTarget;
    const nextButton = document.querySelector(`[data-topic-button="${nextTopicKey}"]`);

    if (nextButton instanceof HTMLElement) {
      nextButton.click();
      nextButton.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    }
  });
});

tiltCards.forEach((card) => {
  card.addEventListener("pointermove", (event) => {
    const bounds = card.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    const rotateX = ((y / bounds.height) - 0.5) * -8;
    const rotateY = ((x / bounds.width) - 0.5) * 8;

    card.style.transform = `perspective(900px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;
  });

  card.addEventListener("pointerleave", () => {
    card.style.transform = "perspective(900px) rotateX(0deg) rotateY(0deg)";
  });
});

if (particleCanvas) {
  const context = particleCanvas.getContext("2d");
  let particles = [];
  let width = 0;
  let height = 0;

  if (context) {
    const resizeCanvas = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      particleCanvas.width = width * window.devicePixelRatio;
      particleCanvas.height = height * window.devicePixelRatio;
      particleCanvas.style.width = `${width}px`;
      particleCanvas.style.height = `${height}px`;
      context.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);

      particles = Array.from({ length: Math.max(36, Math.floor(width / 34)) }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.25,
        vy: (Math.random() - 0.5) * 0.25,
        size: Math.random() * 2.4 + 1,
      }));
    };

    const drawFrame = () => {
      context.clearRect(0, 0, width, height);

      particles.forEach((particle, index) => {
        particle.x += particle.vx;
        particle.y += particle.vy;

        if (particle.x < -20) particle.x = width + 20;
        if (particle.x > width + 20) particle.x = -20;
        if (particle.y < -20) particle.y = height + 20;
        if (particle.y > height + 20) particle.y = -20;

        context.beginPath();
        context.fillStyle = "rgba(55, 207, 134, 0.45)";
        context.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
        context.fill();

        for (let secondIndex = index + 1; secondIndex < particles.length; secondIndex += 1) {
          const other = particles[secondIndex];
          const dx = particle.x - other.x;
          const dy = particle.y - other.y;
          const distance = Math.hypot(dx, dy);

          if (distance > 120) {
            continue;
          }

          context.beginPath();
          context.strokeStyle = `rgba(55, 207, 134, ${0.12 - distance / 1400})`;
          context.lineWidth = 1;
          context.moveTo(particle.x, particle.y);
          context.lineTo(other.x, other.y);
          context.stroke();
        }
      });

      window.requestAnimationFrame(drawFrame);
    };

    resizeCanvas();
    drawFrame();
    window.addEventListener("resize", resizeCanvas);
  }
}
