export function developmentOrigin(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname) ||
      url.username || url.password || url.href !== url.origin + '/') {
    throw new Error('Invalid development renderer URL');
  }
  return url.origin;
}
