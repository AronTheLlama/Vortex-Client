const DiscordRPC = require('discord-rpc');

let client = null;
let ready = false;

function setActivity(activity) {
  if (!client || !ready) return;
  client.setActivity(activity).catch(() => {});
}

function connect(clientId) {
  if (!clientId || clientId.length < 15) return;
  DiscordRPC.register(clientId);
  client = new DiscordRPC.Client({ transport: 'ipc' });
  client.login({ clientId }).catch(() => {
    client = null;
    ready = false;
  });
  client.on('ready', () => {
    ready = true;
    setActivity({
      details: 'In the Launcher',
      state: 'Ready to play',
      largeImageKey: 'logo',
      instance: false,
    });
  });
}

function setIdle(username) {
  setActivity({
    details: 'In the Launcher',
    state: username ? `Logged in as ${username}` : 'Idle',
    largeImageKey: 'logo',
    largeImageText: 'Vortex Client',
    instance: false,
  });
}

function setPlaying(server, username) {
  const user = username || 'Player';
  setActivity({
    details: 'Playing Minecraft',
    state: server ? `On ${server} as ${user}` : `As ${user}`,
    largeImageKey: 'logo',
    largeImageText: 'Vortex Client',
    smallImageKey: 'minecraft',
    smallImageText: 'Minecraft',
    instance: false,
  });
}

function setServer(serverAddress, username) {
  const user = username || 'Player';
  setActivity({
    details: 'Playing Minecraft',
    state: `On ${serverAddress} as ${user}`,
    largeImageKey: 'logo',
    largeImageText: 'Vortex Client',
    smallImageKey: 'minecraft',
    smallImageText: 'Multiplayer',
    instance: false,
  });
}

function setSingleplayer(username) {
  const user = username || 'Player';
  setActivity({
    details: 'Playing Minecraft',
    state: `Singleplayer as ${user}`,
    largeImageKey: 'logo',
    largeImageText: 'Vortex Client',
    smallImageKey: 'minecraft',
    smallImageText: 'Singleplayer',
    instance: false,
  });
}

function disconnect() {
  if (client) {
    try { client.destroy(); } catch (e) {}
    client = null;
    ready = false;
  }
}

module.exports = {
  connect,
  disconnect,
  setIdle,
  setPlaying,
  setServer,
  setSingleplayer,
};
