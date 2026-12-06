import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { perfilAtual, supabaseUsuario } from "@/lib/supabase/server";
import { dataHora } from "@/lib/formato";
import { BotaoAtualizar } from "./BotaoAtualizar";
import { TesteMovimentos } from "./TesteMovimentos";

export const metadata: Metadata = { title: "Sistema" };
export const dynamic = "force-dynamic";

type Rodada = { iniciada_em: string; terminada_em: string | null; registros: number | null; sucesso: boolean | null; erro: string | null };
type Saude = {
  agora: string;
  sincronizacoes: { recurso: string; nome: string; rodadas: Rodada[] }[];
  agendamentos: { nome: string; quando: string; ativo: boolean; ultima: { inicio: string; status: string; mensagem: string | null } | null }[];
  planner: { nome: string; ligado: boolean; ultima: string | null; status: string | null; mensagem: string | null }[];
};

type Acesso = { id: string; nome: string; email: string | null; papel: string; ativo: boolean; criado_em: string | null; ultimo_login: string | null;
  ultimo_acesso: string | null; dias_30: number; vezes_30: number; dias: { dia: string; vezes: number; primeiro: string; ultimo: string }[] };
type ErroSite = { id: number; em: string; pagina: string | null; mensagem: string; detalhe: string | null; navegador: string | null; perfis: { nome: string } | null };
const PAPEL: Record<string, string> = { equipe: "Equipe", admin: "Administrador", diretoria: "Diretoria", obras: "Obras" };

const situacao = (r?: Rodada) =>
  !r ? { t: "Nunca rodou", c: "cinza" } : r.sucesso === null ? { t: "Rodando", c: "alerta" } : r.sucesso ? { t: "Ok", c: "ok" } : { t: "Falhou", c: "perigo" };
const duracao = (r: Rodada) => (r.terminada_em ? `${Math.max(1, Math.round((Date.parse(r.terminada_em) - Date.parse(r.iniciada_em)) / 1000))} s` : "—");

