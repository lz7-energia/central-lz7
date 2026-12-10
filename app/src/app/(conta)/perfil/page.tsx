import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { perfilAtual, supabaseUsuario, urlDaFoto } from "@/lib/supabase/server";
import { Avisos } from "./Avisos";
import { Avatar } from "@/components/Avatar";
import { FormDados, FormFoto, FormSenha } from "./Formularios";

export const metadata: Metadata = { title: "Meu perfil" };
export const dynamic = "force-dynamic";

const PAPEIS = { admin: "Administrador", equipe: "Equipe da central", diretoria: "Diretoria", obras: "Central de Obras" };

export default async function Perfil() {
  const perfil = await perfilAtual();
  if (!perfil) redirect("/entrar");
  const foto = urlDaFoto(perfil.foto_caminho);
  const sb = await supabaseUsuario();
  const [{ data: prefs }, { count: aparelhos }] = await Promise.all([
    sb.from("avisos_prefs").select("email_diario, hora, sabado, push_diario, push_planner").eq("pessoa", perfil.id).maybeSingle(),
    sb.from("push_inscricoes").select("id", { count: "exact", head: true }).eq("pessoa", perfil.id),
  ]);

  return (
    <>
      <div className="perfil-topo">
        <Avatar nome={perfil.nome} foto={foto} tamanho={88} />
        <div>
          <h1>{perfil.nome}</h1>
          <p className="mudo" style={{ margin: 0 }}>
            {perfil.cargo ? `${perfil.cargo} · ` : ""}{PAPEIS[perfil.papel]} · {perfil.email}
          </p>
        </div>
      </div>
      <div className="grade-perfil">
        <section className="cartao">
          <h2>Foto</h2>
          <FormFoto temFoto={Boolean(foto)} />
        </section>
        <section className="cartao">
          <h2>Seus dados</h2>
          <FormDados nome={perfil.nome} cargo={perfil.cargo ?? ""} telefone={perfil.telefone ?? ""} email={perfil.email} />
        </section>
        <section className="cartao">
          <h2>Trocar senha</h2>
          <FormSenha />
        </section>
        <section className="cartao" id="avisos">
          <h2>Avisos</h2>
          <Avisos email={perfil.email} aparelhos={aparelhos ?? 0}
            inicial={prefs ?? { email_diario: false, hora: 7, sabado: false, push_diario: true, push_planner: true }} />
        </section>
      </div>
      {perfil.papel === "admin" && (
        <p className="pequeno mudo" style={{ marginTop: 24, textAlign: "right" }}><a href="/sistema" className="mudo">Sistema</a></p>
      )}
    </>
  );
}
