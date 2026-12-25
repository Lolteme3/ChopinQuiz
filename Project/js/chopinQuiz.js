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
const FOLDER_STORE_NAME = "folders";
let db;

function initDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = (e) => {
      const database = e.target.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "id", autoIncrement: true });
      }
      if (!database.objectStoreNames.contains(FOLDER_STORE_NAME)) {
        database.createObjectStore(FOLDER_STORE_NAME, { keyPath: "path" });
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
    const tx = db.transaction([STORE_NAME, FOLDER_STORE_NAME], "readwrite");
    tx.objectStore(STORE_NAME).clear();
    tx.objectStore(FOLDER_STORE_NAME).clear();
    tx.oncomplete = () => resolve();
  });
}

function getAllFolderSettings() {
  return new Promise((resolve) => {
    const tx = db.transaction(FOLDER_STORE_NAME, "readonly");
    const req = tx.objectStore(FOLDER_STORE_NAME).getAll();
    req.onsuccess = () => resolve(req.result);
  });
}

function updateFolderSetting(setting) {
  return new Promise((resolve) => {
    const tx = db.transaction(FOLDER_STORE_NAME, "readwrite");
    tx.objectStore(FOLDER_STORE_NAME).put(setting);
    tx.oncomplete = () => resolve();
  });
}

let tracks = [];
let folderSettings = new Map();
let currentTrack = null;
let currentUrl = null;
let snippetStart = 0;
const SNIPPET_LEN = 10;
let timerInterval = null;
let selectedGenre = null;
let streak = 0;
let bestStreak = Number(localStorage.getItem("chopinBestStreak") || 0);
let roundNumber = 0;
let answered = false;
let runQueue = [];
let roundResults = [];
let runBestStreak = 0;
let activeRun = false;
let runStartedAt = 0;
let savedRuns = loadSavedRuns();

const audio = document.getElementById("audioPlayer");
const streakCountEl = document.getElementById("streakCount");
const trackCountEl = document.getElementById("trackCount");

const genreGrid = document.getElementById("genreGrid");
const opusInput = document.getElementById("opusInput");
const numInput = document.getElementById("numInput");
const opusSuggestions = document.getElementById("opusSuggestions");
const numSuggestions = document.getElementById("numSuggestions");
const numInputGroup = document.getElementById("numInputGroup");

function loadSavedRuns() {
  try {
    const runs = JSON.parse(localStorage.getItem("chopinRuns") || "[]");
    return Array.isArray(runs) ? runs : [];
  } catch (error) {
    console.error("Не удалось прочитать историю.", error);
    return [];
  }
}

function setActiveTab(tabId) {
  document.querySelectorAll(".tab-button").forEach(button => {
    const isActive = button.dataset.tab === tabId;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-selected", String(isActive));
  });
  document.querySelectorAll(".tab-panel").forEach(panel => {
    const isActive = panel.id === tabId;
    panel.classList.toggle("active", isActive);
    panel.classList.toggle("hidden", !isActive);
  });
}

document.querySelectorAll(".tab-button").forEach(button => {
  button.addEventListener("click", () => {
    if (!activeRun) setActiveTab(button.dataset.tab);
  });
});

function createProfileStat(label, value, detail) {
  const card = document.createElement("div");
  card.className = "profile-stat card";
  const caption = document.createElement("span");
  caption.className = "eyebrow";
  caption.textContent = label;
  const number = document.createElement("strong");
  number.textContent = value;
  const note = document.createElement("span");
  note.className = "profile-stat-detail";
  note.textContent = detail;
  card.append(caption, number, note);
  return card;
}

