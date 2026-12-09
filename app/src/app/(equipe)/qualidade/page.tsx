import type { Metadata } from "next";
import Link from "next/link";
import { supabaseUsuario } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Qualidade dos dados" };
export const dynamic = "force-dynamic";

type Linha = { grupo: string; chave: string; titulo: string; dica: string; qtd: number; exemplos: { txt: string | null; sub?: string | null; link?: string | null }[] };

// "O que está faltando": cadastros incompletos que atrapalham as outras telas (função qualidade_dados no banco).
export default async function Qualidade() {
  const sb = await supabaseUsuario();
  const { data, error } = await sb.rpc("qualidade_dados");
  if (error) return (
    <div className="cartao"><h1 style={{ marginTop: 0 }}>Qualidade dos dados</h1>
      <p className="mudo">Rode o SQL <code>20261209000053_qualidade_dados.sql</code> para ligar esta tela.</p></div>
  );
  const linhas = ((data ?? []) as Linha[]).filter((l) => l.qtd > 0);
  const grupos = [...new Set(linhas.map((l) => l.grupo))];
  const total = linhas.reduce((s, l) => s + l.qtd, 0);
  return (
    <>
      <div className="cabecalho">
        <div>
          <h1>Qualidade dos dados</h1>
          <p className="sub">{total === 0 ? "Nada faltando nos cadastros." : `${total} cadastro(s) incompleto(s) em ${linhas.length} verificação(ões).`}</p>
        </div>
      </div>
      {grupos.map((g) => (
        <section key={g} className="cartao" style={{ marginBottom: 16 }}>
          <h2 style={{ marginTop: 0 }}>{g}</h2>
          {linhas.filter((l) => l.grupo === g).map((l) => (
            <details key={l.chave} className="qd-item">
              <summary><span className="qd-qtd">{l.qtd}</span> <b>{l.titulo}</b></summary>
              <p className="pequeno mudo" style={{ margin: "6px 0 8px" }}>{l.dica}</p>
              <ul className="qd-lista">
                {l.exemplos.slice(0, 15).map((e, i) => (
                  <li key={i}>{e.link ? <Link href={e.link}>{e.txt || "(sem nome)"}</Link> : (e.txt || "(sem nome)")}{e.sub && <span className="pequeno mudo"> · {e.sub}</span>}</li>
                ))}
              </ul>
              {l.qtd > 15 && <p className="pequeno mudo" style={{ margin: "4px 0 0" }}>e mais {l.qtd - 15}.</p>}
            </details>
          ))}
        </section>
      ))}
      {total === 0 && <div className="cartao"><p style={{ margin: 0 }}>Tudo em dia. ✓</p></div>}
    </>
  );
}
