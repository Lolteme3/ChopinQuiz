let audioContext = null;
let audioAnalyser = null;
let audioSource = null;
let frequencyData = null;
let visualizerFrame = null;

function ensureAudioVisualizer() {
  if (audioAnalyser) {
    audioContext.resume().catch(error => console.error("Не удалось включить визуализатор.", error));
    return;
  }

  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;

  try {
    audioContext = new AudioContextClass();
    audioAnalyser = audioContext.createAnalyser();
    audioAnalyser.fftSize = 256;
    audioAnalyser.smoothingTimeConstant = 0.78;
    audioSource = audioContext.createMediaElementSource(audio);
    audioSource.connect(audioAnalyser);
    audioAnalyser.connect(audioContext.destination);
    frequencyData = new Uint8Array(audioAnalyser.frequencyBinCount);
    audioContext.resume().catch(error => console.error("Не удалось включить визуализатор.", error));
  } catch (error) {
    audioContext = null;
    audioAnalyser = null;
    audioSource = null;
    frequencyData = null;
    console.error("Не удалось подключить анализатор аудио.", error);
  }
}

function updateAudioVisualizer() {
  if (!audioAnalyser || !frequencyData || audio.paused) {
    visualizerFrame = null;
    return;
  }

  audioAnalyser.getByteFrequencyData(frequencyData);
  const bars = document.querySelectorAll(".round-visualizer i");
  const maxBin = Math.max(2, Math.floor(frequencyData.length * 0.72));
  bars.forEach((bar, index) => {
    const firstBin = Math.max(1, Math.floor(Math.pow(maxBin, index / bars.length)));
    const lastBin = Math.max(firstBin + 1, Math.floor(Math.pow(maxBin, (index + 1) / bars.length)));
    let energy = 0;
    for (let bin = firstBin; bin < lastBin; bin++) energy += frequencyData[bin];
    const average = energy / (lastBin - firstBin);
    bar.style.setProperty("--level", String(0.14 + average / 255 * 0.86));
  });
  visualizerFrame = requestAnimationFrame(updateAudioVisualizer);
}

function startAudioVisualizer() {
  if (!audioAnalyser || visualizerFrame !== null) return;
  visualizerFrame = requestAnimationFrame(updateAudioVisualizer);
}

function stopAudioVisualizer() {
  if (visualizerFrame !== null) cancelAnimationFrame(visualizerFrame);
  visualizerFrame = null;
}

function startTimerLoop() {
  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    const elapsed = audio.currentTime - snippetStart;
    if (elapsed >= SNIPPET_LEN || audio.ended) {
      audio.pause();
      stopAudioVisualizer();
      audio.currentTime = snippetStart;
      document.getElementById("playerBox").classList.remove("is-playing");
      document.getElementById("playPauseBtn").textContent = "▶";
      document.getElementById("playPauseBtn").setAttribute("aria-label", "Слушать снова");
      updateProgressUI(SNIPPET_LEN);
      clearInterval(timerInterval);
    } else {
      updateProgressUI(Math.max(0, elapsed));
    }
  }, 50);
}

function startSnippetPlayback() {
  audio.currentTime = snippetStart;
  audio.play();
  startAudioVisualizer();
  document.getElementById("playerBox").classList.add("is-playing");
  document.getElementById("playPauseBtn").textContent = "⏸";
  document.getElementById("playPauseBtn").setAttribute("aria-label", "Пауза");
  startTimerLoop();
}

function updateProgressUI(elapsed) {
  const pct = Math.min(100, (elapsed / SNIPPET_LEN) * 100);
  document.getElementById("progressFill").style.width = pct + "%";
  document.getElementById("currentTimeLabel").textContent = elapsed.toFixed(1) + " сек";
}

function stopAudioLoop() {
  clearInterval(timerInterval);
  stopAudioVisualizer();
  audio.pause();
  document.getElementById("playerBox").classList.remove("is-playing");
  if (currentUrl) {
    URL.revokeObjectURL(currentUrl);
    currentUrl = null;
  }
}

document.getElementById("playPauseBtn").onclick = () => {
  if (audio.paused) {
    if (audio.currentTime >= snippetStart + SNIPPET_LEN || audio.currentTime < snippetStart) {
      audio.currentTime = snippetStart;
    }
    audio.play();
    startAudioVisualizer();
    document.getElementById("playerBox").classList.add("is-playing");
    document.getElementById("playPauseBtn").textContent = "⏸";
    document.getElementById("playPauseBtn").setAttribute("aria-label", "Пауза");
    startTimerLoop();
  } else {
    audio.pause();
    clearInterval(timerInterval);
    stopAudioVisualizer();
    document.getElementById("playerBox").classList.remove("is-playing");
    document.getElementById("playPauseBtn").textContent = "▶";
    document.getElementById("playPauseBtn").setAttribute("aria-label", "Продолжить");
  }
};

document.getElementById("replayBtn").onclick = startSnippetPlayback;

function seekToElapsed(elapsed) {
  const targetElapsed = Math.max(0, Math.min(SNIPPET_LEN, elapsed));
  const wasPaused = audio.paused;
  audio.currentTime = snippetStart + targetElapsed;
  updateProgressUI(targetElapsed);

  if (!wasPaused) {
    audio.play();
    startAudioVisualizer();
    startTimerLoop();
  }
}

document.getElementById("seekBackBtn").onclick = () => {
  seekToElapsed(audio.currentTime - snippetStart - 2);
};

document.getElementById("seekForwardBtn").onclick = () => {
  seekToElapsed(audio.currentTime - snippetStart + 2);
};

function seekFromPointer(e) {
  const rect = e.currentTarget.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  seekToElapsed(ratio * SNIPPET_LEN);
}

const progressBar = document.getElementById("progressBar");
progressBar.onclick = seekFromPointer;
progressBar.onpointerdown = (e) => {
  progressBar.setPointerCapture(e.pointerId);
  progressBar.isSeeking = true;
  seekFromPointer(e);
};
progressBar.onpointermove = (e) => {
  if (progressBar.isSeeking) seekFromPointer(e);
};
progressBar.onpointerup = (e) => {
  progressBar.isSeeking = false;
  if (progressBar.hasPointerCapture(e.pointerId)) {
    progressBar.releasePointerCapture(e.pointerId);
  }
};

document.addEventListener("keydown", (e) => {
  if (document.getElementById("gameScreen").classList.contains("hidden")) return;
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement) return;

  if (e.key === "ArrowLeft") {
    e.preventDefault();
    document.getElementById("seekBackBtn").click();
  } else if (e.key === "ArrowRight") {
    e.preventDefault();
    document.getElementById("seekForwardBtn").click();
  } else if (e.code === "Space") {
    e.preventDefault();
    document.getElementById("playPauseBtn").click();
  }
});

