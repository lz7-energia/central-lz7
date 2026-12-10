import { NextResponse } from "next/server";

// Chave pública VAPID (pode ir ao navegador). Sem as chaves configuradas na Vercel, o push fica desligado.
export function GET() {
  return NextResponse.json({ chave: process.env.VAPID_PUBLIC_KEY || null });
}
