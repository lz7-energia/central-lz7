import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseUsuario } from "@/lib/supabase/server";
import { STATUS, type Campo, type StatusPedido } from "@/lib/tipos";
import { data as fmtData, dataHora, moeda, valorCampo } from "@/lib/formato";
import { CartaoConcluir, FormAtendimento, FormComentario, FormResposta } from "./Formularios";
import { TempoReal } from "../TempoReal";
import { BotaoTarefa } from "@/components/BotaoTarefa";
import { BotaoPago, BotaoWhats, Checklist } from "./Extras";

export const metadata: Metadata = { title: "Pedido" };

type Pedido = {
  id: number;
  protocolo: string;
  status: StatusPedido;
  prazo: string | null;
  criado_em: string;
  origem: string;
  dados: Record<string, unknown>;
  gestor_colab_id: string | null;
  valor: number | null;
  beneficiado: string | null;
  pago_em: string | null;
  pago_por: string | null;
  folha_comp: string | null;
  validado_em: string | null;
  validado_por: string | null;
  checklist: { item: string; feito_em: string | null; feito_por: string | null }[];
  vinculo: Record<string, string>;
  responsavel_id: string | null;
  setores: { nome: string };
  tipos_pedido: { nome: string; campos: Campo[]; regra: string | null; tem_valor: boolean };
  solicitantes: { nome: string; email: string | null; telefone: string | null; colab_id: string | null } | null;
};

type Evento = {
  id: number;
  tipo: string;
  de_status: StatusPedido | null;
  para_status: StatusPedido | null;
  texto: string | null;
  autor: string | null;
  visivel_solicitante: boolean;
  criado_em: string;
};

function descrever(e: Evento) {
  switch (e.tipo) {
    case "criado":
      return "Pedido aberto";
    case "status":
      return `${e.de_status ? STATUS[e.de_status].rotulo : "—"} → ${e.para_status ? STATUS[e.para_status].rotulo : "—"}`;
    case "aprovacao":
      return `Gestor: ${e.texto}`;
    case "responsavel":
      return e.texto ? `Responsável: ${e.texto}` : "Responsável removido";
    default:
      return e.texto;
  }
}

