/**
 * @fileoverview Content script for the YouTube Shorts & Ad Blocker extension.
 * Injects CSS, modifies DOM, and redirects Shorts to regular videos based on user preferences.
 */

import browser from "webextension-polyfill";
import { ExtensionMessage, ExtensionSettings, StorageKeys } from "./types";

// --- Configuration for Selectors ---
const SELECTORS = {
  // Primary Feeds/Containers (Targets for MutationObserver)
  MAIN_CONTENT_CONTAINER: "ytd-page-manager",
  FEED_CONTAINER:
    "ytd-two-column-browse-results-renderer, ytd-feed-filter-chip-bar-renderer, #primary",

  // UI Elements
  SHORTS_CHIP: "yt-chip-cloud-chip-renderer",
  SHORTS_TEXT_ELEMENT: "#text",
  SHORTS_TITLE_LINK: 'a[title="Shorts"]',
  YT_TAB_SHAPE_SHORTS: 'yt-tab-shape[tab-title="Shorts"]',

  // Shorts Sections to Block/Hide/Remove
  VIDEO_RENDERER: "ytd-video-renderer",
  SHORTS_HREF_ATTR: '[href*="/shorts/"]',
  MOBILE_SHORTS_LINK: 'a[href*="/shorts"]',
  SHORTS_SHELF: "ytd-reel-shelf-renderer",
  RICH_SHELF_SHORTS: "ytd-rich-shelf-renderer[is-shorts]",
  GRID_SHELF_VIEW_MODEL: "grid-shelf-view-model",
  REEL_ITEM_RENDERER: "ytd-reel-item-renderer",
  PIVOT_SHORTS: ".pivot-shorts",
  SHORTS_CONTAINER: "#shorts-container", // Mobile

  // Ad Selectors to Block/Hide
  AD_SLOT_RENDERER: "ytd-ad-slot-renderer",
  PROMOTED_SPARKLES:
    "ytm-promoted-sparkles-web-renderer, ytd-promoted-sparkles-web-renderer",
  OVERLAY_ADS: "ytd-promoted-sparkles-text-renderer, .ytp-ad-overlay-container",
  COMPANION_ADS: "ytd-companion-ad-renderer",
  DISPLAY_ADS: "ytd-display-ad-renderer",
  FEED_AD: "ytd-ad-slot-renderer, ytd-promoted-video-renderer",

  // Custom marker for already processed elements (EFFICIENCY)
  PROCESSED_ATTR: "data-yb-processed",
};

/**
 * Defines the default settings for the extension.
 */
export const DEFAULT_SETTINGS: ExtensionSettings = {
  blockShortsSections: true,
  blockShortsVideos: true,
  redirectShorts: true,
  hideShortsUIElements: true,
  blockMobileShortsUI: true,
  debugMode: false,
};

// --- Global State ---
let currentSettings: ExtensionSettings = { ...DEFAULT_SETTINGS };

function debugLog(level: "log" | "warn" | "error", ...args: any[]): void {
  if (currentSettings.debugMode) {
    const prefix = "[YSA-DEBUG]";
    switch (level) {
      case "warn":
        console.warn(prefix, ...args);
        break;
      case "error":
        console.error(prefix, ...args);
        break;
      case "log":
      default:
        console.log(prefix, ...args);
        break;
    }
  }
}

const STYLE_TAG_ID = "youtube-blocker-styles";

// --- Initialization ---
(async () => {
  await loadSettings();

  handleShortsRedirection();

  injectStyles();
  setupListeners();

  applyBlockingLogic();

  const initializeObservers = () => {
    applyBlockingLogic();
    setupObservers();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeObservers);
  } else {
    initializeObservers();
  }
})();

/**
 * Loads settings from local storage and updates currentSettings.
 */
async function loadSettings(): Promise<void> {
  const stored = (await browser.storage.local.get(
    Object.values(StorageKeys)
  )) as Partial<ExtensionSettings>;
  currentSettings = { ...DEFAULT_SETTINGS, ...stored };
  await browser.storage.local.set(currentSettings);
}

/**
 * Generates the CSS rules based on current settings.
 * FIX: Ad blocking rules are now included here for maximum efficiency.
 */
