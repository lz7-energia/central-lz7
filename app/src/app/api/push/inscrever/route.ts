import { NextResponse } from "next/server";
import { perfilAtual, supabaseUsuario } from "@/lib/supabase/server";

// Guarda (POST) ou apaga (DELETE) a inscrição de push deste aparelho para a pessoa logada (RLS: só as próprias).
export async function POST(req: Request) {
  const p = await perfilAtual();
  if (!p) return NextResponse.json({ erro: "Entre de novo." }, { status: 401 });
  const b = await req.json().catch(() => null);
  const s = b?.inscricao;
  if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth || !/^https:\/\//.test(s.endpoint)) return NextResponse.json({ erro: "Inscrição inválida." }, { status: 400 });
  const sb = await supabaseUsuario();
  // o mesmo aparelho pode ter sido de outra pessoa: o servidor de push identifica pelo endpoint
  await sb.from("push_inscricoes").delete().eq("endpoint", s.endpoint);
  const { error } = await sb.from("push_inscricoes").insert({ pessoa: p.id, endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth,
    aparelho: String(b?.aparelho ?? "").slice(0, 120) || null });
  if (error) return NextResponse.json({ erro: /relation|does not exist/i.test(error.message) ? "Rode o SQL 20261210000056_avisos.sql." : "Não foi possível guardar." }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const p = await perfilAtual();
  if (!p) return NextResponse.json({ erro: "Entre de novo." }, { status: 401 });
  const b = await req.json().catch(() => null);
  const sb = await supabaseUsuario();
  if (b?.endpoint) await sb.from("push_inscricoes").delete().eq("endpoint", b.endpoint);
  return NextResponse.json({ ok: true });
}
