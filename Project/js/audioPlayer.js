function startTimerLoop() {
  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    const elapsed = audio.currentTime - snippetStart;
    if (elapsed >= SNIPPET_LEN || audio.ended) {
      audio.pause();
      audio.currentTime = snippetStart;
      document.getElementById("playPauseBtn").textContent = "▶ Слушать снова";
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
  document.getElementById("playPauseBtn").textContent = "⏸ Пауза";
  startTimerLoop();
}

function updateProgressUI(elapsed) {
  const pct = Math.min(100, (elapsed / SNIPPET_LEN) * 100);
  document.getElementById("progressFill").style.width = pct + "%";
  document.getElementById("currentTimeLabel").textContent = elapsed.toFixed(1) + " сек";
}

function stopAudioLoop() {
  clearInterval(timerInterval);
  audio.pause();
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
    document.getElementById("playPauseBtn").textContent = "⏸ Пауза";
    startTimerLoop();
  } else {
    audio.pause();
    clearInterval(timerInterval);
    document.getElementById("playPauseBtn").textContent = "▶ Продолжить";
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

