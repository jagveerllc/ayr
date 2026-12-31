// The first script of the page. It loads the rest, and asks again when a part of it doesn't come. The page names it twice, so
// that even this one may fail once.
declare const APP: string;

const page = window as { ayrStarted?: boolean };

async function start() {
  for (let n = 0; ; n++)
    try {
      await import(n ? `${APP}?again=${n}` : APP);
      return;
    } catch (error) {
      if (n === 4) throw error;
      await new Promise((done) => setTimeout(done, 500 * (n + 1)));
    }
}

if (!page.ayrStarted) {
  page.ayrStarted = true;
  start().catch(() => {
    const text = document.querySelector('#wait');
    if (text)
      text.textContent =
        'The player didn’t load. Look at your connection, and open this page again.';
  });
}
