import { meSchema } from "@lesen/shared";
import { useQuery } from "@tanstack/react-query";
import { TokenScreen } from "./components/TokenScreen.tsx";
import { apiGet } from "./lib/api.ts";
import { useToken } from "./lib/token.ts";
import { useSlow } from "./lib/useSlow.ts";

export function App({ rejected }: { rejected: boolean }) {
  const token = useToken();
  return (
    <>
      <header className="band">
        <div className="in">
          <h1>
            Deutsch <span>lesen</span> &amp; hören
          </h1>
          <p>
            A IA escreve um texto em alemão no seu nível. Ouça, passe o mouse nas palavras para ver
            a tradução e depois faça o ditado.
          </p>
        </div>
      </header>
      <main className="wrap">
        {token ? <Home token={token} /> : <TokenScreen rejected={rejected} />}
      </main>
    </>
  );
}

function Home({ token }: { token: string }) {
  const me = useQuery({
    queryKey: ["me", token],
    queryFn: ({ signal }) => apiGet("/me", meSchema, { token, signal }),
  });
  const slow = useSlow(me.isFetching);

  if (me.isFetching) {
    return (
      <p role="status">
        {slow ? "Acordando o servidor… isso pode levar cerca de um minuto." : "Conectando…"}
      </p>
    );
  }
  if (me.isError) {
    return (
      <div role="alert">
        <p className="err">Não consegui falar com o servidor.</p>
        <button onClick={() => void me.refetch()}>Tentar de novo</button>
      </div>
    );
  }
  return <p role="status">Conectado ao servidor.</p>;
}