export default async function DetalhePedido({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const num = Number(id);
  if (!Number.isInteger(num)) notFound();
  const sb = await supabaseUsuario();

  const [{ data }, { data: eventos }, { data: equipe }, { data: aprovacoes }] = await Promise.all([
    sb
      .from("pedidos")
      .select(
        "id, protocolo, status, prazo, criado_em, origem, dados, vinculo, responsavel_id, gestor_colab_id, valor, beneficiado, pago_em, pago_por, folha_comp, validado_em, validado_por, checklist, setores(nome), tipos_pedido(nome, campos, regra, tem_valor), solicitantes(nome, email, telefone, colab_id)",
      )
      .eq("id", num)
      .maybeSingle(),
    sb.from("pedido_eventos").select("*").eq("pedido_id", num).order("criado_em"),
    sb.from("perfis").select("id, nome").eq("ativo", true).order("nome"),
    sb.from("aprovacoes").select("aprovador_email, expira_em, decisao, decidida_em").eq("pedido_id", num),
  ]);
  if (!data) notFound();
  const p = data as unknown as Pedido;
  const [{ data: gestor }, { data: dup }] = await Promise.all([
    p.gestor_colab_id ? sb.from("solicitantes").select("nome").eq("colab_id", p.gestor_colab_id).maybeSingle() : Promise.resolve({ data: null }),
    p.tipos_pedido.tem_valor ? sb.from("pedidos_valores").select("duplicado").eq("id", p.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const horasEsperando = Math.floor((Date.now() - Date.parse(p.criado_em)) / 3600000);

  // Anexos: links temporários (10 minutos) gerados com a sessão de quem está vendo.
  const links: Record<string, string> = {};
  await Promise.all(
    p.tipos_pedido.campos
      .filter((c) => c.tipo === "arquivo" && p.dados[c.chave])
      .map(async (c) => {
        const { data: s } = await sb.storage.from("anexos").createSignedUrl(String(p.dados[c.chave]), 600);
        if (s?.signedUrl) links[c.chave] = s.signedUrl;
      }),
  );

  return (
    <>
      <TempoReal pedidoId={p.id} />
      <p className="pequeno" style={{ marginBottom: 8 }}>
        <Link href="/pedidos">← Pedidos</Link>
      </p>
      <div className="cabecalho">
        <div>
          <h1>
            {p.tipos_pedido.nome} <span className="mudo" style={{ fontWeight: 500 }}>· {p.protocolo}</span>
          </h1>
          <p className="sub">
            {p.setores.nome} · {p.origem === "automatico" ? "aberto automaticamente" : `aberto por ${p.solicitantes?.nome}`} em{" "}
            {dataHora(p.criado_em)}
          </p>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <BotaoTarefa className="botao secundario pequeno" titulo={`${p.tipos_pedido.nome} · ${p.protocolo}`}
            link={{ href: `/pedidos/${p.id}`, rotulo: `Pedido ${p.protocolo}` }} />
          <span className={`etiqueta ${STATUS[p.status].cor}`} style={{ fontSize: "0.9rem", padding: "4px 12px" }}>
            {STATUS[p.status].rotulo}
          </span>
        </div>
      </div>

      <div className="duas-colunas">
        <div>
          <div className="cartao">
            <h2>Dados do pedido</h2>
            <dl className="dados">
              {p.tipos_pedido.campos.filter((c) => c.tipo !== "aviso").map((c) => (
                <div key={c.chave} style={{ display: "contents" }}>
                  <dt>{c.rotulo}</dt>
                  <dd>
                    {c.tipo === "arquivo" ? (
                      links[c.chave] ? (
                        <a href={links[c.chave]} target="_blank" rel="noopener noreferrer">
                          Abrir anexo ({String(p.dados[c.chave]).split("/").pop()})
                        </a>
                      ) : p.dados[c.chave] ? (
                        <span className="mudo">Anexo indisponível</span>
                      ) : (
                        "—"
                      )
                    ) : c.tipo === "colaborador" ? (
                      String(p.dados[`${c.chave}_nome`] ?? "—")
                    ) : c.tipo === "hospedes" && Array.isArray(p.dados[c.chave]) ? (
                      <ul style={{ margin: 0, paddingLeft: 18 }}>
                        {(p.dados[c.chave] as { nome: string; cpf: string | null; folha?: boolean }[]).map((h, i) => (
                          <li key={i}>{h.nome}{h.cpf ? ` · CPF ${h.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4")}` : " · sem CPF no cadastro"}</li>
                        ))}
                      </ul>
                    ) : c.chave === "link" && /^https?:\/\//.test(String(p.dados[c.chave] ?? "")) ? (
                      <a href={String(p.dados[c.chave])} target="_blank" rel="noopener noreferrer">{String(p.dados[c.chave])}</a>
                    ) : (
                      <>
                        {valorCampo(c.tipo, p.dados[c.chave])}
                        {c.tipo === "pix" && p.dados[`${c.chave}_origem`] ? <span className="pequeno mudo"> (do {String(p.dados[`${c.chave}_origem`])})</span> : null}
                      </>
                    )}
                  </dd>
                </div>
              ))}
              {p.tipos_pedido.regra === "hotel" && p.dados.diarias ? (
                <><dt>Diárias</dt><dd>{String(p.dados.diarias)} · {String(p.dados.pessoas ?? "")} pessoa(s)</dd></>
              ) : null}
              {p.solicitantes && (
                <>
                  <dt>Contato do solicitante</dt>
                  <dd>{[p.solicitantes.email, p.solicitantes.telefone].filter(Boolean).join(" · ") || "sem contato no cadastro"}</dd>
                </>
              )}
            </dl>
          </div>

          <div className="cartao">
            <h2>Histórico</h2>
            <ul className="historico" style={{ marginBottom: 20 }}>
              {((eventos ?? []) as Evento[]).map((e) => (
                <li key={e.id} className={e.visivel_solicitante ? "" : "interno"}>
                  <div>{descrever(e)}</div>
                  <div className="quando">
                    {dataHora(e.criado_em)} · {e.autor ?? "Sistema"}
                    {!e.visivel_solicitante && " · interno"}
                  </div>
                </li>
              ))}
            </ul>
            <FormComentario id={p.id} />
          </div>
        </div>

        <div>
          {p.status === "aguardando_aprovacao" && (
            <div className={`cartao${horasEsperando >= 24 ? " cartao-alerta" : ""}`}>
              <h2>Validação do gestor</h2>
              <p style={{ margin: "0 0 10px" }}>
                Esperando <strong>{gestor?.nome ?? "o coordenador do setor"}</strong> validar
                {horasEsperando >= 24 ? <> · <strong>há {Math.floor(horasEsperando / 24)} dia(s)</strong></> : <> · há {horasEsperando} h</>}.
              </p>
              {p.gestor_colab_id && <BotaoWhats gestorColabId={p.gestor_colab_id} rotulo="Cobrar o gestor por WhatsApp" className={horasEsperando >= 24 ? "botao pequeno" : undefined} />}
            </div>
          )}
          {p.validado_por && p.status !== "aguardando_aprovacao" && (
            <p className="pequeno mudo" style={{ margin: "0 0 12px" }}>Gestor: {p.validado_por} em {dataHora(p.validado_em)}</p>
          )}
          {p.tipos_pedido.tem_valor && p.valor != null && (
            <div className="cartao">
              <h2>Pagamento</h2>
              <div className="valor-grande">{moeda(p.valor)}</div>
              <p style={{ margin: "4px 0 10px" }}>
                {p.beneficiado && <>Para <strong>{p.beneficiado}</strong><br /></>}
                {p.pago_em
                  ? <span className="etiqueta verde">Pago em {dataHora(p.pago_em)}{p.pago_por ? ` por ${p.pago_por}` : ""}</span>
                  : p.folha_comp
                    ? <span className="etiqueta azul">Vai na folha de {p.folha_comp.slice(5, 7)}/{p.folha_comp.slice(0, 4)} (crédito no recibo)</span>
                    : <>A pagar{p.prazo ? <> · previsto para <strong>{fmtData(p.prazo)}</strong></> : null}</>}
              </p>
              {dup?.duplicado && <p className="aviso-duplicado">Atenção: há outro pedido com o mesmo valor para o mesmo beneficiado no mesmo dia. Confira antes de pagar.</p>}
              {!["aguardando_aprovacao", "recusado", "cancelado"].includes(p.status) && !p.folha_comp && <BotaoPago pedidoId={p.id} pago={!!p.pago_em} />}
              {p.tipos_pedido.regra === "reembolso" && !p.folha_comp && !p.pago_em && <p className="pequeno mudo" style={{ marginTop: 8 }}>Ao aceitar, o reembolso entra como crédito na folha do mês do pagamento.</p>}
              {p.tipos_pedido.regra === "adiantamento" && <p className="pequeno mudo" style={{ marginTop: 8 }}>Ao marcar como pago, o desconto vai sozinho para a folha do mês seguinte (Conta de colaboradores).</p>}
            </div>
          )}
          {p.checklist?.length > 0 && (
            <div className="cartao">
              <h2>Checklist ({p.checklist.filter((i) => i.feito_em).length}/{p.checklist.length})</h2>
              <Checklist pedidoId={p.id} itens={p.checklist} />
              <p className="pequeno mudo" style={{ marginTop: 8 }}>Quando a pessoa nova estiver cadastrada na folha, vincule os equipamentos entregues no estoque dela em Colaboradores e folha.</p>
            </div>
          )}
          {p.solicitantes && (
            <div style={{ margin: "0 0 14px" }}>
              <BotaoWhats pedidoId={p.id} rotulo="Avisar o solicitante por WhatsApp" />
            </div>
          )}
          {p.status === "aberto" && <FormResposta id={p.id} prazo={p.prazo} />}
          {p.solicitantes && !["recusado", "cancelado"].includes(p.status) && (
            <CartaoConcluir id={p.id} status={p.status} protocolo={p.protocolo} nome={p.solicitantes.nome} email={p.solicitantes.email} />
          )}
          <FormAtendimento
            id={p.id}
            status={p.status}
            responsavelId={p.responsavel_id}
            prazo={p.prazo}
            equipe={equipe ?? []}
          />
          {(aprovacoes ?? []).length > 0 && (
            <div className="cartao">
              <h2>Aprovação</h2>
              {(aprovacoes ?? []).map((a, i) => (
                <p key={i} className="pequeno" style={{ margin: 0 }}>
                  {a.aprovador_email}
                  <br />
                  {a.decisao
                    ? `${a.decisao === "aprovado" ? "Aprovado" : "Recusado"} em ${dataHora(a.decidida_em)}`
                    : `Pendente · link vale até ${dataHora(a.expira_em)}`}
                </p>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
