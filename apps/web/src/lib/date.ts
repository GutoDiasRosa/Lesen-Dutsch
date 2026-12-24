const pad = (n: number) => String(n).padStart(2, "0");

/** Data no fuso do navegador, no formato AAAA-MM-DD. Sem argumento, a de hoje. */
export function localDate(at: Date | number = new Date()) {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const today = () => localDate();
