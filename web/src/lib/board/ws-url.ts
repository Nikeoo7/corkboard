/**
 * Turns the server's web address into the WebSocket address of its sync endpoint.
 * The y-websocket client adds the board id on its own: <this address>/<board id>.
 */
export function toWebSocketUrl(serverUrl: string) {
  const url = new URL('/ws', serverUrl);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}
