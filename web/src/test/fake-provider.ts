import { WebsocketProvider } from 'y-websocket';
import type * as Y from 'yjs';

/** The pretend provider from test/setup.ts, as the tests see it. */
export interface FakeProvider {
  url: string;
  room: string;
  doc: Y.Doc;
  destroyed: boolean;
  emit(event: string, arg: unknown): void;
}

const created = () => (WebsocketProvider as unknown as { instances: FakeProvider[] }).instances;

/** Every provider created so far, oldest first. */
export const providers = () => created();

/** Forget providers from earlier tests. */
export function resetProviders() {
  created().length = 0;
}

/** The most recent provider. */
export function lastProvider() {
  const all = created();
  return all[all.length - 1];
}
