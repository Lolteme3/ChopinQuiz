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

