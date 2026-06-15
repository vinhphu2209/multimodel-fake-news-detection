const API_BASE = "http://localhost:8000";
const POST_SELECTOR = "[data-newsguard-post='true']";
const ACTION_CLASS = "newsguard-check-button";
const PANEL_CLASS = "newsguard-result-panel";
const PREFETCH_BATCH_SIZE = 5;
const PREFETCH_NEXT_THRESHOLD = 2;
const MAX_CONCURRENT_CHECKS = 1;
const REQUEST_SPACING_MS = 5500;
const processedPosts = new WeakSet();
const postFingerprints = new WeakMap();
const discoveredPosts = [];
const postStates = new WeakMap();
const predictionQueue = [];
const queuedPosts = new WeakSet();
let activePanel = null;
let activeAnchorPost = null;
let activeChecks = 0;
let prefetchCursor = 0;
let nextRequestAt = 0;
let queuePumpTimer = null;

const injectStyles = () => {
  if (document.getElementById("newsguard-content-style")) return;

  const style = document.createElement("style");
  style.id = "newsguard-content-style";
  style.textContent = `
    .${ACTION_CLASS} {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 26px;
      border: 1px solid rgba(24, 119, 242, 0.22);
      border-radius: 999px;
      background: rgba(24, 119, 242, 0.1);
      color: #1877f2;
      cursor: pointer;
      font: 800 12px/1.2 Inter, Roboto, Arial, sans-serif;
      padding: 4px 10px;
      transition: background 0.18s ease, transform 0.18s ease, opacity 0.18s ease;
    }

    .${ACTION_CLASS}:hover {
      background: rgba(24, 119, 242, 0.18);
      transform: translateY(-1px);
    }

    .${ACTION_CLASS}:disabled {
      cursor: progress;
      opacity: 0.7;
      transform: none;
    }

    .${ACTION_CLASS}.is-loading {
      color: #a66b00;
      border-color: rgba(247, 185, 40, 0.35);
      background: rgba(247, 185, 40, 0.14);
    }

    .${ACTION_CLASS}.is-ready {
      color: #2e8f1d;
      border-color: rgba(66, 183, 42, 0.3);
      background: rgba(66, 183, 42, 0.12);
    }

    .${ACTION_CLASS}.is-error {
      color: #e41e3f;
      border-color: rgba(228, 30, 63, 0.28);
      background: rgba(228, 30, 63, 0.1);
    }

    .${ACTION_CLASS}::before {
      width: 7px;
      height: 7px;
      border-radius: 999px;
      background: currentColor;
      content: "";
    }

    .${PANEL_CLASS} {
      position: fixed;
      top: 72px;
      right: 18px;
      z-index: 2147483647;
      width: min(360px, calc(100vw - 24px));
      max-height: min(620px, calc(100vh - 24px));
      border: 1px solid rgba(24, 119, 242, 0.2);
      border-radius: 8px;
      background: #f7f9ff;
      box-shadow: 0 16px 42px rgba(0, 0, 0, 0.22);
      color: #1c1e21;
      font: 500 13px/1.45 Inter, Roboto, Arial, sans-serif;
      opacity: 0;
      overflow: hidden;
      transform: translateY(8px) scale(0.98);
      transform-origin: top right;
      transition: opacity 0.18s ease, transform 0.18s ease;
    }

    .${PANEL_CLASS}.is-open {
      opacity: 1;
      transform: translateY(0) scale(1);
    }

    .${PANEL_CLASS}.is-fake {
      border-color: rgba(228, 30, 63, 0.25);
      background: #fff5f7;
    }

    .${PANEL_CLASS}.is-real {
      border-color: rgba(66, 183, 42, 0.28);
      background: #f4fff1;
    }

    .${PANEL_CLASS} .ng-panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      border-bottom: 1px solid rgba(0, 0, 0, 0.08);
      padding: 10px 12px;
    }

    .${PANEL_CLASS} .ng-head-main {
      display: flex;
      min-width: 0;
      align-items: center;
      gap: 8px;
    }

    .${PANEL_CLASS} .ng-title {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 900;
    }

    .${PANEL_CLASS} .ng-badge {
      border-radius: 999px;
      color: #fff;
      font-size: 12px;
      font-weight: 900;
      padding: 5px 9px;
      white-space: nowrap;
    }

    .${PANEL_CLASS} .ng-close {
      display: inline-grid;
      width: 28px;
      height: 28px;
      place-items: center;
      border: 0;
      border-radius: 999px;
      background: rgba(0, 0, 0, 0.06);
      color: inherit;
      cursor: pointer;
      font: 900 18px/1 Arial, sans-serif;
    }

    .${PANEL_CLASS} .ng-close:hover {
      background: rgba(0, 0, 0, 0.12);
    }

    .${PANEL_CLASS}.is-fake .ng-badge {
      background: #e41e3f;
    }

    .${PANEL_CLASS}.is-real .ng-badge {
      background: #42b72a;
    }

    .${PANEL_CLASS} .ng-body {
      display: grid;
      gap: 10px;
      padding: 10px 12px 12px;
    }

    .${PANEL_CLASS} .ng-summary {
      display: grid;
      gap: 8px;
      border-radius: 7px;
      background: rgba(255, 255, 255, 0.75);
      padding: 10px;
    }

    .${PANEL_CLASS} .ng-verdict {
      color: #050505;
      font-size: 18px;
      font-weight: 950;
      line-height: 1.2;
    }

    .${PANEL_CLASS} .ng-confidence {
      color: #65676b;
      font-size: 12px;
      font-weight: 800;
    }

    .${PANEL_CLASS} .ng-evidence-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
    }

    .${PANEL_CLASS} .ng-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
    }

    .${PANEL_CLASS} .ng-metric,
    .${PANEL_CLASS} .ng-meta {
      min-width: 0;
      border-radius: 7px;
      background: rgba(255, 255, 255, 0.75);
      padding: 8px;
    }

    .${PANEL_CLASS} .ng-label {
      display: block;
      color: #65676b;
      font-size: 11px;
      font-weight: 800;
      margin-bottom: 2px;
    }

    .${PANEL_CLASS} .ng-value {
      display: block;
      min-width: 0;
      color: #050505;
      font-size: 13px;
      font-weight: 900;
      line-height: 1.25;
      overflow-wrap: anywhere;
      word-break: break-word;
    }

    .${PANEL_CLASS} .ng-meta-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
    }

    .${PANEL_CLASS} .ng-details {
      border-top: 1px solid rgba(0, 0, 0, 0.08);
      padding-top: 8px;
    }

    .${PANEL_CLASS} .ng-details summary {
      color: #65676b;
      cursor: pointer;
      font-size: 12px;
      font-weight: 900;
      list-style-position: inside;
    }

    .${PANEL_CLASS} .ng-details .ng-meta-grid {
      margin-top: 8px;
    }

    .${PANEL_CLASS} .ng-note {
      color: #65676b;
      font-size: 12px;
      margin: 0;
    }

    .${PANEL_CLASS} .ng-loading {
      display: flex;
      align-items: center;
      gap: 10px;
      color: #65676b;
      font-weight: 800;
      padding: 12px;
    }

    .${PANEL_CLASS} .ng-spinner {
      width: 18px;
      height: 18px;
      border: 3px solid rgba(24, 119, 242, 0.18);
      border-top-color: #1877f2;
      border-radius: 999px;
      animation: ng-spin 0.8s linear infinite;
    }

    @keyframes ng-spin {
      to {
        transform: rotate(360deg);
      }
    }

    @media (prefers-color-scheme: dark) {
      .${PANEL_CLASS} {
        background: #202938;
        color: #f0f2f5;
      }

      .${PANEL_CLASS}.is-fake {
        background: #331b24;
      }

      .${PANEL_CLASS}.is-real {
        background: #1f3321;
      }

      .${PANEL_CLASS} .ng-metric,
      .${PANEL_CLASS} .ng-summary,
      .${PANEL_CLASS} .ng-meta {
        background: rgba(255, 255, 255, 0.08);
      }

      .${PANEL_CLASS} .ng-value,
      .${PANEL_CLASS} .ng-verdict,
      .${PANEL_CLASS} .ng-title {
        color: #f0f2f5;
      }

      .${PANEL_CLASS} .ng-label,
      .${PANEL_CLASS} .ng-confidence,
      .${PANEL_CLASS} .ng-details summary,
      .${PANEL_CLASS} .ng-note,
      .${PANEL_CLASS} .ng-loading {
        color: #b0b3b8;
      }

      .${PANEL_CLASS} .ng-close {
        background: rgba(255, 255, 255, 0.08);
      }
    }
  `;
  document.head.appendChild(style);
};

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

