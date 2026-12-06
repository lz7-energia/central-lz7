"use client";

import { useState } from "react";

export function CopiarLink() {
  const [ok, setOk] = useState(false);
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/resumo`;
  return (
    <div style={{ display: "flex", gap: 8 }}>
      <button className="botao secundario" onClick={async () => { try { await navigator.clipboard.writeText(url || `${location.origin}/resumo`); } catch { /* sem permissão */ } setOk(true); setTimeout(() => setOk(false), 2000); }}>
        {ok ? "Link copiado ✓" : "Copiar link"}
      </button>
      <a className="botao-whats" target="_blank" rel="noopener noreferrer"
        href={`https://wa.me/?text=${encodeURIComponent(`Resumo da semana na Central LZ7: ${url || "https://central-lz7.vercel.app/resumo"}`)}`}>WhatsApp</a>
    </div>
  );
}
