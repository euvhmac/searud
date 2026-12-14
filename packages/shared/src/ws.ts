import { z } from './zod';

// Messages of the diagnostic WebSocket channel (`GET /ws`, spec 2.9). It only proves the path
// domain -> Cloud Run -> WebSocket and is replaced by the real session protocol in S2.

export const WsDiagnosticMessageSchema = z.discriminatedUnion('type', [
  /** Sent by the server right after the upgrade. */
  z.object({ type: z.literal('hello'), version: z.string().min(1) }),
  /** Sent by the client every 30 s. */
  z.object({ type: z.literal('ping') }),
  /** The server's answer to `ping`. */
  z.object({ type: z.literal('pong') }),
]);
export type WsDiagnosticMessage = z.infer<typeof WsDiagnosticMessageSchema>;
