import { describe, expect, it } from 'vitest';
import { toWebSocketUrl } from './ws-url';

describe('toWebSocketUrl', () => {
  it('switches http to ws and adds the board id', () => {
    expect(toWebSocketUrl('http://localhost:4100', 'demo')).toBe(
      'ws://localhost:4100/ws?board=demo',
    );
  });

  it('switches https to wss', () => {
    expect(toWebSocketUrl('https://api.example.com', 'demo')).toBe(
      'wss://api.example.com/ws?board=demo',
    );
  });

  it('ignores a path or trailing slash on the server address', () => {
    expect(toWebSocketUrl('http://localhost:4100/', 'a-b_c')).toBe(
      'ws://localhost:4100/ws?board=a-b_c',
    );
  });
});
