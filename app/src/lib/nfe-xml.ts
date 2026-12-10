// Leitura simples do XML da NF-e (modelo 55) para o espelho da nota na Central. Sem dependência: extrai por tag.
// NFS-e tem layout de cada prefeitura: aqui só sai o que a tabela fiscal_notas já tem.

const tag = (xml: string, nome: string) => {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${nome}>`));
  return m ? m[1] : null;
};
const tags = (xml: string, nome: string) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${nome}>`, "g"))].map((m) => m[1]);
const txt = (xml: string | null, nome: string) => {
  if (!xml) return null;
  const v = tag(xml, nome);
  return v == null ? null : v.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim();
};
const num = (v: string | null) => (v == null || v === "" ? null : Number(v));

export type Pessoa = { nome: string | null; fantasia: string | null; doc: string | null; ie: string | null; endereco: string | null; cidade: string | null };
export type ItemNfe = { codigo: string | null; descricao: string | null; ncm: string | null; cfop: string | null; unidade: string | null; quantidade: number | null; unitario: number | null; total: number | null };
export type Nfe = {
  chave: string | null; numero: string | null; serie: string | null; emissao: string | null; natureza: string | null; tipo: "entrada" | "saida" | null;
  protocolo: string | null; emitente: Pessoa; destinatario: Pessoa; itens: ItemNfe[];
  totais: { produtos: number | null; frete: number | null; desconto: number | null; icms: number | null; ipi: number | null; pis: number | null; cofins: number | null; nota: number | null };
  informacoes: string | null;
};

function pessoa(x: string | null): Pessoa {
  const end = x ? tag(x, "enderEmit") ?? tag(x, "enderDest") : null;
  const partes = [txt(end, "xLgr"), txt(end, "nro"), txt(end, "xCpl"), txt(end, "xBairro")].filter(Boolean);
  const cidade = [txt(end, "xMun"), txt(end, "UF")].filter(Boolean).join("/");
  return { nome: txt(x, "xNome"), fantasia: txt(x, "xFant"), doc: txt(x, "CNPJ") ?? txt(x, "CPF"), ie: txt(x, "IE"),
    endereco: partes.length ? partes.join(", ") : null, cidade: cidade ? `${cidade}${txt(end, "CEP") ? ` · CEP ${txt(end, "CEP")}` : ""}` : null };
}

/** null quando o texto não parece uma NF-e. */
export function lerNfe(xml: string): Nfe | null {
  const inf = tag(xml, "infNFe");
  if (!inf) return null;
  const ide = tag(inf, "ide"), tot = tag(inf, "ICMSTot");
  const chave = (xml.match(/Id="NFe(\d{44})"/) ?? [])[1] ?? txt(xml, "chNFe");
  return {
    chave, numero: txt(ide, "nNF"), serie: txt(ide, "serie"), emissao: txt(ide, "dhEmi") ?? txt(ide, "dEmi"), natureza: txt(ide, "natOp"),
    tipo: txt(ide, "tpNF") === "0" ? "entrada" : txt(ide, "tpNF") === "1" ? "saida" : null,
    protocolo: txt(tag(xml, "infProt"), "nProt"),
    emitente: pessoa(tag(inf, "emit")), destinatario: pessoa(tag(inf, "dest")),
    itens: tags(inf, "det").map((d) => { const p = tag(d, "prod"); return {
      codigo: txt(p, "cProd"), descricao: txt(p, "xProd"), ncm: txt(p, "NCM"), cfop: txt(p, "CFOP"), unidade: txt(p, "uCom"),
      quantidade: num(txt(p, "qCom")), unitario: num(txt(p, "vUnCom")), total: num(txt(p, "vProd")) }; }),
    totais: { produtos: num(txt(tot, "vProd")), frete: num(txt(tot, "vFrete")), desconto: num(txt(tot, "vDesc")), icms: num(txt(tot, "vICMS")),
      ipi: num(txt(tot, "vIPI")), pis: num(txt(tot, "vPIS")), cofins: num(txt(tot, "vCOFINS")), nota: num(txt(tot, "vNF")) },
    informacoes: txt(tag(inf, "infAdic"), "infCpl"),
  };
}
