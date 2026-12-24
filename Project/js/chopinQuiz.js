const GENRES = [
  "Мазурка", "Полонез", "Этюд", "Ноктюрн", "Вальс",
  "Прелюдия", "Баллада", "Скерцо", "Экспромт", "Соната",
  "Концерт", "Берсез", "Баркарола", "Фантазия", "Другое"
];
const GENRES_WITHOUT_NUMBER = new Set(
  ['Баллада',
  'Скерцо',
  'Экспромт',
  'Соната',
  'Концерт',
  'Берсез',
  'Баркарола',
  'Фантазия']);

const GENRE_PATTERNS = [
  { genre: "Мазурка", regex: /mazurk|мазурк/i },
  { genre: "Полонез", regex: /polon|полонез/i },
  { genre: "Этюд", regex: /etud|étud|этюд/i },
  { genre: "Ноктюрн", regex: /nocturn|ноктюрн/i },
  { genre: "Вальс", regex: /waltz|vals|вальс/i },
  { genre: "Прелюдия", regex: /prelud|прелюд/i },
  { genre: "Баллада", regex: /ballad|баллад/i },
  { genre: "Скерцо", regex: /scherz|скерцо/i },
  { genre: "Экспромт", regex: /impromptu|экспромт/i },
  { genre: "Соната", regex: /sonat|сонат/i },
  { genre: "Концерт", regex: /concert|концерт/i },
  { genre: "Берсез", regex: /berceus|берсез|колыбельн/i },
  { genre: "Баркарола", regex: /barcarol|баркарол/i },
  { genre: "Фантазия", regex: /fantas|фантаз/i }
];

function parseFilename(filename) {
  const clean = filename.replace(/\.[^/.]+$/, "");
  let detectedGenre = "Другое";

  for (const item of GENRE_PATTERNS) {
    if (item.regex.test(clean)) {
      detectedGenre = item.genre;
      break;
    }
  }

  let opus = "";
  const opMatch = clean.match(/(?:op\.?|опус|соч\.?)\s*(\d+|posth)/i);
  if (opMatch) opus = opMatch[1].toLowerCase();

  let num = "";
  const numMatch = clean.match(/(?:no\.?|nr\.?|№|#)\s*(\d+)/i);
  if (numMatch) num = numMatch[1];

  return { genre: detectedGenre, opus, num };
}

const DB_NAME = "ChopinQuizProDB";
const STORE_NAME = "tracks";
let db;

function initDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = (e) => {
      const database = e.target.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "id", autoIncrement: true });
      }
    };
    req.onsuccess = (e) => { db = e.target.result; resolve(db); };
    req.onerror = (e) => reject(e);
  });
}

function getAllTracks() {
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve(req.result);
  });
}

function addTrackToDB(track) {
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).add(track);
    tx.oncomplete = () => resolve();
  });
}

function updateTrackInDB(track) {
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(track);
    tx.oncomplete = () => resolve();
  });
}

function clearAllTracksDB() {
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
  });
}

let tracks = [];
let currentTrack = null;
let currentUrl = null;
let snippetStart = 0;
const SNIPPET_LEN = 10;
let timerInterval = null;
let selectedGenre = null;
let streak = 0;
let bestStreak = Number(localStorage.getItem("chopinBestStreak") || 0);
let roundNumber = 0;
let replaysLeft = 2;
let answered = false;
let usedTrackIds = new Set();

const audio = document.getElementById("audioPlayer");
const bestStreakEl = document.getElementById("bestStreak");
const streakCountEl = document.getElementById("streakCount");
const trackCountEl = document.getElementById("trackCount");
bestStreakEl.textContent = bestStreak;

const genreGrid = document.getElementById("genreGrid");
const opusInput = document.getElementById("opusInput");
const numInput = document.getElementById("numInput");
const opusSuggestions = document.getElementById("opusSuggestions");
const numSuggestions = document.getElementById("numSuggestions");
const numInputGroup = document.getElementById("numInputGroup");

function normalizeAnswer(value) {
  return value.trim().toLowerCase().replace(/^0+/, "");
}

function getTrackSuggestions(field, query = "") {
  if (!selectedGenre) return [];

  const seen = new Set();
  const normalizedQuery = normalizeAnswer(query);
  return tracks
    .filter(track => track.genre === selectedGenre)
    .filter(track => field !== "num" || normalizeAnswer(track.opus || "") === normalizeAnswer(opusInput.value))
    .map(track => (track[field] || "").trim())
    .filter(value => {
      if (!value) return false;
      const normalized = normalizeAnswer(value);
      if (seen.has(normalized) || (normalizedQuery && !normalized.includes(normalizedQuery))) return false;
      seen.add(normalized);
      return true;
    })
    .sort((a, b) => a.localeCompare(b, "ru", { numeric: true, sensitivity: "base" }));
}

