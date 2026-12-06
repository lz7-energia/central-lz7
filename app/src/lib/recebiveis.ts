export type EstadoTitulo = "vencido" | "a_vencer" | "recebido" | "excluido";
export type Grupo = "inadimplente" | "negociacao" | "aguardando" | "outro";

/** Grupos das situações de cobrança (cores validadas para daltonismo; ver skill dataviz). */
export const GRUPOS: Record<Grupo, { rotulo: string; cor: string; etiqueta: string }> = {
  inadimplente: { rotulo: "Inadimplente", cor: "#c4320a", etiqueta: "vermelho" },
  negociacao: { rotulo: "Em negociação", cor: "#2563c9", etiqueta: "azul" },
  aguardando: { rotulo: "Aguardando terceiro", cor: "#d99a06", etiqueta: "amarelo" },
  outro: { rotulo: "Outro", cor: "#7c5cc4", etiqueta: "roxo" },
};
export const ORDEM_GRUPOS: Grupo[] = ["inadimplente", "negociacao", "aguardando", "outro"];

export type Situacao = { id: string; rotulo: string; grupo: Grupo; ordem: number; ativo: boolean; padrao: boolean };

export const FAIXAS = [
  { id: "1-30", rotulo: "1 a 30 dias", min: 1, max: 30 },
  { id: "31-60", rotulo: "31 a 60 dias", min: 31, max: 60 },
  { id: "61-90", rotulo: "61 a 90 dias", min: 61, max: 90 },
  { id: "90+", rotulo: "Mais de 90 dias", min: 91, max: Infinity },
] as const;
export type FaixaId = (typeof FAIXAS)[number]["id"];
export const faixaDe = (dias: number | null) => FAIXAS.find((f) => (dias ?? 0) >= f.min && (dias ?? 0) <= f.max)?.id ?? "1-30";

export type Recebivel = {
  flow_id: string;
  cliente: string | null;
  cliente_apelido: string | null;
  codigo_projeto: string | null;
  pedido_flow_id: string | null;
  vencimento: string | null;
  recebido_em: string | null;
  valor: number;
  valor_recebido: number;
  valor_aberto: number;
  situacao_flow: string | null;
  estado: EstadoTitulo;
  dias_atraso: number | null;
  cobranca_situacao: string;
  previsao: string | null;
  motivo: string | null;
  alterado_por: string | null;
  alterado_em: string | null;
  baixa_manual: boolean;
  baixa_obs: string | null;
  excluido: boolean;
  excluido_motivo: string | null;
  nome_exibicao: string | null;
  ajuste_por: string | null;
  ajuste_em: string | null;
  id_cliente: string | null;
  financiamento: boolean;
};

export type Atualizacao = {
  id: number;
  concluida_por: string | null;
  concluida_em: string;
  qtd_vencidos: number;
  valor_vencido: number;
  qtd_sem_previsao: number;
  observacao: string | null;
};

/** Primeiro e último dia do mês atual em São Paulo (AAAA-MM-DD). */
export function mesAtual(hoje: string) {
  const [a, m] = hoje.split("-").map(Number);
  const fim = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { inicio: `${hoje.slice(0, 7)}-01`, fim: `${hoje.slice(0, 7)}-${String(fim).padStart(2, "0")}` };
}

/**
 * Tira do nome o código do projeto que o Flow põe na frente e a potência no fim:
 * "WB260131COL - SILAS EMANOEL MORAIS (9.76 KWp)" → "SILAS EMANOEL MORAIS".
 */
export function semCodigo(v: string | null | undefined) {
  return (v ?? "")
    .replace(/^\s*[A-Z]{2}\d{6}[A-Z]{2,4}\s*[-–—:]?\s*/i, "")
    .replace(/\s*\([^)]*k\s*wp[^)]*\)\s*$/i, "")
    .trim();
}

