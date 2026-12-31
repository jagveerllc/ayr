// What the page of the player knows of the app around it, and can ask it for: `Desktop` in packages/player/src/site/desktop.ts.
import { contextBridge, ipcRenderer } from 'electron';

let back: (() => void) | undefined;
ipcRenderer.on('back', () => back?.());

contextBridge.exposeInMainWorld('ayrportDesktop', {
  isMac: process.platform === 'darwin',
  covers: (is: boolean) => ipcRenderer.send('covers', is),
  onBack: (run: () => void) => void (back = run),
  looks: (answer?: boolean) => ipcRenderer.invoke('looks', answer),
  newer: () => ipcRenderer.invoke('newer'),
  licenses: () => ipcRenderer.send('licenses'),
});
