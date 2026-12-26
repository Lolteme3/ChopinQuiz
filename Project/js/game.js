document.getElementById("startRunBtn").onclick = () => {
  if (tracks.length === 0) {
    alert("Сначала загрузите хотя бы пару MP3-файлов Шопена!");
    return;
  }
  if (getEligibleTracks().length === 0) {
    alert("Нет папок, включенных в очередь. Включите папку или отключите Solo.");
    return;
  }
  runQueue = getEligibleTracks().slice();
  for (let i = runQueue.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [runQueue[i], runQueue[j]] = [runQueue[j], runQueue[i]];
  }
  streak = 0;
  runBestStreak = 0;
  roundNumber = 0;
  roundResults = [];
  runStartedAt = Date.now();
  activeRun = true;
  ensureAudioVisualizer();
  streakCountEl.textContent = streak;
  document.getElementById("accuracyValue").textContent = "0%";
  document.getElementById("gameScreen").classList.remove("has-history");
  setRoundLogVisibility(false);
  document.getElementById("roundLog").replaceChildren(createEmptyMessage("Ответы появятся здесь после первого раунда."));
  document.getElementById("logCount").textContent = "0";
  document.getElementById("startScreen").classList.add("hidden");
  document.getElementById("runSummary").classList.add("hidden");
  document.getElementById("gameScreen").classList.remove("hidden");
  document.getElementById("gameShell").classList.add("is-playing");
  document.querySelector(".site-nav").classList.add("hidden");
  document.querySelectorAll(".tab-panel").forEach(panel => {
    panel.classList.toggle("hidden", panel.id !== "gamePanel");
    panel.classList.toggle("active", panel.id === "gamePanel");
  });
  nextRound();
};

function endRun(completed = false) {
  stopAudioLoop();
  if (!activeRun) return;
  clearTimeout(introTimer);
  document.querySelector(".game-main").classList.remove("round-intro-active");
  document.getElementById("listeningStage").classList.remove("round-intro-active");
  activeRun = false;
  const resultBanner = document.getElementById("resultBanner");
  setTimeout(() => {
    if (!activeRun) resultBanner.classList.remove("is-visible");
  }, 1400);
  const total = roundResults.length;
  const correct = roundResults.filter(result => result.isCorrect).length;
  const run = {
    date: new Date().toISOString(),
    completed,
    total,
    correct,
    accuracy: total ? Math.round(correct / total * 100) : 0,
    bestStreak: runBestStreak,
    duration: Math.round((Date.now() - runStartedAt) / 1000),
    results: roundResults
  };
  if (total > 0) {
    savedRuns.push(run);
    localStorage.setItem("chopinRuns", JSON.stringify(savedRuns));
  }
  document.getElementById("summaryEyebrow").textContent = completed ? "Очередь пройдена полностью" : "Очередь прервана";
  document.getElementById("summaryTitle").textContent = "Викторина завершена";
  document.getElementById("summaryMessage").textContent = total
    ? `Вы прошли ${total} из ${runQueue.length} раундов.`
    : "В этой викторине пока нет завершённых раундов.";
  const summaryStats = document.getElementById("summaryStats");
  summaryStats.replaceChildren(
    createProfileStat("Правильные ответы", `${correct} / ${total}`, "за эту попытку"),
    createProfileStat("Точность", `${run.accuracy}%`, "верных ответов"),
    createProfileStat("Лучшая серия", String(runBestStreak), "верных ответов подряд"),
    createProfileStat("Время", `${Math.floor(run.duration / 60)} мин ${run.duration % 60} сек`, "в викторине")
  );
  renderRoundLog(document.getElementById("summaryLog"), roundResults);
  document.getElementById("gameScreen").classList.add("hidden");
  document.getElementById("gameShell").classList.remove("is-playing");
  document.getElementById("runSummary").classList.remove("hidden");
  document.querySelector(".site-nav").classList.remove("hidden");
  renderProfile();
  setActiveTab("gamePanel");
}

document.getElementById("stopRunBtn").onclick = () => endRun();
document.getElementById("toggleRoundLogBtn").onclick = () => {
  setRoundLogVisibility(document.getElementById("roundLogPanel").classList.contains("hidden"));
};

function setRoundLogVisibility(visible) {
  document.getElementById("roundLogPanel").classList.toggle("hidden", !visible);
  document.getElementById("gameScreen").classList.toggle("has-history", visible);
  const toggle = document.getElementById("toggleRoundLogBtn");
  toggle.setAttribute("aria-expanded", String(visible));
  toggle.firstChild.textContent = visible ? "Скрыть журнал " : "Журнал раундов ";
  document.getElementById("logCount").textContent = String(roundResults.length);
}

document.getElementById("nextRoundBtn").onclick = () => {
  const nextRoundBtn = document.getElementById("nextRoundBtn");
  if (!answered || nextRoundBtn.disabled) return;
  nextRoundBtn.disabled = true;
  nextRound();
};
document.getElementById("summaryNewRunBtn").onclick = () => {
  document.getElementById("runSummary").classList.add("hidden");
  document.getElementById("startScreen").classList.remove("hidden");
};

function getEligibleTracks() {
  const soloPaths = new Set(
    Array.from(folderSettings.entries())
      .filter(([, setting]) => setting.solo)
      .map(([path]) => path)
  );
  return tracks.filter(track => isFolderEligible(track.folderPath || "", soloPaths));
}

