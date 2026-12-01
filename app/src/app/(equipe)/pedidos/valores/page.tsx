import type { Metadata } from "next";
import Link from "next/link";
import { supabaseUsuario } from "@/lib/supabase/server";
import { todasAsLinhas } from "@/lib/paginar";
import { hojeSP } from "@/lib/formato";
import { Valores, type LinhaValor } from "./Valores";

export const metadata: Metadata = { title: "Valores a pagar" };
export const dynamic = "force-dynamic";

export default async function ValoresPedidos() {
  const sb = await supabaseUsuario();
  const r = await todasAsLinhas<LinhaValor>((a, b) =>
    sb.from("pedidos_valores").select("*").not("status", "in", "(recusado,cancelado,aguardando_aprovacao)").order("criado_em", { ascending: false }).range(a, b));
  return (
    <>
      <p className="pequeno" style={{ marginBottom: 8 }}><Link href="/pedidos">← Pedidos</Link></p>
      <div className="cabecalho">
        <div>
          <h1>Valores a pagar</h1>
          <p className="sub">Solicitações de pagamento, reembolsos e adiantamentos do portal: quanto pagar, o que já foi pago e para quem.</p>
        </div>
      </div>
      {r.error ? <div className="erro">Não foi possível carregar os valores.</div> : null}
      <Valores linhas={r.data} hoje={hojeSP()} />
    </>
  );
}
