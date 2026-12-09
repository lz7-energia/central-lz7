import { NextResponse } from "next/server";
import { supabaseUsuario } from "@/lib/supabase/server";

// Recebe a tela aberta (public/erros.js) e soma em uso_telas. Nunca falha para o navegador.
export async function POST(req: Request) {
  try {
    const b = await req.json();
    if (typeof b.rota === "string") await (await supabaseUsuario()).rpc("registrar_uso", { p_rota: b.rota.slice(0, 300) });
  } catch { /* nada */ }
  return new NextResponse(null, { status: 204 });
}