function renderProfile() {
  const totalRounds = savedRuns.reduce((total, run) => total + run.total, 0);
  const correctRounds = savedRuns.reduce((total, run) => total + run.correct, 0);
  const accuracy = totalRounds ? Math.round(correctRounds / totalRounds * 100) : 0;
  const bestRunStreak = savedRuns.reduce((best, run) => Math.max(best, run.bestStreak), 0);
  const stats = document.getElementById("profileStats");
  stats.replaceChildren(
    createProfileStat("Викторин", String(savedRuns.length), "всего завершено"),
    createProfileStat("Раундов", String(totalRounds), `${correctRounds} правильных ответов`),
    createProfileStat("Точность", `${accuracy}%`, "правильных ответов"),
    createProfileStat("Лучшая серия", String(bestRunStreak), "верных ответов подряд")
  );

  const genreTotals = new Map();
  savedRuns.forEach(run => run.results.forEach(result => {
    const entry = genreTotals.get(result.genre) || { total: 0, correct: 0 };
    entry.total++;
    if (result.isCorrect) entry.correct++;
    genreTotals.set(result.genre, entry);
  }));

  const genreStats = document.getElementById("genreStats");
  genreStats.replaceChildren();
  const sortedGenres = Array.from(genreTotals.entries())
    .sort((a, b) => (b[1].correct / b[1].total) - (a[1].correct / a[1].total));
  if (sortedGenres.length === 0) {
    genreStats.append(createEmptyMessage("Здесь появится точность ответов по жанрам после первой игры."));
  } else {
    sortedGenres.forEach(([genre, result]) => {
      const row = document.createElement("div");
      row.className = "genre-stat";
      const label = document.createElement("div");
      label.className = "genre-stat-label";
      const name = document.createElement("strong");
      name.textContent = genre;
      const score = document.createElement("span");
      score.textContent = `${result.correct} / ${result.total}`;
      label.append(name, score);
      const progress = document.createElement("div");
      progress.className = "genre-progress";
      const fill = document.createElement("span");
      fill.style.width = `${Math.round(result.correct / result.total * 100)}%`;
      progress.appendChild(fill);
      row.append(label, progress);
      genreStats.appendChild(row);
    });
  }

  const history = document.getElementById("runHistory");
  history.replaceChildren();
  if (savedRuns.length === 0) {
    history.append(createEmptyMessage("Завершите игру хоть раз, чтобы увидеть историю и прогресс."));
  } else {
    savedRuns.slice().reverse().slice(0, 12).forEach(run => {
      const item = document.createElement("div");
      item.className = "history-item";
      const heading = document.createElement("div");
      heading.className = "history-heading";
      const title = document.createElement("strong");
      title.textContent = run.completed ? "Полная викторина" : "Досрочное завершение";
      const date = document.createElement("time");
      date.textContent = new Date(run.date).toLocaleDateString("ru-RU");
      heading.append(title, date);
      const summary = document.createElement("p");
      summary.textContent = `${run.correct} из ${run.total} верно · ${run.accuracy}% · лучшая серия ${run.bestStreak}`;
      item.append(heading, summary);
      history.appendChild(item);
    });
  }
}

function createEmptyMessage(message) {
  const empty = document.createElement("p");
  empty.className = "empty-message";
  empty.textContent = message;
  return empty;
}

function renderRoundLog(container, results, animateLatest = false) {
  if (!animateLatest) container.replaceChildren();
  if (results.length === 0) {
    if (!animateLatest) container.append(createEmptyMessage("Ответы появятся здесь после первого раунда."));
    return;
  }
  if (animateLatest) {
    container.scrollTop = 0;
    const oldEntries = Array.from(container.querySelectorAll(":scope > .log-entry"));
    const oldPositions = new Map(oldEntries.map(entry => [entry, entry.getBoundingClientRect().top]));
    const newestEntry = createRoundLogEntry(results[results.length - 1]);
    container.querySelector(".empty-message, .log-empty")?.remove();
    container.prepend(newestEntry);
    oldEntries.forEach(entry => {
      const offset = oldPositions.get(entry) - entry.getBoundingClientRect().top;
      if (offset) {
        entry.animate(
          [{ transform: `translateY(${offset}px)` }, { transform: "translateY(0)" }],
          { duration: 420, easing: "cubic-bezier(0.2, 0.75, 0.25, 1)" }
        );
      }
    });
    newestEntry.classList.add("is-new");
    return;
  }
  results.slice().reverse().forEach(result => container.appendChild(createRoundLogEntry(result)));
}