// Página de bastidor: fora dos menus, só o administrador entra (outros recebem "não encontrada").
export default async function Sistema() {
  const perfil = await perfilAtual();
  if (perfil?.papel !== "admin") notFound();
  const sb = await supabaseUsuario();
  const [{ data, error }, { data: acessosD }, { data: errosD }] = await Promise.all([
    sb.rpc("admin_saude"),
    sb.rpc("admin_acessos"),
    sb.from("erros_site").select("id, em, pagina, mensagem, detalhe, navegador, perfis(nome)").order("em", { ascending: false }).limit(60),
  ]);
  const acessos = (acessosD ?? []) as Acesso[];
  const erros = (errosD ?? []) as unknown as ErroSite[];
  if (error || !data) return <div className="erro">Não foi possível ler a saúde do sistema: {error?.message}</div>;
  const s = data as Saude;
  const minutos = (iso: string) => Math.round((Date.parse(s.agora) - Date.parse(iso)) / 60000);

  return (
    <>
      <div className="cabecalho">
        <div>
          <h1>Sistema</h1>
          <p className="sub">Bastidores: sincronizações com o Flow, agendamentos, <a href="#acessos">quem tem acesso</a>, <a href="#erros">erros das telas</a> e o planner. Só o administrador vê esta página.</p>
        </div>
      </div>

      <section className="cartao" style={{ marginBottom: 16 }}>
        <h2 style={{ marginTop: 0 }}>Sincronizações</h2>
        <div className="tabela-caixa"><table>
          <thead><tr><th>O quê</th><th>Situação</th><th>Última rodada</th><th>Registros</th><th>Últimas 8</th><th></th></tr></thead>
          <tbody>{s.sincronizacoes.map((x) => {
            const u = x.rodadas[0], st = situacao(u);
            const falhasSeguidas = x.rodadas.findIndex((r) => r.sucesso !== false);
            return (
              <tr key={x.recurso}>
                <td><b>{x.nome}</b></td>
                <td><span className={`chip-proj ${st.c}`}>{st.t}</span>
                  {falhasSeguidas >= 2 && <div className="pequeno atrasado">{falhasSeguidas} falhas seguidas</div>}
                  {u?.erro && <div className="pequeno mudo" style={{ maxWidth: 340 }}>{u.erro}</div>}</td>
                <td className="pequeno">{u ? <>{dataHora(u.iniciada_em)}<div className="mudo">há {minutos(u.iniciada_em)} min · {duracao(u)}</div></> : "—"}</td>
                <td className="pequeno">{u?.registros ?? "—"}</td>
                <td><span className="sist-historico">{[...x.rodadas].reverse().map((r, i) => (
                  <span key={i} className={situacao(r).c} title={`${dataHora(r.iniciada_em)} · ${situacao(r).t}${r.erro ? ` · ${r.erro}` : ""}`} />
                ))}</span></td>
                <td style={{ textAlign: "right" }}><BotaoAtualizar recurso={x.recurso} /></td>
              </tr>
            );
          })}</tbody>
        </table></div>
        <p className="pequeno mudo" style={{ margin: "8px 0 0" }}>Cada função recusa uma nova rodada se outra rodou há menos de 10 minutos, para não pesar o Flow.</p>
      </section>

      <section className="cartao" style={{ marginBottom: 16 }}>
        <h2 style={{ marginTop: 0 }}>Agendamentos</h2>
        {s.agendamentos.length === 0 ? <p className="mudo">Nenhum agendamento encontrado.</p> : (
          <div className="tabela-caixa"><table>
            <thead><tr><th>Nome</th><th>Quando (UTC)</th><th>Ligado</th><th>Última execução</th></tr></thead>
            <tbody>{s.agendamentos.map((a) => (
              <tr key={a.nome}>
                <td className="pequeno"><b>{a.nome}</b></td>
                <td className="pequeno"><code>{a.quando}</code></td>
                <td>{a.ativo ? <span className="chip-proj ok">Sim</span> : <span className="chip-proj cinza">Não</span>}</td>
                <td className="pequeno">{a.ultima ? <>{dataHora(a.ultima.inicio)} · <span className={a.ultima.status === "succeeded" ? "" : "atrasado"}>{a.ultima.status === "succeeded" ? "ok" : a.ultima.status}</span>
                  {a.ultima.status !== "succeeded" && a.ultima.mensagem && <div className="mudo">{a.ultima.mensagem}</div>}</> : "—"}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>

      <section className="cartao" style={{ marginBottom: 16 }} id="acessos">
        <h2 style={{ marginTop: 0 }}>Quem tem acesso</h2>
        <p className="pequeno mudo" style={{ marginTop: -4 }}>Cada pessoa com login. "Vezes" conta as entradas (blocos de até 3 horas de uso); clique na pessoa para ver os dias.</p>
        <div className="tabela-caixa"><table>
          <thead><tr><th>Pessoa</th><th>Perfil</th><th>Último acesso</th><th>Últimos 30 dias</th></tr></thead>
          <tbody>{acessos.map((a) => {
            const ult = a.ultimo_acesso ?? a.ultimo_login;
            return (
              <tr key={a.id} className={a.ativo ? "" : "apagado"}>
                <td>
                  <details className="sist-acesso">
                    <summary><b>{a.nome}</b><div className="pequeno mudo">{a.email ?? "sem e-mail"}</div></summary>
                    {a.dias.length === 0 ? <p className="pequeno mudo">Nenhuma entrada registrada desde 06/12/2026.</p> : (
                      <ul className="pequeno">{a.dias.map((d) => (
                        <li key={d.dia}>{d.dia.split("-").reverse().join("/")}: {d.vezes} vez{d.vezes === 1 ? "" : "es"}, das {dataHora(d.primeiro).slice(-5)} às {dataHora(d.ultimo).slice(-5)}</li>
                      ))}</ul>
                    )}
                  </details>
                </td>
                <td className="pequeno">{PAPEL[a.papel] ?? a.papel}{a.ativo ? "" : <div className="atrasado">desativado</div>}</td>
                <td className="pequeno">{ult ? dataHora(ult) : <span className="atrasado">nunca entrou</span>}</td>
                <td className="pequeno">{a.dias_30 ? `${a.dias_30} dia${a.dias_30 === 1 ? "" : "s"} · ${a.vezes_30} vez${a.vezes_30 === 1 ? "" : "es"}` : <span className="mudo">—</span>}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
        <p className="pequeno mudo" style={{ margin: "8px 0 0" }}>O histórico por dia começou em 06/12/2026; antes disso só existe o último login.</p>
      </section>

      <section className="cartao" style={{ marginBottom: 16 }} id="erros">
        <h2 style={{ marginTop: 0 }}>Erros das telas <span className="contador">{erros.length}</span></h2>
        {erros.length === 0 ? <p className="mudo">Nenhum erro registrado. 🎉</p> : (
          <div className="tabela-caixa"><table>
            <thead><tr><th>Quando</th><th>Quem</th><th>Tela</th><th>Erro</th></tr></thead>
            <tbody>{erros.map((e) => (
              <tr key={e.id}>
                <td className="pequeno" style={{ whiteSpace: "nowrap" }}>{dataHora(e.em)}</td>
                <td className="pequeno">{e.perfis?.nome ?? "—"}</td>
                <td className="pequeno"><code>{e.pagina ?? "—"}</code></td>
                <td className="pequeno"><details><summary>{e.mensagem}</summary>
                  {e.detalhe && <pre className="sist-pre">{e.detalhe}</pre>}{e.navegador && <div className="mudo">{e.navegador}</div>}</details></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <p className="pequeno mudo" style={{ margin: "8px 0 0" }}>Guardados por 90 dias. O mesmo erro da mesma pessoa conta uma vez a cada 10 minutos.</p>
      </section>

      <section className="cartao" style={{ marginBottom: 16 }} id="movimentos">
        <h2 style={{ marginTop: 0 }}>Teste: movimentos bancários do Flow × conciliação</h2>
        <TesteMovimentos mesPadrao={(() => { const d = new Date(); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); })()} />
      </section>

      <section className="cartao">
        <h2 style={{ marginTop: 0 }}>Planner e ClickUp</h2>
        {s.planner.length === 0 ? <p className="mudo">Ninguém ligou o ClickUp ainda.</p> : (
          <div className="tabela-caixa"><table>
            <thead><tr><th>Pessoa</th><th>ClickUp</th><th>Última sincronização</th><th>Situação</th></tr></thead>
            <tbody>{s.planner.map((p) => (
              <tr key={p.nome}>
                <td><b>{p.nome}</b></td>
                <td>{p.ligado ? <span className="chip-proj ok">Ligado</span> : <span className="chip-proj cinza">Desligado</span>}</td>
                <td className="pequeno">{p.ultima ? <>{dataHora(p.ultima)} <span className="mudo">(há {minutos(p.ultima)} min)</span></> : "—"}</td>
                <td className="pequeno">{p.status === "erro" ? <span className="atrasado">Erro: {p.mensagem}</span> : p.status ?? "—"}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
