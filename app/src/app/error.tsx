"use client";

import { useEffect } from "react";

// Tela de erro do site: mostra uma mensagem simples e registra o erro para o administrador (Sistema → Erros das telas).
export default function Erro({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    fetch("/api/erro", { method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
      body: JSON.stringify({ pagina: location.pathname, mensagem: error.message || "Erro na tela", detalhe: [error.digest && `digest ${error.digest}`, error.stack].filter(Boolean).join("\n") }) }).catch(() => {});
  }, [error]);
  return (
    <div style={{ maxWidth: 560, margin: "64px auto", padding: "0 20px" }}>
      <h1>Algo deu errado nesta tela</h1>
      <p className="mudo">O erro foi registrado para o administrador. Tente de novo; se continuar, avise o administrador.</p>
      <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
        <button className="botao" onClick={() => reset()}>Tentar de novo</button>
        <a className="botao secundario" href="/inicio">Voltar à Início</a>
      </div>
    </div>
  );
}
