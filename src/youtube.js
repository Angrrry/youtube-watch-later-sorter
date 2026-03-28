(() => {
const WLS = globalThis.__WLS;

WLS.getPageWindow = function getPageWindow() {
  try {
    return window.wrappedJSObject || window;
  } catch {
    return window;
  }
};

WLS.extractYtConfigFromScripts = function extractYtConfigFromScripts(key) {
  const scripts = Array.from(document.scripts);
  const patterns = [
    new RegExp(`"${key}":"([^"]+)"`),
    new RegExp(`${key}"\\s*:\\s*"([^"]+)"`),
    new RegExp(`${key}\\s*=\\s*"([^"]+)"`)
  ];

  for (const script of scripts) {
    const text = script.textContent || "";
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match?.[1]) {
        return match[1];
      }
    }
  }

  return "";
};

WLS.getYtConfigValue = function getYtConfigValue(key) {
  const pageWindow = WLS.getPageWindow();
  try {
    const directValue = pageWindow?.ytcfg?.data_?.[key];
    if (directValue) {
      return directValue;
    }
  } catch {}

  try {
    const getterValue = pageWindow?.ytcfg?.get?.(key);
    if (getterValue) {
      return getterValue;
    }
  } catch {}

  return WLS.extractYtConfigFromScripts(key);
};

WLS.getCookie = function getCookie(name) {
  const pattern = new RegExp(`(?:^|; )${name}=([^;]*)`);
  const match = document.cookie.match(pattern);
  return match ? decodeURIComponent(match[1]) : "";
};

WLS.sha1Hex = async function sha1Hex(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-1", bytes);
  return Array.from(new Uint8Array(digest))
    .map((item) => item.toString(16).padStart(2, "0"))
    .join("");
};

WLS.getInnertubeContext = function getInnertubeContext() {
  const clientName = String(WLS.getYtConfigValue("INNERTUBE_CONTEXT_CLIENT_NAME") || "1");
  const clientVersion = WLS.getYtConfigValue("INNERTUBE_CLIENT_VERSION");
  const apiKey = WLS.getYtConfigValue("INNERTUBE_API_KEY");
  const visitorData = WLS.getYtConfigValue("VISITOR_DATA");
  const sessionIndex = String(WLS.getYtConfigValue("SESSION_INDEX") || "0");
  const hl = WLS.getYtConfigValue("HL") || document.documentElement.lang || "en";
  const gl = WLS.getYtConfigValue("GL") || "US";

  if (!clientVersion || !apiKey) {
    throw new Error("Could not read YouTube page configuration.");
  }

  return {
    apiKey,
    clientName,
    clientVersion,
    visitorData,
    sessionIndex,
    hl,
    gl
  };
};

WLS.getYoutubeAuthHeaders = async function getYoutubeAuthHeaders() {
  const sapisid = WLS.getCookie("SAPISID") || WLS.getCookie("__Secure-3PAPISID");
  const headers = {};

  if (sapisid) {
    const timestamp = Math.floor(Date.now() / 1000);
    const hash = await WLS.sha1Hex(`${timestamp} ${sapisid} ${location.origin}`);
    headers.Authorization = `SAPISIDHASH ${timestamp}_${hash}`;
    headers["X-Origin"] = location.origin;
  }

  const identityToken = WLS.getYtConfigValue("ID_TOKEN");
  if (identityToken) {
    headers["X-Youtube-Identity-Token"] = identityToken;
  }

  return headers;
};

WLS.youtubeiRequest = async function youtubeiRequest(path, payload) {
  const context = WLS.getInnertubeContext();
  const authHeaders = await WLS.getYoutubeAuthHeaders();
  const url = `${location.origin}${path}?prettyPrint=false&key=${encodeURIComponent(context.apiKey)}`;

  WLS.log("request", path, payload);
  const response = await fetch(url, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-AuthUser": context.sessionIndex,
      "X-Goog-Visitor-Id": context.visitorData,
      "X-Youtube-Bootstrap-Logged-In": "true",
      "X-Youtube-Client-Name": context.clientName,
      "X-Youtube-Client-Version": context.clientVersion,
      ...authHeaders
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: "WEB",
          clientVersion: context.clientVersion,
          hl: context.hl,
          gl: context.gl,
          utcOffsetMinutes: -new Date().getTimezoneOffset(),
          visitorData: context.visitorData
        },
        request: {
          useSsl: true
        }
      },
      ...payload
    })
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    const suffix = text ? ` ${text.slice(0, 180)}` : "";
    throw new Error(`YouTube request failed (${response.status}).${suffix}`);
  }

  const json = await response.json();
  WLS.log("response", path, WLS.summarizeResponsePayload(json));
  return json;
};

