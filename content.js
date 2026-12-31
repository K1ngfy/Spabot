// content.js - Spabot Core Logic

const LOG_PREFIX = '[Spabot]';
function log(...args) {
  console.log(LOG_PREFIX, ...args);
}

// Platform detection: 'elk' (Kibana Discover) | 'splunk' (Splunk Search view) | null
// Splunk Search URLs follow /[<prefix>/][<locale>/]app/<app_name>/search (optional trailing slash).
// Using an exact view-name match avoids matching other pages inside the "search" app
// (e.g. /en-US/app/search/dashboards, /reports, /alerts, /datasets), manager pages
// (e.g. /en-US/manager/search/..., /saved/searches), or views prefixed with "search"
// (e.g. /en-US/app/splunk_monitoring_console/search_activity_deployment).
const ELK_DISCOVER_PATH_RE = /(?:^|\/)app\/discover(?:\/|$)/;
const SPLUNK_SEARCH_PATH_RE = /(?:^|\/)app\/[^/]+\/search\/?$/;

function detectPlatform(pathname = location.pathname) {
  if (ELK_DISCOVER_PATH_RE.test(pathname)) return 'elk';
  if (SPLUNK_SEARCH_PATH_RE.test(pathname)) return 'splunk';
  return null;
}
const PLATFORM = detectPlatform();
window.SPABOT_PLATFORM = PLATFORM;

// Search bar selectors per platform
const PLATFORM_SELECTORS = {
  splunk: [
    '.ace_editor',                // Common Splunk ACE Editor
    '.splunk-search-bar-input',   // Generic container
    '.search-query-control',      // Older versions
    'textarea[name="q"]'          // Fallback
  ],
  elk: [
    'textarea[data-test-subj="queryInput"]',       // Official Kibana test locator (7.x/8.x classic)
    '.kbnQueryBar textarea',                       // Query bar container fallback
    'div[data-test-subj="kbnQueryBar"] textarea',  // Container test-subj fallback
    '[data-test-subj="globalQueryBar"] textarea',  // Monaco inputarea (8.x+/9.x ES|QL editor)
    '.kibanaCodeEditor textarea',                  // Monaco code editor wrapper fallback
    '[data-test-subj="ESQLEditor"] textarea'       // ES|QL editor container fallback
  ]
};

let observer = null;
let mutationCheckTimer = null;
let heartbeatTimer = null;
let greetingTimer = null;
let bubbleTimer = null;
let resizeHandler = null;
let inputCleanup = null;
let isBotInjected = false;
let settingsLoaded = false;
let currentInputEl = null;
let currentSkin = 'default';
let currentBubble = 'default';
let isQuietMode = false;
let platformEnabled = true;

// Per-platform on/off switch stored in spabot_settings.
const PLATFORM_SETTING_KEY = PLATFORM === 'elk' ? 'kibanaEnabled' : 'splunkEnabled';

function isPlatformEnabled(settings) {
  return settings[PLATFORM_SETTING_KEY] !== false;
}

function init() {
  // Not a Splunk search / Kibana Discover page: bail out early (no DOM work).
  if (!PLATFORM) return;
  log('Initializing...', PLATFORM);
  watchSettings();
  // Load settings BEFORE starting the observer or injecting so quietMode,
  // platformEnabled, skin, and bubble are always applied from the very start.
  loadSettings(() => {
    settingsLoaded = true;
    startObserver();
    attemptInjection();
  });
}

function loadSettings(callback) {
  if (chrome.storage && chrome.storage.local) {
    try {
      chrome.storage.local.get(['spabot_settings'], (result) => {
        if (chrome.runtime.lastError) {
          log('Error loading settings:', chrome.runtime.lastError.message);
        } else {
          const settings = (result && result.spabot_settings) || {};
          applySettings(settings);
        }
        if (callback) callback();
      });
    } catch (e) {
      log('Settings access exception:', e.message);
      if (callback) callback();
    }
  } else if (callback) {
    callback();
  }
}

function clearBubbleTimers() {
  if (greetingTimer) {
    clearTimeout(greetingTimer);
    greetingTimer = null;
  }
  if (bubbleTimer) {
    clearTimeout(bubbleTimer);
    bubbleTimer = null;
  }
}

function applySettings(settings) {
  isQuietMode = !!settings.quietMode;
  currentSkin = settings.skin || 'default';
  currentBubble = settings.bubble || 'default';
  platformEnabled = isPlatformEnabled(settings);
  if (isQuietMode) {
    clearBubbleTimers();
  }
  updateAppearance();
}

