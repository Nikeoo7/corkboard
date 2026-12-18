/** Turns the server's web address into its WebSocket address for one board. */
export function toWebSocketUrl(serverUrl: string, boardId: string) {
  const url = new URL('/ws', serverUrl);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('board', boardId);
  return url.toString();
}