function createRoundLogEntry(result) {
  const item = document.createElement("article");
  item.className = `log-entry${result.isCorrect ? " is-correct" : " is-wrong"}`;
  const heading = document.createElement("div");
  heading.className = "log-entry-heading";
  const number = document.createElement("strong");
  number.textContent = `Раунд ${result.round}`;
  const outcome = document.createElement("span");
  outcome.className = "log-outcome";
  outcome.textContent = result.isCorrect ? "Верно" : "Ошибка";
  heading.append(number, outcome);
  const track = document.createElement("p");
  track.className = "log-track";
  track.textContent = result.trackName;
  const answer = document.createElement("p");
  answer.className = "log-answer";
  answer.textContent = `Ваш ответ: ${result.answer || "не указан"}`;
  const expected = document.createElement("p");
  expected.className = "log-expected";
  expected.textContent = `Правильно: ${result.expected}`;
  item.append(heading, track, answer, expected);
  return item;
}

function formatAnswer(genre, opus, num) {
  return `${genre}${opus ? `, Op. ${opus}` : ""}${num ? ` No. ${num}` : ""}`;
}

function updateStreakAppearance(value) {
  const streakRail = document.getElementById("streakRail");
  streakRail.classList.toggle("streak-level-1", value <= 5);
  streakRail.classList.toggle("streak-level-2", value > 5 && value <= 20);
  streakRail.classList.toggle("streak-level-3", value > 20);
}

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
  folderSettings = new Map((await getAllFolderSettings()).map(setting => [setting.path, setting]));
  trackCountEl.textContent = getEligibleTracks().length;
  const listEl = document.getElementById("trackList");
  listEl.innerHTML = "";

  const root = { path: "", name: "", children: new Map(), tracks: [] };
  tracks.forEach(track => {
    const path = track.folderPath || "";
    let current = root;
    let currentPath = "";
    path.split("/").filter(Boolean).forEach(name => {
      currentPath = currentPath ? `${currentPath}/${name}` : name;
      if (!current.children.has(name)) {
        current.children.set(name, { path: currentPath, name, children: new Map(), tracks: [] });
      }
      current = current.children.get(name);
    });
    current.tracks.push(track);
  });

  function renderFolder(node) {
      const path = node.path;
      const setting = folderSettings.get(path) || { path, enabled: true, solo: false };
      const folder = document.createElement("details");
      folder.className = "folder-group";
      folder.dataset.path = path;
      folder.open = setting.expanded ?? true;

      const summary = document.createElement("summary");
      summary.className = "folder-summary";
      folder.addEventListener("toggle", async () => {
        setting.expanded = folder.open;
        folderSettings.set(path, setting);
        await updateFolderSetting(setting);
        requestAnimationFrame(() => updateFolderStickyOffsets(listEl));
      });
      summary.addEventListener("click", event => {
        event.preventDefault();
        if (folder.dataset.animating === "true") return;

        const opening = !folder.open;
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reducedMotion) {
          folder.open = opening;
          return;
        }

        folder.dataset.animating = "true";
        folder.classList.toggle("is-closing", !opening);
        if (opening) folder.open = true;
        const startHeight = opening ? 0 : content.getBoundingClientRect().height;
        const endHeight = opening ? content.scrollHeight : 0;
        const contentStyle = getComputedStyle(content);
        const expandedSpacing = {
          paddingTop: contentStyle.paddingTop,
          paddingBottom: contentStyle.paddingBottom,
          borderTopWidth: contentStyle.borderTopWidth,
          borderTopColor: contentStyle.borderTopColor
        };
        const collapsedSpacing = {
          paddingTop: "0px",
          paddingBottom: "0px",
          borderTopWidth: "0px",
          borderTopColor: "transparent"
        };
        content.style.overflow = CSS.supports("overflow", "clip") ? "clip" : "hidden";
        content.style.minHeight = "0";
        const animation = content.animate(
          [
            Object.assign({
              height: `${startHeight}px`,
              opacity: opening ? 0 : 1,
              clipPath: opening ? "inset(0 0 100% 0)" : "inset(0)"
            }, opening ? collapsedSpacing : expandedSpacing),
            Object.assign({
              height: `${endHeight}px`,
              opacity: opening ? 1 : 0,
              clipPath: opening ? "inset(0)" : "inset(0 0 100% 0)"
            }, opening ? expandedSpacing : collapsedSpacing)
          ],
          { duration: 260, easing: "cubic-bezier(0.2, 0.75, 0.25, 1)" }
        );
        animation.onfinish = () => {
          content.style.overflow = "";
          content.style.minHeight = "";
          if (!opening) folder.open = false;
          folder.classList.remove("is-closing");
          delete folder.dataset.animating;
        };
        animation.oncancel = () => {
          content.style.overflow = "";
          content.style.minHeight = "";
          folder.classList.remove("is-closing");
          delete folder.dataset.animating;
        };
      });

      const folderTitle = document.createElement("span");
      folderTitle.className = "folder-title";
      folderTitle.textContent = node.children.size > 0 ? "▰" : "♫";
      folderTitle.setAttribute("aria-hidden", "true");
      const folderName = document.createElement("span");
      folderName.className = "folder-path";
      folderName.textContent = node.name || "Без папки";
      const folderCount = document.createElement("span");
      folderCount.className = "folder-count";
      folderCount.textContent = `${countTracks(node)} тр.`;
      const controls = document.createElement("span");
      controls.className = "folder-controls";

      const enabledButton = document.createElement("button");
      enabledButton.type = "button";
      enabledButton.className = `folder-toggle${setting.enabled ? " is-enabled" : ""}`;
      enabledButton.textContent = setting.enabled ? "В очереди" : "Выключена";
      enabledButton.setAttribute("aria-pressed", String(setting.enabled));
      enabledButton.title = setting.enabled ? "Исключить папку из очереди" : "Добавить папку в очередь";
      enabledButton.onclick = async event => {
        event.preventDefault();
        event.stopPropagation();
        setting.enabled = !setting.enabled;
        folderSettings.set(path, setting);
        await updateFolderSetting(setting);
        await refreshTracksUI();
      };

      const soloButton = document.createElement("button");
      soloButton.type = "button";
      soloButton.className = `folder-solo${setting.solo ? " is-solo" : ""}`;
      soloButton.textContent = "Solo";
      soloButton.setAttribute("aria-pressed", String(setting.solo));
      soloButton.title = setting.solo ? "Отключить Solo для папки" : "Оставить в очереди только выбранные Solo-папки";
      soloButton.onclick = async event => {
        event.preventDefault();
        event.stopPropagation();
        setting.solo = !setting.solo;
        folderSettings.set(path, setting);
        await updateFolderSetting(setting);
        await refreshTracksUI();
      };
      controls.append(enabledButton, soloButton);
      summary.append(folderTitle, folderName, folderCount, controls);

      const content = document.createElement("div");
      content.className = "folder-tracks";
      folder.classList.toggle("is-excluded", !isFolderEligible(path));

      const children = Array.from(node.children.values())
        .sort((a, b) => a.name.localeCompare(b.name, "ru", { numeric: true, sensitivity: "base" }));
      if (children.length > 0) {
        const childList = document.createElement("div");
        childList.className = "folder-children";
        children.forEach(child => childList.appendChild(renderFolder(child)));
        content.appendChild(childList);
      }

      node.tracks
        .slice()
        .sort((a, b) =>
          (a.opus || "").localeCompare(b.opus || "", "ru", { numeric: true, sensitivity: "base" }) ||
          (a.num || "").localeCompare(b.num || "", "ru", { numeric: true, sensitivity: "base" }) ||
          a.name.localeCompare(b.name, "ru", { numeric: true, sensitivity: "base" })
        )
        .forEach(t => {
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
          content.appendChild(item);
        });
      folder.append(summary, content);
      return folder;
  }

  function countTracks(node) {
    return node.tracks.length + Array.from(node.children.values()).reduce((count, child) => count + countTracks(child), 0);
  }

  if (root.tracks.length > 0) {
    listEl.appendChild(renderFolder({ ...root, children: new Map() }));
  }
  Array.from(root.children.values())
    .sort((a, b) => a.name.localeCompare(b.name, "ru", { numeric: true, sensitivity: "base" }))
    .forEach(child => listEl.appendChild(renderFolder(child)));
  updateFolderStickyOffsets(listEl);
}

