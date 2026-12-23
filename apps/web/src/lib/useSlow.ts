import { useEffect, useState } from "react";

/** Fica verdadeiro quando `pending` dura mais que `delay` ms. */
export function useSlow(pending: boolean, delay = 2500) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setSlow(true), delay);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [pending, delay]);
  return slow;
}
