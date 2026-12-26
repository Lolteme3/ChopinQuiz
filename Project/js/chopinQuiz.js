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
let introTimer = null;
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
