import 'dotenv/config';
import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().default(4100),
    // The web app's origin. Only this origin may call the API from a browser (CORS).
    CLIENT_ORIGIN: z.string().default('http://localhost:3100'),
    // How many proxies sit in front of the server (for example 1 on Render). The rate limiter uses
    // this to find the visitor's real address. Leave it at 0 when nothing is in front: otherwise a
    // visitor could fake their address with a header and dodge the limit.
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    // Where boards are saved (a MongoDB connection string). Leave it empty to keep boards in the
    // server's memory only: handy for trying things, but boards vanish when the server stops.
    // This is a secret: it belongs only in the git-ignored server/.env file.
    MONGODB_URI: z
      .string()
      .optional()
      .transform((value) => (value && value.trim() !== '' ? value.trim() : undefined)),
    // The database inside the cluster. Corkboard uses its own, separate from other projects.
    MONGODB_DB: z.string().min(1).default('corkboard'),
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.MONGODB_URI !== undefined, {
    message: 'MONGODB_URI is required in production, otherwise boards would be lost on restart',
    path: ['MONGODB_URI'],
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const problems = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
  console.error(`Invalid environment variables:\n${problems.join('\n')}`);
  process.exit(1);
}

export const env = parsed.data;
