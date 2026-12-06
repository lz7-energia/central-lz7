import { NextResponse } from "next/server";
import { supabaseUsuario } from "@/lib/supabase/server";

// Recebe erros das telas (public/erros.js e o app/error.tsx) e grava em erros_site (só quem está logado; o banco limita a quantidade).
export async function POST(req: Request) {
  try {
    const b = await req.json();
    const s = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : null);
    const sb = await supabaseUsuario();
    await sb.rpc("registrar_erro", { p_pagina: s(b.pagina, 300), p_mensagem: s(b.mensagem, 500) || "erro sem mensagem",
      p_detalhe: s(b.detalhe, 4000), p_navegador: s(req.headers.get("user-agent"), 300) });
  } catch { /* nunca falha para o navegador */ }
  return new NextResponse(null, { status: 204 });
}
