import { z } from 'zod';
import { NOTE_COLORS, NOTE_MAX_LENGTH } from './types.js';

/** Board ids appear in URLs, so only plain characters are allowed. */
export const BOARD_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const id = z.string().min(1).max(64);

export const noteSchema = z.object({
  id,
  x: z.number(),
  y: z.number(),
  text: z.string().max(NOTE_MAX_LENGTH),
  color: z.enum(NOTE_COLORS),
});

/** Everything that arrives over the network is checked against these shapes first. */
export const clientActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('add'), note: noteSchema }),
  z.object({ type: z.literal('move'), id, x: z.number(), y: z.number() }),
  z.object({ type: z.literal('edit'), id, text: z.string().max(NOTE_MAX_LENGTH) }),
  z.object({ type: z.literal('recolor'), id, color: z.enum(NOTE_COLORS) }),
  z.object({ type: z.literal('raise'), id }),
  z.object({ type: z.literal('remove'), id }),
]);

/** Browser to server. */
export const clientMessageSchema = z.object({
  type: z.literal('action'),
  action: clientActionSchema,
});

/** Server to browser: the full board once on connect, then one message per change. */
export const serverMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('snapshot'), notes: z.array(noteSchema) }),
  z.object({ type: z.literal('action'), action: clientActionSchema }),
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;
export type ServerMessage = z.infer<typeof serverMessageSchema>;
