import { apiErrorSchema, type ApiErrorBody } from "@lesen/shared";
import type { z } from "zod";

export type ApiErrorCode = ApiErrorBody["error"];

export class ApiError extends Error {
  readonly status: number;
  /** Código que a API mandou no corpo do erro, quando mandou. */
  readonly code: ApiErrorCode | undefined;
  /** Segundos do cabeçalho Retry-After (só nos 429). */
  readonly retryAfter: number | undefined;

  constructor(status: number, code?: ApiErrorCode, retryAfter?: number) {
    super(`A API respondeu ${status}${code ? ` (${code})` : ""}`);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export const isUnauthorized = (error: unknown) => error instanceof ApiError && error.status === 401;

export interface RequestOptions {
  token: string;
  signal?: AbortSignal;
  baseUrl?: string;
}

const baseUrl = (options: RequestOptions) =>
  (options.baseUrl ?? import.meta.env.VITE_API_URL ?? "http://localhost:3001").replace(/\/+$/, "");

async function toApiError(res: Response) {
  const body = apiErrorSchema.safeParse(await res.json().catch(() => null));
  const retryAfter = Number(res.headers.get("retry-after"));
  return new ApiError(
    res.status,
    body.success ? body.data.error : undefined,
    Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
  );
}

export async function apiGet<T>(path: string, schema: z.ZodType<T>, options: RequestOptions) {
  const res = await fetch(baseUrl(options) + path, {
    headers: { authorization: `Bearer ${options.token}` },
    signal: options.signal,
  });
  if (!res.ok) throw await toApiError(res);
  return schema.parse(await res.json());
}

/** PUT, POST ou DELETE com corpo JSON. Sem schema, a resposta é ignorada (ex.: 204). */
export async function apiSend<T>(
  method: "POST" | "PUT" | "DELETE",
  path: string,
  body: unknown,
  schema: z.ZodType<T> | null,
  options: RequestOptions,
): Promise<T | undefined> {
  const hasBody = body !== undefined;
  const res = await fetch(baseUrl(options) + path, {
    method,
    headers: {
      authorization: `Bearer ${options.token}`,
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    body: hasBody ? JSON.stringify(body) : undefined,
    signal: options.signal,
  });
  if (!res.ok) throw await toApiError(res);
  return schema ? schema.parse(await res.json()) : undefined;
}

export async function apiPost<T>(
  path: string,
  body: unknown,
  schema: z.ZodType<T>,
  options: RequestOptions,
) {
  return (await apiSend("POST", path, body, schema, options)) as T;
}

/** POST que devolve um arquivo (ex.: o MP3 da voz) em vez de JSON. */
export async function apiBlob(path: string, body: unknown, options: RequestOptions) {
  const res = await fetch(baseUrl(options) + path, {
    method: "POST",
    headers: { authorization: `Bearer ${options.token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: options.signal,
  });
  if (!res.ok) throw await toApiError(res);
  return res.blob();
}
