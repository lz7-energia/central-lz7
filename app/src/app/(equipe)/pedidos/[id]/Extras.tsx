"use client";

import { useState, useTransition } from "react";
import { linkPessoal, marcarItem, marcarPago, whatsGestor, whatsSolicitante } from "./acoes";

/** Abre o WhatsApp com a mensagem pronta (a mensagem é montada no servidor, com o link pessoal da pessoa). */
export function BotaoWhats({ pedidoId, gestorColabId, rotulo, className }: { pedidoId?: number; gestorColabId?: string; rotulo: string; className?: string }) {
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  return (
    <>
      <button type="button" className={className ?? "botao secundario pequeno"} disabled={pendente}
        onClick={() => {
          setErro(null);
          // abre a aba já no clique (navegadores bloqueiam janelas abertas depois de esperar o servidor)
          const aba = window.open("about:blank", "_blank");
          iniciar(async () => {
            const r = gestorColabId ? await whatsGestor(gestorColabId) : await whatsSolicitante(pedidoId!);
            if (r.url && aba) aba.location.href = r.url;
            else { aba?.close(); setErro(r.erro ?? "Não foi possível montar a mensagem."); }
          });
        }}>
        {pendente ? "Montando…" : rotulo}
      </button>
      {erro && <span className="pequeno" style={{ color: "var(--perigo)", marginLeft: 6 }}>{erro}</span>}
    </>
  );
}

export function BotaoPago({ pedidoId, pago }: { pedidoId: number; pago: boolean }) {
  const [pendente, iniciar] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; erro?: string }>({});
  return (
    <div>
      <button type="button" className={pago ? "botao secundario pequeno" : "botao"} disabled={pendente}
        onClick={() => {
          if (pago && !confirm("Desmarcar o pagamento deste pedido?")) return;
          iniciar(async () => setMsg(await marcarPago(pedidoId, !pago)));
        }}>
        {pendente ? "Salvando…" : pago ? "Desmarcar pagamento" : "Marcar como pago"}
      </button>
      {msg.erro && <div className="erro" style={{ marginTop: 8 }}>{msg.erro}</div>}
    </div>
  );
}

export function Checklist({ pedidoId, itens }: { pedidoId: number; itens: { item: string; feito_em: string | null; feito_por: string | null }[] }) {
  const [pendente, iniciar] = useTransition();
  const [marcados, setMarcados] = useState<Record<string, boolean>>({});
  return (
    <ul className="checklist">
      {itens.map((i) => (
        <li key={i.item}>
          <label className="marcar">
            <input type="checkbox" checked={marcados[i.item] ?? !!i.feito_em} disabled={pendente}
              onChange={(e) => {
                const v = e.target.checked;
                setMarcados((m) => ({ ...m, [i.item]: v }));
                iniciar(async () => { await marcarItem(pedidoId, i.item, v); });
              }} />
            <span style={i.feito_em ? { textDecoration: "line-through", color: "var(--texto-2)" } : undefined}>{i.item}</span>
          </label>
          {i.feito_em && <span className="pequeno mudo"> · pronto por {i.feito_por} em {new Date(i.feito_em).toLocaleDateString("pt-BR")}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Copiar / enviar / trocar o link pessoal de alguém (tela de links e página do pedido). */
export function LinkPessoal({ colabId, nome, telefone }: { colabId: string; nome: string; telefone?: string | null }) {
  const [pendente, iniciar] = useTransition();
  const [link, setLink] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const pegar = (trocar: boolean) => iniciar(async () => {
    const l = await linkPessoal(colabId, trocar);
    if (!l) { setMsg("Não foi possível gerar o link."); return; }
    setLink(l);
    await navigator.clipboard?.writeText(l).catch(() => {});
    setMsg(trocar ? "Link novo gerado e copiado (o antigo parou de funcionar)." : "Link copiado.");
  });
  const whats = () => {
    const aba = window.open("about:blank", "_blank");
    iniciar(async () => {
      const l = link ?? (await linkPessoal(colabId, false));
      if (!l) { aba?.close(); setMsg("Não foi possível gerar o link."); return; }
      setLink(l);
      const d = String(telefone || "").replace(/\D/g, "");
      const f = d ? (d.startsWith("55") && d.length >= 12 ? d : `55${d}`) : "";
      const t = `Olá, ${nome.split(" ")[0]}! Este é o seu link da Central LZ7 para acompanhar os seus pedidos` +
        ` (e, se você é gestor, validar os pedidos do seu setor). Não precisa de senha; é só seu, não compartilhe:\n${l}`;
      if (aba) aba.location.href = `https://wa.me/${f}?text=${encodeURIComponent(t)}`;
    });
  };
  return (
    <span className="link-pessoal">
      <button type="button" className="botao secundario pequeno" disabled={pendente} onClick={() => pegar(false)}>Copiar link</button>
      <button type="button" className="botao secundario pequeno" disabled={pendente} onClick={whats}>WhatsApp</button>
      <button type="button" className="botao secundario pequeno" disabled={pendente}
        onClick={() => { if (confirm(`Gerar um link novo para ${nome}? O link antigo para de funcionar.`)) pegar(true); }}>Trocar link</button>
      {msg && <span className="pequeno mudo">{msg}</span>}
    </span>
  );
}
