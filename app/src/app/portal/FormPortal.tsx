"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Script from "next/script";
import type { Campo, OpcoesPortal, TipoPortal } from "@/lib/tipos";
import { dataPrevista, diarias, pagamentoHoje } from "@/lib/pedidos-regras";

type Resultado = { protocolo: string; link: string; aprovacao: boolean; gestor?: string | null; temEmail: boolean; prevista?: string | null };
const br = (d?: string | null) => (d ? d.split("-").reverse().join("/") : "");

export function FormPortal({ opcoes, chaveAntirrobo }: { opcoes: OpcoesPortal; chaveAntirrobo: string | null }) {
  const [setorId, setSetorId] = useState<string | null>(null);
  const [tipoId, setTipoId] = useState<number | null>(null);
  const [solicitanteId, setSolicitanteId] = useState("");
  const [valores, setValores] = useState<Record<string, string>>({}); // campos que mudam outros (colaborador, datas)
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [copiado, setCopiado] = useState(false);

  const tipos = useMemo(() => opcoes.tipos.filter((t) => t.setor_id === setorId), [opcoes.tipos, setorId]);
  const tipo = opcoes.tipos.find((t) => t.id === tipoId) ?? null;
  const mudar = (k: string, v: string) => setValores((x) => ({ ...x, [k]: v }));

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!tipo) return;
    setErro(null);
    setEnviando(true);
    try {
      const form = new FormData(e.currentTarget);
      form.set("tipo_id", String(tipo.id));
      const r = await fetch("/api/portal", { method: "POST", body: form });
      const j = await r.json().catch(() => ({ erro: "Resposta inválida do servidor." }));
      if (!r.ok) {
        setErro(j.erro || "Não foi possível enviar o pedido.");
        (window as unknown as { turnstile?: { reset: () => void } }).turnstile?.reset();
      } else {
        setResultado(j);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch {
      setErro("Sem conexão. Verifique a internet e tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  if (resultado) {
    return (
      <div className="cartao">
        <div className="ok">Pedido enviado.</div>
        <p className="mudo" style={{ marginBottom: 4 }}>Seu protocolo</p>
        <div className="protocolo">{resultado.protocolo}</div>
        <p style={{ marginTop: 16 }}>
          {resultado.aprovacao
            ? `O pedido foi para a validação do gestor do seu setor${resultado.gestor ? ` (${resultado.gestor})` : ""}. Depois de validado, ele segue para a equipe.`
            : `O pedido já está na fila do setor${resultado.prevista ? `, com previsão para ${br(resultado.prevista)}` : ""}.`}{" "}
          {resultado.temEmail ? "Você vai receber um e-mail com o link para acompanhar." : "Guarde o link abaixo: é por ele que você acompanha o pedido."}
        </p>
        <label htmlFor="link">Link para acompanhar</label>
        <div className="copiavel">
          <input id="link" type="text" readOnly value={resultado.link} onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="botao secundario" onClick={() => { navigator.clipboard?.writeText(resultado.link); setCopiado(true); }}>
            {copiado ? "Copiado" : "Copiar"}
          </button>
        </div>
        <div className="acoes" style={{ marginTop: 20 }}>
          <a className="botao" href={resultado.link}>Ver o pedido</a>
          <button type="button" className="botao secundario"
            onClick={() => { setResultado(null); setTipoId(null); setSetorId(null); setCopiado(false); setValores({}); }}>
            Abrir outro pedido
          </button>
        </div>
      </div>
    );
  }

  return (
    <form className="cartao" onSubmit={enviar}>
      {chaveAntirrobo && <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer />}

      <div className="bloco">
        <p className="passo">1. Setor</p>
        <div className="grade-opcoes" role="radiogroup" aria-label="Setor">
          {opcoes.setores.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={setorId === s.id}
              className={`opcao${setorId === s.id ? " marcada" : ""}`}
              onClick={() => { setSetorId(s.id); setTipoId(null); setErro(null); setValores({}); }}>
              {s.nome}
            </button>
          ))}
        </div>
      </div>

      {setorId && (
        <div className="bloco">
          <p className="passo">2. Tipo de pedido</p>
          {tipos.length === 0 ? (
            <p className="mudo">Nenhum tipo de pedido disponível para este setor.</p>
          ) : (
            <div className="lista-opcoes" role="radiogroup" aria-label="Tipo de pedido">
              {tipos.map((t) => (
                <button key={t.id} type="button" role="radio" aria-checked={tipoId === t.id}
                  className={`opcao${tipoId === t.id ? " marcada" : ""}`}
                  onClick={() => { setTipoId(t.id); setErro(null); setValores({}); }}>
                  {t.nome}
                  {t.exige_aprovacao && <small>Precisa da validação do gestor do seu setor</small>}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {tipo && (
        <div className="bloco" key={tipo.id}>
          <p className="passo">3. Dados do pedido</p>
          {tipo.descricao && <p className="aviso-portal">{tipo.descricao}</p>}
          <AvisoData tipo={tipo} valores={valores} />

          <div className="campo">
            <label htmlFor="solicitante_id">Seu nome<span className="obrig">*</span></label>
            <select id="solicitante_id" name="solicitante_id" required value={solicitanteId} onChange={(e) => setSolicitanteId(e.target.value)}>
              <option value="" disabled>Escolha seu nome</option>
              {opcoes.solicitantes.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
            {opcoes.solicitantes.length === 0 && (
              <p className="pequeno mudo" style={{ marginTop: 6 }}>A lista de nomes ainda não foi cadastrada. Avise a equipe da central.</p>
            )}
            {tipo.so_cooperado && solicitanteId && !tipo.campos.some((c) => c.tipo === "colaborador")
              && !opcoes.solicitantes.find((s) => String(s.id) === solicitanteId)?.cooperado && (
              <p className="pequeno" style={{ marginTop: 6, color: "var(--perigo)" }}>Este pedido é exclusivo para cooperados (pelo cadastro da folha).</p>
            )}
          </div>

          {tipo.campos.map((c) => (
            <CampoForm key={c.chave} campo={c} opcoes={opcoes} solicitanteId={solicitanteId} valores={valores} mudar={mudar} />
          ))}

          <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
            <label htmlFor="site">Não preencha</label>
            <input id="site" name="site" type="text" tabIndex={-1} autoComplete="off" />
          </div>

          {chaveAntirrobo && <div className="cf-turnstile campo" data-sitekey={chaveAntirrobo} data-language="pt-br" />}

          {erro && <div className="erro">{erro}</div>}
          <button className="botao" type="submit" disabled={enviando}>{enviando ? "Enviando…" : "Enviar pedido"}</button>
        </div>
      )}
    </form>
  );
}

/** Aviso da data prevista: 14h da Solicitação de Pagamento, 5º dia útil do reembolso, 3 dias úteis do adiantamento, diárias do hotel. */
function AvisoData({ tipo, valores }: { tipo: TipoPortal; valores: Record<string, string> }) {
  const [, tic] = useState(0);
  useEffect(() => { const t = setInterval(() => tic((x) => x + 1), 60_000); return () => clearInterval(t); }, []);
  const prev = dataPrevista(tipo.regra, valores, tipo.prazo_dias ?? 3);
  if (tipo.regra === "pagamento") {
    return pagamentoHoje()
      ? <p className="aviso-portal ok-portal">Pedido até as 14h: pago hoje.</p>
      : <p className="aviso-portal alerta-portal">Pedido feito depois das 14h (ou fora de dia útil): este pedido será pago no próximo dia útil, <strong>{br(prev)}</strong>.</p>;
  }
  if (tipo.regra === "reembolso") return <p className="aviso-portal">O reembolso deste pedido cai em <strong>{br(prev)}</strong> (5º dia útil do mês seguinte).</p>;
  if (tipo.regra === "adiantamento") return <p className="aviso-portal">O adiantamento cai até <strong>{br(prev)}</strong> (3 dias úteis).</p>;
  if (tipo.regra === "hotel") {
    const n = diarias(valores.entrada, valores.saida);
    return n ? <p className="aviso-portal">{n} {n === 1 ? "diária" : "diárias"}.</p> : null;
  }
  return null;
}

function CampoForm({ campo, opcoes, solicitanteId, valores, mudar }: {
  campo: Campo; opcoes: OpcoesPortal; solicitanteId: string; valores: Record<string, string>; mudar: (k: string, v: string) => void;
}) {
  const id = `campo_${campo.chave}`;
  const obrig = Boolean(campo.obrigatorio);
  const rotulo = (
    <label htmlFor={id}>
      {campo.rotulo}
      {obrig && <span className="obrig">*</span>}
    </label>
  );
  let entrada: React.ReactNode;
  switch (campo.tipo) {
    case "aviso":
      return <p className="aviso-portal alerta-portal">{campo.rotulo}</p>;
    case "texto_longo":
      entrada = <textarea id={id} name={id} required={obrig} maxLength={5000} />;
      break;
    case "numero":
      entrada = <input id={id} name={id} type="number" step="0.01" min="0" inputMode="decimal" required={obrig} defaultValue={campo.padrao} />;
      break;
    case "data":
      entrada = <input id={id} name={id} type="date" required={obrig} onChange={(e) => mudar(campo.chave, e.target.value)} />;
      break;
    case "lista":
      return <CampoLista campo={campo} id={id} rotulo={rotulo} />;
    case "multipla":
      return (
        <fieldset className="campo">
          <legend>{campo.rotulo}{obrig && <span className="obrig">*</span>}</legend>
          <div className="marcar-varios">
            {(campo.opcoes ?? []).map((o) => (
              <label key={o} className="marcar"><input type="checkbox" name={id} value={o} /> {o}</label>
            ))}
          </div>
        </fieldset>
      );
    case "sugestao":
      return <CampoSugestao campo={campo} id={id} rotulo={rotulo} />;
    case "pix": {
      const pessoaId = campo.de ? valores[campo.de] : solicitanteId;
      const pessoa = opcoes.solicitantes.find((s) => String(s.id) === pessoaId);
      return <CampoPix key={`${pessoaId}`} campo={campo} id={id} rotulo={rotulo} fim={pessoa?.pix_fim ?? null} />;
    }
    case "colaborador": {
      const lista = opcoes.solicitantes.filter((s) => campo.filtro !== "cooperado" || s.cooperado);
      entrada = (
        <select id={id} name={id} required={obrig} defaultValue="" onChange={(e) => mudar(campo.chave, e.target.value)}>
          <option value="" disabled>Escolha…</option>
          {lista.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
        </select>
      );
      break;
    }
    case "placa":
      return <CampoPlaca campo={campo} id={id} rotulo={rotulo} placas={opcoes.placas ?? []} />;
    case "hospedes":
      return <CampoHospedes campo={campo} id={id} solicitantes={opcoes.solicitantes} />;
    case "arquivo":
      entrada = (
        <>
          <input id={id} name={id} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.xml" required={obrig} />
          <p className="pequeno mudo" style={{ margin: "4px 0 0" }}>PDF, imagem ou XML, até 10 MB.</p>
        </>
      );
      break;
    default:
      entrada = <input id={id} name={id} type="text" required={obrig} maxLength={500} />;
  }
  return (
    <div className="campo">
      {rotulo}
      {entrada}
    </div>
  );
}

function CampoLista({ campo, id, rotulo }: { campo: Campo; id: string; rotulo: React.ReactNode }) {
  const [v, setV] = useState("");
  const obrig = Boolean(campo.obrigatorio);
  return (
    <div className="campo">
      {rotulo}
      <select id={id} name={id} required={obrig} value={v} onChange={(e) => setV(e.target.value)}>
        <option value="" disabled={obrig}>Escolha…</option>
        {(campo.opcoes ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
      {campo.outro && v === "Outro" && (
        <input name={`${id}_outro`} type="text" required maxLength={300} placeholder="Escreva qual" style={{ marginTop: 8 }} aria-label="Qual?" />
      )}
    </div>
  );
}

function CampoSugestao({ campo, id, rotulo }: { campo: Campo; id: string; rotulo: React.ReactNode }) {
  const [lista, setLista] = useState<string[]>([]);
  const ultimo = useRef("");
  const minimo = campo.fonte === "projeto" ? 4 : 2;
  const buscar = (q: string) => {
    ultimo.current = q;
    if (q.trim().length < minimo) { setLista([]); return; }
    setTimeout(async () => {
      if (ultimo.current !== q) return;
      try {
        const r = await fetch(`/api/portal/sugestoes?fonte=${campo.fonte}&q=${encodeURIComponent(q.trim())}`);
        if (r.ok && ultimo.current === q) setLista(await r.json());
      } catch { /* sem sugestões */ }
    }, 250);
  };
  return (
    <div className="campo">
      {rotulo}
      <input id={id} name={id} type="text" required={Boolean(campo.obrigatorio)} maxLength={300} list={`${id}_lista`}
        autoComplete="off" onChange={(e) => buscar(e.target.value)}
        placeholder={campo.fonte === "projeto" ? "Digite o código do projeto" : undefined} />
      <datalist id={`${id}_lista`}>{lista.map((s) => <option key={s} value={s} />)}</datalist>
    </div>
  );
}

function CampoPix({ campo, id, rotulo, fim }: { campo: Campo; id: string; rotulo: React.ReactNode; fim: string | null }) {
  const [usar, setUsar] = useState(Boolean(campo.cadastro && fim));
  return (
    <div className="campo">
      {rotulo}
      {fim && (
        <label className="marcar" style={{ marginBottom: 6 }}>
          <input type="checkbox" name={`${id}_cadastro`} value="1" checked={usar} onChange={(e) => setUsar(e.target.checked)} />
          Usar a chave Pix do cadastro (termina em …{fim})
        </label>
      )}
      {!usar && <input id={id} name={id} type="text" required={Boolean(campo.obrigatorio)} maxLength={140} placeholder="CPF, celular, e-mail ou chave aleatória" />}
    </div>
  );
}

function CampoPlaca({ campo, id, rotulo, placas }: { campo: Campo; id: string; rotulo: React.ReactNode; placas: { placa: string; modelo: string }[] }) {
  const [v, setV] = useState("");
  return (
    <div className="campo">
      {rotulo}
      <select id={id} name={id} required={Boolean(campo.obrigatorio)} value={v} onChange={(e) => setV(e.target.value)}>
        <option value="">Não é veículo</option>
        {placas.map((p) => <option key={p.placa} value={p.placa}>{p.placa}{p.modelo ? ` · ${p.modelo}` : ""}</option>)}
        <option value="__outra">Outra placa…</option>
      </select>
      {v === "__outra" && <input name={`${id}_outra`} type="text" required maxLength={10} placeholder="ABC1D23" style={{ marginTop: 8, textTransform: "uppercase" }} aria-label="Placa" />}
    </div>
  );
}

type Hospede = { sid: string; nome: string; cpf: string };
function CampoHospedes({ campo, id, solicitantes }: { campo: Campo; id: string; solicitantes: OpcoesPortal["solicitantes"] }) {
  const [lista, setLista] = useState<Hospede[]>([{ sid: "", nome: "", cpf: "" }]);
  const muda = (i: number, h: Partial<Hospede>) => setLista((l) => l.map((x, j) => (j === i ? { ...x, ...h } : x)));
  const valor = JSON.stringify(lista.filter((h) => h.sid && (h.sid !== "outra" || h.nome)).map((h) =>
    h.sid === "outra" ? { nome: h.nome.trim(), cpf: h.cpf.replace(/\D/g, "") } : { solicitante_id: Number(h.sid) }));
  return (
    <fieldset className="campo">
      <legend>{campo.rotulo}{campo.obrigatorio && <span className="obrig">*</span>} <span className="pequeno mudo">({lista.length} {lista.length === 1 ? "pessoa" : "pessoas"})</span></legend>
      <input type="hidden" name={id} value={valor === "[]" ? "" : valor} />
      {lista.map((h, i) => (
        <div key={i} className="linha-hospede">
          <select value={h.sid} onChange={(e) => muda(i, { sid: e.target.value })} required aria-label={`Pessoa ${i + 1}`}>
            <option value="" disabled>Escolha a pessoa</option>
            {solicitantes.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            <option value="outra">Outra pessoa (fora da folha)…</option>
          </select>
          {h.sid === "outra" && (
            <>
              <input type="text" placeholder="Nome completo" value={h.nome} onChange={(e) => muda(i, { nome: e.target.value })} required maxLength={120} />
              <input type="text" placeholder="CPF" inputMode="numeric" value={h.cpf} onChange={(e) => muda(i, { cpf: e.target.value })} required maxLength={14} />
            </>
          )}
          {lista.length > 1 && <button type="button" className="botao secundario pequeno" onClick={() => setLista((l) => l.filter((_, j) => j !== i))}>Tirar</button>}
        </div>
      ))}
      {h0(lista) && <p className="pequeno mudo" style={{ margin: "4px 0 0" }}>O CPF de quem está na folha vai pelo cadastro.</p>}
      {lista.length < 10 && (
        <button type="button" className="botao secundario pequeno" style={{ marginTop: 6 }} onClick={() => setLista((l) => [...l, { sid: "", nome: "", cpf: "" }])}>
          + Mais uma pessoa
        </button>
      )}
    </fieldset>
  );
}
const h0 = (l: Hospede[]) => l.some((h) => h.sid && h.sid !== "outra");
