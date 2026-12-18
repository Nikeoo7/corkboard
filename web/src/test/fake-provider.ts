import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from 'y-protocols/awareness';
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';

/** The pretend provider from test/setup.ts, as the tests see it. */
export interface FakeProvider {
  url: string;
  room: string;
  doc: Y.Doc;
  /** What the app uses for "who is here". */
  awareness: Awareness;
  destroyed: boolean;
  emit(event: string, arg: unknown): void;
}

const created = () => (WebsocketProvider as unknown as { instances: FakeProvider[] }).instances;

const remotes: Awareness[] = [];

/** Every provider created so far, oldest first. */
export const providers = () => created();

/** Forget providers (and pretend people) from earlier tests. */
export function resetProviders() {
  created().length = 0;
  for (const awareness of remotes.splice(0)) awareness.destroy();
}

/** The most recent provider. */
export function lastProvider() {
  const all = created();
  return all[all.length - 1];
}

/**
 * Another person on the board. `show` and `leave` do what the server would do: pass what that
 * person said on to this browser. Call them inside act().
 */
export function remotePerson(local: Awareness) {
  const awareness = new Awareness(new Y.Doc());
  remotes.push(awareness);
  const send = () =>
    applyAwarenessUpdate(local, encodeAwarenessUpdate(awareness, [awareness.clientID]), 'test');
  return {
    clientId: awareness.clientID,
    show(state: unknown) {
      awareness.setLocalState(state as Record<string, unknown> | null);
      send();
    },
    leave() {
      awareness.setLocalState(null);
      send();
    },
  };
}
