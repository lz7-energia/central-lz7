import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { supabaseUsuario } from "@/lib/supabase/server";
import { supabaseServico } from "@/lib/supabase/servico";

// Abre a guia ou o comprovante: o banco confere a permissão (RLS) e o site redireciona para um link de 5 min.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tipo = req.nextUrl.searchParams.get("tipo") === "comprovante" ? "comprovante" : "guia";
  const sb = await supabaseUsuario();
  const { data: g } = await sb.from("fis_guias").select("guia_path, guia_nome, comprovante_path, comprovante_nome").eq("id", Number(id)).maybeSingle();
  const path = tipo === "guia" ? g?.guia_path : g?.comprovante_path;
  if (!path) return new NextResponse("Arquivo não encontrado.", { status: 404 });
  const { data } = await supabaseServico().storage.from("fiscal-guias").createSignedUrl(path, 300);
  if (!data) return new NextResponse("Arquivo não encontrado.", { status: 404 });
  return NextResponse.redirect(data.signedUrl);
}
