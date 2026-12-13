const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let BASE = null;
const KEY_FILE = () => path.join(BASE, '.keyfile');

const DEFAULTS = {
  maxRam: 4,
  minRam: 2,
  discordRpc: true,
  discordClientId: '1581379764135010508',
};

const DEFAULT_PROFILES = {
  'ranked-bedwars': { name: 'Ranked Bedwars', version: '1.20.4', ramGb: 4 },
  'classic-189': { name: '1.8.9 Classic PvP', version: '1.8.9', ramGb: 3, javaMode: 'java8', extraJvmFlags: '-XX:+UseG1GC' },
};

const file = (n) => path.join(BASE, n);

const read = (n, def) => {
  try {
    return { ...def, ...JSON.parse(fs.readFileSync(file(n), 'utf8')) };
  } catch (e) {
    return def;
  }
};

const write = (n, d) => fs.writeFileSync(file(n), JSON.stringify(d, null, 2));

function init(dir) {
  BASE = dir;
  fs.mkdirSync(BASE, { recursive: true });
  if (!fs.existsSync(file('settings.json'))) write('settings.json', DEFAULTS);
  if (!fs.existsSync(file('profiles.json'))) write('profiles.json', { profiles: DEFAULT_PROFILES, activeId: 'ranked-bedwars' });
  if (!fs.existsSync(file('accounts.json'))) write('accounts.json', { accounts: [], active: null });
  if (!fs.existsSync(file('submods.json'))) write('submods.json', { submods: {} });
  if (!fs.existsSync(file('friends.json'))) write('friends.json', { friends: [] });
  if (!fs.existsSync(path.join(BASE, 'refresh-tokens'))) fs.mkdirSync(path.join(BASE, 'refresh-tokens'), { recursive: true });
}

function getOrCreateKey() {
  const kf = KEY_FILE();
  if (fs.existsSync(kf)) return fs.readFileSync(kf);
  const key = crypto.randomBytes(32);
  fs.writeFileSync(kf, key, { mode: 0o600 });
  return key;
}

function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getOrCreateKey(), iv);
  const enc = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]);
}

