export function mountReel(host, { itemHeight = 84 } = {}) {
  host.innerHTML = "";
  host.classList.add("reel-window");
  host.style.height = `${itemHeight * 2}px`;
  const track = document.createElement("div");
  track.className = "reel-track";
  host.append(track);
  let raf = 0;

  function renderWindow(labels, centerIndex, offsetPx) {
    const n = labels.length;
    const prev = labels[(centerIndex - 1 + n) % n];
    const cur = labels[centerIndex];
    const next = labels[(centerIndex + 1) % n];
    track.innerHTML = "";
    for (const [text, center] of [[prev, false], [cur, true], [next, false]]) {
      const item = document.createElement("div");
      item.className = center ? "reel-item is-center" : "reel-item";
      item.style.height = `${itemHeight}px`;
      item.textContent = text;
      track.append(item);
    }
    track.style.transform = `translateY(${-itemHeight / 2 + offsetPx}px)`;
  }

  function stop() {
    cancelAnimationFrame(raf);
  }

  function showResult(labels, resultIndex) {
    stop();
    if (!labels.length) {
      host.textContent = "候補なし";
      return;
    }
    renderWindow(labels, resultIndex, 0);
  }

  function showIdle(labels) {
    stop();
    if (!labels.length) {
      host.textContent = "候補なし";
      return;
    }
    renderWindow(labels, 0, 0);
  }

  function spin({ labels, resultIndex, startedAt, durationMs, now = Date.now() }) {
    stop();
    if (!labels.length) {
      host.textContent = "候補なし";
      return;
    }
    if (labels.length === 1 || durationMs <= 0) {
      showResult(labels, resultIndex);
      return;
    }
    const elapsed = Math.max(0, now - startedAt);
    if (elapsed >= durationMs) {
      showResult(labels, resultIndex);
      return;
    }
    const loops = 8;
    const totalSteps = loops * labels.length + resultIndex;
    const tick = () => {
      const t = Math.min(1, (Date.now() - startedAt) / durationMs);
      const eased = 1 - (1 - t) ** 3;
      const pos = eased * totalSteps;
      const idx = Math.floor(pos) % labels.length;
      const frac = pos - Math.floor(pos);
      renderWindow(labels, idx, -frac * itemHeight);
      if (t < 1) raf = requestAnimationFrame(tick);
      else showResult(labels, resultIndex);
    };
    raf = requestAnimationFrame(tick);
  }

  return { spin, showResult, showIdle, stop };
}
