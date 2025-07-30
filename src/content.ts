/**
 * @fileoverview Content script for the YouTube Shorts & Ad Blocker extension.
 * Injects CSS, modifies DOM, and redirects Shorts to regular videos based on user preferences.
 */

import browser from "webextension-polyfill";
import { ExtensionMessage, ExtensionSettings, StorageKeys } from "./types";

// --- Configuration for Selectors ---
const SELECTORS = {
  SHORTS_CHIP: "yt-chip-cloud-chip-renderer",
  SHORTS_TEXT_ELEMENT: "#text",
  VIDEO_RENDERER: "ytd-video-renderer",
  SHORTS_HREF_ATTR: '[href*="/shorts/"]',
  MOBILE_SHORTS_LINK: 'a[href*="/shorts"]',
  PIVOT_SHORTS: ".pivot-shorts",
  SHORTS_SHELF: "ytd-reel-shelf-renderer",
  SHORTS_TITLE_LINK: 'a[title="Shorts"]',
  SHORTS_CONTAINER: "#shorts-container",
  AD_SLOT_RENDERER: "ytd-ad-slot-renderer",
  RICH_SHELF_SHORTS: "ytd-rich-shelf-renderer[is-shorts]",
  GRID_SHELF_VIEW_MODEL: "grid-shelf-view-model",
  PROMOTED_SPARKLES: "ytm-promoted-sparkles-web-renderer",
  REEL_ITEM_RENDERER: "ytd-reel-item-renderer",
  YT_TAB_SHAPE_SHORTS: 'yt-tab-shape[tab-title="Shorts"]',
  OVERLAY_ADS: "ytd-promoted-sparkles-text-renderer",
  COMPANION_ADS: "ytd-companion-ad-renderer",
  DISPLAY_ADS: "ytd-display-ad-renderer",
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
};

// --- Global State ---
let currentSettings: ExtensionSettings = { ...DEFAULT_SETTINGS }; // Initialize with defaults

// ID for the dynamically injected style tag
const STYLE_TAG_ID = "youtube-blocker-styles";
let shortsRedirectIntervalId: number | null = null; // To manage the interval lifecycle

// --- Initialization ---
(async () => {
  await loadSettings();
  injectStyles(); // Inject initial styles based on loaded settings
  setupListeners();

  applyBlockingLogic(); // Initial DOM manipulations
  setupObservers();

  // Shorts redirection is independent and always checks its own toggle
  setupShortsRedirectInterval();
})();

/**
 * Loads settings from local storage and updates currentSettings.
 * Also sets default values in local storage if not present.
 */
async function loadSettings(): Promise<void> {
  const stored = (await browser.storage.local.get(
    Object.values(StorageKeys)
  )) as Partial<ExtensionSettings>;

  // Merge stored settings with defaults to ensure all keys are present
  currentSettings = { ...DEFAULT_SETTINGS, ...stored };

  // Ensure all current effective settings (including defaults) are written back
  await browser.storage.local.set(currentSettings);
}

/**
 * Generates the CSS rules based on current settings.
 * @param settings The current extension settings.
 * @returns {string} The CSS string to inject.
 */
function generateDynamicStyles(settings: ExtensionSettings): string {
  let css = "";

  // Shorts Blocking (each block depends on its own toggle)
  if (settings.blockShortsSections) {
    css += `
      ${SELECTORS.SHORTS_SHELF},
      ${SELECTORS.RICH_SHELF_SHORTS},
      ${SELECTORS.GRID_SHELF_VIEW_MODEL},
      ${SELECTORS.REEL_ITEM_RENDERER} {
        display: none !important;
      }\n`;
  }
  if (settings.hideShortsUIElements) {
    css += `
      ${SELECTORS.SHORTS_TITLE_LINK},
      /* ${SELECTORS.YT_TAB_SHAPE_SHORTS}, */
      yt-chip-cloud-chip-renderer[title="Shorts"] {
        display: none !important;
      }\n`;
  }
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
      const oldRedirectsState = currentSettings.redirectShorts; // Capture old state for re-evaluating interval

      // Update currentSettings based on the payload received
      for (const key of Object.keys(message.payload) as Array<
        keyof ExtensionSettings
      >) {
        if (
          Object.prototype.hasOwnProperty.call(currentSettings, key) &&
          (currentSettings as any)[key] !== (message.payload as any)[key]
        ) {
          (currentSettings as any)[key] = (message.payload as any)[key];
          settingsChanged = true;
          console.log(
            `Setting '${key}' updated to:`,
            (message.payload as any)[key]
          );
        }
      }

      if (settingsChanged) {
        injectStyles(); // Update injected CSS immediately
        applyBlockingLogic(); // Re-run DOM manipulations based on new settings

        // --- Handle redirectShorts state change independently ---
        if (oldRedirectsState !== currentSettings.redirectShorts) {
          setupShortsRedirectInterval(); // Restart interval to reflect new redirectShorts state
        }
      }
    }
  });
}

