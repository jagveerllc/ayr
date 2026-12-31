// Fetches what it is told to, and answers what a page asks it.
onmessage = async ({ data }) => {
  if (data === 'are you there?') return postMessage('yes');
  try {
    await fetch(data, { mode: 'no-cors' });
    postMessage('it worked');
  } catch {
    postMessage('failed');
  }
};