function renderSuggestions(input, list, values, onSelect) {
  list.replaceChildren();
  values.forEach(value => {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "suggestion-option";
    option.setAttribute("role", "option");
    option.textContent = value;
    option.onpointerdown = event => event.preventDefault();
    option.onclick = event => {
      event.stopPropagation();
      input.value = value;
      list.classList.add("hidden");
      input.setAttribute("aria-expanded", "false");
      onSelect();
    };
    list.appendChild(option);
  });
  list.classList.toggle("hidden", values.length === 0);
  input.setAttribute("aria-expanded", String(values.length > 0));
}

function refreshOpusSuggestions() {
  renderSuggestions(opusInput, opusSuggestions, getTrackSuggestions("opus", opusInput.value), () => {
    numInput.value = "";
    refreshNumSuggestions();
    numInput.focus();
  });
}

function refreshNumSuggestions() {
  renderSuggestions(numInput, numSuggestions, getTrackSuggestions("num", numInput.value), () => {});
}

function updateNumberInputState() {
  const numberNotUsed = GENRES_WITHOUT_NUMBER.has(selectedGenre);
  numInput.disabled = numberNotUsed;
  numInputGroup.classList.toggle("is-disabled", numberNotUsed);
  numInput.placeholder = numberNotUsed ? "Для этого жанра номер не нужен" : " ";
  if (numberNotUsed) {
    numInput.value = "";
    numSuggestions.classList.add("hidden");
    numInput.setAttribute("aria-expanded", "false");
  }
}

GENRES.forEach(g => {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "genre-btn";
  btn.textContent = g;
  btn.onclick = () => {
    if (answered) return;
    document.querySelectorAll(".genre-btn").forEach(b => b.classList.remove("selected"));
    btn.classList.add("selected");
    selectedGenre = g;
    opusInput.value = "";
    numInput.value = "";
    opusSuggestions.classList.add("hidden");
    numSuggestions.classList.add("hidden");
    opusInput.setAttribute("aria-expanded", "false");
    numInput.setAttribute("aria-expanded", "false");
    updateNumberInputState();
  };
  genreGrid.appendChild(btn);
});

opusInput.addEventListener("focus", refreshOpusSuggestions);
opusInput.addEventListener("input", () => {
  numInput.value = "";
  refreshOpusSuggestions();
  refreshNumSuggestions();
});
numInput.addEventListener("focus", refreshNumSuggestions);
numInput.addEventListener("input", refreshNumSuggestions);

document.addEventListener("click", event => {
  if (!opusInput.parentElement.contains(event.target)) {
    opusSuggestions.classList.add("hidden");
    opusInput.setAttribute("aria-expanded", "false");
  }
  if (!numInputGroup.contains(event.target)) {
    numSuggestions.classList.add("hidden");
    numInput.setAttribute("aria-expanded", "false");
  }
});

async function refreshTracksUI() {
  tracks = await getAllTracks();
  trackCountEl.textContent = tracks.length;
  const listEl = document.getElementById("trackList");
  listEl.innerHTML = "";

  tracks.forEach(t => {
    const item = document.createElement("div");
    item.className = "track-item";

    const nameSpan = document.createElement("div");
    nameSpan.className = "track-name";
    nameSpan.textContent = t.name;

    const metaDiv = document.createElement("div");
    metaDiv.className = "track-meta";

    const select = document.createElement("select");
    GENRES.forEach(g => {
      const opt = document.createElement("option");
      opt.value = g;
      opt.textContent = g;
      if (t.genre === g) opt.selected = true;
      select.appendChild(opt);
    });
    select.onchange = async () => {
      t.genre = select.value;
      await updateTrackInDB(t);
    };

    const opInput = document.createElement("input");
    opInput.placeholder = "Op.";
    opInput.title = "Опус";
    opInput.value = t.opus || "";
    opInput.onchange = async () => {
      t.opus = opInput.value.trim().toLowerCase();
      await updateTrackInDB(t);
    };

    const numInput = document.createElement("input");
    numInput.placeholder = "No.";
    numInput.title = "Номер";
    numInput.value = t.num || "";
    numInput.onchange = async () => {
      t.num = numInput.value.trim();
      await updateTrackInDB(t);
    };

    metaDiv.append(select, opInput, numInput);
    item.append(nameSpan, metaDiv);
    listEl.appendChild(item);
  });
}

