import { describe, expect, it } from 'vitest';
import { toWebSocketUrl } from './ws-url';

describe('toWebSocketUrl', () => {
  it('switches http to ws and points at the sync endpoint', () => {
    expect(toWebSocketUrl('http://localhost:4100')).toBe('ws://localhost:4100/ws');
  });

  it('switches https to wss', () => {
    expect(toWebSocketUrl('https://api.example.com')).toBe('wss://api.example.com/ws');
  });

  it('ignores a trailing slash or path on the server address', () => {
    expect(toWebSocketUrl('http://localhost:4100/')).toBe('ws://localhost:4100/ws');
    expect(toWebSocketUrl('http://localhost:4100/api')).toBe('ws://localhost:4100/ws');
  });
});
