(() => {
const WLS = globalThis.__WLS;

WLS.refreshPlaylists = async function refreshPlaylists(options = {}) {
  const force = options.force === true;
  WLS.setStatus("Loading playlists…", "neutral");

  if (!force) {
    const cached = await WLS.loadCachedPlaylists();
    if (cached.length) {
      WLS.state.playlistCache = cached;
      WLS.renderPlaylists(cached, WLS.moveVideoToPlaylist);
      WLS.setStatus("Playlists loaded from cache.", "neutral");
      return;
    }
  }

  const playlists = await WLS.discoverPlaylists();
  WLS.state.playlistCache = playlists;
  WLS.renderPlaylists(playlists, WLS.moveVideoToPlaylist);

  if (playlists.length) {
    WLS.setStatus(`Loaded ${playlists.length} playlists. Drag a video onto one.`, "success");
  } else {
    WLS.setStatus("No user playlists were returned by YouTube.", "error");
  }
};

WLS.fadeOutAndRemoveRow = function fadeOutAndRemoveRow(row) {
  row.style.opacity = "0.35";
  setTimeout(() => {
    row.remove();
  }, 900);
};

WLS.retryWatchLaterRemoval = async function retryWatchLaterRemoval(row, rowKey, videoId, title) {
  if (WLS.state.inFlightVideos.has(rowKey)) {
    return;
  }

  WLS.state.inFlightVideos.add(rowKey);
  WLS.setRowState(row, "moving", "Retrying remove…");
  WLS.setStatus(`Retrying Watch Later removal for "${title}"…`, "neutral");

  try {
    await WLS.removeVideoFromWatchLater(videoId);
    WLS.removeRetryButton(row);
    WLS.setRowState(row, "done");
    WLS.setStatus(`Removed "${title}" from Watch Later.`, "success");
    WLS.fadeOutAndRemoveRow(row);
  } catch (error) {
    WLS.setRowState(row, "failed_remove", "Added, remove failed");
    WLS.setStatus(error.message || "Remove retry failed.", "error");
  } finally {
    WLS.state.inFlightVideos.delete(rowKey);
  }
};

WLS.moveVideoToPlaylist = async function moveVideoToPlaylist(row, playlist) {
  const rowKey = row.dataset.wlsKey;
  if (!rowKey || WLS.state.inFlightVideos.has(rowKey)) {
    return;
  }

  const title = WLS.getRowTitle(row) || "Video";
  const videoId = WLS.getVideoIdFromRow(row);
  if (!videoId) {
    WLS.setRowState(row, "failed_add", "Missing video id");
    WLS.setStatus(`Could not resolve video id for "${title}".`, "error");
    return;
  }

  WLS.state.inFlightVideos.add(rowKey);
  WLS.setRowState(row, "moving");
  WLS.setStatus(`Moving "${title}" to "${playlist.title}"…`, "neutral");

  try {
    await WLS.addVideoToPlaylist(videoId, playlist);
    WLS.removeRetryButton(row);
  } catch (error) {
    WLS.setRowState(row, "failed_add", "Add failed");
    WLS.setStatus(error.message || "Failed to add video to playlist.", "error");
    WLS.state.inFlightVideos.delete(rowKey);
    return;
  }

  try {
    await WLS.removeVideoFromWatchLater(videoId);
    WLS.setRowState(row, "done");
    WLS.setStatus(`Moved "${title}" to "${playlist.title}".`, "success");
    WLS.fadeOutAndRemoveRow(row);
  } catch (error) {
    WLS.setRowState(row, "failed_remove", "Added, remove failed");
    WLS.setStatus(error.message || "Added to playlist, but remove failed.", "error");
    WLS.addRetryButton(row, () => WLS.retryWatchLaterRemoval(row, rowKey, videoId, title));
  } finally {
    WLS.state.inFlightVideos.delete(rowKey);
  }
};

WLS.ensureUi = function ensureUi() {
  WLS.ensureRoot(WLS.refreshPlaylists);
  WLS.applyLayout();
  WLS.makeRowsDraggable();
};

WLS.scheduleDomSync = function scheduleDomSync() {
  if (WLS.state.routeCheckInFlight) {
    return;
  }

  WLS.state.routeCheckInFlight = true;
  requestAnimationFrame(() => {
    WLS.state.routeCheckInFlight = false;
    if (!WLS.isWatchLaterPage()) {
      return;
    }

    if (!WLS.state.root?.isConnected || (WLS.state.root.dataset.mountMode === "fallback" && WLS.hasInlineMountTarget())) {
      WLS.ensureUi();
      return;
    }

    WLS.makeRowsDraggable();
  });
};

WLS.observeRows = function observeRows() {
  WLS.state.observer?.disconnect();
  WLS.state.observer = new MutationObserver(() => {
    WLS.scheduleDomSync();
  });

  WLS.state.observer.observe(document.body, {
    childList: true,
    subtree: true
  });
};

WLS.teardown = function teardown() {
  WLS.state.inFlightVideos.clear();
  WLS.state.observer?.disconnect();
  WLS.state.observer = null;

  if (WLS.state.root?.isConnected) {
    WLS.state.root.remove();
  }

  WLS.state.root = null;
  WLS.state.playlistList = null;
  WLS.state.statusLine = null;
  WLS.state.refreshButton = null;
  WLS.state.playlistCache = [];
};

WLS.init = async function init() {
  if (!WLS.isWatchLaterPage()) {
    WLS.teardown();
    return;
  }

  WLS.ensureUi();
  WLS.observeRows();
  await WLS.refreshPlaylists();
};

WLS.attachRouteWatcher = function attachRouteWatcher() {
  if (WLS.state.routeTimer) {
    return;
  }

  WLS.state.routeTimer = window.setInterval(() => {
    if (location.href === WLS.state.currentUrl) {
      return;
    }

    WLS.state.currentUrl = location.href;
    if (WLS.isWatchLaterPage()) {
      void WLS.init();
    } else {
      WLS.teardown();
    }
  }, 700);
};

WLS.attachRouteWatcher();
void WLS.init();
})();