function updateFolderStickyOffsets(listEl) {
  listEl.querySelectorAll(".folder-group").forEach(folder => {
    let top = 0;
    let depth = 0;
    let ancestor = folder.parentElement.closest(".folder-group");
    while (ancestor) {
      const summary = ancestor.querySelector(":scope > .folder-summary");
      if (summary) {
        top += summary.offsetHeight + ancestor.clientTop;
        depth++;
      }
      ancestor = ancestor.parentElement.closest(".folder-group");
    }
    const summary = folder.querySelector(":scope > .folder-summary");
    summary.style.top = `${top}px`;
    summary.style.zIndex = String(1000 - depth);
  });
}

window.addEventListener("resize", () => {
  requestAnimationFrame(() => updateFolderStickyOffsets(document.getElementById("trackList")));
});

document.getElementById("uploadBtn").onclick = () => document.getElementById("fileInput").click();
document.getElementById("uploadFolderBtn").onclick = () => document.getElementById("folderInput").click();
async function importFiles(e) {
  const files = Array.from(e.target.files);
  for (const file of files) {
    const relativePath = e.target.id === "folderInput" ? file.webkitRelativePath || "" : "";
    const folderPath = relativePath.split("/").slice(0, -1).join("/");
    const parsed = parseFilename(`${folderPath} ${file.name}`);
    await addTrackToDB({
      name: file.name,
      blob: file,
      folderPath,
      genre: parsed.genre,
      opus: parsed.opus,
      num: parsed.num
    });
  }
  e.target.value = "";
  await refreshTracksUI();
}
document.getElementById("fileInput").onchange = importFiles;
document.getElementById("folderInput").onchange = importFiles;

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
  streakCountEl.textContent = streak;
  updateStreakAppearance(streak);
  const streakRail = document.getElementById("streakRail");
  streakRail.classList.remove("is-celebrating");
  document.getElementById("roundLog").replaceChildren(createEmptyMessage("Ответы появятся здесь после первого раунда."));
  document.getElementById("logCount").textContent = "0";
  document.getElementById("startScreen").classList.add("hidden");
  document.getElementById("runSummary").classList.add("hidden");
  document.getElementById("gameScreen").classList.remove("hidden");
  document.getElementById("gameShell").classList.add("is-playing");
  document.querySelector(".app-header").classList.add("hidden");
  document.querySelectorAll(".tab-panel").forEach(panel => {
    panel.classList.toggle("hidden", panel.id !== "gamePanel");
    panel.classList.toggle("active", panel.id === "gamePanel");
  });
  nextRound();
};

