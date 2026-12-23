import type { z } from "zod";

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`A API respondeu ${status}`);
    this.status = status;
  }
}

export const isUnauthorized = (error: unknown) => error instanceof ApiError && error.status === 401;

interface RequestOptions {
  token: string;
  signal?: AbortSignal;
  baseUrl?: string;
}

export async function apiGet<T>(path: string, schema: z.ZodType<T>, options: RequestOptions) {
  const base = options.baseUrl ?? import.meta.env.VITE_API_URL ?? "http://localhost:3001";
  const res = await fetch(base.replace(/\/+$/, "") + path, {
    headers: { authorization: `Bearer ${options.token}` },
    signal: options.signal,
  });
  if (!res.ok) throw new ApiError(res.status);
  return schema.parse(await res.json());
}
