/**
 * @fileoverview Shared types and constants for the extension.
 */

/**
 * Interface for messages sent between different parts of the extension.
 * `SET_STORAGE` is removed as a specific message type because the content script
 * will now always read from storage on its own initialization.
 */
export interface ExtensionMessage {
  type: "UPDATE_SETTINGS";
  payload: Partial<ExtensionSettings>;
}

/**
 * Interface for messages sent from the popup/options page to the background script
 * to request a save operation.
 */
export interface PopupMessage {
  type: "SAVE_SETTINGS";
  payload: Partial<ExtensionSettings>;
}

/**
 * Interface for extension settings stored in local storage.
 */
export interface ExtensionSettings {
  blockShortsSections: boolean;
  blockShortsVideos: boolean;
  redirectShorts: boolean;
  hideShortsUIElements: boolean;
  blockMobileShortsUI: boolean;
  debugMode: boolean;
}

/**
 * Constants for local storage keys.
 */
export const StorageKeys = {
  BLOCK_SHORTS_SECTIONS: "blockShortsSections",
  BLOCK_SHORTS_VIDEOS: "blockShortsVideos",
  REDIRECT_SHORTS: "redirectShorts",
  HIDE_SHORTS_UI_ELEMENTS: "hideShortsUIElements",
  BLOCK_MOBILE_SHORTS_UI: "blockMobileShortsUI",
} as const;
