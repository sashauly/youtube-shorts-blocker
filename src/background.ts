/**
 * @fileoverview Background script for the YouTube Shorts & Ad Blocker extension.
 * Manages extension state, unique ID generation, and communication with content scripts.
 */

import browser from "webextension-polyfill";
import { ExtensionMessage, PopupMessage } from "./types";

// --- Configuration ---
const YOUTUBE_URL_PATTERN = "*://*.youtube.com/*";

function debugLog(level: "log" | "warn" | "error", ...args: any[]): void {
  const prefix = "[YSA-BG]";
  switch (level) {
    case "log":
    default:
      console.log(prefix, ...args);
      break;
  }
}

// --- Message Listener for Inter-Script Communication ---
browser.runtime.onMessage.addListener(
  async (message: PopupMessage | ExtensionMessage, _sender) => {
    if (message.type === "SAVE_SETTINGS") {
      const settingsToSave = message.payload;
      try {
        await browser.storage.local.set(settingsToSave);
        debugLog("log", "Settings saved:", settingsToSave);

        const youtubeTabs = await browser.tabs.query({
          url: YOUTUBE_URL_PATTERN,
        });

        const sendMessagePromises = youtubeTabs.map((tab) => {
          if (tab.id) {
            return browser.tabs
              .sendMessage(tab.id, {
                type: "UPDATE_SETTINGS",
                payload: settingsToSave,
              })
              .catch((error) => {
                if (!error.message.includes("Could not establish connection")) {
                  console.warn(
                    `Error relaying settings to tab ${tab.id}:`,
                    error.message
                  );
                }
              });
          }
          return Promise.resolve();
        });

        await Promise.allSettled(sendMessagePromises);
        debugLog(
          "log",
          `Relayed settings update to ${youtubeTabs.length} YouTube tabs.`
        );
      } catch (error) {
        console.error("Error saving or relaying settings:", error);
      }
    }
  }
);
