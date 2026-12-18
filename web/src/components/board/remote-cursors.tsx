import type { Peer } from '@corkboard/shared';

/**
 * Other people's mouse pointers, each with a name tag. It sits on top of the notes and lets every
 * click go through. Screen readers skip it: a moving pointer is not something they can use.
 */
export function RemoteCursors({ peers }: { peers: Peer[] }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {peers.map(
        ({ clientId, name, color, cursor }) =>
          cursor && (
            <div
              key={clientId}
              data-testid="remote-cursor"
              className="absolute left-0 top-0 transition-transform duration-75 ease-linear motion-reduce:transition-none"
              style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }}
            >
              <svg width="16" height="20" viewBox="0 0 16 20" fill={color}>
                <path
                  d="M1 1l13 8-6 1.5L5.5 17z"
                  stroke="white"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </svg>
              <span
                style={{ backgroundColor: color }}
                className="-mt-1 ml-3 inline-block max-w-48 truncate rounded px-1.5 py-0.5 text-xs font-medium text-white shadow"
              >
                {name}
              </span>
            </div>
          ),
      )}
    </div>
  );
}