function watchSettings() {
  if (!chrome.storage || !chrome.storage.onChanged) return;
  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace !== 'local' || !changes.spabot_settings) return;
    const settings = changes.spabot_settings.newValue || {};
    const wasEnabled = platformEnabled;
    applySettings(settings);

    if (!settingsLoaded || platformEnabled === wasEnabled) return;
    if (platformEnabled) {
      attemptInjection();
    } else {
      removeBot();
    }
  });
}

function cleanupInjectionResources() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  clearBubbleTimers();
  if (resizeHandler) {
    window.removeEventListener('resize', resizeHandler);
    resizeHandler = null;
  }
  if (inputCleanup) {
    inputCleanup();
    inputCleanup = null;
  }
}

function removeBot() {
  cleanupInjectionResources();
  if (window.SpabotMenu && typeof window.SpabotMenu.destroy === 'function') {
    window.SpabotMenu.destroy();
  }
  const wrapper = document.querySelector('.spabot-wrapper');
  if (wrapper) wrapper.remove();
  const floatingBubble = document.querySelector('.spabot-speech-bubble-floating');
  if (floatingBubble) floatingBubble.remove();
  currentInputEl = null;
  isBotInjected = false;
}

function updateAppearance() {
  const wrapper = document.querySelector('.spabot-wrapper');
  const bubble = document.querySelector('.spabot-speech-bubble');

  if (wrapper) {
    // Reset and apply skin + quiet mode
    wrapper.className = 'spabot-wrapper';
    if (currentSkin !== 'default') {
      wrapper.classList.add(`spabot-skin-${currentSkin}`);
    }
    if (isQuietMode) {
      wrapper.classList.add('spabot-quiet');
    }
    // Shape skins use a different DOM: rebuild the icon when shape changes
    const shape = SKIN_ICON_BUILDERS[currentSkin] ? currentSkin : 'default';
    if (wrapper.dataset.shape !== shape) {
      wrapper.dataset.shape = shape;
      const oldIcon = wrapper.querySelector('.spabot-icon');
      if (oldIcon) oldIcon.remove();
      wrapper.insertBefore(buildIcon(currentSkin), wrapper.firstChild);
    }
  }

  if (bubble) {
    // Reset and apply bubble. When Quiet/Zen mode is enabled, force-hide any
    // currently visible bubble immediately.
    const isVisible = !isQuietMode && bubble.classList.contains('visible');
    const isFloating = bubble.classList.contains('spabot-speech-bubble-floating');
    bubble.className = 'spabot-speech-bubble';
    if (isFloating) bubble.classList.add('spabot-speech-bubble-floating');
    if (isVisible) bubble.classList.add('visible');

    if (currentBubble !== 'default') {
      bubble.classList.add(`spabot-bubble-${currentBubble}`);
    }
  }
}

function attemptInjection() {
  if (!settingsLoaded || !platformEnabled) return;
  if (detectPlatform() !== PLATFORM) {
    removeBot();
    return;
  }
  if (isBotInjected && document.querySelector('.spabot-wrapper')) {
    return;
  }
  // If wrapper disappeared (e.g. SPA rerender), reset stale resources before re-injecting
  if (isBotInjected && !document.querySelector('.spabot-wrapper')) {
    cleanupInjectionResources();
    isBotInjected = false;
  }
  if (document.querySelector('.spabot-wrapper')) {
    isBotInjected = true;
    return;
  }

  const searchContainer = findSearchContainer();
  if (searchContainer) {
    injectBot(searchContainer);
  }
}

function findSearchContainer() {
  const selectors = PLATFORM_SELECTORS[PLATFORM] || PLATFORM_SELECTORS.splunk;
  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (el) {
      // If it's the ACE editor itself, we want its parent wrapper usually
      if (el.classList.contains('ace_editor')) return el.parentElement;
      // Monaco hidden inputarea (Kibana 8.x+/9.x ES|QL editor):
      // anchor the bot to the stable outer code-editor wrapper, not Monaco's
      // internal overflow-guard (which gets re-rendered and clips overflow)
      if (el.classList.contains('inputarea')) {
        return el.closest('.kibanaCodeEditor')
          || el.closest('[data-test-subj="globalQueryBar"]')
          || el.parentElement;
      }
      return el.parentElement || el;
    }
  }
  return null;
}

