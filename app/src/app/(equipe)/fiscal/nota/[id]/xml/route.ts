import { NextResponse } from "next/server";
import { supabaseUsuario } from "@/lib/supabase/server";

// Baixa o XML original guardado pela sincronização (fiscal_xml); o RLS confere a permissão.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseUsuario();
  const { data: n } = await sb.from("fiscal_notas").select("origem, flow_id, numero, chave").eq("id", Number(id)).maybeSingle();
  if (!n) return new NextResponse("Nota não encontrada.", { status: 404 });
  const { data: x } = await sb.from("fiscal_xml").select("xml").eq("origem", n.origem).eq("flow_id", n.flow_id).maybeSingle();
  if (!x?.xml) return new NextResponse("O XML desta nota ainda não foi baixado do Flow.", { status: 404 });
  const nome = `${n.chave || `NF-${n.numero}`}.xml`.replace(/[^\w.-]/g, "_");
  return new NextResponse(x.xml, { headers: { "content-type": "application/xml; charset=utf-8", "content-disposition": `attachment; filename="${nome}"` } });
}
