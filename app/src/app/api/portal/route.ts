import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { supabaseServico } from "@/lib/supabase/servico";
import { opcoesPortal, TAMANHO_MAX_ANEXO, TIPOS_ANEXO, mensagemAmigavel } from "@/lib/portal";
import { verificarAntirrobo } from "@/lib/antirrobo";
import { enviarEmail, botao, esc, urlSite } from "@/lib/email";
import { valorCampo } from "@/lib/formato";
import { dataPrevista, diarias } from "@/lib/pedidos-regras";
import { refletirPedidosDepois } from "@/lib/pedidos-planner";

export const runtime = "nodejs";

function falha(mensagem: string, status = 400) {
  return NextResponse.json({ erro: mensagem }, { status });
}

export async function POST(request: NextRequest) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return falha("Envio inválido.");
  }

  // Campo-isca: invisível pra pessoas, robôs costumam preencher.
  if (String(form.get("site") || "") !== "") return falha("Envio inválido.");

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
  if (!(await verificarAntirrobo(form.get("cf-turnstile-response") as string | null, ip))) {
    return falha("Confirme que você não é um robô e tente de novo.");
  }

  const opcoes = await opcoesPortal();
  if (!opcoes) return falha("O portal está indisponível agora. Tente mais tarde.", 503);

  const tipoId = Number(form.get("tipo_id"));
  const solicitanteId = Number(form.get("solicitante_id"));
  const tipo = opcoes.tipos.find((t) => t.id === tipoId);
  const solicitante = opcoes.solicitantes.find((s) => s.id === solicitanteId);
  if (!tipo) return falha("Escolha o tipo de pedido.");
  if (!solicitante) return falha("Escolha seu nome na lista.");

  const sb = supabaseServico();
  const dados: Record<string, unknown> = {};
  const enviados: string[] = [];
  const desfazerAnexos = async () => {
    if (enviados.length) await sb.storage.from("anexos").remove(enviados);
  };
  const colab = async (sid: number) => {
    const { data } = await sb.rpc("portal_colab", { p_solicitante_id: sid });
    return data as { nome: string; colab_id: string | null; cpf: string | null; pix: string | null } | null;
  };
  const escolhidos: Record<string, number> = {}; // campos "colaborador": chave → id do solicitante escolhido
  const recusar = async (m: string) => { await desfazerAnexos(); return falha(m); };

  for (const campo of tipo.campos) {
    const nome = `campo_${campo.chave}`;
    if (campo.tipo === "aviso") continue;
    if (campo.tipo === "arquivo") {
      const arq = form.get(nome);
      if (!(arq instanceof File) || arq.size === 0) continue;
      const ext = TIPOS_ANEXO[arq.type];
      if (!ext) return recusar(`${campo.rotulo}: envie PDF, imagem ou XML.`);
      if (arq.size > TAMANHO_MAX_ANEXO) return recusar(`${campo.rotulo}: o arquivo passa de 10 MB.`);
      const mes = new Date().toISOString().slice(0, 7);
      const base = arq.name.replace(/\.[^.]*$/, "").normalize("NFD").replace(/[^\w-]+/g, "_").slice(0, 60) || "anexo";
      const caminho = `${mes}/${randomUUID()}/${base}.${ext}`;
      const { error } = await sb.storage.from("anexos").upload(caminho, Buffer.from(await arq.arrayBuffer()), { contentType: arq.type });
      if (error) {
        console.error("[portal] falha no anexo", error);
        await desfazerAnexos();
        return falha("Não foi possível enviar o anexo. Tente de novo.", 502);
      }
      enviados.push(caminho);
      dados[campo.chave] = caminho;
    } else if (campo.tipo === "multipla") {
      const marcados = form.getAll(nome).map(String).filter((v) => (campo.opcoes ?? []).includes(v));
      if (marcados.length) dados[campo.chave] = marcados;
    } else if (campo.tipo === "colaborador") {
      const sid = Number(form.get(nome));
      const s = opcoes.solicitantes.find((x) => x.id === sid);
      if (!s) { if (campo.obrigatorio) return recusar(`Escolha: ${campo.rotulo}.`); continue; }
      if (campo.filtro === "cooperado" && !s.cooperado) return recusar(`${s.nome} não é cooperado pelo cadastro da folha.`);
      const c = await colab(sid);
      if (!c?.colab_id) return recusar(`${s.nome} não está no cadastro da folha.`);
      dados[campo.chave] = c.colab_id;
      dados[`${campo.chave}_nome`] = c.nome;
      escolhidos[campo.chave] = sid;
    } else if (campo.tipo === "pix") {
      if (form.get(`${nome}_cadastro`) === "1") {
        const sid = campo.de ? escolhidos[campo.de] : solicitante.id;
        const c = sid ? await colab(sid) : null;
        if (!c?.pix) return recusar("Não há chave Pix no cadastro da folha: digite a chave.");
        dados[campo.chave] = c.pix;
        dados[`${campo.chave}_origem`] = "cadastro da folha";
      } else {
        const v = String(form.get(nome) ?? "").trim().slice(0, 140);
        if (v) dados[campo.chave] = v;
      }
    } else if (campo.tipo === "placa") {
      let v = String(form.get(nome) ?? "").trim();
      if (v === "__outra") v = String(form.get(`${nome}_outra`) ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
      if (v) dados[campo.chave] = v;
    } else if (campo.tipo === "hospedes") {
      let lista: { solicitante_id?: number; nome?: string; cpf?: string }[] = [];
      try { lista = JSON.parse(String(form.get(nome) || "[]")); } catch { lista = []; }
      if (!Array.isArray(lista)) lista = [];
      const pessoas: { nome: string; cpf: string | null; folha: boolean }[] = [];
      for (const h of lista.slice(0, 10)) {
        if (h.solicitante_id) {
          if (!opcoes.solicitantes.some((x) => x.id === Number(h.solicitante_id))) return recusar("Pessoa inválida na lista do hotel.");
          const c = await colab(Number(h.solicitante_id));
          if (!c) return recusar("Pessoa inválida na lista do hotel.");
          pessoas.push({ nome: c.nome, cpf: c.cpf ? String(c.cpf).replace(/\D/g, "") : null, folha: true });
        } else {
          const n = String(h.nome || "").trim().slice(0, 120), cpf = String(h.cpf || "").replace(/\D/g, "");
          if (!n) continue;
          if (cpf.length !== 11) return recusar(`CPF de ${n}: informe os 11 números.`);
          pessoas.push({ nome: n, cpf, folha: false });
        }
      }
      if (pessoas.length) { dados[campo.chave] = pessoas; dados.pessoas = pessoas.length; }
    } else {
      let v = String(form.get(nome) ?? "").trim().slice(0, 5000);
      if (campo.tipo === "lista" && v && !(campo.opcoes ?? []).includes(v)) return recusar(`${campo.rotulo}: opção inválida.`);
      if (campo.tipo === "lista" && campo.outro && v === "Outro") {
        const o = String(form.get(`${nome}_outro`) ?? "").trim().slice(0, 300);
        if (!o) return recusar(`${campo.rotulo}: escreva qual.`);
        v = `Outro: ${o}`;
      }
      if (v) dados[campo.chave] = v;
    }
  }
  if (tipo.regra === "hotel") {
    const n = diarias(String(dados.entrada || ""), String(dados.saida || ""));
    if (!n) return recusar("A saída precisa ser depois da entrada.");
    dados.diarias = n;
  }

  const prazo = dataPrevista(tipo.regra, dados, tipo.prazo_dias ?? 3);
  const { data, error } = await sb.rpc("criar_pedido", {
    p_tipo_id: tipo.id,
    p_solicitante_id: solicitante.id,
    p_dados: dados,
    p_prazo: prazo,
  });
  if (error || !data) {
    await desfazerAnexos();
    if (error?.code !== "22023" && error?.code !== "54000") console.error("[portal] criar_pedido", error);
    return falha(mensagemAmigavel(error), error?.code === "54000" ? 429 : 400);
  }
  refletirPedidosDepois();

  const r = data as {
    gestor?: string | null;
    protocolo: string;
    token_consulta: string;
    status: string;
    setor_email: string | null;
    solicitante_email: string | null;
    aprovacao: { token: string; email: string } | null;
  };
  const site = urlSite();
  const linkConsulta = `${site}/consulta?p=${encodeURIComponent(r.protocolo)}&t=${r.token_consulta}`;
  const setor = opcoes.setores.find((s) => s.id === tipo.setor_id)?.nome ?? tipo.setor_id;

  const resumo = tipo.campos
    .filter((c) => !["arquivo", "aviso", "pix", "colaborador", "hospedes"].includes(c.tipo) && dados[c.chave])
    .map((c) => `<tr><td style="color:#6b7570;padding:2px 12px 2px 0">${esc(c.rotulo)}</td><td>${esc(valorCampo(c.tipo, dados[c.chave]))}</td></tr>`)
    .join("");
  const tabela = resumo ? `<table style="margin:12px 0;font-size:14px">${resumo}</table>` : "";

  const envios: Promise<void>[] = [
    enviarEmail(
      r.solicitante_email,
      `Pedido ${r.protocolo} recebido`,
      `<p>Olá, ${esc(solicitante.nome)}.</p>
       <p>Recebemos seu pedido <strong>${esc(tipo.nome)}</strong> para o ${esc(setor)}. Protocolo: <strong>${esc(r.protocolo)}</strong>.</p>
       ${r.status === "aguardando_aprovacao" ? "<p>Ele precisa da validação do gestor do seu setor antes de seguir para a equipe.</p>" : ""}
       <p>${botao(linkConsulta, "Acompanhar o pedido")}</p>
       <p style="font-size:13px;color:#6b7570">Guarde este e-mail: o link acima é a sua forma de acompanhar o pedido.</p>`,
    ),
  ];

  if (r.status !== "aguardando_aprovacao") {
    envios.push(
      enviarEmail(
        r.setor_email,
        `Novo pedido ${r.protocolo}: ${tipo.nome}`,
        `<p>Novo pedido na fila do ${esc(setor)}, aberto por ${esc(solicitante.nome)}.</p>
         <p><strong>${esc(tipo.nome)}</strong> · protocolo ${esc(r.protocolo)}</p>
         ${tabela}
         <p>${botao(`${site}/pedidos?busca=${encodeURIComponent(r.protocolo)}`, "Abrir na central")}</p>`,
      ),
    );
  }
  await Promise.all(envios);

  return NextResponse.json({
    protocolo: r.protocolo,
    link: linkConsulta,
    aprovacao: r.status === "aguardando_aprovacao",
    gestor: r.gestor ?? null,
    prevista: r.status === "aguardando_aprovacao" ? null : prazo ?? null,
    temEmail: Boolean(r.solicitante_email),
  });
}