function isFolderEligible(path, soloPaths = new Set(
  Array.from(folderSettings.entries())
    .filter(([, setting]) => setting.solo)
    .map(([folderPath]) => folderPath)
)) {
  let ancestor = "";
  const segments = path.split("/").filter(Boolean);
  const paths = segments.length === 0 ? [""] : [];
  segments.forEach(segment => {
    ancestor = ancestor ? `${ancestor}/${segment}` : segment;
    paths.push(ancestor);
  });
  if (paths.some(folderPath => folderSettings.get(folderPath)?.enabled === false)) return false;
  if (soloPaths.size === 0) return true;
  return Array.from(soloPaths).some(soloPath =>
    path === soloPath || (soloPath === "" ? path === "" : path.startsWith(`${soloPath}/`))
  );
}

function nextRound() {
  if (roundNumber >= runQueue.length) {
    endRun(true);
    return;
  }
  clearTimeout(introTimer);
  stopAudioLoop();
  answered = false;
  selectedGenre = null;
  updateNumberInputState();
  roundNumber++;

  document.getElementById("roundLabel").textContent = `Раунд #${roundNumber}`;
  document.querySelector(".game-main").classList.add("round-intro-active");
  document.querySelector(".game-main").classList.remove("round-ready");
  document.getElementById("listeningStage").classList.add("round-intro-active");
  document.getElementById("listeningStage").classList.remove("round-ready");
  document.getElementById("replayBtn").disabled = false;
  document.getElementById("opusInput").value = "";
  document.getElementById("numInput").value = "";
  document.getElementById("opusInput").disabled = false;
  document.getElementById("numInput").disabled = false;
  document.getElementById("submitAnswerBtn").disabled = false;
  document.getElementById("submitAnswerBtn").classList.remove("action-hidden");
  document.getElementById("nextRoundBtn").disabled = false;
  document.getElementById("nextRoundBtn").classList.add("action-hidden");
  document.getElementById("resultBanner").classList.remove("is-visible");
  document.querySelectorAll(".genre-btn").forEach(b => b.classList.remove("selected"));
  updateProgressUI(0);
  currentTrack = runQueue[roundNumber - 1];

  currentUrl = URL.createObjectURL(currentTrack.blob);
  audio.src = currentUrl;
  audio.onloadedmetadata = () => {
    if (!activeRun) return;
    const maxStart = Math.max(0, audio.duration - SNIPPET_LEN - 2);
    snippetStart = maxStart > 5 ? (2 + Math.random() * (maxStart - 2)) : 0;
    startSnippetPlayback();
    introTimer = setTimeout(() => {
      if (!activeRun || answered) return;
      document.querySelector(".game-main").classList.remove("round-intro-active");
      document.querySelector(".game-main").classList.add("round-ready");
      document.getElementById("listeningStage").classList.remove("round-intro-active");
      document.getElementById("listeningStage").classList.add("round-ready");
    }, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1550);
  };
}

document.getElementById("submitAnswerBtn").onclick = () => {
  if (answered) return;
  if (!selectedGenre) {
    alert("Выберите жанр произведения!");
    return;
  }
  answered = true;
  document.getElementById("submitAnswerBtn").disabled = true;
  document.getElementById("opusInput").disabled = true;
  document.getElementById("numInput").disabled = true;
  document.getElementById("replayBtn").disabled = false;

  const userOpus = normalizeAnswer(opusInput.value);
  const userNum = normalizeAnswer(numInput.value);

  const targetGenre = currentTrack.genre;
  const targetOpus = normalizeAnswer(currentTrack.opus || "");
  const targetNum = normalizeAnswer(currentTrack.num || "");

  const genreOk = selectedGenre === targetGenre;
  const opusOk = !targetOpus || userOpus === targetOpus;
  const numOk = GENRES_WITHOUT_NUMBER.has(targetGenre) || !targetNum || userNum === targetNum;

  const isWin = genreOk && opusOk && numOk;
  const banner = document.getElementById("resultBanner");
  const titleEl = document.getElementById("resultTitle");
  const detailsEl = document.getElementById("resultDetails");

  banner.className = `result-banner ${isWin ? "win" : "lose"}`;

  const expectedStr = `${targetGenre}` +
    (targetOpus ? `, Op. ${targetOpus}` : "") +
    (targetNum && !GENRES_WITHOUT_NUMBER.has(targetGenre) ? ` No. ${targetNum}` : "");

  if (isWin) {
    streak++;
    runBestStreak = Math.max(runBestStreak, streak);
    if (streak > bestStreak) {
      bestStreak = streak;
      localStorage.setItem("chopinBestStreak", bestStreak);
    }
    titleEl.textContent = "Вы совершенно правы!";
    detailsEl.textContent = `Это действительно ${expectedStr}`;
  } else {
    streak = 0;
    titleEl.textContent = "К сожалению, нет.";
    detailsEl.textContent = `Правильный ответ: ${expectedStr} · Ваш ответ: ${formatAnswer(selectedGenre, userOpus, userNum)}`;
  }

  requestAnimationFrame(() => banner.classList.add("is-visible"));
  const userAnswer = formatAnswer(selectedGenre, userOpus, userNum);
  roundResults.push({
    round: roundNumber,
    trackName: currentTrack.name,
    genre: targetGenre,
    answer: userAnswer,
    expected: expectedStr,
    isCorrect: isWin
  });
  renderRoundLog(document.getElementById("roundLog"), roundResults, true);
  document.getElementById("accuracyValue").textContent =
    `${Math.round(roundResults.filter(result => result.isCorrect).length / roundResults.length * 100)}%`;
  streakCountEl.textContent = streak;
  document.getElementById("logCount").textContent = String(roundResults.length);
  document.getElementById("submitAnswerBtn").classList.add("action-hidden");
  if (roundNumber === runQueue.length) {
    endRun(true);
  } else {
    const nextRoundBtn = document.getElementById("nextRoundBtn");
    nextRoundBtn.disabled = false;
    nextRoundBtn.classList.remove("action-hidden");
  }
};

initDB().then(async () => {
  await refreshTracksUI();
  renderProfile();
});