function endRun(completed = false) {
  stopAudioLoop();
  if (!activeRun) return;
  activeRun = false;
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
  document.getElementById("summaryEyebrow").textContent = completed ? "Очередь пройдена" : "Викторина завершена";
  document.getElementById("summaryTitle").textContent = completed ? "Отличная работа!" : "Викторина завершена досрочно";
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
  document.querySelector(".app-header").classList.remove("hidden");
  renderProfile();
  setActiveTab("gamePanel");
}

document.getElementById("stopRunBtn").onclick = () => endRun();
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
  stopAudioLoop();
  answered = false;
  selectedGenre = null;
  updateNumberInputState();
  roundNumber++;

  document.getElementById("roundLabel").textContent = `Раунд #${roundNumber}`;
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
    const maxStart = Math.max(0, audio.duration - SNIPPET_LEN - 2);
    snippetStart = maxStart > 5 ? (2 + Math.random() * (maxStart - 2)) : 0;
    startSnippetPlayback();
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
    titleEl.textContent = "Верно! Серия продолжается!";
    detailsEl.textContent = `Это действительно ${expectedStr}`;
  } else {
    streak = 0;
    titleEl.textContent = "Ошибка! Серия сброшена.";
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
  document.getElementById("logCount").textContent = String(roundResults.length);
  streakCountEl.textContent = streak;
  updateStreakAppearance(streak);
  document.getElementById("streakRail").classList.remove("is-celebrating");
  if (isWin) {
    void document.getElementById("streakRail").offsetWidth;
    document.getElementById("streakRail").classList.add("is-celebrating");
  }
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