document.getElementById("uploadBtn").onclick = () => document.getElementById("fileInput").click();
document.getElementById("fileInput").onchange = async (e) => {
  const files = Array.from(e.target.files);
  for (const file of files) {
    const parsed = parseFilename(file.name);
    await addTrackToDB({
      name: file.name,
      blob: file,
      genre: parsed.genre,
      opus: parsed.opus,
      num: parsed.num
    });
  }
  e.target.value = "";
  await refreshTracksUI();
};

document.getElementById("clearDbBtn").onclick = async () => {
  if (!confirm("Удалить все загруженные MP3 из базы?")) return;
  stopAudioLoop();
  await clearAllTracksDB();
  await refreshTracksUI();
  endRun();
};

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

document.getElementById("startRunBtn").onclick = () => {
  if (tracks.length === 0) {
    alert("Сначала загрузите хотя бы пару MP3-файлов Шопена!");
    return;
  }
  streak = 0;
  roundNumber = 0;
  usedTrackIds.clear();
  streakCountEl.textContent = streak;
  document.getElementById("startScreen").classList.add("hidden");
  document.getElementById("gameScreen").classList.remove("hidden");
  nextRound();
};

function endRun() {
  stopAudioLoop();
  document.getElementById("gameScreen").classList.add("hidden");
  document.getElementById("startScreen").classList.remove("hidden");
}

document.getElementById("stopRunBtn").onclick = endRun;
document.getElementById("nextRoundBtn").onclick = nextRound;

function nextRound() {
  stopAudioLoop();
  answered = false;
  selectedGenre = null;
  updateNumberInputState();
  roundNumber++;
  replaysLeft = 2;

  document.getElementById("roundLabel").textContent = `Раунд #${roundNumber}`;
  document.getElementById("replayBtn").disabled = false;
  document.getElementById("opusInput").value = "";
  document.getElementById("numInput").value = "";
  document.getElementById("opusInput").disabled = false;
  document.getElementById("numInput").disabled = false;
  document.getElementById("submitAnswerBtn").classList.remove("hidden");
  document.getElementById("nextRoundBtn").classList.add("hidden");
  document.getElementById("resultBanner").style.display = "none";
  document.querySelectorAll(".genre-btn").forEach(b => b.classList.remove("selected"));
  updateProgressUI(0);
  let pool = tracks.filter(t => !usedTrackIds.has(t.id));
  if (pool.length === 0) {
    usedTrackIds.clear();
    pool = tracks;
  }
  currentTrack = pool[Math.floor(Math.random() * pool.length)];
  usedTrackIds.add(currentTrack.id);

  currentUrl = URL.createObjectURL(currentTrack.blob);
  audio.src = currentUrl;
  audio.onloadedmetadata = () => {
    const maxStart = Math.max(0, audio.duration - SNIPPET_LEN - 2);
    snippetStart = maxStart > 5 ? (2 + Math.random() * (maxStart - 2)) : 0;
    startSnippetPlayback();
  };
}

document.getElementById("submitAnswerBtn").onclick = () => {
  if (!selectedGenre) {
    alert("Выберите жанр произведения!");
    return;
  }
  answered = true;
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

  banner.className = "result-banner " + (isWin ? "win" : "lose");
  banner.style.display = "block";

  const expectedStr = `${targetGenre}` +
    (targetOpus ? `, Op. ${targetOpus}` : "") +
    (targetNum && !GENRES_WITHOUT_NUMBER.has(targetGenre) ? ` No. ${targetNum}` : "");

  if (isWin) {
    streak++;
    if (streak > bestStreak) {
      bestStreak = streak;
      localStorage.setItem("chopinBestStreak", bestStreak);
      bestStreakEl.textContent = bestStreak;
    }
    titleEl.textContent = "Верно! Серия продолжается!";
    detailsEl.innerHTML = `Это действительно <b>${expectedStr}</b>`;
  } else {
    streak = 0;
    titleEl.textContent = "Ошибка! Серия сброшена.";
    detailsEl.innerHTML = `Правильный ответ: <b>${expectedStr}</b><br>Ваш ответ: ${selectedGenre}${userOpus ? `, Op. ${userOpus}` : ""}${userNum ? ` No. ${userNum}` : ""}`;
  }

  streakCountEl.textContent = streak;
  document.getElementById("submitAnswerBtn").classList.add("hidden");
  document.getElementById("nextRoundBtn").classList.remove("hidden");
};

initDB().then(refreshTracksUI);