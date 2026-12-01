export type TipoCampo =
  | "texto" | "texto_longo" | "numero" | "data" | "lista" | "arquivo"
  // tipos do pacote de 01/12/2026
  | "multipla"     // várias opções marcadas (lista em dados)
  | "sugestao"     // texto com sugestões (fonte: beneficiado | projeto)
  | "pix"          // chave Pix; com "cadastro" oferece a chave do cadastro da folha (o servidor completa)
  | "colaborador"  // escolhe um colaborador da folha (guarda o id do solicitante → colab)
  | "placa"        // placa da Frota ou outra digitada
  | "hospedes"     // lista de pessoas (colaborador ou nome + CPF)
  | "aviso";       // só um texto informativo

export type Campo = {
  chave: string;
  rotulo: string;
  tipo: TipoCampo;
  obrigatorio?: boolean;
  opcoes?: string[]; // "lista" e "multipla"
  outro?: boolean;   // "lista": a opção "Outro" pede um texto
  fonte?: "beneficiado" | "projeto"; // "sugestao"
  cadastro?: boolean; // "pix": vem marcado "usar a chave do cadastro"
  de?: string;        // "pix": de qual campo colaborador vem a chave (senão, do solicitante)
  filtro?: "cooperado"; // "colaborador"
  padrao?: string;
};

export type TipoPortal = {
  id: number; setor_id: string; nome: string; exige_aprovacao: boolean; campos: Campo[];
  regra?: string | null; so_cooperado?: boolean; descricao?: string | null; prazo_dias?: number;
};

export type OpcoesPortal = {
  setores: { id: string; nome: string }[];
  tipos: TipoPortal[];
  solicitantes: { id: number; nome: string; cooperado?: boolean; pix_fim?: string | null }[];
  placas?: { placa: string; modelo: string }[];
};

export type StatusPedido =
  | "aguardando_aprovacao"
  | "aberto"
  | "em_andamento"
  | "aguardando"
  | "concluido"
  | "recusado"
  | "cancelado";

export const STATUS: Record<StatusPedido, { rotulo: string; cor: string }> = {
  aguardando_aprovacao: { rotulo: "Aguardando aprovação", cor: "roxo" },
  aberto: { rotulo: "Aberto", cor: "azul" },
  em_andamento: { rotulo: "Em andamento", cor: "amarelo" },
  aguardando: { rotulo: "Aguardando retorno", cor: "cinza" },
  concluido: { rotulo: "Concluído", cor: "verde" },
  recusado: { rotulo: "Recusado", cor: "vermelho" },
  cancelado: { rotulo: "Cancelado", cor: "cinza" },
};

/** Status que a equipe pode escolher na tela (aprovação só pelo gestor). */
export const STATUS_EQUIPE: StatusPedido[] = ["aberto", "em_andamento", "aguardando", "concluido", "cancelado"];

export const STATUS_ABERTOS: StatusPedido[] = ["aguardando_aprovacao", "aberto", "em_andamento", "aguardando"];

export type ColunaPainel = "em_execucao" | "pronto_faturar" | "faturado" | "recebido";

export const COLUNAS: { id: ColunaPainel; rotulo: string; dica: string }[] = [
  { id: "em_execucao", rotulo: "Em execução", dica: "OS ainda não chegou em Obra concluída" },
  { id: "pronto_faturar", rotulo: "Pronto pra faturar", dica: "Obra concluída e pedido sem NF-e" },
  { id: "faturado", rotulo: "Faturado", dica: "NF-e autorizada, recebimento em aberto" },
  { id: "recebido", rotulo: "Recebido", dica: "100% dos títulos recebidos" },
];

export type LinhaPainel = {
  flow_id: string;
  numero: string | null;
  codigo_projeto: string | null;
  cliente: string | null;
  cliente_apelido: string | null;
  valor_total: number | null;
  responsavel: string | null;
  os_numero: string | null;
  os_status: string | null;
  nf_numero: string | null;
  nf_emitida_em: string | null;
  total_titulos: number;
  total_recebido: number;
  pct_recebido: number;
  coluna: ColunaPainel;
  dias_parado: number | null;
  oculto: boolean;
  oculto_motivo: string | null;
  nota_manual: boolean;
  alterado_por: string | null;
  alterado_em: string | null;
};
