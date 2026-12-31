// The full screen for the page and the work in it. Electron could do it, but on a Mac the window needs most of a second to get there or
// back. What a page asks for meanwhile gets lost: it never hears that it is out, or it waits for the full screen for ever.
import { setTimeout } from 'node:timers/promises';
import type { BrowserWindow, WebContents } from 'electron';

const isMac = process.platform === 'darwin';
const LEAVE = `document.exitFullscreen().catch(() => {})`;

/** What says for each page whether it may fill the screen now. */
const asked = new WeakMap<WebContents, () => Promise<boolean>>();

/** Gives a page the whole screen when it asks for that, and takes it back. */
export function followPage(window: BrowserWindow) {
  const { webContents: page } = window;
  let its: 'full' | 'left' | undefined;
  /** The window is full because the page wanted that, and not the person. */
  let isByPage = false;
  /** The page had the full screen in a window that already was full. When that goes back, the page counts as full again meanwhile. */
  let isMixedUp = false;
  window.on('enter-html-full-screen', () => {
    its = 'full';
    if (window.isFullScreen()) isMixedUp = !isByPage;
    else isByPage = true;
    window.setFullScreen(true);
  });
  window.on('leave-html-full-screen', () => {
    its = 'left';
    if (isByPage) window.setFullScreen(false);
  });

  // The page and the work in it hear how things are when their size changes. A step of 0.001 would count as none.
  const tell = async () => {
    const level = page.getZoomLevel();
    page.setZoomLevel(level + 0.01);
    await setTimeout(150);
    if (!window.isDestroyed()) page.setZoomLevel(level);
  };
  let isThere = false;
  window.on('enter-full-screen', () => {
    isThere = true;
    if (isMac && its === 'left') void tell();
  });
  window.on('leave-full-screen', () => {
    isThere = false;
    isByPage = false;
    isMixedUp = false;
    if (its === 'full') void page.mainFrame.executeJavaScript(LEAVE);
    else if (isMac && its === 'left') void tell();
  });

  if (!isMac) return;
  // The window says that it is full when it sets out, and the events come when it has arrived.
  const isMoving = () => !window.isDestroyed() && window.isFullScreen() !== isThere;
  asked.set(page, async () => {
    if (!isMoving()) return true;
    const isLost = isMixedUp;
    // One way can follow on the other, so it has to stand still for a moment.
    for (let quiet = 0, left = 80; quiet < 4 && left; left--) {
      await setTimeout(50);
      quiet = isMoving() ? 0 : quiet + 1;
    }
    // With a yes, this page could never get the full screen again.
    return !isLost;
  });
}

/** Whether this page may fill the screen, as soon as its window stands still. */
export const mayFill = async (page: WebContents) => (await asked.get(page)?.()) ?? true;