function generateDynamicStyles(settings: ExtensionSettings): string {
  let css = "";

  // Shorts Section Blocking (CSS is preferred)
  if (settings.blockShortsSections) {
    css += `
      ${SELECTORS.SHORTS_SHELF},
      ${SELECTORS.RICH_SHELF_SHORTS},
      ${SELECTORS.GRID_SHELF_VIEW_MODEL},
      ${SELECTORS.REEL_ITEM_RENDERER} {
        display: none !important;
      }\n`;
  }

  // Shorts UI Blocking
  if (settings.hideShortsUIElements) {
    css += `
      ${SELECTORS.SHORTS_TITLE_LINK},
      ${SELECTORS.YT_TAB_SHAPE_SHORTS},
      yt-chip-cloud-chip-renderer[title="Shorts"] {
        display: none !important;
      }\n`;
  }

  // Ad Blocking
  css += `
    ${SELECTORS.AD_SLOT_RENDERER},
    ${SELECTORS.PROMOTED_SPARKLES},
    ${SELECTORS.FEED_AD},
    ${SELECTORS.OVERLAY_ADS},
    ${SELECTORS.COMPANION_ADS},
    ${SELECTORS.DISPLAY_ADS} {
      display: none !important;
    }\n`;

  // Specific to mobile shorts player UI
  if (settings.blockMobileShortsUI) {
    css += `
      ${SELECTORS.SHORTS_CONTAINER} { overflow: hidden !important; }
      .reel-video-in-sequence { height: 87vh !important; }
      .navigation-container { display: none !important; }
      .blocked-message {
          position: absolute;
          top: 50%;
          left: 50%;
          background-color: black;
          padding: 10px 20px;
          border-radius: 5px;
          font-family: Arial, sans-serif;
          text-align: center;
          z-index: 1000;
          pointer-events: none;
          width: fit-content;
          height: fit-content;
          transform: translate(-210.5%, -50%);
          font-size: 0.99rem;
          color: yellow;
      }
      .blocked-parent {
          position: relative;
          pointer-events: none;
          opacity: 0.4;
      }\n`;
  }

  return css;
}

/**
 * Injects or updates the CSS rules into the document head.
 */
function injectStyles(): void {
  let styleTag = document.getElementById(STYLE_TAG_ID) as HTMLStyleElement;
  if (!styleTag) {
    styleTag = document.createElement("style");
    styleTag.id = STYLE_TAG_ID;
    document.head.appendChild(styleTag);
  }
  styleTag.textContent = generateDynamicStyles(currentSettings);
}

/**
 * Sets up message listeners for communication with the background script.
 */
function setupListeners(): void {
  browser.runtime.onMessage.addListener(async (message: ExtensionMessage) => {
    if (message.type === "UPDATE_SETTINGS") {
      let settingsChanged = false;
      const oldRedirectsState = currentSettings.redirectShorts;

      for (const key of Object.keys(message.payload) as Array<
        keyof ExtensionSettings
      >) {
        if (
          Object.prototype.hasOwnProperty.call(currentSettings, key) &&
          (currentSettings as any)[key] !== (message.payload as any)[key]
        ) {
          (currentSettings as any)[key] = (message.payload as any)[key];
          settingsChanged = true;
          debugLog(
            "log",
            `Setting '${key}' updated to:`,
            (message.payload as any)[key]
          );
        }
      }

      if (settingsChanged) {
        injectStyles();
        applyBlockingLogic();

        if (
          oldRedirectsState !== currentSettings.redirectShorts &&
          currentSettings.redirectShorts
        ) {
          handleShortsRedirection();
        }
      }
    }
  });

  // Listener for YouTube's SPA navigation
  window.addEventListener("popstate", handleShortsRedirection);
}

/**
 * Contains the core logic for removing/hiding Shorts and ads via DOM manipulation.
 * EFFICIENCY: Queries use the ':not([data-yb-processed])' selector.
 */
