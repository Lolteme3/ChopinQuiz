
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

