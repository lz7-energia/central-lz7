"use client";

import { useActionState, useState } from "react";
import { validarPedido, type EstadoValidar } from "./acoes";

export function FormValidar({ token, pedidoId }: { token: string; pedidoId: number }) {
  const [estado, acao, enviando] = useActionState<EstadoValidar, FormData>(validarPedido, {});
  const [recusando, setRecusando] = useState(false);
  if (estado.ok) return <div className="ok" style={{ marginTop: 10 }}>{estado.ok}</div>;
  // (depois de validar, a página recarrega e o pedido passa para "Validados por você")
  return (
    <form action={acao} style={{ marginTop: 10 }}>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="pedido_id" value={pedidoId} />
      {recusando && (
        <div className="campo">
          <label htmlFor={`motivo-${pedidoId}`}>Motivo da recusa<span className="obrig">*</span></label>
          <textarea id={`motivo-${pedidoId}`} name="motivo" required maxLength={2000} autoFocus />
        </div>
      )}
      {estado.erro && <div className="erro">{estado.erro}</div>}
      <div className="acoes">
        {!recusando ? (
          <>
            <button className="botao" name="decisao" value="validar" disabled={enviando}>{enviando ? "Enviando…" : "Validar"}</button>
            <button type="button" className="botao secundario" onClick={() => setRecusando(true)}>Recusar</button>
          </>
        ) : (
          <>
            <button className="botao perigo" name="decisao" value="recusar" disabled={enviando}>{enviando ? "Enviando…" : "Recusar pedido"}</button>
            <button type="button" className="botao secundario" onClick={() => setRecusando(false)}>Voltar</button>
          </>
        )}
      </div>
    </form>
  );
}
