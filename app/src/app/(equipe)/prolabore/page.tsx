import type { Metadata } from "next";
import { perfilAtual, supabaseUsuario } from "@/lib/supabase/server";
import { hojeSP } from "@/lib/formato";
import { carregarProlabore, contaDoDiretor, emHaverDoDiretor, INICIO } from "@/lib/prolabore";
import { TelaProlabore } from "./Tela";

export const metadata: Metadata = { title: "Pró-labore da diretoria" };
export const dynamic = "force-dynamic";

export default async function Prolabore({ searchParams }: { searchParams: Promise<{ mes?: string; diretor?: string; aba?: string }> }) {
  const q = await searchParams;
  const perfil = await perfilAtual();
  const sb = await supabaseUsuario();
  const atual = hojeSP().slice(0, 7) < INICIO ? INICIO : hojeSP().slice(0, 7);
  const mes = q.mes && /^\d{4}-\d{2}$/.test(q.mes) && q.mes >= INICIO ? q.mes : atual;
  const ate = mes > atual ? mes : atual;           // histórico até hoje (ou o mês escolhido, se for depois)
  const dados = await carregarProlabore(sb, ate);
  const { data: centros } = await sb.from("dfc_centros").select("id, descricao").order("descricao");
  const contas = Object.fromEntries(dados.diretores.map((d) => [d.id, contaDoDiretor(dados, d.id, ate)]));
  const ano = Number(mes.slice(0, 4));
  const emhaver = Object.fromEntries(dados.diretores.map((d) => [d.id, emHaverDoDiretor(dados, d.id, ano)]));
  const diretorSel = q.diretor && dados.diretores.some((d) => d.id === q.diretor) ? q.diretor : null;
  const aba = diretorSel
    ? (q.aba === "emhaver" || q.aba === "fixos" ? q.aba : "mes")
    : (q.aba === "ano" || q.aba === "config" ? q.aba : "geral");
  return (
    <TelaProlabore
      aba={aba} mes={mes} atual={atual}
      diretorSel={diretorSel} vigencias={dados.valores}
      diretores={dados.diretores} empresas={dados.empresas} contas={contas} emhaver={emhaver} hoje={hojeSP()}
      pessoas={dados.pessoasDiretoria} centros={(centros ?? []) as { id: number; descricao: string }[]}
      podeEditar={perfil?.papel === "diretoria" || perfil?.papel === "admin"}
    />
  );
}
