// Pró-labore da diretoria: leitura do banco (servidor).
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todasAsLinhas } from "@/lib/paginar";
import type { Bonus, DadosPL, Vigencia, DescFixo, Diretor, EmHaverValor, Lanc, Mes, Movimento } from "@/lib/prolabore-comum";
export * from "@/lib/prolabore-comum";

const fotoUrl = (c: string | null | undefined) => (c ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/fotos-perfil/${c}` : null);

export async function carregarProlabore(sb: SupabaseClient, ate: string): Promise<DadosPL> {
  const [dir, perfis, empresas, valores, meses, bonus, fixos, lanc, movs, emh] = await Promise.all([
    sb.from("pl_diretores").select("*").order("ordem"),
    sb.from("perfis").select("id, nome, foto_caminho, papel, ativo"),
    sb.from("arq_empresas").select("id, nome, cor").order("nome"),
    sb.from("pl_valores_vig").select("diretor_id, empresa_id, desde, valor, criado_em").order("desde"),
    sb.from("pl_meses").select("*"),
    sb.from("pl_bonus").select("*").order("criado_em"),
    sb.from("pl_descontos_fixos").select("*").order("criado_em"),
    todasAsLinhas<Lanc>((de, a) => sb.from("pl_lancamentos").select("chave, diretor_id, comp, data_baixa, valor, pessoa, descricao, natureza_id, natureza, numero, grupo, marcado, sugestao")
      .lte("comp", ate).order("data_baixa").order("chave").range(de, a)),
    sb.from("pl_movimentos").select("id, diretor_id, tipo, data, valor, descricao, empresa_id").order("data").order("id"),
    sb.from("pl_emhaver").select("diretor_id, ano, empresa_id, valor"),
  ]);
  const pf = new Map(((perfis.data ?? []) as { id: string; nome: string; foto_caminho: string | null; papel: string; ativo: boolean }[]).map((p) => [p.id, p]));
  const diretores: Diretor[] = ((dir.data ?? []) as Omit<Diretor, "foto" | "perfil_nome">[]).map((d) => ({
    ...d, foto: d.perfil_id ? fotoUrl(pf.get(d.perfil_id)?.foto_caminho) : null, perfil_nome: d.perfil_id ? pf.get(d.perfil_id)?.nome ?? null : null,
  }));
  const pessoasDiretoria = [...pf.values()].filter((p) => p.papel === "diretoria" && p.ativo).map((p) => ({ id: p.id, nome: p.nome }));
  return {
    diretores, pessoasDiretoria,
    empresas: (empresas.data ?? []) as { id: string; nome: string; cor: string | null }[],
    valores: ((valores.data ?? []) as Vigencia[]).map((v) => ({ ...v, valor: Number(v.valor) })),
    meses: (meses.data ?? []) as Mes[], bonus: (bonus.data ?? []) as Bonus[], fixos: (fixos.data ?? []) as DescFixo[],
    lanc: lanc.data,
    movimentos: ((movs.data ?? []) as Movimento[]).map((m) => ({ ...m, valor: Number(m.valor) })),
    emhaver: ((emh.data ?? []) as EmHaverValor[]).map((v) => ({ ...v, valor: Number(v.valor) })),
  };
}

