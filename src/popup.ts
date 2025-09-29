import browser from "webextension-polyfill";
import { ExtensionSettings, StorageKeys } from "./types";
import { DEFAULT_SETTINGS } from "./content";

// Map checkbox IDs to their corresponding StorageKeys
// Removed 'enableAdBlocking' from this map
const CHECKBOX_MAP: { id: string; key: keyof ExtensionSettings }[] = [
  { id: "blockShortsSections", key: StorageKeys.BLOCK_SHORTS_SECTIONS },
  { id: "blockShortsVideos", key: StorageKeys.BLOCK_SHORTS_VIDEOS },
  { id: "hideShortsUIElements", key: StorageKeys.HIDE_SHORTS_UI_ELEMENTS },
  { id: "blockMobileShortsUI", key: StorageKeys.BLOCK_MOBILE_SHORTS_UI },
  { id: "redirectShorts", key: StorageKeys.REDIRECT_SHORTS },
  { id: "debugMode", key: "debugMode" as keyof ExtensionSettings },
];

const allCheckboxes: HTMLInputElement[] = [];

document.addEventListener("DOMContentLoaded", async () => {
  // Get all checkbox elements and store them
  CHECKBOX_MAP.forEach((item) => {
    const checkbox = document.getElementById(item.id) as HTMLInputElement;
    if (checkbox) {
      allCheckboxes.push(checkbox);
    }
  });

  // Load settings and initialize UI
  await loadAndApplySettings();

  // Setup event listeners for checkboxes
  allCheckboxes.forEach((checkbox) => {
    checkbox.addEventListener("change", (event) => {
      const target = event.target as HTMLInputElement;
      const mappedItem = CHECKBOX_MAP.find((item) => item.id === target.id);
      if (mappedItem) {
        saveSetting(mappedItem.key, target.checked);
      }
    });
  });

  // Setup event listeners for control buttons
  document
    .getElementById("selectAll")
    ?.addEventListener("click", () => handleControlButtons(true));
  document
    .getElementById("unselectAll")
    ?.addEventListener("click", () => handleControlButtons(false));
  document
    .getElementById("resetToDefault")
    ?.addEventListener("click", handleResetToDefault);
});

/**
 * Loads settings from storage and applies them to the UI.
 */
async function loadAndApplySettings(): Promise<void> {
  const settings = (await browser.storage.local.get(
    Object.values(StorageKeys)
  )) as Partial<ExtensionSettings>;

  allCheckboxes.forEach((checkbox) => {
    const mappedItem = CHECKBOX_MAP.find((item) => item.id === checkbox.id);
    if (mappedItem) {
      // Use stored value, fall back to DEFAULT_SETTINGS
      checkbox.checked =
        settings[mappedItem.key] ?? DEFAULT_SETTINGS[mappedItem.key];
    }
  });
}

/**
 * Saves a single setting to storage and notifies content scripts.
 * @param key The StorageKey to save.
 * @param value The boolean value to save.
 */
async function saveSetting(
  key: keyof ExtensionSettings,
  value: boolean
): Promise<void> {
  await browser.runtime.sendMessage({
    type: "SAVE_SETTINGS",
    payload: {
      [key]: value,
    },
  });
  console.log(`[YSA-POPUP] Setting ${key} updated to: ${value}`);
}

/**
 * Handles "Select All" and "Unselect All" button clicks for blocking options.
 * @param selectAll If true, selects all relevant checkboxes; if false, unselects all.
 */
async function handleControlButtons(selectAll: boolean): Promise<void> {
  const settingsToSave: Partial<ExtensionSettings> = {};

  allCheckboxes.forEach((checkbox) => {
    checkbox.checked = selectAll;
    const mappedItem = CHECKBOX_MAP.find((item) => item.id === checkbox.id);
    if (mappedItem) {
      (settingsToSave as any)[mappedItem.key] = selectAll;
    }
  });

  await browser.runtime.sendMessage({
    type: "SAVE_SETTINGS",
    payload: settingsToSave,
  });
  console.log(`[YSA-POPUP] ${selectAll ? "Selected" : "Unselected"} all blocking options.`);
  // No need to call loadAndApplySettings here, the background script will relay changes
  // and the content script will handle. The UI is already updated by direct checkbox assignment.
}

/**
 * Resets all settings to their default values.
 */
async function handleResetToDefault(): Promise<void> {
  const settingsToSave: Partial<ExtensionSettings> = {};

  allCheckboxes.forEach((checkbox) => {
    const mappedItem = CHECKBOX_MAP.find((item) => item.id === checkbox.id);
    if (mappedItem) {
      checkbox.checked = DEFAULT_SETTINGS[mappedItem.key];
      (settingsToSave as any)[mappedItem.key] =
        DEFAULT_SETTINGS[mappedItem.key];
    }
  });

  await browser.runtime.sendMessage({
    type: "SAVE_SETTINGS",
    payload: settingsToSave,
  });
  console.log("[YSA-POPUP] Settings reset to default.");
  // No need to call loadAndApplySettings here
}