function findInputElement(container) {
  // Try to find the actual textarea/input
  // 1. Inside ACE Editor
  const aceTextarea = container.querySelector('textarea.ace_text-input');
  if (aceTextarea) return aceTextarea;

  // 2. Generic textarea or input
  const genericInput = container.querySelector('textarea, input[type="text"]');
  if (genericInput) return genericInput;

  // 3. If the container itself is the input (unlikely but possible for fallback selector)
  if (container.tagName === 'TEXTAREA' || container.tagName === 'INPUT') {
    return container;
  }

  return null;
}

function startObserver() {
  if (observer) return;

  const checkDom = () => {
    mutationCheckTimer = null;
    if (detectPlatform() !== PLATFORM) {
      if (isBotInjected || document.querySelector('.spabot-wrapper')) {
        removeBot();
      }
      return;
    }
    if (!platformEnabled) return;
    // If we lost the bot (e.g. page rerender), try to inject again
    if (!document.querySelector('.spabot-wrapper')) {
      cleanupInjectionResources();
      isBotInjected = false;
      attemptInjection();
    }
  };

  observer = new MutationObserver(() => {
    if (mutationCheckTimer) return;
    mutationCheckTimer = setTimeout(checkDom, 150);
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
}

// Icon shape builders live in icon_shapes.js (shared with the options page
// preview): buildIcon(skin) / SKIN_ICON_BUILDERS.

function injectBot(container) {
  log('Target container found:', container);

  // Clean up any timers/listeners left behind by a previous injection
  cleanupInjectionResources();

  // Remove a bubble orphaned by a previous injection (e.g. Kibana re-render)
  const staleBubble = document.querySelector('.spabot-speech-bubble-floating');
  if (staleBubble) staleBubble.remove();

  // Ensure container has relative positioning for absolute child
  const style = window.getComputedStyle(container);
  if (style.position === 'static') {
    container.style.position = 'relative';
  }

  // Find the input element for listening
  const inputEl = findInputElement(container);
  if (!inputEl) {
    log('Could not find input element within container. Aborting injection.');
    return;
  }
  currentInputEl = inputEl;

  // Initialize Menu
  if (window.SpabotMenu) {
    window.SpabotMenu.init(inputEl);
  }

  // Create Wrapper
  const wrapper = document.createElement('div');
  wrapper.className = 'spabot-wrapper';
  if (currentSkin !== 'default') {
    wrapper.classList.add(`spabot-skin-${currentSkin}`);
  }
  if (isQuietMode) {
    wrapper.classList.add('spabot-quiet');
  }
  wrapper.title = 'Spabot - Click for options';

  // Create Icon: dispatch to a shape builder based on the active skin.
  // Shape skins (ufo/cat/astro/octo/...) build a completely different
  // DOM structure; other skins restyle the default capsule robot via CSS.
  const icon = buildIcon(currentSkin);
  wrapper.dataset.shape = SKIN_ICON_BUILDERS[currentSkin] ? currentSkin : 'default';

  // Assemble
  wrapper.appendChild(icon);

  // Inject
  container.appendChild(wrapper);
  isBotInjected = true;
  log('Bot injected successfully.');

  // Interaction: Click to toggle menu
  wrapper.addEventListener('click', (e) => {
    e.stopPropagation(); // Prevent closing immediately
    if (window.SpabotMenu) {
      const rect = wrapper.getBoundingClientRect();
      window.SpabotMenu.toggle(rect);
    }
  });

  // Interaction: Double click to show a mood bubble (disabled in Quiet/Zen mode)
  wrapper.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    if (!isQuietMode) {
      showRandomQuote();
    }
  });

  // Create Speech Bubble (Hidden by default)
  const speechBubble = document.createElement('div');
  speechBubble.className = 'spabot-speech-bubble';
  if (currentBubble !== 'default') {
    speechBubble.classList.add(`spabot-bubble-${currentBubble}`);
  }

  // Inner text container for safe overflow handling
  const speechBubbleText = document.createElement('div');
  speechBubbleText.className = 'spabot-speech-bubble-text';
  speechBubble.appendChild(speechBubbleText);

  // Kibana's Discover query bar spans the whole viewport and clips its own
  // children, so the bubble is hosted at body level with fixed positioning.
  const isFloatingBubble = PLATFORM === 'elk';
  if (isFloatingBubble) {
    speechBubble.classList.add('spabot-speech-bubble-floating');
    document.body.appendChild(speechBubble);
  } else {
    wrapper.appendChild(speechBubble);
  }

  const positionFloatingBubble = () => {
    if (!isFloatingBubble || !wrapper.isConnected) return;
    const rect = wrapper.getBoundingClientRect();
    // Keep the bubble inside the viewport: pin to the right edge and place
    // it just below the icon (Kibana's query bar sits at the top of the page).
    const right = Math.max(12, window.innerWidth - rect.right + 30);
    const top = Math.max(12, Math.min(rect.bottom + 14, window.innerHeight - 120));
    speechBubble.style.right = `${right}px`;
    speechBubble.style.top = `${top}px`;
  };

  if (isFloatingBubble) {
    resizeHandler = () => {
      if (speechBubble.classList.contains('visible')) positionFloatingBubble();
    };
    window.addEventListener('resize', resizeHandler);
  }

  // Close bubble on click
  speechBubble.addEventListener('click', (e) => {
    e.stopPropagation();
    hideBubble();
  });

  // --- Mood & Fun Logic ---
  let lastInputTime = Date.now();

  // Helper: Get Random Item from Array
  const getRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];

  // Helper: Get Random Quote
  const getRandomQuote = () => {
    if (!window.QUOTES_DB) return 'Hello World!';

    const db = window.QUOTES_DB;
    const categories = ['optimization_tips', 'secops', 'life', 'waiting', 'stock_market']
      .filter((c) => Array.isArray(db[c]) && db[c].length > 0);
    if (categories.length === 0) return 'Hello World!';

    const cat = getRandom(categories);
    let quote = getRandom(db[cat]);

    // Process placeholders
    if (quote.includes('[TIME_LEFT]')) {
      const now = new Date();
      const endOfDay = new Date(now);
      endOfDay.setHours(18, 0, 0, 0); // Assume 18:00 end of day
      let diff = endOfDay - now;
      if (diff < 0) diff = 0;
      const hours = Math.floor(diff / 1000 / 60 / 60);
      const mins = Math.floor((diff / 1000 / 60) % 60);
      quote = quote.replace('[TIME_LEFT]', `${hours}小时${mins}分`);
    }

    return quote;
  };

  const hideBubble = () => {
    if (bubbleTimer) {
      clearTimeout(bubbleTimer);
      bubbleTimer = null;
    }
    speechBubble.classList.remove('visible');
  };

  const showBubble = (text) => {
    // Hard guard: never show speech bubbles in Quiet/Zen mode or when detached
    if (isQuietMode || !wrapper.isConnected) return;

    speechBubbleText.innerText = text;
    positionFloatingBubble();
    speechBubble.classList.add('visible');

    // Auto hide
    if (bubbleTimer) clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => {
      hideBubble();
    }, 15000); // 15s display
  };

  const showRandomQuote = () => {
    if (isQuietMode) return;
    const quote = getRandomQuote();
    showBubble(quote);
  };

  // Periodic Check (Heartbeat)
  // Adjusted frequency: Check every 30s, 50% chance
  heartbeatTimer = setInterval(() => {
    if (detectPlatform() !== PLATFORM) {
      removeBot();
      return;
    }
    if (isQuietMode || !wrapper.isConnected) return;

    const now = Date.now();
    const idleTime = now - lastInputTime;

    // Only pop if idle for > 10s
    if (idleTime > 10000) {
      // 50% chance to pop
      if (Math.random() < 0.5) {
        showRandomQuote();
      }
    }
  }, 30 * 1000); // Check every 30 seconds for better engagement

  // Update input time
  const updateActivity = () => {
    lastInputTime = Date.now();
  };

  // Listen to events (and register cleanup for removeBot / re-injection)
  inputEl.addEventListener('input', updateActivity);
  inputEl.addEventListener('keyup', updateActivity);
  inputCleanup = () => {
    inputEl.removeEventListener('input', updateActivity);
    inputEl.removeEventListener('keyup', updateActivity);
  };

  // Initial Greeting
  if (!isQuietMode) {
    greetingTimer = setTimeout(() => {
      greetingTimer = null;
      if (!isQuietMode && wrapper.isConnected) {
        const greetings = PLATFORM === 'elk' ? [
          "Spabot online! Ready to explore your logs.",
          "Hi there! Let's write some ES|QL.",
          "System check complete. All systems go!",
          "Ready to dig into those logs?"
        ] : [
          "Spabot online! Ready to search.",
          "Hi there! Let's write some SPL.",
          "System check complete. All systems go!",
          "Ready to dig into those logs?"
        ];
        showBubble(greetings[Math.floor(Math.random() * greetings.length)]);
      }
    }, 2000);
  }
}

// Start execution
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
