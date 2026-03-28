(() => {
const WLS = globalThis.__WLS;

WLS.setStatus = function setStatus(message, tone = "neutral") {
  if (!WLS.state.statusLine) {
    return;
  }

  WLS.state.statusLine.textContent = message;
  WLS.state.statusLine.dataset.tone = tone;
};

WLS.setRowState = function setRowState(row, value, details = "") {
  row.dataset.wlsState = value;
  let badge = row.querySelector(".wls-row-badge");
  if (!badge) {
    badge = document.createElement("div");
    badge.className = "wls-row-badge";
    row.appendChild(badge);
  }

  const labels = {
    idle: "",
    moving: "Moving…",
    done: "Moved",
    failed_add: "Add failed",
    failed_remove: "Remove failed"
  };

  badge.textContent = details || labels[value] || "";
  badge.hidden = !badge.textContent;
};

WLS.removeRetryButton = function removeRetryButton(row) {
  row.querySelector(".wls-row-retry")?.remove();
};

WLS.addRetryButton = function addRetryButton(row, onClick) {
  WLS.removeRetryButton(row);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "wls-row-retry";
  button.textContent = "Retry remove";
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    void onClick();
  });
  row.appendChild(button);
};

WLS.findSidebarMountTarget = function findSidebarMountTarget() {
  const { SELECTORS } = WLS.constants;
  const widePlayMenu = document.querySelector(SELECTORS.headerWidePlayMenu);
  if (widePlayMenu?.parentElement) {
    return { mode: "inline", anchor: widePlayMenu, strategy: "afterend" };
  }

  const smallPlayMenu = document.querySelector(SELECTORS.headerSmallPlayMenu);
  if (smallPlayMenu?.parentElement) {
    return { mode: "inline", anchor: smallPlayMenu, strategy: "afterend" };
  }

  const metadataWrapper = document.querySelector(SELECTORS.headerMetadataWrapper);
  if (metadataWrapper) {
    return { mode: "inline", anchor: metadataWrapper, strategy: "append" };
  }

  return { mode: "fallback", anchor: document.body, strategy: "append" };
};

WLS.hasInlineMountTarget = function hasInlineMountTarget() {
  const { SELECTORS } = WLS.constants;
  return Boolean(
    document.querySelector(SELECTORS.headerWidePlayMenu) ||
    document.querySelector(SELECTORS.headerSmallPlayMenu) ||
    document.querySelector(SELECTORS.headerMetadataWrapper)
  );
};

WLS.mountRoot = function mountRoot(root) {
  const target = WLS.findSidebarMountTarget();
  root.dataset.mountMode = target.mode;

  if (target.strategy === "afterend" && target.anchor?.parentElement) {
    target.anchor.insertAdjacentElement("afterend", root);
    return;
  }

  target.anchor?.appendChild(root);
};

WLS.ensureRoot = function ensureRoot(onRefresh) {
  let root = document.getElementById(WLS.constants.EXTENSION_ROOT_ID);
  if (root) {
    WLS.mountRoot(root);
    WLS.state.root = root;
    WLS.state.playlistList = root.querySelector(".wls-playlists");
    WLS.state.statusLine = root.querySelector(".wls-status");
    WLS.state.refreshButton = root.querySelector(".wls-refresh");
    return root;
  }

  root = document.createElement("aside");
  root.id = WLS.constants.EXTENSION_ROOT_ID;

  const shell = document.createElement("div");
  shell.className = "wls-shell";

  const playlists = document.createElement("div");
  playlists.className = "wls-playlists";
  playlists.setAttribute("aria-label", "Target playlists");

  const footer = document.createElement("div");
  footer.className = "wls-footer";

  const status = document.createElement("p");
  status.className = "wls-status";
  status.dataset.tone = "neutral";
  status.textContent = "Loading playlists…";

  const header = document.createElement("div");
  header.className = "wls-header";

  const headingGroup = document.createElement("div");
  const kicker = document.createElement("p");
  kicker.className = "wls-kicker";
  kicker.textContent = "Watch Later";
  const heading = document.createElement("h2");
  heading.textContent = "Quick Sort";
  headingGroup.append(kicker, heading);

  const refreshButton = document.createElement("button");
  refreshButton.className = "wls-refresh";
  refreshButton.type = "button";
  refreshButton.textContent = "Refresh";
  refreshButton.addEventListener("click", () => {
    void onRefresh({ force: true });
  });

  header.append(headingGroup, refreshButton);
  footer.append(status, header);
  shell.append(playlists, footer);
  root.appendChild(shell);

  WLS.mountRoot(root);
  WLS.state.root = root;
  WLS.state.playlistList = playlists;
  WLS.state.statusLine = status;
  WLS.state.refreshButton = refreshButton;
  return root;
};

WLS.applyLayout = function applyLayout() {
  if (WLS.state.root) {
    WLS.mountRoot(WLS.state.root);
  }
};

WLS.renderPlaylists = function renderPlaylists(playlists, onDropPlaylist) {
  if (!WLS.state.playlistList) {
    return;
  }

  WLS.state.playlistList.innerHTML = "";
  if (!playlists.length) {
    const empty = document.createElement("p");
    empty.className = "wls-empty";
    empty.textContent = "No user playlists found.";
    WLS.state.playlistList.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const playlist of playlists) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "wls-playlist";
    button.dataset.playlistName = playlist.title;

    const title = document.createElement("span");
    title.className = "wls-playlist-title";
    title.textContent = playlist.title;
    button.appendChild(title);

    button.addEventListener("dragover", (event) => {
      event.preventDefault();
      button.dataset.dragState = "over";
    });
    button.addEventListener("dragleave", () => {
      button.dataset.dragState = "idle";
    });
    button.addEventListener("drop", (event) => {
      event.preventDefault();
      button.dataset.dragState = "idle";
      const rowKey = event.dataTransfer?.getData(WLS.constants.DRAG_MIME);
      if (!rowKey) {
        return;
      }

      const row = document.querySelector(`[data-wls-key="${CSS.escape(rowKey)}"]`);
      if (!row) {
        WLS.setStatus("Could not resolve dragged video.", "error");
        return;
      }

      void onDropPlaylist(row, playlist);
    });

    fragment.appendChild(button);
  }

  WLS.state.playlistList.appendChild(fragment);
};

WLS.makeRowsDraggable = function makeRowsDraggable() {
  for (const row of WLS.getVideoRows()) {
    if (row.dataset.wlsBound === "true") {
      continue;
    }

    row.dataset.wlsBound = "true";
    row.dataset.wlsKey = WLS.getRowKey(row);
    row.setAttribute("draggable", "true");
    WLS.setRowState(row, "idle");
    WLS.removeRetryButton(row);

    row.addEventListener("dragstart", (event) => {
      if (WLS.state.inFlightVideos.has(row.dataset.wlsKey)) {
        event.preventDefault();
        return;
      }

      event.dataTransfer?.setData(WLS.constants.DRAG_MIME, row.dataset.wlsKey);
      event.dataTransfer?.setData("text/plain", WLS.getRowTitle(row));
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
      }
      row.dataset.wlsDragging = "true";
    });

    row.addEventListener("dragend", () => {
      row.dataset.wlsDragging = "false";
    });
  }
};
})();
