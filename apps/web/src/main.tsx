import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { ApiError, isUnauthorized } from "./lib/api.ts";
import { setToken } from "./lib/token.ts";
import "./styles.css";

function createQueryClient(onUnauthorized: () => void) {
  const onError = (error: Error) => {
    if (isUnauthorized(error)) onUnauthorized();
  };
  return new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        // Falha de rede e 5xx são comuns enquanto o Render acorda; 4xx não muda se repetir.
        retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 4,
      },
    },
  });
}

function Root() {
  const [rejected, setRejected] = useState(false);
  const [client] = useState(() =>
    createQueryClient(() => {
      setRejected(true);
      setToken(null);
    }),
  );
  return (
    <QueryClientProvider client={client}>
      <App rejected={rejected} />
    </QueryClientProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
