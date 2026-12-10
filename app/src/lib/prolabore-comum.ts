// Pró-labore da diretoria: tipos e conta de cada diretor, mês a mês (sem acesso ao banco; serve à tela e ao servidor).

export const INICIO = "2026-12";

export type Lanc = {
  chave: string; diretor_id: string; comp: string; data_baixa: string; valor: number; pessoa: string | null; descricao: string | null;
  natureza_id: number | null; natureza: string | null; numero: string | null; grupo: "pago" | "imposto" | "gasto" | "fora";
  marcado: boolean | null; sugestao: boolean | null;
};
export type Diretor = { id: string; nome: string; perfil_id: string | null; centro_id: number | null; ativo: boolean; ordem: number;
  foto: string | null; perfil_nome: string | null };
export type Bonus = { id: number; diretor_id: string; comp: string; descricao: string; valor: number };
export type DescFixo = { id: number; diretor_id: string; descricao: string; valor: number; desde: string; ate: string | null };
export type Movimento = { id: number; diretor_id: string; tipo: "credito" | "retirada"; data: string; valor: number; descricao: string | null; empresa_id: string | null };
export type EmHaverValor = { diretor_id: string; ano: number; empresa_id: string; valor: number };
export type Vigencia = { diretor_id: string; empresa_id: string; desde: string; valor: number; criado_em?: string | null };
export type Mes = { diretor_id: string; comp: string; valores: Record<string, number> | null; fechado: boolean; fechado_em: string | null; fechado_por: string | null };

export type ContaMes = {
  comp: string; fechado: boolean; fechadoEm: string | null;
  porEmpresa: { empresa: string; valor: number }[]; prolabore: number;
  bonus: Bonus[]; totalBonus: number;
  gastosDescontados: Lanc[]; totalGastos: number;
  fixos: DescFixo[]; totalFixos: number;
  impostos: Lanc[]; totalImpostos: number;
  aReceber: number; pagos: Lanc[]; totalPago: number;   // pagos = natureza Pró-labore no Flow
  faltaPagar: number;                                    // a receber no mês − pago pelo Flow
  pendentes: Lanc[]; naoDescontados: Lanc[]; fora: Lanc[];
};

