import { z } from "zod";

const count = z.number().int().min(0).nullish();

/** What the engine says about itself with every scheduler call. Engines from before this sent an empty object. */
export const heartbeatSchema = z.object({ workers: count, running: count, capacity: count, provider: z.string().max(40).nullish() });
