import Script from "next/script";
import { sair } from "@/app/entrar/acoes";
import { urlDaFoto, type Perfil } from "@/lib/supabase/server";
import { veAdm, type Central } from "@/lib/centrais";
import { Avatar } from "./Avatar";
import { MolduraNav } from "./MolduraNav";

// Redesenho (10/12/2026): uma navegação só. Computador = menu lateral; celular = topo fino + barra embaixo + "Mais".
export function Moldura({ perfil, central = "adm", children, classe = "" }: { perfil: Perfil; central?: Central; children: React.ReactNode; classe?: string }) {
  const sairForm = (
    <form action={sair}>
      <button className="ml-sair">Sair</button>
    </form>
  );
  return (
    <div className={`moldura${central === "obras" ? " moldura-obras" : ""}`}>
      <MolduraNav central={central} duas={veAdm(perfil)} nome={perfil.nome}
        avatar={<Avatar nome={perfil.nome} foto={urlDaFoto(perfil.foto_caminho)} tamanho={32} />}
        sair={sairForm} />
      <main className={`pagina ${classe}`}>{children}</main>
      <Script src="/tarefa-app/tarefa.js?v=1" strategy="afterInteractive" />
    </div>
  );
}