export const somaComp = (c: string, n: number) => {
  const [a, m] = c.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
export const compsAte = (fim: string) => { const r: string[] = []; for (let c = INICIO; c <= fim; c = somaComp(c, 1)) r.push(c); return r; };
const r2 = (v: number) => Math.round(v * 100) / 100;
const soma = <T,>(l: T[], f: (x: T) => number) => r2(l.reduce((s, x) => s + Number(f(x) || 0), 0));

export type DadosPL = {
  diretores: Diretor[]; pessoasDiretoria: { id: string; nome: string }[];
  empresas: { id: string; nome: string; cor: string | null }[];
  valores: Vigencia[];   // valor fixo por empresa, cada um com o mês em que passa a valer
  meses: Mes[]; bonus: Bonus[]; fixos: DescFixo[]; lanc: Lanc[]; movimentos: Movimento[]; emhaver: EmHaverValor[];
};

/** Valor de cada empresa num mês: o último cadastrado com "vale a partir de" <= mês. */
export function valoresDoMes(vig: Vigencia[], diretorId: string, comp: string): Record<string, number> {
  const r: Record<string, { desde: string; valor: number }> = {};
  for (const v of vig) {
    if (v.diretor_id !== diretorId || v.desde > comp) continue;
    if (!r[v.empresa_id] || v.desde > r[v.empresa_id].desde) r[v.empresa_id] = { desde: v.desde, valor: Number(v.valor) };
  }
  return Object.fromEntries(Object.entries(r).map(([k, x]) => [k, x.valor]));
}

/** Conta de um diretor em cada mês, de INICIO até `ate`, com o em haver acumulado. */
export function contaDoDiretor(d: DadosPL, diretorId: string, ate: string): ContaMes[] {
  const empresas = d.empresas;
  return compsAte(ate).map((comp) => {
    const mes = d.meses.find((m) => m.diretor_id === diretorId && m.comp === comp);
    const vals = mes?.fechado && mes.valores ? mes.valores : valoresDoMes(d.valores, diretorId, comp);
    const porEmpresa = empresas.map((e) => ({ empresa: e.id, valor: Number(vals[e.id] || 0) }));
    const prolabore = soma(porEmpresa, (x) => x.valor);
    const bonus = d.bonus.filter((b) => b.diretor_id === diretorId && b.comp === comp);
    const fixos = d.fixos.filter((f) => f.diretor_id === diretorId && f.desde <= comp && (!f.ate || f.ate >= comp));
    const doMes = d.lanc.filter((l) => l.diretor_id === diretorId && l.comp === comp);
    const gastos = doMes.filter((l) => l.grupo === "gasto");
    const gastosDescontados = gastos.filter((l) => l.marcado === true);
    const impostos = doMes.filter((l) => l.grupo === "imposto");
    const pagos = doMes.filter((l) => l.grupo === "pago");
    const totalBonus = soma(bonus, (b) => b.valor), totalGastos = soma(gastosDescontados, (l) => l.valor);
    const totalFixos = soma(fixos, (f) => f.valor), totalImpostos = soma(impostos, (l) => l.valor), totalPago = soma(pagos, (l) => l.valor);
    const aReceber = r2(prolabore + totalBonus - totalGastos - totalFixos - totalImpostos);
    return {
      comp, fechado: !!mes?.fechado, fechadoEm: mes?.fechado_em ?? null, porEmpresa, prolabore,
      bonus, totalBonus, gastosDescontados, totalGastos, fixos, totalFixos, impostos, totalImpostos,
      aReceber, pagos, totalPago, faltaPagar: r2(aReceber - totalPago),
      pendentes: gastos.filter((l) => l.marcado === null), naoDescontados: gastos.filter((l) => l.marcado === false),
      fora: doMes.filter((l) => l.grupo === "fora"),
    };
  });
}

export const nomeMes = (comp: string, curto = false) => {
  const M = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const [a, m] = comp.split("-").map(Number);
  return curto ? `${M[m - 1].slice(0, 3)}/${String(a).slice(2)}` : `${M[m - 1]} de ${a}`;
};

export type EmHaver = {
  ano: number;
  porEmpresa: { empresa: string; combinado: number; retirado: number; disponivel: number }[];
  combinado: number; retirado: number; disponivel: number;
  retiradas: Movimento[];
};
/** Em haver do ano: valor combinado por empresa (+ créditos avulsos) − retiradas do ano. */
export function emHaverDoDiretor(d: DadosPL, diretorId: string, ano: number): EmHaver {
  const doAno = d.movimentos.filter((m) => m.diretor_id === diretorId && m.data.startsWith(String(ano)));
  const ids = [...d.empresas.map((e) => e.id), ...(doAno.some((m) => !m.empresa_id) ? [""] : [])];
  const porEmpresa = ids.map((empresa) => {
    const comb = Number(d.emhaver.find((v) => v.diretor_id === diretorId && v.ano === ano && v.empresa_id === empresa)?.valor || 0)
      + soma(doAno.filter((m) => m.tipo === "credito" && (m.empresa_id ?? "") === empresa), (m) => m.valor);
    const ret = soma(doAno.filter((m) => m.tipo === "retirada" && (m.empresa_id ?? "") === empresa), (m) => m.valor);
    return { empresa, combinado: r2(comb), retirado: ret, disponivel: r2(comb - ret) };
  });
  return {
    ano, porEmpresa,
    combinado: soma(porEmpresa, (x) => x.combinado), retirado: soma(porEmpresa, (x) => x.retirado), disponivel: soma(porEmpresa, (x) => x.disponivel),
    retiradas: doAno.filter((m) => m.tipo === "retirada").sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id),
  };
}