/**
 * Nome para mostrar: apelido do Flow → razão social → código do projeto, sem o código e a potência na frente/no fim
 * (o código vai para a linha de apoio). As linhas de apoio só aparecem se acrescentarem algo.
 */
export function nomesDoCliente(t: { cliente_apelido: string | null; cliente: string | null; codigo_projeto: string | null }) {
  const limpo = (v: string | null) => (v ?? "").trim();
  const principal = semCodigo(t.cliente_apelido) || semCodigo(t.cliente) || limpo(t.cliente_apelido) || limpo(t.codigo_projeto) || "Cliente não identificado";
  const vistos = [principal.toLowerCase()];
  const apoio: string[] = [];
  for (const v of [semCodigo(t.cliente), limpo(t.codigo_projeto)]) {
    const baixo = v.toLowerCase();
    if (v && !vistos.some((x) => x.includes(baixo))) {
      apoio.push(v);
      vistos.push(baixo);
    }
  }
  return { principal, apoio };
}

/** "SILAS EMANOEL MORAIS" → "Silas Emanoel Morais" (de/da/do/dos/das/e em minúsculo). */
export function nomeProprio(v: string) {
  return v.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase())
    .replace(/\s(De|Da|Do|Dos|Das|E)\s/g, (m) => m.toLowerCase());
}

/** Mensagem de cobrança pelo WhatsApp, com o nome do cliente (não o código). */
export function mensagemCobranca(t: { nome_exibicao?: string | null; cliente_apelido: string | null; cliente: string | null; codigo_projeto: string | null;
  valor_aberto: number; vencimento: string | null }) {
  const nome = nomeProprio(semCodigo(t.nome_exibicao) || nomesDoCliente(t).principal);
  const valor = Number(t.valor_aberto || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const venc = t.vencimento ? `, com vencimento em ${t.vencimento.slice(8, 10)}/${t.vencimento.slice(5, 7)}/${t.vencimento.slice(0, 4)}` : "";
  return `Olá, ${nome}! Tudo bem? Aqui é da LZ7 Energia. Consta em aberto uma parcela de ${valor}${venc}. `
    + "Conseguimos combinar a data do pagamento? Se já pagou, pode desconsiderar e, se puder, nos mande o comprovante. Obrigado!";
}

export type Periodo = "dia" | "semana" | "mes" | "ano" | "todos" | "personalizado";

/** Início e fim de um período do calendário de Brasília que contém "hoje" (semana de segunda a domingo). */
export function limitesDoPeriodo(hoje: string, p: Periodo) {
  const d = new Date(`${hoje}T12:00:00Z`);
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  if (p === "dia") return { inicio: hoje, fim: hoje };
  if (p === "semana") {
    const seg = new Date(d); seg.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    const dom = new Date(seg); dom.setUTCDate(seg.getUTCDate() + 6);
    return { inicio: iso(seg), fim: iso(dom) };
  }
  if (p === "mes") return { inicio: `${hoje.slice(0, 7)}-01`, fim: iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 12))) };
  if (p === "ano") return { inicio: `${hoje.slice(0, 4)}-01-01`, fim: `${hoje.slice(0, 4)}-12-31` };
  return { inicio: "0000-01-01", fim: "9999-12-31" };
}

/* Petição inicial de cobrança (rotina diária) e última interação de cada título */
export type Peticao = { dia: string; iniciada_em: string; iniciada_por: string | null; finalizada_em: string | null; finalizada_por: string | null;
  qtd_total: number | null; qtd_feitos: number | null };
export type Interacao = { em: string; tipo: "visto" | "anotacao"; por: string | null };
export type EstadoPeticao = {
  hoje: Peticao | null;
  /** dia útil anterior sem petição finalizada (aparece no dia seguinte) */
  anterior: { dia: string; iniciada: boolean; faltaram: number | null } | null;
  /** títulos da petição de hoje: id → já teve interação hoje */
  lista: Record<string, boolean>;
};
