"use client";

import { useEffect, useState } from "react";
import { linkWhats } from "@/lib/whats";

/** Link geral do portal de pedidos (o que vai para todos os colaboradores): copiar, mandar por WhatsApp ou abrir. */
export function LinkPortalGeral({ antirrobo }: { antirrobo: boolean }) {
  const [url, setUrl] = useState("https://central-lz7.vercel.app/portal");
  const [copiado, setCopiado] = useState(false);
  useEffect(() => { setUrl(`${window.location.origin}/portal`); }, []);
  const texto = `Pedidos para o administrativo da LZ7 (pagamentos, reembolsos, compras, notas, documentos e mais) agora são feitos por aqui: ${url}\n`
    + "Escolha o setor, o tipo de pedido e preencha. Você recebe um protocolo para acompanhar.";
  const copiar = async () => {
    try { await navigator.clipboard.writeText(url); } catch { /* navegador sem permissão: o link fica selecionável na tela */ }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };
  return (
    <section className="link-portal">
      <div className="link-portal-texto">
        <strong>Link do portal para os colaboradores</strong>
        <a href="/portal" target="_blank" rel="noopener noreferrer" className="link-portal-url">{url.replace(/^https?:\/\//, "")}</a>
        <span className="pequeno mudo">Sem login: escolhem o setor, o tipo e preenchem.{antirrobo ? "" : " Proteção anti-robô ainda desligada (só o limite de envios)."}</span>
      </div>
      <div className="link-portal-botoes">
        <button type="button" className="botao pequeno" onClick={copiar}>{copiado ? "Copiado ✓" : "Copiar link"}</button>
        <a className="botao-whats" href={linkWhats(null, texto)} target="_blank" rel="noopener noreferrer">Mandar por WhatsApp</a>
        <a className="botao secundario pequeno" href="/portal" target="_blank" rel="noopener noreferrer">Abrir</a>
      </div>
    </section>
  );
}
