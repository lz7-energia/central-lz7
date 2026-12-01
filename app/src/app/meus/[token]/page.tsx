import type { Metadata } from "next";
import Link from "next/link";
import { supabaseServico } from "@/lib/supabase/servico";
import { STATUS, type Campo, type StatusPedido } from "@/lib/tipos";
import { data as fmtData, dataHora, moeda, valorCampo } from "@/lib/formato";
import { FormValidar } from "./FormValidar";

export const metadata: Metadata = { title: "Meus pedidos", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Meus = {
  nome: string;
  eh_gestor: boolean;
  meus: { protocolo: string; tipo: string; setor: string; status: StatusPedido; prazo: string | null; criado_em: string; pago_em: string | null; valor: number | null; ultima: string | null }[];
  validar: { id: number; protocolo: string; tipo: string; solicitante: string; criado_em: string; campos: Campo[]; dados: Record<string, unknown> }[];
  validados: { protocolo: string; tipo: string; solicitante: string; status: StatusPedido; validado_em: string }[];
};

export default async function MeusPedidos({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let m: Meus | null = null;
  if (/^[0-9a-f]{48}$/.test(token)) {
    const { data } = await supabaseServico().rpc("portal_meus", { p_token: token });
    m = (data as Meus | null) ?? null;
  }
  return (
    <main className="pagina estreita">
      <Link href="/" className="logo">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="logo-img" src="/logo-lz7-branco.png" alt="LZ7" width={376} height={156} /> <span>Central</span>
      </Link>
      {!m ? (
        <div className="cartao" style={{ marginTop: 18 }}>
          <h1>Link inválido</h1>
          <p className="mudo">Este link não vale mais. Peça um link novo à equipe da central.</p>
          <Link className="botao secundario" href="/portal">Abrir um pedido</Link>
        </div>
      ) : (
        <>
          <h1 style={{ marginTop: 18 }}>Olá, {m.nome.split(" ")[0]}</h1>
          <p className="sub">Este link é só seu: guarde e não compartilhe. <Link href="/portal">Abrir um pedido novo</Link></p>

          {(m.eh_gestor || m.validar.length > 0) && (
            <section className="cartao">
              <h2>Para validar ({m.validar.length})</h2>
              <p className="pequeno mudo">Pedidos de compra e de serviço do seu setor. Valide se a pessoa realmente precisa; recusar exige motivo.</p>
              {m.validar.length === 0 && <p className="mudo">Nada esperando a sua validação.</p>}
              {m.validar.map((p) => (
                <div key={p.id} className="validar-item">
                  <div><strong>{p.tipo}</strong> · {p.solicitante} <span className="mudo pequeno">· {p.protocolo} · {dataHora(p.criado_em)}</span></div>
                  <dl className="dados" style={{ marginTop: 6 }}>
                    {p.campos.filter((c) => !["arquivo", "aviso"].includes(c.tipo) && p.dados[c.chave]).map((c) => (
                      <div key={c.chave} style={{ display: "contents" }}>
                        <dt>{c.rotulo}</dt>
                        <dd>{c.chave === "link" && /^https?:\/\//.test(String(p.dados[c.chave]))
                          ? <a href={String(p.dados[c.chave])} target="_blank" rel="noopener noreferrer">{String(p.dados[c.chave])}</a>
                          : valorCampo(c.tipo, p.dados[c.chave])}</dd>
                      </div>
                    ))}
                  </dl>
                  <FormValidar token={token} pedidoId={p.id} />
                </div>
              ))}
              {m.validados.length > 0 && (
                <details className="pequeno" style={{ marginTop: 10 }} open={m.validar.length === 0}>
                  <summary className="mudo">Validados por você ({m.validados.length})</summary>
                  <ul className="historico">
                    {m.validados.map((v) => (
                      <li key={v.protocolo}>{v.tipo} · {v.solicitante} · <span className={`etiqueta ${STATUS[v.status].cor}`}>{STATUS[v.status].rotulo}</span>
                        <div className="quando">{v.protocolo} · {dataHora(v.validado_em)}</div></li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          )}

          <section className="cartao">
            <h2>Meus pedidos ({m.meus.length})</h2>
            {m.meus.length === 0 && <p className="mudo">Você ainda não abriu pedidos.</p>}
            <ul className="meus-lista">
              {m.meus.map((p) => (
                <li key={p.protocolo}>
                  <div>
                    <strong>{p.tipo}</strong>{p.valor != null ? ` · ${moeda(p.valor)}` : ""}
                    <div className="pequeno mudo">{p.setor} · {p.protocolo} · aberto em {dataHora(p.criado_em)}</div>
                    {p.ultima && <div className="pequeno">{p.ultima}</div>}
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <span className={`etiqueta ${p.pago_em ? "verde" : STATUS[p.status].cor}`}>{p.pago_em ? "Pago" : STATUS[p.status].rotulo}</span>
                    {p.prazo && !p.pago_em && !["concluido", "recusado", "cancelado"].includes(p.status) && (
                      <div className="pequeno mudo">Previsão {fmtData(p.prazo)}</div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </main>
  );
}