function decrypt(buf) {
  try {
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const enc = buf.subarray(28);
    const d = crypto.createDecipheriv('aes-256-gcm', getOrCreateKey(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
  } catch (e) {
    return null;
  }
}

module.exports = {
  init,

  // Settings
  getSettings: () => read('settings.json', DEFAULTS),
  updateSettings: (u) => {
    const m = { ...read('settings.json', DEFAULTS), ...u };
    write('settings.json', m);
    return m;
  },

  // Profiles
  listProfiles: () => read('profiles.json', { profiles: {}, activeId: null }),
  getActiveProfile: () => {
    const a = read('profiles.json', { profiles: DEFAULT_PROFILES, activeId: 'ranked-bedwars' });
    return a.profiles[a.activeId] || a.profiles['ranked-bedwars'];
  },
  setActiveProfile: (id) => {
    const a = read('profiles.json', { profiles: DEFAULT_PROFILES, activeId: 'ranked-bedwars' });
    if (!a.profiles[id]) throw new Error('Profile does not exist');
    a.activeId = id;
    write('profiles.json', a);
    return a;
  },
  createProfile: (raw = {}) => {
    const a = read('profiles.json', { profiles: DEFAULT_PROFILES, activeId: 'ranked-bedwars' });
    const name = String(raw.name || '').trim().slice(0, 48);
    const version = String(raw.version || '').trim();
    if (!name) throw new Error('Enter a profile name');
    if (!/^\d+\.\d+(?:\.\d+)?$/.test(version)) throw new Error('Use a Minecraft version such as 1.20.4');
    const idBase = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'profile';
    let id = idBase, suffix = 2;
    while (a.profiles[id]) id = `${idBase}-${suffix++}`;
    const profile = {
      name, version,
      ramGb: Math.max(1, Math.min(64, Number(raw.ramGb) || 4)),
      extraJvmFlags: String(raw.extraJvmFlags || '').slice(0, 4096),
      extraGameArgs: String(raw.extraGameArgs || '').slice(0, 4096),
      playtimeMs: 0,
      createdAt: Date.now(),
    };
    a.profiles[id] = profile;
    write('profiles.json', a);
    return { id, profile, profiles: a.profiles };
  },
  importProfile: (raw = {}) => {
    const input = raw.profile && typeof raw.profile === 'object' ? raw.profile : raw;
    return module.exports.createProfile(input);
  },
  updateProfile: (id, updates = {}) => {
    const a = read('profiles.json', { profiles: DEFAULT_PROFILES, activeId: 'ranked-bedwars' });
    const current = a.profiles[id];
    if (!current) throw new Error('Profile does not exist');
    const next = { ...current };
    if (updates.name !== undefined) {
      const name = String(updates.name).trim().slice(0, 48);
      if (!name) throw new Error('Profile name cannot be empty');
      next.name = name;
    }
    if (updates.version !== undefined) {
      const version = String(updates.version).trim();
      if (!/^\d+\.\d+(?:\.\d+)?$/.test(version)) throw new Error('Use a Minecraft version such as 1.20.4');
      next.version = version;
    }
    if (updates.ramGb !== undefined) next.ramGb = Math.max(1, Math.min(64, Number(updates.ramGb) || 4));
    if (updates.extraJvmFlags !== undefined) next.extraJvmFlags = String(updates.extraJvmFlags).slice(0, 4096);
    if (updates.extraGameArgs !== undefined) next.extraGameArgs = String(updates.extraGameArgs).slice(0, 4096);
    a.profiles[id] = next;
    write('profiles.json', a);
    return { id, profile: next, profiles: a.profiles };
  },
  deleteProfile: (id) => {
    const a = read('profiles.json', { profiles: DEFAULT_PROFILES, activeId: 'ranked-bedwars' });
    if (!a.profiles[id]) throw new Error('Profile does not exist');
    if (Object.keys(a.profiles).length <= 1) throw new Error('Keep at least one profile');
    delete a.profiles[id];
    if (a.activeId === id) a.activeId = Object.keys(a.profiles)[0];
    write('profiles.json', a);
    return a;
  },
  addProfilePlaytime: (id, durationMs) => {
    const a = read('profiles.json', { profiles: DEFAULT_PROFILES, activeId: 'ranked-bedwars' });
    const profile = a.profiles[id];
    if (!profile) return null;
    profile.playtimeMs = Math.max(0, Number(profile.playtimeMs) || 0) + Math.max(0, Number(durationMs) || 0);
    profile.launchCount = (Number(profile.launchCount) || 0) + 1;
    write('profiles.json', a);
    return profile;
  },

  // Accounts
  listAccounts: () => read('accounts.json', { accounts: [], active: null }).accounts,
  addAccount: (acc) => {
    const d = read('accounts.json', { accounts: [], active: null });
    if (!d.accounts.find((x) => x.uuid === acc.uuid)) d.accounts.push(acc);
    write('accounts.json', d);
    return d;
  },
  setActiveAccount: (uuid) => {
    const d = read('accounts.json', { accounts: [], active: null });
    d.active = uuid;
    write('accounts.json', d);
    return d;
  },
  getActiveAccountUuid: () => read('accounts.json', { accounts: [], active: null }).active,

  // Refresh tokens
  saveRefreshToken: (uuid, token) =>
    fs.writeFileSync(path.join(BASE, 'refresh-tokens', uuid + '.enc'), encrypt(token)),
  loadRefreshToken: (uuid) => {
    const p = path.join(BASE, 'refresh-tokens', uuid + '.enc');
    return fs.existsSync(p) ? decrypt(fs.readFileSync(p)) : null;
  },
  clearRefreshToken: (uuid) => {
    const p = path.join(BASE, 'refresh-tokens', uuid + '.enc');
    if (fs.existsSync(p)) fs.unlinkSync(p);
  },
  listRefreshTokenUUIDs: () => {
    const d = path.join(BASE, 'refresh-tokens');
    return fs.existsSync(d) ? fs.readdirSync(d).map((f) => f.replace('.enc', '')) : [];
  },

  // Submods
  getSubmodConfig: () => read('submods.json', { submods: {} }),
  setSubmodConfig: (c) => {
    write('submods.json', c);
    return c;
  },

  // Friends
  listFriends: () => read('friends.json', { friends: [] }).friends,
  saveFriends: (friends) => {
    write('friends.json', { friends });
    return friends;
  },
};
