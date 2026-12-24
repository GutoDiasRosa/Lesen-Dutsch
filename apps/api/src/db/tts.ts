import type { TtsVoiceId } from "@lesen/shared";
import { and, eq, gt, min, sum } from "drizzle-orm";
import { createHash } from "node:crypto";
import type { Db } from "./client.ts";
import type { Usage } from "./repo.ts";
import { ttsAudio } from "./schema.ts";

const HOUR_MS = 3_600_000;

/** Chave do áudio: muda se mudar a voz ou qualquer letra do trecho. */
export const audioKey = (voice: TtsVoiceId, text: string) =>
  createHash("sha256").update(`${voice}\n${text}`).digest("hex");

export async function findAudio(db: Db, key: string): Promise<Buffer | null> {
  const [row] = await db
    .select({ audio: ttsAudio.audio })
    .from(ttsAudio)
    .where(eq(ttsAudio.key, key));
  return row?.audio ?? null;
}

export async function saveAudio(
  db: Db,
  values: { key: string; voice: TtsVoiceId; text: string; audio: Buffer; userId: string },
) {
  // Dois pedidos iguais ao mesmo tempo: o segundo não precisa gravar de novo.
  await db
    .insert(ttsAudio)
    .values({ ...values, chars: values.text.length })
    .onConflictDoNothing({ target: ttsAudio.key });
}

/** Caracteres gerados pelo usuário na última hora (o que vem do cache não conta). */
export async function ttsUsageLastHour(db: Db, userId: string, now: Date): Promise<Usage> {
  const [row] = await db
    .select({ count: sum(ttsAudio.chars).mapWith(Number), oldestAt: min(ttsAudio.createdAt) })
    .from(ttsAudio)
    .where(
      and(eq(ttsAudio.userId, userId), gt(ttsAudio.createdAt, new Date(now.getTime() - HOUR_MS))),
    );
  return { count: row?.count ?? 0, oldestAt: row?.oldestAt ?? null };
}