const positionFloatingPanel = (panel, postElement) => {
  if (!panel || !postElement) return;

  const margin = 12;
  const rect = postElement.getBoundingClientRect();
  const panelWidth = Math.min(360, window.innerWidth - margin * 2);
  const panelHeight = panel.offsetHeight || 360;
  const availableRight = window.innerWidth - rect.right;
  const availableLeft = rect.left;

  let left;
  if (availableRight >= panelWidth + margin) {
    left = rect.right + margin;
  } else if (availableLeft >= panelWidth + margin) {
    left = rect.left - panelWidth - margin;
  } else {
    left = window.innerWidth - panelWidth - margin;
  }

  const top = clamp(rect.top + 8, margin, Math.max(margin, window.innerHeight - panelHeight - margin));
  panel.style.left = `${clamp(left, margin, window.innerWidth - panelWidth - margin)}px`;
  panel.style.top = `${top}px`;
};

const closeFloatingPanel = () => {
  if (activePanel) {
    activePanel.remove();
  }
  activePanel = null;
  activeAnchorPost = null;
};

const getFloatingPanel = (postElement) => {
  if (!activePanel) {
    activePanel = document.createElement("section");
    activePanel.className = PANEL_CLASS;
    document.body.appendChild(activePanel);
  }

  activeAnchorPost = postElement;
  activePanel.dataset.anchorPostId = postElement.dataset.postId || "";
  positionFloatingPanel(activePanel, postElement);
  window.requestAnimationFrame(() => activePanel?.classList.add("is-open"));
  return activePanel;
};

