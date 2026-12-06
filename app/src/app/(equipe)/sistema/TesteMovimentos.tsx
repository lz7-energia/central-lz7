"use client";

import { useState, useTransition } from "react";
import { compararMovimentos, testarMovimentos, type Comparacao } from "./acoes";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dBR = (d: string) => d.split("-").reverse().join("/");

// Teste de 06/12/2026: a API movimentosBancarios/ do Flow traz as mesmas linhas do Excel da conciliação?
export function TesteMovimentos({ mesPadrao }: { mesPadrao: string }) {
  const [mes, setMes] = useState(mesPadrao);
  const [msg, setMsg] = useState<string | null>(null);
  const [res, setRes] = useState<Comparacao | null>(null);
  const [pend, start] = useTransition();

  return (
    <>
      <p className="pequeno mudo" style={{ marginTop: 0 }}>
        Confere se o Flow entrega pela API as mesmas linhas do Excel de Movimento Bancário. Nada muda na conciliação: é só comparação.
        Se bater em todos os bancos, a conciliação pode passar a puxar sozinha.
      </p>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <input type="month" value={mes} onChange={(e) => setMes(e.target.value)} style={{ width: 170 }} />
        <button className="botao secundario" disabled={pend} onClick={() => start(async () => { const r = await testarMovimentos(mes); setMsg(r.erro ?? r.ok ?? null); })}>
          1. Puxar do Flow
        </button>
        <button className="botao" disabled={pend} onClick={() => start(async () => { const r = await compararMovimentos(mes); setMsg(r.erro ?? null); setRes(r.dados ?? null); })}>
          2. Comparar
        </button>
        {msg && <span className="pequeno">{msg}</span>}
      </div>
      {res && (
        <div style={{ marginTop: 12 }}>
          <p className="pequeno">{res.movimentos_api} movimento(s) da API em {res.mes}{res.ultima_copia ? ` · copiados em ${new Date(res.ultima_copia).toLocaleString("pt-BR")}` : " · ainda não copiados"}.</p>
          {res.conciliacoes.length === 0 ? <p className="mudo">Nenhuma conciliação começa nesse mês.</p> : (
            <div className="tabela-caixa"><table>
              <thead><tr><th>Conciliação</th><th>Banco na API</th><th className="num">Excel</th><th className="num">API</th><th className="num">Iguais</th><th>Resultado</th></tr></thead>
              <tbody>
                {res.conciliacoes.map((c) => {
                  const bate = c.excel > 0 && c.iguais === c.excel && c.api === c.excel;
                  return (
                    <tr key={c.conciliacao}>
                      <td>{c.banco}<div className="pequeno mudo">{dBR(c.ini)} a {dBR(c.fim)}</div></td>
                      <td>{c.banco_api ?? "—"}<div className="pequeno mudo">{Object.entries(c.bancos_api).map(([b, n]) => `${b}: ${n}`).join(" · ")}</div></td>
                      <td className="num">{c.excel}</td><td className="num">{c.api}</td><td className="num">{c.iguais}</td>
                      <td>
                        <strong style={{ color: bate ? "#1f7a4d" : "#b4471f" }}>{bate ? "✓ Bate" : "Diferente"}</strong>
                        {c.sinal_invertido > 0 && <div className="pequeno">{c.sinal_invertido} com o sinal trocado</div>}
                        {!bate && (
                          <details><summary className="pequeno">ver diferenças</summary>
                            <div className="pequeno"><b>Só no Excel:</b> {c.so_excel.map((x) => `${dBR(x.data)} ${brl(x.valor)} ${x.historico}`).join(" | ") || "—"}</div>
                            <div className="pequeno"><b>Só na API:</b> {c.so_api.map((x) => `${dBR(x.data)} ${brl(x.valor)} ${x.historico}`).join(" | ") || "—"}</div>
                          </details>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          )}
        </div>
      )}
    </>
  );
}
