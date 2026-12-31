// What the policy of this page allows. It comes with every answer, so a page can read its own.
export async function policies() {
  const header = (await fetch('/index.html')).headers.get('content-security-policy') ?? '';
  return header.split(',').map((policy) => {
    const parts = policy
      .split(';')
      .map((part) => part.trim().split(/\s+/))
      .filter(([name]) => name);
    // The first of two equal names counts.
    return new Map(parts.reverse().map(([name, ...sources]) => [name.toLowerCase(), sources]));
  });
}