const renderPanelHeader = (title, badgeHtml = "") => `
  <div class="ng-panel-head">
    <div class="ng-head-main">
      <span class="ng-title">${escapeHtml(title)}</span>
      ${badgeHtml}
    </div>
    <button class="ng-close" type="button" aria-label="Close NewsGuard result">x</button>
  </div>
`;

const bindPanelClose = (panel) => {
  panel.querySelector(".ng-close")?.addEventListener("click", closeFloatingPanel);
};

const numberFromDataset = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const normalizeModelLabel = (value) => {
  const label = String(value || "").trim().toUpperCase();
  if (label.includes("FAKE")) return "FAKE";
  if (label.includes("REAL")) return "REAL";
  return "UNKNOWN";
};

const formatPercent = (value) => `${Math.round(Number(value || 0) * 100)}%`;

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

const collectPostData = (postElement) => {
  const content =
    postElement.dataset.postContent ||
    postElement.querySelector(".post-message")?.innerText?.trim() ||
    "";

  const metadata = {
    post_id: postElement.dataset.postId || "",
    user_name:
      postElement.dataset.postUser ||
      postElement.querySelector(".post-user")?.innerText?.trim() ||
      "Unknown User",
    timestamp_post: numberFromDataset(postElement.dataset.postTimestamp),
    num_like_post: numberFromDataset(postElement.dataset.postLikes),
    num_comment_post: numberFromDataset(postElement.dataset.postComments),
    num_share_post: numberFromDataset(postElement.dataset.postShares),
    engagement_score: numberFromDataset(postElement.dataset.postEngagement),
    text_length: numberFromDataset(postElement.dataset.postTextLength) || content.length,
    image_count: numberFromDataset(postElement.dataset.postImageCount),
  };

  return {
    title: `Post by ${metadata.user_name}`,
    content,
    image_url:
      postElement.dataset.postImage ||
      postElement.querySelector(".post-image")?.src ||
      null,
    metadata,
  };
};

