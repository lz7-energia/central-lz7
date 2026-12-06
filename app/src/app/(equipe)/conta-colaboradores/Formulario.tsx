"use client";

import { useActionState, useState, useTransition } from "react";
import { cancelarConta, salvarConta, type EstadoConta } from "./acoes";

export type Conta = {
  id: string; colab_id: string; nome: string; valor: number; motivo: string; parcelas: number; competencia_inicial: string;
  origem: string; criado_por: string | null; criado_em: string; alterado_por: string | null;
  parcelasLista: { numero: number; competencia: string; valor: number; fechada: boolean }[];
};
const mesBR = (c: string) => `${c.slice(5, 7)}/${c.slice(0, 4)}`;

export type Inicial = { colab?: string; valor?: string; motivo?: string };
export function FormConta({ colabs, competenciaPadrao, editando, onFim, inicial }: {
  colabs: { id: string; nome: string }[]; competenciaPadrao: string; editando?: Conta | null; onFim?: () => void; inicial?: Inicial;
}) {
  const [estado, acao, salvando] = useActionState<EstadoConta, FormData>(async (s, f) => {
    const r = await salvarConta(s, f);
    if (r.ok) onFim?.();
    return r;
  }, {});
  return (
    <form action={acao} className="cartao conta-form" key={editando?.id ?? "novo"}>
      <h2>{editando ? `Alterar desconto de ${editando.nome}` : "Novo desconto"}</h2>
      {editando && <input type="hidden" name="id" value={editando.id} />}
      <div className="linha-campos">
        <div className="campo" style={{ flex: 2 }}>
          <label htmlFor="colab_id">Pessoa descontada</label>
          <select id="colab_id" name="colab_id" required defaultValue={editando?.colab_id ?? inicial?.colab ?? ""}>
            <option value="" disabled>Escolha…</option>
            {colabs.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="valor">Valor descontado (R$)</label>
          <input id="valor" name="valor" required inputMode="decimal" placeholder="0,00"
            defaultValue={editando ? String(editando.valor).replace(".", ",") : inicial?.valor ?? ""} />
        </div>
      </div>
      <div className="campo">
        <label htmlFor="motivo">Motivo (aparece no recibo)</label>
        <input id="motivo" name="motivo" required maxLength={300} defaultValue={editando?.motivo ?? inicial?.motivo ?? ""} placeholder="Ex.: multa de trânsito, uniforme extra" />
      </div>
      <div className="linha-campos">
        <div className="campo">
          <label htmlFor="competencia">Folha (competência)</label>
          <input id="competencia" name="competencia" type="month" required defaultValue={editando?.competencia_inicial ?? competenciaPadrao} />
        </div>
        <div className="campo">
          <label htmlFor="parcelas">Dividir em</label>
          <select id="parcelas" name="parcelas" defaultValue={editando?.parcelas ?? 1}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? "1 vez (sem parcelar)" : `${n} vezes`}</option>)}
          </select>
        </div>
      </div>
      <p className="pequeno mudo" style={{ marginTop: -6 }}>Entra como desconto na folha do mês escolhido (o padrão é o mês seguinte) e aparece no recibo da pessoa. Parcelado: uma parcela em cada folha.</p>
      {estado.erro && <div className="erro">{estado.erro}</div>}
      {estado.ok && <div className="ok">{estado.ok}</div>}
      <div className="acoes">
        <button className="botao" disabled={salvando}>{salvando ? "Salvando…" : editando ? "Salvar alteração" : "Lançar desconto"}</button>
        {editando && <button type="button" className="botao secundario" onClick={onFim}>Cancelar edição</button>}
      </div>
    </form>
  );
}

export function TelaConta({ contas, colabs, competenciaPadrao, podeEditar, inicial }: {
  contas: Conta[]; colabs: { id: string; nome: string }[]; competenciaPadrao: string; podeEditar: boolean; inicial?: Inicial;
}) {
  const [editando, setEditando] = useState<Conta | null>(null);
  const [pendente, iniciar] = useTransition();
  const [msg, setMsg] = useState<EstadoConta>({});
  const [busca, setBusca] = useState("");
  const lista = contas.filter((c) => !busca || [c.nome, c.motivo].some((x) => x.toLowerCase().includes(busca.toLowerCase())));
  return (
    <>
      {podeEditar && <FormConta colabs={colabs} competenciaPadrao={competenciaPadrao} editando={editando} onFim={() => setEditando(null)} inicial={editando ? undefined : inicial} />}
      {podeEditar && inicial?.motivo && !editando && <p className="pequeno mudo" style={{ marginTop: -8 }}>Desconto preenchido a partir da Frota: confira e clique em salvar.</p>}
      {msg.erro && <div className="erro">{msg.erro}</div>}
      {msg.ok && <div className="ok">{msg.ok}</div>}
      <div className="filtros"><input type="search" placeholder="Buscar pessoa ou motivo" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
      <div className="tabela-caixa">
        <table>
          <thead><tr><th>Pessoa</th><th>Motivo</th><th className="num">Valor</th><th>Folhas</th><th>Lançado</th><th></th></tr></thead>
          <tbody>
            {lista.length === 0 && <tr><td colSpan={6} className="vazio">Nenhum desconto lançado.</td></tr>}
            {lista.map((c) => {
              const travado = c.parcelasLista.some((p) => p.fechada);
              return (
                <tr key={c.id}>
                  <td><strong>{c.nome}</strong>{c.origem === "adiantamento" && <div className="pequeno mudo">do adiantamento</div>}</td>
                  <td>{c.motivo}</td>
                  <td className="num">{Number(c.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</td>
                  <td className="pequeno">
                    {c.parcelasLista.map((p) => (
                      <div key={p.numero}>
                        {c.parcelas > 1 ? `${p.numero}/${c.parcelas} · ` : ""}{mesBR(p.competencia)} · {Number(p.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                        {p.fechada ? <span className="etiqueta verde" style={{ marginLeft: 6 }}>descontado</span> : <span className="mudo"> · folha aberta</span>}
                      </div>
                    ))}
                  </td>
                  <td className="pequeno mudo">{c.criado_por ?? "—"}<br />{new Date(c.criado_em).toLocaleDateString("pt-BR")}{c.alterado_por ? ` · alterado por ${c.alterado_por}` : ""}</td>
                  <td>
                    {podeEditar && (travado
                      ? <span className="pequeno mudo" title="A folha já foi fechada e o recibo gerado">travado</span>
                      : (
                        <span style={{ display: "flex", gap: 6 }}>
                          <button type="button" className="botao secundario pequeno" onClick={() => { setEditando(c); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Alterar</button>
                          <button type="button" className="botao secundario pequeno" disabled={pendente}
                            onClick={() => { if (confirm(`Cancelar o desconto de ${c.nome}? Ele sai da folha.`)) iniciar(async () => setMsg(await cancelarConta(c.id))); }}>Cancelar</button>
                        </span>
                      ))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
