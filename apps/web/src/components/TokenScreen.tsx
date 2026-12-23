import { useState, type FormEvent } from "react";
import { setToken } from "../lib/token.ts";

export function TokenScreen({ rejected }: { rejected: boolean }) {
  const [value, setValue] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const token = value.trim();
    if (token) setToken(token);
  }

  return (
    <form className="token" onSubmit={submit}>
      <h2>Acesso</h2>
      <p className="note">Cole o token de acesso. Ele fica salvo só neste aparelho.</p>
      {rejected && (
        <p className="err" role="alert">
          O servidor não aceitou o token. Confira e cole de novo.
        </p>
      )}
      <label htmlFor="token">Token</label>
      <input
        id="token"
        type="password"
        autoComplete="current-password"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button className="pri" disabled={!value.trim()}>
        Entrar
      </button>
    </form>
  );
}