const getPostFingerprint = (postElement) =>
  [
    postElement.dataset.postId || "",
    postElement.dataset.postContent || postElement.querySelector(".post-message")?.innerText?.trim() || "",
    postElement.dataset.postImage || postElement.querySelector(".post-image")?.src || "",
  ].join("|");

const isVisiblePost = (postElement) => {
  if (!postElement.isConnected) return false;
  const rect = postElement.getBoundingClientRect();
  return rect.bottom > 0 && rect.top < window.innerHeight + 240;
};

const getPostState = (postElement) => {
  let state = postStates.get(postElement);
  if (!state) {
    state = {
      status: "idle",
      payload: null,
      result: null,
      error: null,
      elapsedSeconds: 0,
      button: null,
      shouldOpenWhenDone: false,
    };
    postStates.set(postElement, state);
  }
  return state;
};

const removeQueuedPost = (postElement) => {
  queuedPosts.delete(postElement);
  for (let index = predictionQueue.length - 1; index >= 0; index -= 1) {
    if (predictionQueue[index] === postElement) {
      predictionQueue.splice(index, 1);
    }
  }
};

const updateButtonState = (postElement) => {
  const state = getPostState(postElement);
  const button = state.button;
  if (!button) return;

  button.disabled = false;
  button.classList.remove("is-ready", "is-loading", "is-error");

  if (state.status === "pending") {
    button.textContent = "Checking...";
    button.classList.add("is-loading");
    return;
  }

  if (state.status === "queued") {
    button.textContent = "Queued";
    button.classList.add("is-loading");
    return;
  }

  if (state.status === "ready") {
    button.textContent = "Result";
    button.classList.add("is-ready");
    return;
  }

  if (state.status === "error") {
    button.textContent = "Retry";
    button.classList.add("is-error");
    return;
  }

  button.textContent = "Check";
};

const scheduleQueuePump = (delayMs) => {
  if (queuePumpTimer) return;
  queuePumpTimer = window.setTimeout(() => {
    queuePumpTimer = null;
    pumpPredictionQueue();
  }, Math.max(250, delayMs));
};

const fetchPredictionForPost = async (postElement, state) => {
  const payload = state.payload || collectPostData(postElement);
  state.payload = payload;

  if (!payload.content) {
    throw new Error("Cannot analyze this post because no text content was found.");
  }

  const startedAt = performance.now();
  const response = await fetch(`${API_BASE}/predict`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => null);
    const requestError = new Error(error?.detail || response.statusText);
    requestError.status = response.status;
    requestError.retryAfter = Number(response.headers.get("Retry-After") || 0);
    throw requestError;
  }

  state.elapsedSeconds = (performance.now() - startedAt) / 1000;
  return response.json();
};

const pumpPredictionQueue = () => {
  while (activeChecks < MAX_CONCURRENT_CHECKS && predictionQueue.length > 0) {
    const waitMs = nextRequestAt - Date.now();
    if (waitMs > 0) {
      scheduleQueuePump(waitMs);
      return;
    }

    const postElement = predictionQueue.shift();
    queuedPosts.delete(postElement);
    if (!postElement?.isConnected) continue;

    const state = getPostState(postElement);
    if (state.status === "pending" || state.status === "ready") continue;

    state.status = "pending";
    state.error = null;
    updateButtonState(postElement);
    activeChecks += 1;
    nextRequestAt = Date.now() + REQUEST_SPACING_MS;
    const requestFingerprint = postFingerprints.get(postElement);

    fetchPredictionForPost(postElement, state)
      .then((result) => {
        if (postFingerprints.get(postElement) !== requestFingerprint) return;
        state.result = result;
        state.status = "ready";
        if (state.shouldOpenWhenDone) {
          renderResultPanel(postElement, result, state.payload, state.elapsedSeconds);
        }
      })
      .catch((error) => {
        if (postFingerprints.get(postElement) !== requestFingerprint) return;
        if (error.status === 429) {
          const retryMs = Math.max(error.retryAfter || 10, 1) * 1000;
          nextRequestAt = Date.now() + retryMs;
          state.status = "queued";
          state.error = error.message || "Rate limit reached. Waiting to retry.";
          queuedPosts.add(postElement);
          predictionQueue.unshift(postElement);
          if (state.shouldOpenWhenDone) {
            renderLoadingPanel(postElement, "Rate limit reached. Waiting to retry automatically...");
          }
          return;
        }

        state.error = error.message || "Prediction request failed.";
        state.status = "error";
        if (state.shouldOpenWhenDone) {
          renderErrorPanel(postElement, state.error);
        }
      })
      .finally(() => {
        if (state.status !== "queued") {
          state.shouldOpenWhenDone = false;
        }
        activeChecks -= 1;
        updateButtonState(postElement);
        pumpPredictionQueue();
      });
  }
};

