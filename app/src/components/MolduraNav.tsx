"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { IconeArea } from "@/lib/areas";
import type { Central } from "@/lib/centrais";
import { BotaoTarefa } from "./BotaoTarefa";

type Item = { href: string; rotulo: string; icone: React.ReactNode; exato?: boolean; externo?: boolean };

const svg = (d: React.ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const I = {
  hoje: svg(<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>),
  pedidos: svg(<><path d="M4 4h16v12H8l-4 4z" /><path d="M8 9h8M8 12h5" /></>),
  receber: svg(<><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 9v.01M18 15v.01" /></>),
  notas: svg(<><path d="M6 3h9l3 3v15H6z" /><path d="M9 9h6M9 13h6M9 17h3" /></>),
  clientes: svg(<><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6" /></>),
  planner: svg(<><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="8" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /><rect x="13" y="13" width="8" height="8" rx="1.5" /></>),
  obras: svg(<><path d="M3 21h18M5 21V10l7-5 7 5v11" /><path d="M9 21v-6h6v6" /></>),
  adm: svg(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M8 4v5" /></>),
  compras: svg(<><path d="M5 7h14l-1.5 10h-11z" /><path d="M9 7V5a3 3 0 0 1 6 0v2" /></>),
  logistica: svg(<><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" /><circle cx="7" cy="18" r="1.8" /><circle cx="17" cy="18" r="1.8" /></>),
  busca: svg(<><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>),
  mais: svg(<><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></>),
  fechar: svg(<path d="M6 6l12 12M18 6L6 18" />),
};
const area = (id: "financeiro" | "fiscal" | "rh" | "adm") => <IconeArea id={id} tamanho={20} />;

function listas(central: Central, duas: boolean) {
  if (central === "obras") {
    return {
      principal: [{ href: "/obras", rotulo: "Hoje", icone: I.hoje, exato: true }] as Item[],
      grupos: [
        { titulo: "Áreas", itens: [
          { href: "/obras/compras", rotulo: "Compras", icone: I.compras },
          { href: "/obras/logistica", rotulo: "Logística", icone: I.logistica },
          { href: "/obras/obras", rotulo: "Obras", icone: I.obras },
        ] as Item[] },
        { titulo: "Ferramentas", itens: [
          { href: "/obras/cronograma", rotulo: "Cronograma", icone: I.notas, externo: true },
          { href: "/planner", rotulo: "Planner", icone: I.planner, externo: true },
          ...(duas ? [{ href: "/inicio", rotulo: "Central Administrativa", icone: I.adm }] : []),
        ] as Item[] },
      ],
      barra: ["/obras", "/obras/logistica", "/obras/obras", "/planner"],
    };
  }
  return {
    principal: [{ href: "/inicio", rotulo: "Hoje", icone: I.hoje }] as Item[],
    grupos: [
      { titulo: "Áreas", itens: [
        { href: "/area/financeiro", rotulo: "Financeiro", icone: area("financeiro") },
        { href: "/area/fiscal", rotulo: "Fiscal", icone: area("fiscal") },
        { href: "/area/rh", rotulo: "RH", icone: area("rh") },
        { href: "/area/adm", rotulo: "ADM", icone: area("adm") },
      ] as Item[] },
      { titulo: "Ferramentas", itens: [
        { href: "/pedidos", rotulo: "Pedidos", icone: I.pedidos },
        { href: "/recebiveis", rotulo: "Recebíveis", icone: I.receber },
        { href: "/painel", rotulo: "Notas a emitir", icone: I.notas },
        { href: "/clientes", rotulo: "Clientes", icone: I.clientes },
        { href: "/planner", rotulo: "Planner", icone: I.planner, externo: true },
        ...(duas ? [{ href: "/obras", rotulo: "Central de Obras", icone: I.obras }] : []),
      ] as Item[] },
    ],
    barra: ["/inicio", "/pedidos", "/recebiveis", "/planner"],
  };
}

export function MolduraNav({ central, duas, nome, avatar, sair }: { central: Central; duas: boolean; nome: string; avatar: React.ReactNode; sair: React.ReactNode }) {
  const caminho = usePathname();
  const [aberto, setAberto] = useState(false);
  useEffect(() => { setAberto(false); }, [caminho]);
  useEffect(() => {
    document.body.classList.toggle("ml-travado", aberto);
    return () => document.body.classList.remove("ml-travado");
  }, [aberto]);

  const { principal, grupos, barra } = listas(central, duas);
  const todos = [...principal, ...grupos.flatMap((g) => g.itens)];
  // ativo = o item cujo endereço mais longo combina com a página
  const ativo = todos.filter((i) => (i.exato ? caminho === i.href : caminho === i.href || caminho.startsWith(i.href + "/")))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const link = (i: Item, cls = "ml-item") => {
    const classe = `${cls}${ativo === i.href ? " ativo" : ""}`;
    const dentro = <>{i.icone}<span>{i.rotulo}</span></>;
    // planner e cronograma são páginas próprias (fora do app React): link comum
    return i.externo
      ? <a key={i.href} href={i.href} className={classe}>{dentro}</a>
      : <Link key={i.href} href={i.href} className={classe} aria-current={ativo === i.href ? "page" : undefined}>{dentro}</Link>;
  };
  const logo = (
    <Link href={central === "obras" ? "/obras" : "/inicio"} className="ml-logo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-lz7-branco.png" alt="LZ7" width={376} height={156} />
      <span>{central === "obras" ? "Obras" : "Central"}</span>
    </Link>
  );
  const busca = central === "adm" && (
    <form action="/busca" className="ml-busca" role="search">
      {I.busca}
      <input type="search" name="q" placeholder="Buscar cliente, projeto, placa…" aria-label="Buscar na Central" />
    </form>
  );
  const menu = (
    <>
      <nav className="ml-nav" aria-label="Menu principal">
        {principal.map((i) => link(i))}
        {grupos.map((g) => (
          <div key={g.titulo} className="ml-grupo">
            <div className="ml-grupo-titulo">{g.titulo}</div>
            {g.itens.map((i) => link(i))}
          </div>
        ))}
      </nav>
      <div className="ml-rodape">
        <BotaoTarefa className="ml-tarefa" title="Criar tarefa no planner com link para esta tela">+ Nova tarefa</BotaoTarefa>
        <Link href="/perfil" className={`ml-pessoa${caminho.startsWith("/perfil") ? " ativo" : ""}`} title="Meu perfil">
          {avatar}<span>{nome.split(" ")[0]}</span>
        </Link>
        {sair}
      </div>
    </>
  );

  return (
    <>
      {/* computador */}
      <aside className="ml-lateral">
        {logo}
        {busca}
        {menu}
      </aside>

      {/* celular: topo fino */}
      <header className="ml-topo">
        {logo}
        <div className="ml-topo-acoes">
          {central === "adm" && <Link href="/busca" className="ml-icone" aria-label="Buscar">{I.busca}</Link>}
          <Link href="/perfil" className="ml-icone" aria-label="Meu perfil">{avatar}</Link>
        </div>
      </header>

      {/* celular: barra embaixo */}
      <nav className="ml-barra" aria-label="Atalhos">
        {barra.map((h) => { const i = todos.find((x) => x.href === h)!; return link(i, "ml-barra-item"); })}
        <button type="button" className={`ml-barra-item${aberto ? " ativo" : ""}`} onClick={() => setAberto((v) => !v)} aria-expanded={aberto}>
          {I.mais}<span>Mais</span>
        </button>
      </nav>

      {aberto && (
        <div className="ml-folha-fundo" onClick={() => setAberto(false)}>
          <div className="ml-folha" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Menu">
            <div className="ml-folha-cab">
              <strong>Menu</strong>
              <button type="button" className="ml-icone" onClick={() => setAberto(false)} aria-label="Fechar">{I.fechar}</button>
            </div>
            {busca}
            {menu}
          </div>
        </div>
      )}
    </>
  );
}
