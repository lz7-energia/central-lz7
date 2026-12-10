import { NextResponse } from "next/server";
import { perfilAtual } from "@/lib/supabase/server";
import { pushLigado, pushPara } from "@/lib/avisos";

// "Mandar um teste" em Meu perfil → Avisos: manda para todos os aparelhos da própria pessoa.
export async function POST() {
  const p = await perfilAtual();
  if (!p) return NextResponse.json({ erro: "Entre de novo." }, { status: 401 });
  if (!pushLigado()) return NextResponse.json({ erro: "Os avisos no celular ainda não foram ligados no servidor (chaves VAPID na Vercel)." }, { status: 400 });
  const n = await pushPara(p.id, { titulo: "Central LZ7", corpo: "Teste: os avisos estão chegando neste aparelho. 👍", url: "/perfil#avisos", tag: "teste" });
  return NextResponse.json(n ? { ok: `Mandado para ${n} aparelho(s).` } : { erro: "Nenhum aparelho inscrito recebeu. Ligue os avisos neste aparelho primeiro." });
}
