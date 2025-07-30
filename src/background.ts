/**
 * @fileoverview Background script for the YouTube Shorts & Ad Blocker extension.
 * Manages extension state, unique ID generation, and communication with content scripts.
 */

import browser from "webextension-polyfill";
import {
  ExtensionMessage,
  PopupMessage,
} from "./types";

// --- Message Listener for Inter-Script Communication ---
browser.runtime.onMessage.addListener(
  async (message: PopupMessage | ExtensionMessage, _sender) => {
    if (message.type === "SAVE_SETTINGS") {
      const settingsToSave = message.payload;
      try {
        await browser.storage.local.set(settingsToSave);
        console.log("Settings saved:", settingsToSave);

        // Relay updated settings to active content scripts
        const tabs = await browser.tabs.query({
          active: true,
          currentWindow: true,
        });
        if (tabs[0]?.id) {
          await browser.tabs.sendMessage(tabs[0].id, {
            type: "UPDATE_SETTINGS",
            payload: settingsToSave,
          });
          console.log(`Relayed settings update to tab ${tabs[0].id}`);
        }
      } catch (error) {
        console.error("Error saving or relaying settings:", error);
      }
    }
  },
);
