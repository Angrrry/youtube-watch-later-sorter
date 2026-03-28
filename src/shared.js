(() => {
const WLS = globalThis.__WLS ?? (globalThis.__WLS = {});

WLS.constants = {
  EXTENSION_ROOT_ID: "wls-root",
  DRAG_MIME: "application/x-watch-later-video",
  STORAGE_KEY: "wls-playlist-cache",
  STORAGE_VERSION: 2,
  SYSTEM_PLAYLIST_NAMES: new Set([
    "watch later",
    "liked videos",
    "your clips",
    "my mix",
    "mix",
    "all watch later",
    "all liked videos"
  ]),
  SELECTORS: {
    videoRow: "ytd-playlist-video-renderer",
    rowTitle: "#video-title",
    rowLinks: "a#thumbnail, a#video-title",
    headerWidePlayMenu: "ytd-playlist-header-renderer .play-menu.spaced-row.wide-screen-form",
    headerSmallPlayMenu: "ytd-playlist-header-renderer .play-menu.spaced-row.small-screen-form",
    headerMetadataWrapper: "ytd-playlist-header-renderer .metadata-wrapper"
  }
};

WLS.state = {
  currentUrl: location.href,
  root: null,
  playlistList: null,
  statusLine: null,
  refreshButton: null,
  playlistCache: [],
  inFlightVideos: new Set(),
  observer: null,
  routeTimer: null,
  routeCheckInFlight: false
};

WLS.log = function log(...args) {
  console.debug("[WLS]", ...args);
};

WLS.wait = function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
};

WLS.normalizeText = function normalizeText(value) {
  return (value || "").replace(/\s+/g, " ").trim();
};

WLS.lowerText = function lowerText(value) {
  return WLS.normalizeText(value).toLowerCase();
};

WLS.extractTextNode = function extractTextNode(value) {
  if (!value) {
    return "";
  }

  if (typeof value === "string") {
    return value;
  }

  if (value.simpleText) {
    return WLS.normalizeText(value.simpleText);
  }

  if (Array.isArray(value.runs)) {
    return WLS.normalizeText(value.runs.map((run) => run.text || "").join(" "));
  }

  return "";
};

WLS.collectRendererValues = function collectRendererValues(root, key, results = []) {
  if (!root || typeof root !== "object") {
    return results;
  }

  if (Array.isArray(root)) {
    for (const item of root) {
      WLS.collectRendererValues(item, key, results);
    }
    return results;
  }

  if (root[key]) {
    results.push(root[key]);
  }

  for (const value of Object.values(root)) {
    WLS.collectRendererValues(value, key, results);
  }

  return results;
};

WLS.summarizeResponsePayload = function summarizeResponsePayload(payload) {
  if (!payload || typeof payload !== "object") {
    return payload;
  }

  return {
    keys: Object.keys(payload).slice(0, 20),
    status: payload.status || payload.responseStatus || null,
    alerts: WLS.collectRendererValues(payload, "alertRenderer")
      .map((item) => WLS.extractTextNode(item?.text))
      .filter(Boolean)
      .slice(0, 5),
    playlistEditResultsCount: Array.isArray(payload.playlistEditResults) ? payload.playlistEditResults.length : 0
  };
};

WLS.isWatchLaterPage = function isWatchLaterPage() {
  const url = new URL(location.href);
  return (
    url.origin === "https://www.youtube.com" &&
    url.pathname === "/playlist" &&
    url.searchParams.get("list") === "WL"
  );
};

WLS.getBrowserApi = function getBrowserApi() {
  if (typeof browser !== "undefined") {
    return browser;
  }

  if (typeof chrome !== "undefined") {
    return chrome;
  }

  return null;
};

WLS.storageGet = function storageGet(key) {
  const api = WLS.getBrowserApi();
  if (!api?.storage?.local) {
    return Promise.resolve({});
  }

  return new Promise((resolve) => {
    api.storage.local.get(key, (value) => {
      resolve(value || {});
    });
  });
};

WLS.storageSet = function storageSet(payload) {
  const api = WLS.getBrowserApi();
  if (!api?.storage?.local) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    api.storage.local.set(payload, resolve);
  });
};

WLS.getVideoRows = function getVideoRows() {
  return Array.from(document.querySelectorAll(WLS.constants.SELECTORS.videoRow));
};

WLS.getRowTitle = function getRowTitle(row) {
  const titleNode = row.querySelector(WLS.constants.SELECTORS.rowTitle);
  return WLS.normalizeText(titleNode?.textContent || titleNode?.getAttribute("title") || "");
};

WLS.getVideoIdFromRow = function getVideoIdFromRow(row) {
  const link = row.querySelector(WLS.constants.SELECTORS.rowLinks);
  if (!link?.href) {
    return "";
  }

  try {
    const url = new URL(link.href, location.origin);
    return url.searchParams.get("v") || "";
  } catch {
    return "";
  }
};

WLS.getRowKey = function getRowKey(row) {
  return row.dataset.wlsKey || WLS.getVideoIdFromRow(row) || WLS.getRowTitle(row) || `row-${Date.now()}`;
};
})();
