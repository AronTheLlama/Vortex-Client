'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const fetch = require('node-fetch');

function versionParts(javaPath) {
  const result = spawnSync(javaPath, ['-version'], { encoding: 'utf8', timeout: 10000 });
  const output = `${result.stderr || ''}\n${result.stdout || ''}`;
  const match = /version\s+"(?:1\.)?([\d.]+)/i.exec(output);
  return match ? match[1].split('.').map(Number) : null;
}

function majorVersion(javaPath) {
  return versionParts(javaPath)?.[0] ?? null;
}

function java8Path() {
  const candidates = process.platform === 'linux'
    ? ['/usr/lib/jvm/java-8-openjdk/bin/java', '/usr/lib/jvm/java-8-openjdk-amd64/bin/java', '/usr/bin/java']
    : [];
  return candidates.find((file) => fs.existsSync(file) && majorVersion(file) === 8) || null;
}

function findInstalledJava(minimumMajor) {
  const home = os.homedir();
  const roots = [
    '/usr/lib/jvm',
    path.join(home, '.lunarclient', 'jre'),
    path.join(home, '.vscode', 'extensions'),
    path.join(home, '.minecraft', 'runtime'),
    path.join(home, 'Documents', 'curseforge', 'minecraft', 'Install', 'java'),
  ];
  const candidates = [];
  const visit = (directory, depth) => {
    if (depth > 5) return;
    const java = path.join(directory, 'bin', 'java');
    if (fs.existsSync(java)) candidates.push(java);
    let entries;
    try { entries = fs.readdirSync(directory, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) if (entry.isDirectory()) visit(path.join(directory, entry.name), depth + 1);
  };
  for (const root of roots) visit(root, 0);
  const usable = candidates.map((java) => ({ java, version: versionParts(java) }))
    .filter((candidate) => candidate.version && candidate.version[0] >= minimumMajor);
  usable.sort((a, b) => {
    for (let i = 0; i < Math.max(a.version.length, b.version.length); i++) {
      const difference = (b.version[i] || 0) - (a.version[i] || 0);
      if (difference) return difference;
    }
    return 0;
  });
  return usable[0]?.java || null;
}

function installManaged25(gameDir, emit) {
  const arch = process.arch === 'x64' ? 'x64' : process.arch === 'arm64' ? 'aarch64' : null;
  if (process.platform !== 'linux' || !arch) return Promise.reject(new Error('Automatic Java 25 setup is available for Linux x64 and ARM64. Install Java 25 and set its path in Settings → Java & Memory.'));
  const runtimeRoot = path.join(os.homedir(), '.vortex-client', 'runtimes');
  const finalDir = path.join(runtimeRoot, 'temurin-25');
  const java = path.join(finalDir, 'bin', 'java');
  if (fs.existsSync(java) && majorVersion(java) >= 25) return Promise.resolve(java);

  fs.mkdirSync(runtimeRoot, { recursive: true });
  const tempDir = path.join(runtimeRoot, `.temurin-25-${process.pid}-${Date.now()}`);
  fs.mkdirSync(tempDir, { recursive: true });
  const archive = path.join(tempDir, 'runtime.tar.gz');
  const extracted = path.join(tempDir, 'extracted');
  const metadataUrl = `https://api.adoptium.net/v3/assets/latest/25/hotspot?architecture=${arch}&image_type=jre&os=linux&vendor=eclipse`;

  return (async () => {
    try {
      emit('launch:status', 'Downloading Java 25 for Minecraft 26.x…');
      const metadataResponse = await fetch(metadataUrl, { timeout: 30000, headers: { Accept: 'application/json' } });
      if (!metadataResponse.ok) throw new Error(`Java 25 metadata request failed (HTTP ${metadataResponse.status})`);
      const metadata = await metadataResponse.json();
      const pkg = metadata[0]?.binary?.package;
      if (!pkg?.link || !/^[a-f0-9]{64}$/i.test(pkg.checksum || '')) throw new Error('Adoptium did not provide a verifiable Java 25 runtime package');

      const download = await fetch(pkg.link, { timeout: 10 * 60 * 1000, headers: { 'User-Agent': 'VortexClient/1.0.0' } });
      if (!download.ok) throw new Error(`Java 25 download failed (HTTP ${download.status})`);
      await new Promise((resolve, reject) => {
        const output = fs.createWriteStream(archive, { mode: 0o600 });
        output.once('finish', resolve); output.once('error', reject); download.body.once('error', reject);
        download.body.pipe(output);
      });
      const digest = crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
      if (digest.toLowerCase() !== pkg.checksum.toLowerCase()) throw new Error('Downloaded Java 25 checksum did not match Adoptium metadata');

      fs.mkdirSync(extracted, { recursive: true });
      const unpack = spawnSync('tar', ['-xzf', archive, '-C', extracted, '--no-same-owner', '--strip-components=1'], { encoding: 'utf8', timeout: 120000 });
      if (unpack.error || unpack.status !== 0) throw new Error(`Could not unpack Java 25: ${unpack.error?.message || unpack.stderr || 'tar failed'}`);
      const stagedJava = path.join(extracted, 'bin', 'java');
      if (!fs.existsSync(stagedJava) || majorVersion(stagedJava) < 25) throw new Error('Downloaded runtime is not a working Java 25 installation');

      fs.rmSync(finalDir, { recursive: true, force: true });
      fs.renameSync(extracted, finalDir);
      fs.chmodSync(java, 0o755);
      emit('launch:status', 'Java 25 is ready. Starting Minecraft…');
      return java;
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  })();
}

async function resolve(gameDir, version, settings, profile, emit) {
  const custom = String(settings.javaPath || '').trim();
  const minecraftVersion = String(version);
  if (/^26\./.test(minecraftVersion)) {
    if (custom) {
      const major = majorVersion(custom);
      if (major === null || major < 25) throw new Error(`Minecraft ${minecraftVersion} requires Java 25 or newer. The configured Java path reports ${major ? `Java ${major}` : 'an unknown version'}. Set a Java 25 path in Settings → Java & Memory, or clear that override to let Vortex install Java 25.`);
      return custom;
    }
    const installed = findInstalledJava(25);
    if (installed) return installed;
    return installManaged25(gameDir, emit);
  }
  if (custom) return custom;
  if (profile?.javaMode === 'java8') {
    const java = java8Path();
    if (java) return java;
    throw new Error('This profile is set to Java 8, but Java 8 was not found. Set a Java 8 path in Settings → Java & Memory.');
  }
  return 'java';
}

module.exports = { resolve, majorVersion };
