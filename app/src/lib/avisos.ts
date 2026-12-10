import "server-only";
// Avisos (10/12/2026): resumo diário por e-mail e avisos no celular/computador (web push).
// Roda no agendador do planner (a cada 15 min): na hora escolhida por cada pessoa manda o resumo do Meu dia (e-mail e/ou push)
// e, a cada rodada, os avisos novos do planner (tarefa recebida, call, recusa, concluída) por push.
// Chaves VAPID só em variáveis de ambiente do servidor: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (a pública vai ao navegador por /api/push/chave).
/* eslint-disable @typescript-eslint/no-explicit-any */
import webpush from "web-push";
import { supabaseServico } from "@/lib/supabase/servico";
import { enviarEmail, esc, botao, urlSite } from "@/lib/email";
import { meuDia, type ItemDia } from "@/lib/meu-dia";

export const pushLigado = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

function prepararPush() {
  if (!pushLigado()) return false;
  webpush.setVapidDetails(`mailto:${process.env.EMAIL_REMETENTE || process.env.SMTP_USER || "central@lz7.com.br"}`,
    process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  return true;
}

export type Mensagem = { titulo: string; corpo: string; url?: string; tag?: string };

/** Manda para todos os aparelhos da pessoa. Inscrição recusada pelo navegador (expirada) é apagada. */
export async function pushPara(pessoa: string, m: Mensagem): Promise<number> {
  if (!prepararPush()) return 0;
  const sb = supabaseServico();
  const { data: insc } = await sb.from("push_inscricoes").select("id, endpoint, p256dh, auth, falhas").eq("pessoa", pessoa);
  let ok = 0;
  for (const i of insc ?? []) {
    try {
      await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } },
        JSON.stringify({ titulo: m.titulo, corpo: m.corpo, url: m.url || "/inicio", tag: m.tag }), { TTL: 6 * 3600 });
      ok++;
      await sb.from("push_inscricoes").update({ ultimo_ok: new Date().toISOString(), falhas: 0 }).eq("id", i.id);
    } catch (e: any) {
      const codigo = e?.statusCode;
      if (codigo === 404 || codigo === 410 || (i.falhas ?? 0) >= 5) await sb.from("push_inscricoes").delete().eq("id", i.id);
      else await sb.from("push_inscricoes").update({ falhas: (i.falhas ?? 0) + 1 }).eq("id", i.id);
    }
  }
  return ok;
}

const agoraSP = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour), semana: p.weekday as string };
};

export function emailDoResumo(nome: string, itens: ItemDia[]) {
  const site = urlSite();
  const atras = itens.filter((i) => i.atrasado);
  const linhas = itens.slice(0, 25).map((i) =>
    `<li style="margin:4px 0">${i.atrasado ? '<strong style="color:#c0392b">atrasado</strong> · ' : ""}<a href="${esc(site + i.href)}" style="color:#124735">${esc(i.titulo)}</a>${i.hora ? ` · ${esc(i.hora)}` : ""}${i.detalhe ? `<br><span style="color:#6b7570;font-size:13px">${esc(i.detalhe)}</span>` : ""}</li>`).join("");
  return `<p>Bom dia, ${esc(nome.split(" ")[0])}!</p>
<p>${itens.length ? `Hoje você tem <strong>${itens.length}</strong> coisa(s) no seu dia${atras.length ? `, <strong>${atras.length}</strong> atrasada(s)` : ""}:` : "Nada pendente para hoje. Bom trabalho!"}</p>
${itens.length ? `<ul style="padding-left:18px">${linhas}</ul>${itens.length > 25 ? `<p style="color:#6b7570">e mais ${itens.length - 25}…</p>` : ""}` : ""}
<p>${botao(site + "/inicio", "Abrir a Central")}</p>
<p style="color:#6b7570;font-size:12px">Para parar de receber, desmarque em Meu perfil → Avisos.</p>`;
}

/** Uma rodada do agendador. Devolve um resumo para o log. */
export async function rodarAvisos() {
  const sb = supabaseServico();
  const r = { resumos: 0, emails: 0, pushes: 0, planner: 0, erro: null as string | null };
  const { data: prefs, error } = await sb.from("avisos_prefs").select("*");
  if (error) { r.erro = "sem tabela (rode o SQL 056)"; return r; }
  const { dia, hora, semana } = agoraSP();
  const { data: perfis } = await sb.from("perfis").select("id, nome, email, ativo, papel");
  const pessoa = new Map((perfis ?? []).map((p: any) => [p.id, p]));

  // 1) Resumo do dia: na hora escolhida (ou depois, se o agendador atrasou), uma vez por dia, seg–sex (+ sábado se marcado)
  for (const p of prefs ?? []) {
    const pf: any = pessoa.get(p.pessoa);
    if (!pf?.ativo || (!p.email_diario && !p.push_diario)) continue;
    if (semana === "Sun" || (semana === "Sat" && !p.sabado)) continue;
    if (hora < p.hora || hora > p.hora + 4 || p.ultimo_resumo === dia) continue;
    // marca antes de mandar: duas rodadas ao mesmo tempo não mandam duas vezes
    const { data: marcou } = await sb.from("avisos_prefs").update({ ultimo_resumo: dia }).eq("pessoa", p.pessoa)
      .or(`ultimo_resumo.is.null,ultimo_resumo.neq.${dia}`).select("pessoa");
    if (!marcou?.length) continue;
    let itens: ItemDia[] = [];
    try { itens = await meuDia(p.pessoa, { soPlanner: pf.papel === "obras", cliente: sb as any }); } catch { itens = []; }
    r.resumos++;
    if (p.email_diario && pf.email) {
      await enviarEmail(pf.email, itens.length ? `Seu dia: ${itens.length} coisa(s)${itens.some((i) => i.atrasado) ? " (com atrasadas)" : ""}` : "Seu dia na Central", emailDoResumo(pf.nome || "", itens));
      r.emails++;
    }
    if (p.push_diario && itens.length) {
      const atras = itens.filter((i) => i.atrasado).length;
      r.pushes += await pushPara(p.pessoa, { titulo: "Bom dia! Seu dia na Central", tag: "resumo",
        corpo: `${itens.length} coisa(s) hoje${atras ? `, ${atras} atrasada(s)` : ""}: ${itens.slice(0, 3).map((i) => i.titulo).join(" · ")}`, url: "/inicio" });
    }
  }

  // 2) Avisos novos do planner (últimas 24 h, ainda não mandados por push) para quem quer
  if (pushLigado()) {
    const querem = new Set((prefs ?? []).filter((p: any) => p.push_planner).map((p: any) => p.pessoa));
    const { data: inscritos } = await sb.from("push_inscricoes").select("pessoa");
    const comAparelho = new Set((inscritos ?? []).map((i: any) => i.pessoa));
    const desde = new Date(Date.now() - 24 * 3600e3).toISOString();
    const { data: avisos } = await sb.from("planner_avisos").select("id, user_id, texto").is("push_em", null).is("lido_em", null).gte("criado_em", desde).limit(200);
    for (const a of avisos ?? []) {
      // sem preferência gravada vale o padrão (ligado)
      const temPref = (prefs ?? []).some((p: any) => p.pessoa === a.user_id);
      if (!comAparelho.has(a.user_id) || (temPref && !querem.has(a.user_id))) continue;
      await sb.from("planner_avisos").update({ push_em: new Date().toISOString() }).eq("id", a.id);
      r.planner += await pushPara(a.user_id, { titulo: "Planner", corpo: a.texto, url: "/planner", tag: `planner-${a.id}` });
    }
  }
  return r;
}
