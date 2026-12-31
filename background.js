// background.js - Spabot Background Service

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request && request.action === "open_options") {
    const optionsPrefix = chrome.runtime.getURL("options.html");
    if (typeof request.url === "string" && request.url.startsWith(optionsPrefix)) {
      chrome.tabs.create({ url: request.url }, (tab) => {
        if (chrome.runtime.lastError) {
          sendResponse({ success: false, error: chrome.runtime.lastError.message });
          return;
        }
        sendResponse({ success: true, tabId: tab ? tab.id : null });
      });
    } else {
      chrome.runtime.openOptionsPage(() => {
        if (chrome.runtime.lastError) {
          sendResponse({ success: false, error: chrome.runtime.lastError.message });
          return;
        }
        sendResponse({ success: true });
      });
    }
    return true; // Keep message channel open for async response
  }
});
