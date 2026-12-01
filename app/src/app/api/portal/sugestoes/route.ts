import { NextResponse, type NextRequest } from "next/server";
import { supabaseServico } from "@/lib/supabase/servico";

export const runtime = "nodejs";

/** Sugestões do portal: beneficiados já usados (2+ letras) e projetos do Flow pelo código (4+ letras). Até 8 por vez. */
export async function GET(req: NextRequest) {
  const fonte = req.nextUrl.searchParams.get("fonte");
  const q = (req.nextUrl.searchParams.get("q") || "").slice(0, 40);
  if (fonte !== "beneficiado" && fonte !== "projeto") return NextResponse.json([]);
  const { data } = await supabaseServico().rpc("portal_sugestoes", { p_fonte: fonte, p_q: q });
  return NextResponse.json(Array.isArray(data) ? data : [], { headers: { "Cache-Control": "private, max-age=60" } });
}
