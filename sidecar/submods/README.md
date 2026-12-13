# Vortex submods (launcher-side, Minecraft 1.8.9)

One file per submod. Each one changes something the launcher controls: `options.txt`, JVM arguments,
game arguments, the game process, or the game's log output. Nothing here runs inside the game itself.

## Hooking it into launcher.js

```js
const submods = require('./submods');

// 1. Before spawning the game
const prep = await submods.prepare({
  config,                         // launcher config containing { submods: { id: { enabled, settings } } }
  gameDir,                        // folder that holds options.txt
  account: { name: profile.name },
  mcVersion: '1.8.9',
  notify: (n) => systemIntegration.notify(n),   // optional: { title, body, sound }
  emit: (type, payload) => sendToUi(type, payload),   // optional
});
jvmArgs = submods.mergeJvmArgs([...baseJvmArgs, ...prep.jvmArgs]);
gameArgs = submods.mergeGameArgs([...baseGameArgs, ...prep.gameArgs]);
prep.warnings.forEach((w) => sendToUi('submod:warning', { message: w }));

// 2. Right after spawn (wires stdout/stderr and cleanup for you)
const runtime = submods.start({ config, gameDir, account, mcVersion: '1.8.9', notify, emit, child });

// 3. For the settings UI
submods.list(config);             // metadata, setting schemas and current values for all submods
submods.resolveConfig(config);    // validated config you can save back
```

If your launcher already reads the game's output line by line, skip `child` and call `runtime.feed(line)` instead.
`runtime.bus` emits `connect`, `singleplayer`, `leave`, `chat`, `exit`, so `discordRPC.js` can show the current server:
`runtime.bus.on('connect', ({ address }) => rpc.setServer(address))`.

## What is in the folder

| Group | Submods |
| --- | --- |
| PvP | `pvpStats`, `keybinds`, `viewBobbing` |
| HUD | `hudOptions`, `sessionTracker`, `mentionNotifier` |
| Utility | `fullbright`, `fovChanger`, `zoom`, `windowMode`, `quickConnect`, `screenshotHelper` |
| Visual | `graphicsTweaks`, `chatCustomizer`, `skinLayers` |
| Performance | `fpsBoost`, `ramAllocator`, `jvmTuner`, `processPriority` |

Files starting with `_` are internals (`_base` defines the submod shape, `_optionsFile` patches options.txt,
`_logStream` parses the game log, `_keys` has the LWJGL key codes, `_store` saves JSON).

## How options.txt is handled

- A one-time backup is written to `options.txt.vortex-backup`.
- Only the keys a submod manages are touched; everything else is left exactly as it was.
- Turning a submod off restores the value the key had before Vortex first changed it. If the player changed that
  value in game since, it is left alone.
- Where two submods set the same key, the higher `priority` wins (FPS Boost is 150, the rest are 100).

## Adding a submod

Copy a small one such as `fovChanger.js`, change the `id`, `settings` and `apply()`, then add one `require` line to
the list in `index.js`. Return `{ options, jvmArgs, gameArgs, warnings }` from `apply()`, and/or return a stop function
from `start()` for things that watch the game while it runs.

## Limits to know about

- A launcher cannot draw inside the game. HUD overlays such as an FPS counter, CPS, keystrokes, armor status, combo
  or reach display, hitboxes, toggle sprint, waypoints and a crosshair editor need an in-game Forge mod (or a separate
  overlay window).
- `zoom` only works with OptiFine in the mods folder.
- Vanilla 1.8.9 logs nothing when you leave a multiplayer server for the main menu, so per-server time in
  `sessionTracker` runs until you join somewhere else, open a world, or quit.
- `pvpStats` reads vanilla death messages. Servers with custom messages need the custom regex settings.
- Submods refuse to run on other Minecraft versions (they check `mcVersion`), because option formats differ.
