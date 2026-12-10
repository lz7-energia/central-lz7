import type { Metadata } from "next";
import Link from "next/link";
import { perfilAtual, supabaseUsuario } from "@/lib/supabase/server";
import { AREAS, IconeArea } from "@/lib/areas";
import { cumprimento, dataPorExtenso, resumoDasAreas } from "@/lib/resumo";
import { aplicarOrdem, type OrdemTela } from "@/lib/ordem";
import { Reordenar } from "./Reordenar";
import { meuDia, type ItemDia } from "@/lib/meu-dia";

// "Hoje" (redesenho de 10/12/2026): só o que pede ação, numa lista; as áreas pequenas embaixo, sem zeros.
export const metadata: Metadata = { title: "Hoje" };
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: v >= 1000 ? 0 : 2 });
export const dynamic = "force-dynamic";

const ACAO: Record<ItemDia["tipo"], string> = {
  planner: "Abrir", pedido: "Ver pedido", "pedidos-novos": "Aceitar", previsao: "Cobrar", peticao: "Começar", pagar: "Pagar", receber: "Ver",
};

export default async function Hoje() {
  const sb = await supabaseUsuario();
  const [perfil, resumo, { data: avisos }, { data: tela }] = await Promise.all([
    perfilAtual(), resumoDasAreas(),
    sb.from("planner_avisos").select("id, texto").is("lido_em", null).order("criado_em", { ascending: false }).limit(5),
    sb.from("tela_ordem").select("ordem").maybeSingle(),
  ]);
  const areas = aplicarOrdem(AREAS, (tela?.ordem as OrdemTela | undefined)?.areas, (a) => a.id);
  const primeiroNome = perfil?.nome.split(" ")[0] ?? "";
  const dia = perfil ? await meuDia(perfil.id) : [];
  const atrasados = dia.filter((i) => i.atrasado).length;
  const total = dia.length + (avisos?.length ?? 0);
  const LIMITE = 15;

  return (
    <>
      <div className="hoje-cab">
        <div>
          <p className="mudo">{dataPorExtenso()}</p>
          <h1>{cumprimento()}, {primeiroNome}</h1>
        </div>
        <Link href="/resumo" className="botao secundario pequeno">Resumo da diretoria</Link>
      </div>

      <section className="hoje-lista" aria-labelledby="hoje-tit">
        <h2 id="hoje-tit">
          Precisa de você hoje
          {total > 0 && <span className="mudo">{total} {total === 1 ? "item" : "itens"}{atrasados ? ` · ${atrasados} atrasado${atrasados === 1 ? "" : "s"}` : ""}</span>}
        </h2>
        {total === 0 && (
          <div className="hoje-vazio"><strong>Tudo em dia ✓</strong>Nada atrasado nem para hoje.</div>
        )}
        {(avisos ?? []).map((a) => (
          <a key={`av-${a.id}`} href="/planner" className="hoje-item aviso">
            <span className="hoje-ponto" aria-hidden="true" />
            <span className="hoje-texto"><strong>{a.texto}</strong><span>Planner</span></span>
            <span className="hoje-acao">Abrir</span>
          </a>
        ))}
        {dia.slice(0, LIMITE).map((i, n) => (
          <a key={n} href={i.href} className={`hoje-item${i.atrasado ? " atrasado" : ""}`}>
            <span className="hoje-ponto" aria-hidden="true" />
            {i.hora && <span className="hoje-hora">{i.hora}</span>}
            <span className="hoje-texto"><strong>{i.titulo}</strong>{i.detalhe && <span>{i.detalhe}</span>}</span>
            <span className="hoje-acao">{ACAO[i.tipo] ?? "Abrir"}</span>
          </a>
        ))}
        {dia.length > LIMITE && <a href="/planner" className="hoje-mais">Ver os outros {dia.length - LIMITE} no planner →</a>}
      </section>

      <p className="hoje-areas-tit">Áreas</p>
      <Reordenar lugar="areas" className="hoje-areas" itens={areas.map((a) => {
        const r = resumo.setores[a.id] ?? { abertos: 0, atrasados: 0 };
        const numeros: React.ReactNode[] = [];
        if (a.id === "financeiro") {
          if (resumo.receberHoje.qtd) numeros.push(<span key="r"><strong>{brl(resumo.receberHoje.valor)}</strong> a receber hoje</span>);
          if (resumo.pagarHoje.qtd) numeros.push(<span key="p" className="destaque"><strong>{brl(resumo.pagarHoje.valor)}</strong> a pagar hoje</span>);
          if (resumo.contasHoje.qtd) numeros.push(<span key="c" className="destaque"><strong>{brl(resumo.contasHoje.valor)}</strong> de contas vencem hoje</span>);
        }
        if (a.id === "fiscal" && resumo.prontosFaturar) numeros.push(<span key="n" className="destaque"><strong>{resumo.prontosFaturar}</strong> nota{resumo.prontosFaturar === 1 ? "" : "s"} a emitir</span>);
        if (r.atrasados) numeros.push(<span key="a" className="atrasado"><strong>{r.atrasados}</strong> pedido{r.atrasados === 1 ? "" : "s"} atrasado{r.atrasados === 1 ? "" : "s"}</span>);
        else if (r.abertos) numeros.push(<span key="o"><strong>{r.abertos}</strong> pedido{r.abertos === 1 ? "" : "s"} em aberto</span>);
        return { chave: a.id, rotulo: a.nome, conteudo: (
          <Link href={`/area/${a.id}`} className={`cartao-area area-${a.id}`}>
            <div className="ca-icone"><IconeArea id={a.id} tamanho={22} /></div>
            <div className="ca-nome">{a.nome}</div>
            <div className="ca-numeros">{numeros.length ? numeros : <span className="ca-ok">Tudo em dia</span>}</div>
            <span className="ca-ir" aria-hidden="true">→</span>
          </Link>
        ) };
      })} />
    </>
  );
}