const enqueuePrediction = (postElement, { priority = false } = {}) => {
  const state = getPostState(postElement);
  if (state.status === "pending" || state.status === "ready") {
    return state;
  }

  if (queuedPosts.has(postElement)) {
    if (priority) {
      const queuedIndex = predictionQueue.indexOf(postElement);
      if (queuedIndex >= 0) {
        predictionQueue.splice(queuedIndex, 1);
        predictionQueue.unshift(postElement);
      }
    }
    updateButtonState(postElement);
    return state;
  }

  state.payload = state.payload || collectPostData(postElement);
  if (!state.payload.content) {
    state.status = "error";
    state.error = "Cannot analyze this post because no text content was found.";
    updateButtonState(postElement);
    return state;
  }

  queuedPosts.add(postElement);
  state.status = "queued";
  if (priority) {
    predictionQueue.unshift(postElement);
  } else {
    predictionQueue.push(postElement);
  }
  updateButtonState(postElement);
  pumpPredictionQueue();
  return state;
};

const prefetchNextBatch = () => {
  const batch = discoveredPosts.slice(prefetchCursor, prefetchCursor + PREFETCH_BATCH_SIZE);
  prefetchCursor += batch.length;
  batch.forEach((postElement) => enqueuePrediction(postElement));
};

const maybePrefetchAroundPost = (postElement) => {
  const index = discoveredPosts.indexOf(postElement);
  if (index < 0) return;
  const remainingPrefetchedPosts = prefetchCursor - index - 1;
  if (remainingPrefetchedPosts <= PREFETCH_NEXT_THRESHOLD) {
    prefetchNextBatch();
  }
};

const prefetchVisiblePosts = () => {
  const visibleIdlePosts = Array.from(document.querySelectorAll(POST_SELECTOR))
    .filter(isVisiblePost)
    .filter((postElement) => {
      const state = getPostState(postElement);
      return state.status === "idle";
    })
    .slice(0, PREFETCH_BATCH_SIZE);

  visibleIdlePosts.forEach((postElement) => enqueuePrediction(postElement));
};

const metric = (label, value) => `
  <div class="ng-metric">
    <span class="ng-label">${escapeHtml(label)}</span>
    <span class="ng-value">${escapeHtml(value)}</span>
  </div>
`;

const meta = (label, value) => `
  <div class="ng-meta">
    <span class="ng-label">${escapeHtml(label)}</span>
    <span class="ng-value">${escapeHtml(value)}</span>
  </div>
`;

const renderResultPanel = (postElement, result, payload, elapsedSeconds) => {
  const label = normalizeModelLabel(result.label);
  const panel = getFloatingPanel(postElement);
  const metadata = result.post_metadata || payload.metadata;
  const hasImage =
    typeof result.has_image === "boolean"
      ? result.has_image
      : Number(metadata.image_count || 0) > 0 || Boolean(payload.image_url);
  const imageDetected = Number(metadata.image_count || 0) > 0 || Boolean(payload.image_url);
  const imageStatus = result.image_status || (hasImage ? "loaded" : imageDetected ? "detected" : "missing");
  const verdictText =
    label === "FAKE"
      ? "Likely misinformation"
      : label === "REAL"
        ? "Likely reliable"
        : "Needs review";
  const confidenceText = `${formatPercent(result.confidence)} model confidence`;

  panel.className = `${PANEL_CLASS} is-open ${label === "FAKE" ? "is-fake" : "is-real"}`;
  panel.innerHTML = `
    ${renderPanelHeader(
      "NewsGuard model result",
      `<span class="ng-badge">${escapeHtml(label)} - ${escapeHtml(formatPercent(result.confidence))}</span>`,
    )}
    <div class="ng-body">
      <div class="ng-summary">
        <div class="ng-verdict">${escapeHtml(verdictText)}</div>
        <div class="ng-confidence">${escapeHtml(confidenceText)}</div>
      </div>
      <p class="ng-note">${escapeHtml((result.explanations || ["Model returned no explanation."]).slice(0, 2).join(" "))}</p>
      <div class="ng-meta-grid">
        ${meta("Image input", imageDetected ? imageStatus : "missing")}
        ${meta("Images", metadata.image_count || (payload.image_url ? 1 : 0))}
        ${meta("Text length", metadata.text_length || payload.content.length)}
        ${meta("Likes", metadata.num_like_post || 0)}
        ${meta("Comments", metadata.num_comment_post || 0)}
        ${meta("Shares", metadata.num_share_post || 0)}
        ${meta("Processing", `${elapsedSeconds.toFixed(2)}s`)}
      </div>
    </div>
  `;
  bindPanelClose(panel);
  positionFloatingPanel(panel, postElement);
};

