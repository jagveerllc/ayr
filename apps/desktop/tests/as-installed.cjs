// Playwright starts Chromium with parts of it turned off, which would make the app another one than people have: what works keep
// would be in other places, and it would ask other computers for less. This turns them on again before the app begins.
const { app } = require('electron');

for (const name of [
  'disable-back-forward-cache',
  'disable-background-networking',
  'disable-component-update',
  'disable-features',
  'disable-field-trial-config',
  'disable-ipc-flooding-protection',
  'disable-popup-blocking',
  'enable-features',
])
  app.commandLine.removeSwitch(name);
// But for this: a person clicks into a window before a work there takes the full screen, and tests have several at once.
app.commandLine.appendSwitch('disable-features', 'SuppressFullscreenFromUnfocusedView');

// The app would open this file.
process.argv.splice(process.argv.indexOf(__filename) - 1, 2);
