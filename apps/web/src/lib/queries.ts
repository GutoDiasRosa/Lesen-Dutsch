import { textDetailSchema, textListSchema } from "@lesen/shared";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "./api.ts";

// O token entra na chave: trocar de token nunca reaproveita o cache do anterior.
export const textsKey = (token: string) => ["texts", token] as const;
export const textKey = (token: string, id: string) => ["text", token, id] as const;

export function useTexts(token: string | null) {
  return useQuery({
    queryKey: textsKey(token ?? ""),
    queryFn: ({ signal }) => apiGet("/texts", textListSchema, { token: token ?? "", signal }),
    enabled: !!token,
  });
}

export function useText(token: string, id: string | undefined) {
  return useQuery({
    queryKey: textKey(token, id ?? ""),
    queryFn: ({ signal }) => apiGet(`/texts/${id}`, textDetailSchema, { token, signal }),
    enabled: !!id,
    staleTime: Infinity, // um texto gravado não muda
  });
}
