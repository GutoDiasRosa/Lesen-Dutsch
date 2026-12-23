import { useSyncExternalStore } from "react";

const KEY = "lesen-token";
const listeners = new Set<() => void>();

// Cópia em memória: o app funciona na sessão atual mesmo com o localStorage bloqueado.
let token: string | null = null;
try {
  token = localStorage.getItem(KEY);
} catch {
  // sem armazenamento disponível
}

export function setToken(value: string | null) {
  token = value;
  try {
    if (value) localStorage.setItem(KEY, value);
    else localStorage.removeItem(KEY);
  } catch {
    // sem armazenamento disponível
  }
  listeners.forEach((notify) => notify());
}

export const getToken = () => token;

export function useToken() {
  return useSyncExternalStore((notify) => {
    listeners.add(notify);
    return () => listeners.delete(notify);
  }, getToken);
}
