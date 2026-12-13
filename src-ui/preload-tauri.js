(function () {
  'use strict';
  const MAX_WAIT = 3000;
  const POLL = 50;
  const CALL_TIMEOUT = 20000;
  const RETRY_DELAY = 200;

  function findInvoke() {
    if (window.__TAURI__?.core?.invoke) return (c, a) => window.__TAURI__.core.invoke(c, a);
    if (window.__TAURI__?.invoke) return (c, a) => window.__TAURI__.invoke(c, a);
    if (window.__TAURI_INTERNALS__?.invoke) return (c, a) => window.__TAURI_INTERNALS__.invoke(c, a);
    return null;
  }

  function findListen() {
    if (window.__TAURI__?.event?.listen) return (e, cb) => window.__TAURI__.event.listen(e, cb);
    if (window.__TAURI_INTERNALS__?.listen) return (e, cb) => window.__TAURI_INTERNALS__.listen(e, cb);
    return null;
  }

  // Extract error message from ANY format (string, Error, object, null)
  function extractError(err) {
    if (err === null || err === undefined) return 'Unknown error';
    if (typeof err === 'string') return err;
    if (typeof err === 'object') {
      if (err.message) return String(err.message);
      if (err.error) return String(err.error);
      try { return JSON.stringify(err); } catch (e) { return String(err); }
    }
    return String(err);
  }

  function install(invoke, listen) {
    // Retry-capable call — waits for sidecar to become available
    async function call(method, params) {
      const start = Date.now();
      let lastError = null;
      while (Date.now() - start < CALL_TIMEOUT) {
        try {
          return await invoke('sidecar_call', { method, params: params || {} });
        } catch (err) {
          const msg = extractError(err);
          lastError = msg;
          console.warn('[Vortex] Call ' + method + ' failed: ' + msg + ' (retrying...)');
          // Only retry on "not ready" style errors
          if (/sidecar not running|not available|connection closed|channel closed|not started/i.test(msg)) {
            await new Promise(r => setTimeout(r, RETRY_DELAY));
            continue;
          }
          throw new Error(msg);
        }
      }
      throw new Error('Backend timeout after ' + CALL_TIMEOUT + 'ms for ' + method + ': ' + (lastError || 'no response'));
    }

    const sub = async (event, cb) => {
      if (!listen) return () => {};
      return await listen(event, (e) => cb(e.payload));
    };

    window.vortex = {
      _debug: { hasInvoke: !!invoke, hasListen: !!listen },
      window: { toggleDevtools: () => invoke('toggle_devtools'), minimize: () => invoke('window_minimize'), maximize: () => invoke('window_maximize') },
      auth: {
        start: () => call('auth:start'),
        poll: () => call('auth:poll'),
        cancel: () => call('auth:cancel'),
        trySilent: () => call('auth:trySilent'),
        state: () => call('auth:state'),
        logout: (uuid) => call('auth:logout', { uuid }),
        switchAccount: (uuid) => call('auth:switchAccount', { uuid }),
      },
      settings: { get: () => call('settings:get'), set: (updates) => call('settings:set', { updates }) },
      profiles: { list: () => call('profiles:list'), setActive: (id) => call('profiles:setActive', { id }), active: () => call('profiles:active'), create: (profile) => call('profiles:create', profile), import: (profile) => call('profiles:import', profile), update: (id, updates) => call('profiles:update', { id, updates }), delete: (id) => call('profiles:delete', { id }) },
      versions: { recent: () => call('versions:recent') },
      mods: { list: () => call('mods:list'), toggle: (slug, enabled) => call('mods:toggle', { slug, enabled }), installAll: () => call('mods:installAll'), onProgress: (cb) => sub('mods:progress', cb) },
      submods: { list: () => call('submods:list'), save: (config) => call('submods:save', { config }), reset: () => call('submods:reset') },
      launch: {
        game: (server) => call('launch:game', { server }),
        onStatus: (cb) => sub('launch:status', cb),
        onProgress: (cb) => sub('launch:progress', cb),
        onExit: (cb) => sub('launch:exit', cb),
      },
      system: { openFolder: (path) => call('system:openFolder', { path }), openUrl: (url) => call('system:openUrl', { url }), openScreenshots: () => call('system:openScreenshots'), openScreenshot: (name) => call('system:openScreenshot', { name }), openDataFolder: () => call('system:openDataFolder'), listScreenshots: () => call('system:listScreenshots'), listDiagnosticFiles: () => call('system:listDiagnosticFiles'), readDiagnosticFile: (path) => call('system:readDiagnosticFile', { path }) },
      // Diagnostic helper
      _diagnose: async () => {
        const results = {};
        const methods = ['auth:state', 'settings:get', 'profiles:list'];
        for (const m of methods) {
          try {
            const t0 = Date.now();
            const r = await invoke('sidecar_call', { method: m, params: {} });
            results[m] = { ok: true, ms: Date.now() - t0, result: r };
          } catch (e) {
            results[m] = { ok: false, error: extractError(e) };
          }
        }
        return results;
      },
    };

    console.log('[Vortex] preload installed.');
    document.dispatchEvent(new CustomEvent('vortex:ready'));
  }

  function tryInstall() {
    const invoke = findInvoke();
    if (invoke) { install(invoke, findListen()); return true; }
    return false;
  }

  if (tryInstall()) return;
  const start = Date.now();
  const timer = setInterval(() => {
    if (tryInstall()) { clearInterval(timer); return; }
    if (Date.now() - start > MAX_WAIT) {
      clearInterval(timer);
      window.vortex = { _error: '__TAURI__ not available', _debug: { hasInvoke: false, hasListen: false } };
      document.dispatchEvent(new CustomEvent('vortex:ready'));
    }
  }, POLL);
})();