function applyBlockingLogic(): void {
  const unprocessedSelector = `:not([${SELECTORS.PROCESSED_ATTR}="true"])`;

  // 1. Remove Shorts chips from UI if enabled
  if (currentSettings.hideShortsUIElements) {
    document
      .querySelectorAll<HTMLElement>(
        `${SELECTORS.SHORTS_CHIP}${unprocessedSelector}`
      )
      .forEach((chip) => {
        const textElement = chip.querySelector<HTMLElement>(
          SELECTORS.SHORTS_TEXT_ELEMENT
        );
        if (textElement && textElement.innerText.trim() === "Shorts") {
          chip.remove();
        }
      });
  }

  // 2. Remove Shorts video renderers from feeds if enabled
  if (currentSettings.blockShortsVideos) {
    document
      .querySelectorAll<HTMLElement>(
        `${SELECTORS.VIDEO_RENDERER}:has(${SELECTORS.SHORTS_HREF_ATTR})${unprocessedSelector}`
      )
      .forEach((videoRenderer) => {
        videoRenderer.setAttribute(SELECTORS.PROCESSED_ATTR, "true");
        videoRenderer.parentNode?.removeChild(videoRenderer);
      });
  }

  // 3. Handle specific mobile YouTube Shorts UI if enabled
  if (
    window.location.href.includes("m.youtube.com") &&
    currentSettings.blockMobileShortsUI
  ) {
    document
      .querySelectorAll<HTMLElement>(`a[href*="/shorts"]${unprocessedSelector}`)
      .forEach((link) => {
        const parent = link.parentElement;
        if (parent) {
          parent.classList.add("blocked-parent");
          parent.setAttribute("title", "Blocked by Remove YouTube Shorts");
          link.setAttribute(SELECTORS.PROCESSED_ATTR, "true");
        }
      });
  }

  // 4. Remove specific general shorts sections (one-off)
  if (currentSettings.blockShortsSections) {
    document
      .querySelector<HTMLElement>(SELECTORS.PIVOT_SHORTS)
      ?.parentElement?.remove();
  }
}

/**
 * Handles redirection for YouTube Shorts pages (both desktop and mobile).
 */
function handleShortsRedirection(): void {
  if (!currentSettings.redirectShorts) {
    return;
  }

  const url = window.location.href;
  if (url.includes("/shorts/")) {
    const match = url.match(/shorts\/(.+)/);
    const videoId = match && match[1]?.split("?")[0];

    if (videoId) {
      const standardUrl = `https://www.youtube.com/watch?v=${videoId}`;

      if (window.location.href !== standardUrl) {
        debugLog("log", `Redirecting Shorts to standard video: ${standardUrl}`);
        window.location.replace(standardUrl);
      }
    }
  }
}

/**
 * Sets up a MutationObserver to apply blocking logic on DOM changes.
 */
function setupObservers(): void {
  const containerSelectors = [
    SELECTORS.MAIN_CONTENT_CONTAINER,
    SELECTORS.FEED_CONTAINER,
    "#page-manager",
  ];

  let targetNode: Node | null = null;
  for (const selector of containerSelectors) {
    targetNode = document.querySelector(selector);
    if (targetNode) break;
  }

  if (!targetNode) {
    targetNode = document.body;
  }

  const RELEVANT_SELECTORS = [
    SELECTORS.VIDEO_RENDERER,
    SELECTORS.SHORTS_CHIP,
    SELECTORS.MOBILE_SHORTS_LINK,
    SELECTORS.AD_SLOT_RENDERER,
    SELECTORS.FEED_AD,
    SELECTORS.SHORTS_SHELF,
    SELECTORS.RICH_SHELF_SHORTS,
    SELECTORS.REEL_ITEM_RENDERER,
  ].join(", ");

  let timeout: number | null = null;

  const mutationCallback: MutationCallback = (mutationsList) => {
    // 1. Check if any mutation is relevant (a new container for Shorts/Ads was added)
    const isRelevant = mutationsList.some((mutation) => {
      if (mutation.type === "childList" && mutation.addedNodes.length > 0) {
        for (const node of Array.from(mutation.addedNodes)) {
          // Check the added node itself and its descendants for relevant selectors
          if (node.nodeType === 1 /* Element node */) {
            const element = node as Element;
            try {
              if (element.matches(RELEVANT_SELECTORS)) return true;
              if (element.querySelector(RELEVANT_SELECTORS)) return true;
            } catch (e) {
              // Ignore errors from malformed selectors during mutation checks
            }
          }
        }
      }
      return false;
    });

    // 2. Only run the debounced logic if a relevant node was added
    if (isRelevant) {
      if (timeout) {
        clearTimeout(timeout);
      }
      timeout = window.setTimeout(() => {
        applyBlockingLogic();
        timeout = null;
      }, 100);
    }
  };

  const observer = new MutationObserver(mutationCallback);

  observer.observe(targetNode, {
    childList: true,
    subtree: true,
  });

  debugLog(
    "log",
    `MutationObserver set up on: ${targetNode.nodeName} (Filtered & Debounced)`
  );
}
