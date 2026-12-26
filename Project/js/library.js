async function refreshTracksUI() {
  tracks = await getAllTracks();
  folderSettings = new Map((await getAllFolderSettings()).map(setting => [setting.path, setting]));
  trackCountEl.textContent = getEligibleTracks().length;
  const listEl = document.getElementById("trackList");

  const renderList = () => {
    listEl.replaceChildren();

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
  };

  if (listEl.childElementCount > 0 && typeof document.startViewTransition === "function") {
    document.startViewTransition(renderList);
  } else {
    renderList();
  }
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

