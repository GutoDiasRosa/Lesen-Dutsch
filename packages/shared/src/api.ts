import { z } from "zod";

export const meSchema = z.object({ userId: z.uuid() });
export type Me = z.infer<typeof meSchema>;