const renderErrorPanel = (postElement, message) => {
  const panel = getFloatingPanel(postElement);
  panel.className = `${PANEL_CLASS} is-open is-fake`;
  panel.innerHTML = `
    ${renderPanelHeader("NewsGuard model result", '<span class="ng-badge">ERROR</span>')}
    <div class="ng-body">
      <p class="ng-note">${escapeHtml(message)}</p>
    </div>
  `;
  bindPanelClose(panel);
  positionFloatingPanel(panel, postElement);
};

const renderLoadingPanel = (postElement, message = "Sending this post to the model...") => {
  const panel = getFloatingPanel(postElement);
  panel.className = `${PANEL_CLASS} is-open`;
  panel.innerHTML = `
    ${renderPanelHeader("NewsGuard model result")}
    <div class="ng-loading">
      <span class="ng-spinner" aria-hidden="true"></span>
      <span>${escapeHtml(message)}</span>
    </div>
  `;
  bindPanelClose(panel);
  positionFloatingPanel(panel, postElement);
};

const runPredictionForPost = async (postElement, button) => {
  const state = getPostState(postElement);
  state.button = button;
  maybePrefetchAroundPost(postElement);

  if (state.status === "ready" && state.result) {
    renderResultPanel(postElement, state.result, state.payload || collectPostData(postElement), state.elapsedSeconds);
    return;
  }

  if (state.status === "error") {
    state.status = "idle";
    state.error = null;
  }

  state.shouldOpenWhenDone = true;
  renderLoadingPanel(postElement);
  enqueuePrediction(postElement, { priority: true });
  updateButtonState(postElement);
};

const createActionButton = (postElement) => {
  const slot = postElement.querySelector(".newsguard-extension-slot");
  const target = slot || postElement.querySelector(".post-user")?.parentElement || postElement;
  const existingButton = target.querySelector(`.${ACTION_CLASS}`);
  const button = existingButton || document.createElement("button");
  button.type = "button";
  button.className = ACTION_CLASS;
  button.textContent = "Check";
  button.title = "Show NewsGuard result when ready";
  const state = getPostState(postElement);
  state.button = button;
  updateButtonState(postElement);
  if (!button.dataset.newsguardClickBound) {
    button.dataset.newsguardClickBound = "true";
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const ownerPost = button.closest(POST_SELECTOR) || postElement;
      runPredictionForPost(ownerPost, button);
    });
  }
  if (!existingButton) {
    target.appendChild(button);
  }
};

const decoratePost = (postElement) => {
  const fingerprint = getPostFingerprint(postElement);
  const wasProcessed = processedPosts.has(postElement);
  const oldFingerprint = postFingerprints.get(postElement);

  if (wasProcessed && oldFingerprint === fingerprint) return;

  processedPosts.add(postElement);
  postFingerprints.set(postElement, fingerprint);
  if (!discoveredPosts.includes(postElement)) {
    discoveredPosts.push(postElement);
  }

  if (wasProcessed && oldFingerprint !== fingerprint) {
    removeQueuedPost(postElement);
    const state = getPostState(postElement);
    state.status = "idle";
    state.payload = null;
    state.result = null;
    state.error = null;
    state.elapsedSeconds = 0;
    state.shouldOpenWhenDone = false;
  }

  createActionButton(postElement);
};

