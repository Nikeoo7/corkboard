/** Where the Corkboard server runs. The NEXT_PUBLIC_ prefix makes Next.js include it in browser code. */
export const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:4100';
