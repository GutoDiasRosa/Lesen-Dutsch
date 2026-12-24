import { ttsStatusSchema } from "@lesen/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { apiGet } from "./api.ts";

// Cópia fora do React para o motor de voz, que decide a cada frase.
let enabled = false;
export const isTtsEnabled = () => enabled;

/** Se o servidor tem voz configurada. Enquanto não sabe, vale a voz do aparelho. */
export function useTtsStatus(token: string | null) {
  const query = useQuery({
    queryKey: ["tts", token ?? ""],
    queryFn: ({ signal }) => apiGet("/tts", ttsStatusSchema, { token: token ?? "", signal }),
    enabled: !!token,
    staleTime: Infinity,
  });
  const on = query.data?.enabled ?? false;
  useEffect(() => {
    enabled = on;
  }, [on]);
  return on;
}