const scanFeedPosts = () => {
  injectStyles();
  document.documentElement.dataset.newsguardExtensionActive = "true";
  document.querySelectorAll(POST_SELECTOR).forEach(decoratePost);
  prefetchVisiblePosts();
};

const repositionActivePanel = () => {
  if (!activePanel) return;

  if (!activeAnchorPost?.isConnected || !isVisiblePost(activeAnchorPost)) {
    closeFloatingPanel();
    return;
  }

  positionFloatingPanel(activePanel, activeAnchorPost);
};

const isPanelInteraction = (target) =>
  Boolean(target?.closest?.(`.${PANEL_CLASS}`) || target?.closest?.(`.${ACTION_CLASS}`));

const handleOutsidePanelPointer = (event) => {
  if (activePanel && !isPanelInteraction(event.target)) {
    closeFloatingPanel();
  }
};

const handleEscapeKey = (event) => {
  if (event.key === "Escape") {
    closeFloatingPanel();
  }
};

const extractTextContent = () => {
  const article = document.querySelector("article") || document.querySelector("main") || document.body;
  const paragraphs = Array.from(article.querySelectorAll("p:not([hidden])"));
  const text = paragraphs.map((p) => p.innerText.trim()).filter(Boolean).join("\n\n");
  return text.length > 100 ? text : document.body.innerText.trim();
};

const extractTitle = () => {
  const ogTitle = document.querySelector('meta[property="og:title"]')?.content;
  if (ogTitle) return ogTitle;
  const titleTag = document.title;
  if (titleTag) return titleTag;
  const h1 = document.querySelector("h1")?.innerText;
  return h1 || "";
};

const extractImageUrl = () => {
  const ogImage = document.querySelector('meta[property="og:image"]')?.content;
  if (ogImage) return ogImage;
  const image = document.querySelector("article img, main img, img[src*='news']") || document.querySelector("img");
  return image?.src || "";
};

const extractUserName = () => {
  const userElement = document.querySelector(".post-user");
  return userElement?.innerText?.trim() || "Unknown User";
};

const extractTimestamp = () => {
  const timeElement = document.querySelector(".post-time");
  const rawTimestamp = timeElement?.dataset?.rawTimestamp;
  if (rawTimestamp) return Number(rawTimestamp) || Math.floor(Date.now() / 1000);
  return Math.floor(Date.now() / 1000);
};

const extractCount = (selector) => {
  const element = document.querySelector(selector);
  const text = element?.innerText?.match(/\d+/);
  return text ? Number(text[0]) : 0;
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "EXTRACT_PAGE_DATA") {
    const content = extractTextContent();
    sendResponse({
      title: extractTitle(),
      content,
      image_url: extractImageUrl(),
      url: window.location.href,
      metadata: {
        user_name: extractUserName(),
        timestamp_post: extractTimestamp(),
        num_like_post: extractCount(".post-likes"),
        num_comment_post: extractCount(".post-comments"),
        num_share_post: extractCount(".post-shares"),
        engagement_score: 0,
        text_length: content.length,
        image_count: document.querySelectorAll(".post-image").length,
      },
    });
  }
});

scanFeedPosts();
window.addEventListener("load", scanFeedPosts);
window.addEventListener("scroll", repositionActivePanel, { passive: true });
window.addEventListener("resize", repositionActivePanel);
document.addEventListener("pointerdown", handleOutsidePanelPointer, true);
document.addEventListener("keydown", handleEscapeKey);
document.addEventListener("visibilitychange", scanFeedPosts);

const observer = new MutationObserver(() => {
  window.requestAnimationFrame(scanFeedPosts);
});

observer.observe(document.documentElement, {
  childList: true,
  subtree: true,
});

let retryCount = 0;
const retryTimer = window.setInterval(() => {
  scanFeedPosts();
  retryCount += 1;
  if (retryCount >= 30) window.clearInterval(retryTimer);
}, 1000);
