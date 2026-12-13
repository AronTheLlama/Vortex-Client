'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const fetch = require('node-fetch');
const { Client } = require('minecraft-launcher-core');
const submods = require('./submods');
const discord = require('./discordRPC');
const legacyAgent = require('./vortexLegacyAgent');
const javaRuntime = require('./javaRuntime');

let activeChild = null;

function parseArgs(value) {
  const args = [];
  const input = String(value || '');
  const pattern = /"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|(\S+)/g;
  let match;
  while ((match = pattern.exec(input))) {
    const arg = (match[1] ?? match[2] ?? match[3]).replace(/\\(["'\\])/g, '$1');
    if (arg.includes('\0')) throw new Error('JVM arguments cannot contain null bytes');
    args.push(arg);
  }
  return args;
}

async function getJson(url, label) {
  const response = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'VortexClient/1.0.0' } });
  if (!response.ok) throw new Error(`${label} request failed (HTTP ${response.status})`);
  return response.json();
}

function runInstaller(javaPath, installer, gameDir, minecraftVersion, loaderVersion) {
  return new Promise((resolve, reject) => {
    const child = spawn(javaPath, [
      '-jar', installer, 'client', '-dir', gameDir,
      '-mcversion', minecraftVersion, '-loader', loaderVersion, '-noprofile',
    ], { cwd: gameDir, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    const collect = (chunk) => { output = (output + chunk.toString()).slice(-12000); };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.once('error', (error) => reject(new Error(`Could not run Java to install Fabric: ${error.message}`)));
    child.once('close', (code) => {
      if (code === 0) resolve(output);
      else reject(new Error(`Fabric installation failed (exit ${code}): ${output.trim().slice(-1800) || 'no installer output'}`));
    });
  });
}

async function ensureFabric(gameDir, minecraftVersion, javaPath, emit) {
  emit('launch:status', 'Checking Fabric loader…');
  const [loaders, installers] = await Promise.all([
    getJson(`https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(minecraftVersion)}`, 'Fabric loader'),
    getJson('https://meta.fabricmc.net/v2/versions/installer', 'Fabric installer'),
  ]);
  const loader = loaders.find((entry) => entry.loader && entry.loader.stable) || loaders[0];
  const installerVersion = installers.find((entry) => entry.stable) || installers[0];
  if (!loader?.loader?.version || !installerVersion?.version) {
    throw new Error(`Fabric does not provide a loader for Minecraft ${minecraftVersion}`);
  }

  const customVersion = `fabric-loader-${loader.loader.version}-${minecraftVersion}`;
  const versionJson = path.join(gameDir, 'versions', customVersion, `${customVersion}.json`);
  if (fs.existsSync(versionJson)) return customVersion;

  const cacheDir = path.join(os.homedir(), '.vortex-client', 'cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  const installerPath = path.join(cacheDir, `fabric-installer-${installerVersion.version}.jar`);
  if (!fs.existsSync(installerPath)) {
    emit('launch:status', 'Downloading Fabric installer…');
    const response = await fetch(`https://maven.fabricmc.net/net/fabricmc/fabric-installer/${installerVersion.version}/fabric-installer-${installerVersion.version}.jar`, {
      headers: { 'User-Agent': 'VortexClient/1.0.0' },
    });
    if (!response.ok) throw new Error(`Fabric installer download failed (HTTP ${response.status})`);
    const bytes = await response.buffer();
    fs.writeFileSync(installerPath, bytes);
  }

  emit('launch:status', 'Installing Fabric loader…');
  await runInstaller(javaPath, installerPath, gameDir, minecraftVersion, loader.loader.version);
  if (!fs.existsSync(versionJson)) throw new Error(`Fabric installer finished without creating ${customVersion}`);
  return customVersion;
}

function fabricSupportsVersion(version) {
  // The bundled Fabric client and curated mods currently target 1.20.4.
  // Other versions launch as clean vanilla profiles.
  return String(version) === '1.20.4';
}

function parseResolution(value) {
  const match = /^(\d{3,5})\s*x\s*(\d{3,5})$/i.exec(String(value || ''));
  return match ? { width: Number(match[1]), height: Number(match[2]) } : null;
}

function parseServerAddress(value) {
  let address = String(value || '').trim();
  address = address.replace(/^(?:minecraft|https?):\/\//i, '');
  if (address.includes('/') || address.includes('?') || address.includes('#') || /\s/.test(address)) return null;
  let host, port;
  const ipv6 = /^\[([0-9a-f:]+)\](?::(\d{1,5}))?$/i.exec(address);
  if (ipv6) {
    host = `[${ipv6[1]}]`;
    port = ipv6[2];
  } else {
    const match = /^([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)(?::(\d{1,5}))?$/i.exec(address);
    if (!match) return null;
    host = match[1];
    port = match[2];
    if (host.length > 253 || host.split('.').some((part) => !part || part.length > 63 || part.startsWith('-') || part.endsWith('-'))) return null;
  }
  if (port && (Number(port) < 1 || Number(port) > 65535)) return null;
  return { host, port: port ? Number(port) : null, identifier: port ? `${host}:${port}` : host };
}

async function launch(gameDir, authorization, profile, rawSubmodConfig, emit, settings = {}, serverAddress = null) {
  if (activeChild && activeChild.exitCode === null && !activeChild.killed) {
    throw new Error('Minecraft is already running');
  }
  if (!authorization?.access_token || !authorization?.uuid || !authorization?.name) {
    throw new Error('Microsoft account is missing the Minecraft authentication data required to launch');
  }
  const minecraftVersion = String(profile?.version || '1.20.4');
  const javaPath = await javaRuntime.resolve(gameDir, minecraftVersion, settings, profile, emit);
  const maxMemory = Math.max(1, Number(settings.maxRam) || Number(profile?.ramGb) || 4);
  const minMemory = Math.min(maxMemory, Math.max(1, Number(settings.minRam) || 2));
  const resolution = parseResolution(settings.resolution);

  fs.mkdirSync(gameDir, { recursive: true });
  let customVersion = null;
  if (fabricSupportsVersion(minecraftVersion)) {
    customVersion = await ensureFabric(gameDir, minecraftVersion, javaPath, emit);
  } else {
    emit('launch:status', `Starting Minecraft ${minecraftVersion} with its vanilla client.`);
  }

  emit('launch:status', 'Preparing performance settings…');
  const prepared = await submods.prepare({
    config: submods.resolveConfig(rawSubmodConfig),
    gameDir,
    account: { name: authorization.name, uuid: authorization.uuid },
    mcVersion: minecraftVersion,
    emit,
  });
  for (const warning of prepared.warnings) emit('launch:log', `Warning: ${warning}`);

  let quickPlay;
  const customLaunchArgs = [...prepared.gameArgs];
  if (serverAddress) {
    const server = parseServerAddress(serverAddress);
    if (!server) throw new Error('Invalid server address. Enter a hostname, hostname:port, or bracketed IPv6 address such as [::1]:25565.');
    const versionParts = minecraftVersion.split('.').map(Number);
    const supportsQuickPlay = versionParts[0] > 1 || (versionParts[0] === 1 && versionParts[1] >= 20);
    if (supportsQuickPlay) {
      quickPlay = { type: 'multiplayer', identifier: server.identifier };
    } else {
      for (let i = customLaunchArgs.length - 1; i >= 0; i--) {
        if (customLaunchArgs[i] === '--server' || customLaunchArgs[i] === '--port') customLaunchArgs.splice(i, 2);
      }
      customLaunchArgs.push('--server', server.host);
      if (server.port) customLaunchArgs.push('--port', String(server.port));
    }
  }

  const client = new Client();
  // Preserve the OS termination signal, which minecraft-launcher-core drops.
  client.startMinecraft = (launchArguments) => {
    const child = spawn(javaPath, launchArguments, { cwd: gameDir, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout?.on('data', (data) => client.emit('data', data.toString('utf8')));
    child.stderr?.on('data', (data) => client.emit('data', data.toString('utf8')));
    child.once('error', (error) => client.emit('data', `[Vortex] Java process error: ${error.message}`));
    child.once('close', (code, signal) => client.emit('close', code, signal));
    return child;
  };
  let lastDebug = '';
  let closeCode = null;
  let closeSignal = null;
  client.on('debug', (line) => {
    lastDebug = String(line).replace(/(--(?:accessToken|session|auth_access_token))\s+\S+/gi, '$1 <redacted>');
    emit('launch:log', lastDebug);
  });
  client.on('progress', (progress) => emit('launch:progress', progress));
  client.on('download-status', (progress) => emit('launch:download', progress));
  client.on('close', (code, signal) => {
    closeCode = code;
    closeSignal = signal || null;
    emit('launch:exit', { code, signal: closeSignal });
    if (activeChild) activeChild = null;
    discord.setIdle(authorization.name);
  });
  client.on('data', (line) => emit('launch:log', sanitizeGameLog(line)));

  emit('launch:status', 'Downloading game files and starting Minecraft…');
  const customArgs = [
    ...parseArgs(settings.jvmArgs),
    ...parseArgs(profile?.extraJvmFlags),
    ...prepared.jvmArgs,
  ];
  if (minecraftVersion === '1.8.9') {
    const agentPath = path.join(gameDir, 'cache', 'vortex-legacy-agent.jar');
    fs.mkdirSync(path.dirname(agentPath), { recursive: true });
    const agentBytes = Buffer.from(legacyAgent, 'base64');
    if (!fs.existsSync(agentPath) || fs.statSync(agentPath).size !== agentBytes.length) fs.writeFileSync(agentPath, agentBytes);
    customArgs.push(`-javaagent:${agentPath}=${authorization.name}`);
    emit('launch:status', 'Starting the client-side Vortex name badge…');
  }
  customLaunchArgs.push(...parseArgs(profile?.extraGameArgs));
  // minecraft-launcher-core expands `window` into --width/--height. The
  // Window Mode submod and user-supplied game args can add the same options,
  // but Minecraft 1.8.9 rejects repeated values with exit code 1. When a
  // launcher resolution is set, let it take precedence over those args.
  if (resolution) {
    for (let i = 0; i < customLaunchArgs.length; i++) {
      if (customLaunchArgs[i] === '--width' || customLaunchArgs[i] === '--height') {
        customLaunchArgs.splice(i, Math.min(2, customLaunchArgs.length - i));
        i--;
      }
    }
  }
  const previousDriPrime = process.env.DRI_PRIME;
  if (settings.gpuMode === 'discrete') process.env.DRI_PRIME = '1';
  else if (settings.gpuMode === 'integrated') process.env.DRI_PRIME = '0';
  let child;
  try {
    child = await client.launch({
      authorization,
      root: gameDir,
      version: customVersion
        ? { number: minecraftVersion, type: 'release', custom: customVersion }
        : { number: minecraftVersion, type: 'release' },
      memory: { min: `${minMemory}G`, max: `${maxMemory}G` },
      javaPath,
      customArgs,
      customLaunchArgs,
      quickPlay,
      window: resolution || undefined,
      overrides: { gameDirectory: gameDir, cwd: gameDir, detached: true },
    });
  } finally {
    if (previousDriPrime === undefined) delete process.env.DRI_PRIME;
    else process.env.DRI_PRIME = previousDriPrime;
  }

  if (!child) throw new Error(lastDebug || `Minecraft could not start${closeCode !== null ? ` (exit ${closeCode})` : closeSignal ? ` (signal ${closeSignal})` : ''}`);
  if (child.exitCode === null && !child.killed) activeChild = child;
  discord.setPlaying(null, authorization.name);
  const runtime = submods.start({
    config: submods.resolveConfig(rawSubmodConfig), gameDir,
    account: { name: authorization.name, uuid: authorization.uuid },
    mcVersion: minecraftVersion, emit, child,
  });
  runtime.bus.on('connect', ({ address }) => discord.setServer(address, authorization.name));
  runtime.bus.on('singleplayer', () => discord.setSingleplayer(authorization.name));
  runtime.bus.on('leave', () => discord.setPlaying(null, authorization.name));
  if (child.pid && settings.processPriority === 'background') {
    try { os.setPriority(child.pid, os.constants.priority.PRIORITY_LOW); }
    catch (error) { emit('launch:log', `Process priority could not be lowered: ${error.message}`); }
  }

  emit('launch:status', 'Minecraft started');
  return child;
}

function sanitizeGameLog(value) {
  return String(value)
    .replace(/\(Session ID is token:[^\r\n)]*\)?/gi, '(Session ID is token:<redacted>)')
    .replace(/((?:--)?(?:access[_-]?token|refresh[_-]?token|client[_-]?token|auth_access_token|session)\s*[:= ]\s*)[^\s,;]+/gi, '$1<redacted>')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '<IP address>')
    .replace(/\b(?:[a-f0-9]{1,4}:){2,7}[a-f0-9]{0,4}\b/gi, '<IP address>');
}

module.exports = { launch, parseServerAddress, fabricSupportsVersion };