WLS.youtubeiCommand = async function youtubeiCommand(endpoint) {
  if (!endpoint || typeof endpoint !== "object") {
    throw new Error("Missing YouTube command endpoint.");
  }

  const path =
    endpoint.commandMetadata?.webCommandMetadata?.apiUrl ||
    endpoint.commandMetadata?.webCommandMetadata?.url;

  if (!path) {
    throw new Error("Could not resolve YouTube command apiUrl.");
  }

  const attempts = [];
  const pushAttempt = (label, payload) => {
    if (!payload || typeof payload !== "object") {
      return;
    }
    attempts.push({ label, payload });
  };

  if (endpoint.playlistEditEndpoint) {
    pushAttempt("playlistEditEndpoint-flat", { ...endpoint.playlistEditEndpoint });
    pushAttempt("playlistEditEndpoint-wrapped", {
      playlistEditEndpoint: endpoint.playlistEditEndpoint
    });
    pushAttempt("playlistEditEndpoint-flat+tracking", {
      clickTrackingParams: endpoint.clickTrackingParams,
      ...endpoint.playlistEditEndpoint
    });
    pushAttempt("playlistEditEndpoint-wrapped+tracking", {
      clickTrackingParams: endpoint.clickTrackingParams,
      playlistEditEndpoint: endpoint.playlistEditEndpoint
    });
  }

  if (endpoint.playlistId && endpoint.videoId) {
    pushAttempt("playlistId+videoId", {
      playlistId: endpoint.playlistId,
      videoId: endpoint.videoId
    });
    pushAttempt("playlistId+actions", {
      playlistId: endpoint.playlistId,
      actions: [
        {
          action: "ACTION_ADD_VIDEO",
          addedVideoId: endpoint.videoId
        }
      ]
    });
    pushAttempt("addToPlaylistServiceEndpoint-wrapped", {
      addToPlaylistServiceEndpoint: {
        playlistId: endpoint.playlistId,
        videoId: endpoint.videoId
      }
    });
    pushAttempt("playlistId+videoId+tracking", {
      clickTrackingParams: endpoint.clickTrackingParams,
      playlistId: endpoint.playlistId,
      videoId: endpoint.videoId
    });
  }

  pushAttempt(
    "endpoint-without-commandMetadata",
    Object.fromEntries(Object.entries(endpoint).filter(([key]) => key !== "commandMetadata"))
  );

  const seen = new Set();
  const errors = [];
  for (const attempt of attempts) {
    const dedupeKey = JSON.stringify(attempt.payload);
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);

    try {
      return await WLS.youtubeiRequest(path, attempt.payload);
    } catch (error) {
      errors.push(`${attempt.label}: ${error.message}`);
      WLS.log("youtube command attempt failed", attempt.label, error.message);
    }
  }

  throw new Error(`YouTube command failed. ${errors.join(" | ")}`);
};

WLS.playlistTitleLooksSystem = function playlistTitleLooksSystem(title) {
  const normalized = WLS.lowerText(title);
  return !normalized || WLS.constants.SYSTEM_PLAYLIST_NAMES.has(normalized);
};

WLS.extractPlaylistOptionCandidates = function extractPlaylistOptionCandidates(payload) {
  const directRenderer = payload?.addToPlaylistRenderer?.playlists;
  if (Array.isArray(directRenderer) && directRenderer.length) {
    return directRenderer
      .map((item) => item?.playlistAddToOptionRenderer)
      .filter(Boolean);
  }

  const contentsRenderer = Array.isArray(payload?.contents)
    ? payload.contents
        .map((item) => item?.addToPlaylistRenderer?.playlists)
        .flat()
        .map((item) => item?.playlistAddToOptionRenderer)
        .filter(Boolean)
    : [];

  if (contentsRenderer.length) {
    return contentsRenderer;
  }

  return WLS.collectRendererValues(payload, "playlistAddToOptionRenderer");
};

WLS.parsePlaylistOptions = function parsePlaylistOptions(payload) {
  const candidates = WLS.extractPlaylistOptionCandidates(payload);
  const seen = new Set();
  const playlists = [];

  for (const option of candidates) {
    const title = WLS.extractTextNode(option.title);
    const playlistId = option.playlistId || option.fullPlaylistId || option.playlist?.playlistId || "";
    if (!title || WLS.playlistTitleLooksSystem(title)) {
      continue;
    }

    const key = `${playlistId}:${WLS.lowerText(title)}`;
    if (!playlistId || playlistId === "WL" || seen.has(key)) {
      continue;
    }

    seen.add(key);
    playlists.push({
      id: playlistId,
      title,
      kind: "user",
      containsSelectedVideos: Boolean(option.containsSelectedVideos),
      addEndpoint: option.addToPlaylistServiceEndpoint || null,
      removeEndpoint: option.removeFromPlaylistServiceEndpoint || null
    });
  }

  playlists.sort((a, b) => a.title.localeCompare(b.title));
  return playlists;
};