/**
 * Contains the core logic for removing/hiding Shorts and ads via DOM manipulation.
 * Called initially and on DOM mutations.
 */
function applyBlockingLogic(): void {
  // Remove Shorts chips from UI if enabled
  if (currentSettings.hideShortsUIElements) {
    document
      .querySelectorAll<HTMLElement>(SELECTORS.SHORTS_CHIP)
      .forEach((chip) => {
        const textElement = chip.querySelector<HTMLElement>(
          SELECTORS.SHORTS_TEXT_ELEMENT
        );
        if (textElement && textElement.innerText.trim() === "Shorts") {
          chip.remove();
        }
      });
  }

  // Remove Shorts video renderers from feeds if enabled
  if (currentSettings.blockShortsVideos) {
    document
      .querySelectorAll<HTMLElement>(
        `${SELECTORS.VIDEO_RENDERER}:has(${SELECTORS.SHORTS_HREF_ATTR})`
      )
      .forEach((videoRenderer) => {
        videoRenderer.parentNode?.removeChild(videoRenderer);
      });
  }

  // Handle specific mobile YouTube Shorts UI if enabled
  if (
    window.location.href.includes("m.youtube.com") &&
    currentSettings.blockMobileShortsUI
  ) {
    document
      .querySelectorAll<HTMLElement>(SELECTORS.MOBILE_SHORTS_LINK)
      .forEach((link) => {
        const parent = link.parentElement;
        if (parent) {
          parent.classList.add("blocked-parent");
          parent.setAttribute("title", "Blocked by Remove YouTube Shorts");
        }
      });
  }

  // Remove specific general shorts sections if enabled
  if (currentSettings.blockShortsSections) {
    document
      .querySelector<HTMLElement>(SELECTORS.PIVOT_SHORTS)
      ?.parentElement?.remove();
  }

  // No explicit calls for `blockVideoAds` or `blockDisplayAds` here as these are
  // primarily handled by CSS `display: none !important;` rules defined in `generateDynamicStyles`.
  // If you later add JS-based ad skipping (e.g., clicking skip buttons), that logic would go here.
}

/**
 * Handles redirection for YouTube Shorts pages (both desktop and mobile).
 */
function handleShortsRedirection(): void {
  if (!currentSettings.redirectShorts) {
    // Only check this specific toggle
    return;
  }

  const url = window.location.href;
  if (url.includes("/shorts")) {
    const match = url.match(/shorts\/(.+)/);
    const videoId = match && match[1];
    if (videoId) {
      const standardUrl = `https://www.youtube.com/watch?v=${videoId}`;
      history.replaceState(null, "", standardUrl);
      window.location.href = standardUrl;
    }
  }
}

/**
 * Sets up a MutationObserver to apply blocking logic on DOM changes.
 * This should run to keep blocking elements that are dynamically loaded.
 * It will implicitly rely on individual settings inside `applyBlockingLogic`.
 */
function setupObservers(): void {
  // If you need to stop/start the observer based on whether *any* blocking setting
  // is true, you would need to manage its lifecycle more actively.
  // For now, it starts once and applyBlockingLogic handles per-setting checks.

  const observer = new MutationObserver(() => {
    applyBlockingLogic(); // Always call, logic inside checks specific toggles
  });

  observer.observe(document.body, { childList: true, subtree: true });
}

/**
 * Sets up an interval to continuously check and redirect Shorts URLs.
 * This interval's lifecycle is now tied directly to `redirectShorts` setting.
 */
function setupShortsRedirectInterval(): void {
  // Clear any existing interval to ensure only one is active
  if (shortsRedirectIntervalId !== null) {
    clearInterval(shortsRedirectIntervalId);
    shortsRedirectIntervalId = null;
  }

  if (currentSettings.redirectShorts) {
    // Only start if redirect is enabled
    shortsRedirectIntervalId = window.setInterval(() => {
      try {
        handleShortsRedirection();
      } catch (error) {
        console.error("Error during shorts redirect interval:", error);
      }
    }, 1000); // Check every second
  }
}