WLS.loadCachedPlaylists = async function loadCachedPlaylists() {
  const payload = await WLS.storageGet(WLS.constants.STORAGE_KEY);
  const cache = payload[WLS.constants.STORAGE_KEY];
  if (!cache?.items || !Array.isArray(cache.items)) {
    return [];
  }

  if (cache.version !== WLS.constants.STORAGE_VERSION) {
    return [];
  }

  const ageMs = Date.now() - (cache.timestamp || 0);
  if (ageMs > 15 * 60 * 1000) {
    return [];
  }

  return cache.items.filter((item) => item?.title && item?.id);
};

WLS.saveCachedPlaylists = async function saveCachedPlaylists(playlists) {
  await WLS.storageSet({
    [WLS.constants.STORAGE_KEY]: {
      version: WLS.constants.STORAGE_VERSION,
      timestamp: Date.now(),
      items: playlists
    }
  });
};

WLS.requestPlaylistOptions = async function requestPlaylistOptions(videoId) {
  const payload = await WLS.youtubeiRequest("/youtubei/v1/playlist/get_add_to_playlist", {
    excludeWatchLater: false,
    videoIds: [videoId]
  });
  return WLS.parsePlaylistOptions(payload);
};

WLS.discoverPlaylists = async function discoverPlaylists() {
  const sampleRow = WLS.getVideoRows().find((row) => WLS.getVideoIdFromRow(row));
  const videoId = sampleRow ? WLS.getVideoIdFromRow(sampleRow) : "";
  if (!videoId) {
    return [];
  }

  try {
    const playlists = await WLS.requestPlaylistOptions(videoId);
    await WLS.saveCachedPlaylists(playlists);
    return playlists;
  } catch (error) {
    WLS.log("playlist discovery failed", error);
    return [];
  }
};

WLS.resolveTargetPlaylistForVideo = async function resolveTargetPlaylistForVideo(videoId, playlist) {
  const options = await WLS.requestPlaylistOptions(videoId);
  return options.find((option) => option.id === playlist.id || WLS.lowerText(option.title) === WLS.lowerText(playlist.title)) || null;
};

WLS.checkPlaylistContainsVideo = async function checkPlaylistContainsVideo(playlistId, videoId) {
  const payload = await WLS.youtubeiRequest("/youtubei/v1/browse", {
    browseId: `VL${playlistId}`
  });
  const items = [
    ...WLS.collectRendererValues(payload, "playlistVideoRenderer"),
    ...WLS.collectRendererValues(payload, "playlistPanelVideoRenderer")
  ];
  return items.some((item) => item?.videoId === videoId);
};

WLS.waitForPlaylistMembership = async function waitForPlaylistMembership(videoId, playlist) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    await WLS.wait(350 + attempt * 150);
    try {
      const found = await WLS.checkPlaylistContainsVideo(playlist.id, videoId);
      WLS.log("verify membership", {
        attempt: attempt + 1,
        playlistId: playlist.id,
        playlistTitle: playlist.title,
        found
      });
      if (found) {
        return true;
      }
    } catch (error) {
      WLS.log("verify membership failed", error);
    }
  }

  return false;
};

WLS.addVideoToPlaylist = async function addVideoToPlaylist(videoId, playlist) {
  const target = await WLS.resolveTargetPlaylistForVideo(videoId, playlist);
  if (!target) {
    throw new Error(`Playlist '${playlist.title}' not found.`);
  }

  WLS.log("target playlist", {
    requested: playlist,
    resolved: target
  });

  if (target.addEndpoint) {
    await WLS.youtubeiCommand(target.addEndpoint);
  } else {
    await WLS.youtubeiRequest("/youtubei/v1/browse/edit_playlist", {
      playlistId: target.id,
      actions: [
        {
          action: "ACTION_ADD_VIDEO",
          addedVideoId: videoId
        }
      ]
    });
  }

  const verified = await WLS.waitForPlaylistMembership(videoId, target);
  if (!verified) {
    throw new Error(`YouTube did not confirm adding "${playlist.title}".`);
  }
};

WLS.removeVideoFromWatchLater = async function removeVideoFromWatchLater(videoId) {
  if (!videoId) {
    throw new Error("Could not resolve video id for Watch Later removal.");
  }

  await WLS.youtubeiRequest("/youtubei/v1/browse/edit_playlist", {
    playlistId: "WL",
    actions: [
      {
        action: "ACTION_REMOVE_VIDEO_BY_VIDEO_ID",
        removedVideoId: videoId
      }
    ]
  });

  await WLS.wait(400);
};
})();
