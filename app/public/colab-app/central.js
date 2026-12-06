/* Central LZ7 — adaptador da plataforma de colaboradores.
 * Fornece window.claude.use("db" | "assets" | "downloads" | "user") com a MESMA interface do runtime do artifact,
 * em cima do Supabase (tabela plat_docs + tempo real) e das rotas do site. O código da plataforma não muda.
 *
 * Semântica reproduzida:
 *  - doc.set(d): substitui o documento inteiro.
 *  - doc.update(patch): mescla mapas aninhados campo a campo e substitui listas (função plat_atualizar no banco,
 *    numa única operação: duas pessoas mexendo na mesma folha não apagam a alteração uma da outra).
 *  - onSnapshot: chama na hora com o que já tem e de novo a cada mudança (sua ou de outra pessoa).
 */
(function () {
  "use strict";
  const C = window.__CENTRAL;
  const COLECOES = ["colab", "setores", "produtos", "itens", "entregas", "eventos", "folhas", "config", "log"];
  let token = C.token, tokenExp = C.tokenExp || 0;

  async function tokenAtual(forcar) {
    if (!forcar && Date.now() / 1000 < tokenExp - 120) return token;
    try {
      const r = await fetch("/colaboradores/api/token", { cache: "no-store", redirect: "manual" });
      if (r.ok) { const j = await r.json(); if (j.token) { token = j.token; tokenExp = j.exp || 0; window.centralSessao?.voltou(); } }
      else if (r.status === 401 || r.type === "opaqueredirect") { window.centralSessao?.expirou("/colaboradores"); }
    } catch (_) {}
    return token;
  }
  const sb = window.supabase.createClient(C.url, C.anon, { accessToken: tokenAtual, realtime: { params: { eventsPerSecond: 20 } } });
  window.centralSessao?.manterVivo(tokenAtual);

  /* ---------- utilidades ---------- */
  const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  const ehMapa = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  function fundir(a, b) { // igual a public.jsonb_fundir
    if (!ehMapa(a) || !ehMapa(b)) return clone(b);
    const out = clone(a);
    for (const k of Object.keys(b)) out[k] = k in a ? fundir(a[k], b[k]) : clone(b[k]);
    return out;
  }
  function novoId() { const c = "abcdefghijklmnopqrstuvwxyz0123456789"; let s = ""; const r = crypto.getRandomValues(new Uint8Array(20)); for (const n of r) s += c[n % 36]; return s; }
  function erro(e, padrao) {
    const msg = (e && (e.message || e.details)) || String(e || "erro");
    const err = new Error(msg);
    err.code = /not-found/.test(msg) ? "not-found" : /permission|row-level|RLS|401|403|JWT/i.test(msg + " " + (e && e.code)) ? "permission-denied" : padrao || "unavailable";
    return err;
  }
  function separa(path) {
    const p = String(path).split("/").filter(Boolean);
    if (p.length !== 2 || !COLECOES.includes(p[0])) throw Object.assign(new Error("Caminho inválido: " + path), { code: "invalid-argument" });
    return { col: p[0], id: p[1] };
  }

  /* ---------- cache por coleção + ouvintes ---------- */
  const cache = {};      // col -> Map(id -> data)
  const carregando = {}; // col -> Promise
  const ouvintes = new Set(); // { col, id?, query?, cb, erro }

  async function lerColecao(col) {
    const linhas = [];
    if (col === "log") { // só os últimos registros (a tela usa orderBy("em","desc").limit(500))
      const { data, error } = await sb.from("plat_docs").select("id,data").eq("colecao", "log").order("data->>em", { ascending: false }).limit(1000);
      if (error) throw erro(error);
      linhas.push(...data);
    } else {
      for (let de = 0; ; de += 1000) {
        const { data, error } = await sb.from("plat_docs").select("id,data").eq("colecao", col).order("id").range(de, de + 999);
        if (error) throw erro(error);
        linhas.push(...data);
        if (data.length < 1000) break;
      }
    }
    const m = new Map();
    for (const l of linhas) m.set(l.id, l.data);
    cache[col] = m;
    return m;
  }
  function garantir(col) {
    if (cache[col]) return Promise.resolve(cache[col]);
    if (!carregando[col]) carregando[col] = lerColecao(col).finally(() => { delete carregando[col]; });
    return carregando[col];
  }

  function snapDoc(col, id) {
    const d = cache[col] && cache[col].get(id);
    return { id, ref: { id, path: col + "/" + id }, exists: d !== undefined, data: () => clone(d) };
  }
  function snapCol(col, q) {
    let ids = [...(cache[col] || new Map()).keys()];
    let docs = ids.map((id) => ({ id, exists: true, ref: { id, path: col + "/" + id }, data: () => clone(cache[col].get(id)) }));
    if (q) {
      for (const w of q.where) docs = docs.filter((d) => {
        const v = d.data()[w.campo];
        switch (w.op) { case "==": return v === w.valor; case "!=": return v !== w.valor; case "<": return v < w.valor; case "<=": return v <= w.valor;
          case ">": return v > w.valor; case ">=": return v >= w.valor; case "in": return (w.valor || []).includes(v); case "array-contains": return Array.isArray(v) && v.includes(w.valor); default: return true; }
      });
      for (const o of [...q.orderBy].reverse()) docs.sort((a, b) => {
        const x = a.data()[o.campo], y = b.data()[o.campo];
        const r = x === y ? 0 : x === undefined ? 1 : y === undefined ? -1 : x < y ? -1 : 1;
        return o.dir === "desc" ? -r : r;
      });
      if (q.limit != null) docs = docs.slice(0, q.limit);
    }
    return { docs, size: docs.length, empty: !docs.length, forEach: (f) => docs.forEach(f) };
  }
  function avisar(col) {
    for (const o of ouvintes) if (o.col === col) {
      try { o.cb(o.id !== undefined ? snapDoc(col, o.id) : snapCol(col, o.query)); } catch (e) { console.error(e); }
    }
  }
  function ouvir(col, id, query, cb, aoErro) {
    const o = { col, id, query, cb, erro: aoErro };
    ouvintes.add(o);
    garantir(col).then(() => { if (ouvintes.has(o)) cb(id !== undefined ? snapDoc(col, id) : snapCol(col, query)); })
      .catch((e) => { if (aoErro) aoErro(e.code ? e : erro(e)); });
    return () => ouvintes.delete(o);
  }

  /* ---------- tempo real ---------- */
  let pendentes = new Set(), timer = null;
  function agendar(col) { pendentes.add(col); if (!timer) timer = setTimeout(() => { const s = pendentes; pendentes = new Set(); timer = null; s.forEach(avisar); }, 60); }
  sb.channel("plat_docs")
    .on("postgres_changes", { event: "*", schema: "public", table: "plat_docs" }, (p) => {
      const linha = p.eventType === "DELETE" ? p.old : p.new;
      if (!linha || !linha.colecao || !cache[linha.colecao]) return;
      if (p.eventType === "DELETE") cache[linha.colecao].delete(linha.id);
      else cache[linha.colecao].set(linha.id, linha.data);
      agendar(linha.colecao);
    })
    .subscribe((status) => { if (status === "SUBSCRIBED") recarregar(); });
  let ultimaRecarga = 0;
  async function recarregar() { // ao reconectar ou voltar para a aba: relê o que está aberto, para não ficar desatualizado
    if (Date.now() - ultimaRecarga < 3000) return;
    ultimaRecarga = Date.now();
    for (const col of Object.keys(cache)) { try { await lerColecao(col); avisar(col); } catch (_) {} }
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") recarregar(); });
  setInterval(recarregar, 5 * 60 * 1000);

  /* ---------- gravações ---------- */
  function local(col, id, f) { if (!cache[col]) return; f(cache[col]); agendar(col); }
  async function gravarSet(col, id, d) {
    const data = clone(d) || {};
    const { error } = await sb.from("plat_docs").upsert({ colecao: col, id, data, atualizado_em: new Date().toISOString() });
    if (error) throw erro(error);
    local(col, id, (m) => m.set(id, data));
  }
  async function gravarUpdate(col, id, patch) {
    const p = clone(patch) || {};
    const { error } = await sb.rpc("plat_atualizar", { p_colecao: col, p_id: id, p_patch: p });
    if (error) throw erro(error);
    local(col, id, (m) => { if (m.has(id)) m.set(id, fundir(m.get(id), p)); });
  }
  async function gravarDelete(col, id) {
    const { error } = await sb.from("plat_docs").delete().eq("colecao", col).eq("id", id);
    if (error) throw erro(error);
    local(col, id, (m) => m.delete(id));
  }

  /* ---------- interface estilo Firestore ---------- */
  function docRef(col, id) {
    return {
      id, path: col + "/" + id,
      get: async () => { await garantir(col); return snapDoc(col, id); },
      set: (d) => gravarSet(col, id, d),
      update: (d) => gravarUpdate(col, id, d),
      delete: () => gravarDelete(col, id),
      onSnapshot: (cb, aoErro) => ouvir(col, id, undefined, cb, aoErro),
      collection: () => { throw Object.assign(new Error("Subcoleções não são usadas"), { code: "unimplemented" }); },
      acquire: async () => ({ release: async () => {} }),
    };
  }
  function consulta(col, q) {
    return {
      where: (campo, op, valor) => consulta(col, { ...q, where: [...q.where, { campo, op, valor }] }),
      orderBy: (campo, dir) => consulta(col, { ...q, orderBy: [...q.orderBy, { campo, dir: dir || "asc" }] }),
      limit: (n) => consulta(col, { ...q, limit: n }),
      get: async () => { await garantir(col); return snapCol(col, q); },
      onSnapshot: (cb, aoErro) => ouvir(col, undefined, q, cb, aoErro),
    };
  }
  function colRef(col) {
    if (!COLECOES.includes(col)) throw Object.assign(new Error("Coleção desconhecida: " + col), { code: "invalid-argument" });
    const base = consulta(col, { where: [], orderBy: [], limit: null });
    return {
      ...base, path: col,
      doc: (id) => docRef(col, id || novoId()),
      add: async (d) => { const id = novoId(); await gravarSet(col, id, d); return docRef(col, id); },
    };
  }
  const db = { doc: (p) => { const { col, id } = separa(p); return docRef(col, id); }, collection: (p) => colRef(String(p)) };

  /* ---------- anexos (bucket colab-anexos; o assetId é o nome do arquivo) ---------- */
  const assets = {
    upload: async (file) => {
      const r = await fetch("/colaboradores/api/anexo", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome: file.name, tamanho: file.size, tipo: file.type }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.url) throw Object.assign(new Error(j.erro || "Não foi possível enviar o arquivo."), { code: "unavailable" });
      const up = await fetch(j.url, { method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream", "x-upsert": "false" }, body: file });
      if (!up.ok) throw Object.assign(new Error("Falhou o envio do arquivo."), { code: "unavailable" });
      return { id: j.id };
    },
    delete: async (id) => { await fetch("/colaboradores/api/anexo?id=" + encodeURIComponent(id), { method: "DELETE" }); },
  };

  /* ---------- download normal do navegador ---------- */
  const downloads = {
    save: async ({ filename, data }) => {
      const blob = data instanceof Blob ? data : new Blob([data instanceof ArrayBuffer || ArrayBuffer.isView(data) ? data : String(data)]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = filename || "arquivo"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    },
  };

  const user = { id: C.usuario.id, name: C.usuario.nome, email: C.usuario.email };
  window.claude = { use: async (nome) => ({ db, assets, downloads, user })[nome] || null };

  // Frota → ficha do colaborador: carros em que ele é o motorista e multas pendentes no nome dele (tabelas frota_*).
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const placa = (p) => { const x = String(p || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); return x.length === 7 ? x.slice(0, 3) + "-" + x.slice(3) : x; };
  window.CENTRAL_FROTA = { carros: [], multas: [] };
  async function lerFrota() {
    const [v, m] = await Promise.all([
      sb.from("frota_veiculos").select("id, placa, modelo, marca, motorista_colab_id").eq("ativo", true).not("motorista_colab_id", "is", null),
      sb.from("frota_multas").select("id, veiculo_id, colab_id, data_infracao, valor, descricao").eq("situacao", "pendente").not("colab_id", "is", null),
    ]);
    window.CENTRAL_FROTA = { carros: v.data || [], multas: m.data || [] };
  }
  lerFrota().catch(() => {});
  window.centralFrotaHtml = function (c) {
    const F = window.CENTRAL_FROTA, carros = F.carros.filter((x) => x.motorista_colab_id === c.id), multas = F.multas.filter((x) => x.colab_id === c.id);
    if (!carros.length && !multas.length) return "";
    const brl = (v) => (v == null ? "" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
    const fd = (d) => (d ? d.split("-").reverse().join("/") : "");
    return `<div class="box" style="display:flex;flex-direction:column;gap:8px"><div class="h3"><span>Frota</span></div>` +
      carros.map((x) => `<div>🚗 <a href="/frota/${esc(x.id)}" target="_top" style="color:inherit"><b class="mono">${esc(placa(x.placa))}</b> ${esc([x.marca, x.modelo].filter(Boolean).join(" "))}</a> <span class="muted">· motorista</span></div>`).join("") +
      (multas.length ? `<div class="note" style="border-color:var(--warn)">Multa${multas.length > 1 ? "s" : ""} pendente${multas.length > 1 ? "s" : ""}: ` +
        multas.map((x) => `<a href="/frota/${esc(x.veiculo_id)}" target="_top">${fd(x.data_infracao)}${x.valor ? " · " + brl(x.valor) : ""}${x.descricao ? " · " + esc(x.descricao) : ""}</a>`).join("; ") + `</div>` : "") +
      `</div>`;
  };

  // Ficha completa (06/12/2026): comissões, pedidos do portal, conta de colaboradores e candidato de origem (colab_ficha_central).
  // A ficha é desenhada de forma síncrona pela plataforma; a caixa entra vazia e é preenchida quando a consulta volta.
  const fichaCache = new Map();
  window.centralFichaHtml = function (c) {
    const ph = `<div class="box" data-central-ficha="${esc(c.id)}" style="display:flex;flex-direction:column;gap:8px"><div class="h3"><span>Na Central</span></div><div class="note">Carregando…</div></div>`;
    const preencher = (d) => {
      document.querySelectorAll(`[data-central-ficha="${CSS.escape(c.id)}"]`).forEach((el) => { el.outerHTML = htmlFicha(c, d); });
    };
    if (fichaCache.has(c.id)) { const d = fichaCache.get(c.id); setTimeout(() => preencher(d), 0); }
    sb.rpc("colab_ficha_central", { p_colab: c.id }).then(({ data, error }) => { if (error) return; fichaCache.set(c.id, data || {}); preencher(data || {}); });
    return ph;
  };
  function htmlFicha(c, d) {
    const brl = (v) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
    const fd = (x) => (x ? String(x).slice(0, 10).split("-").reverse().join("/") : "");
    const mes = (k) => { const [a, m] = String(k).split("-"); return `${["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"][+m - 1]}/${a.slice(2)}`; };
    const st = { aberto: "aberto", em_andamento: "em andamento", aguardando: "aguardando", aguardando_aprovacao: "esperando o gestor", concluido: "concluído", recusado: "recusado", cancelado: "cancelado" };
    const partes = [];
    if (d.comissoes && d.comissoes.length) partes.push(`<div><b>Comissões</b> ${d.comissoes.map((x) => `<a href="/comissoes#apuracao&colab=${encodeURIComponent(c.id)}&mes=${esc(x.comp)}" target="_top" class="pill neu" style="text-decoration:none">${mes(x.comp)} · ${brl(x.a_pagar)}</a>`).join(" ")}</div>`);
    if (d.pedidos && d.pedidos.length) partes.push(`<div><b>Pedidos do portal</b><div class="note" style="display:flex;flex-direction:column;gap:2px;margin-top:2px">${d.pedidos.map((x) => `<a href="/pedidos/${esc(x.id)}" target="_top">${esc(x.protocolo)} · ${esc(x.tipo)}${x.valor ? " · " + brl(x.valor) : ""} · ${esc(st[x.status] || x.status)} · ${fd(x.criado_em)}</a>`).join("")}</div></div>`);
    if (d.conta && d.conta.length) partes.push(`<div><b>Conta de colaboradores</b><div class="note" style="display:flex;flex-direction:column;gap:2px;margin-top:2px">${d.conta.map((x) => `<a href="/conta-colaboradores" target="_top">${esc(x.motivo)} · ${brl(x.valor)}${x.parcelas > 1 ? ` em ${x.parcelas}×` : ""} · ${mes(x.desde)}${x.ate && x.ate !== x.desde ? " a " + mes(x.ate) : ""}</a>`).join("")}</div></div>`);
    if (d.candidato) partes.push(`<div><b>Recrutamento</b> <a href="/rh/candidatos/${esc(d.candidato.id)}" target="_top">${esc(d.candidato.vaga || "vaga")}${d.candidato.contratado_em ? " · contratado em " + fd(d.candidato.contratado_em) : ""}</a></div>`);
    return `<div class="box" style="display:flex;flex-direction:column;gap:8px"><div class="h3"><span>Na Central</span></div>${partes.join("") || '<div class="note">Sem comissões, pedidos, descontos ou candidatura ligados a esta pessoa.</div>'}</div>`;
  }

  // Sugestão ao cadastrar um colaborador novo: contratados no Recrutamento que ainda não estão na folha.
  window.centralSugerirRH = async function (ov) {
    const { data } = await sb.rpc("rh_contratados_recentes");
    if (!data || !data.length || !ov.isConnected) return;
    const corpo = ov.querySelector(".mb") || ov;
    const box = document.createElement("div");
    box.className = "box";
    box.style.cssText = "display:flex;flex-direction:column;gap:6px;margin-bottom:12px";
    const fd = (x) => (x ? String(x).split("-").reverse().join("/") : "");
    box.innerHTML = `<div class="h3"><span>Contratados recentemente no RH</span></div><div class="note">Clique para preencher o cadastro com os dados do candidato.</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px">${data.map((x, i) => `<button type="button" class="btn sm" data-rh="${i}">${esc(x.nome)} · ${esc([x.cargo, x.local].filter(Boolean).join(" "))}${x.contratado_em ? " · " + fd(x.contratado_em) : ""}</button>`).join("")}</div>`;
    corpo.prepend(box);
    const pôr = (sel, v) => { const el = ov.querySelector(sel); if (el && v != null && v !== "" && !el.value) { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); } };
    box.querySelectorAll("[data-rh]").forEach((b) => (b.onclick = () => {
      const x = data[+b.dataset.rh];
      pôr("#c_nome", x.nome); pôr("#c_telP", x.whatsapp); pôr("#c_emP", x.email); pôr("#c_adm", x.contratado_em);
      const cargo = ov.querySelector("#c_cargo");
      if (cargo && x.cargo && !cargo.value) {
        const op = [...cargo.options].find((o) => o.value.toLowerCase() === String(x.cargo).toLowerCase());
        if (op) { cargo.value = op.value; } else if ([...cargo.options].some((o) => o.value === "__novo")) { cargo.value = "__novo"; cargo.dispatchEvent(new Event("change")); pôr("#c_cargoNovo", x.cargo); }
      }
      box.querySelectorAll("[data-rh]").forEach((y) => y.classList.toggle("pri", y === b));
    }));
  };

  // Atalho vindo de outra tela: /colaboradores#colab=<id> abre a ficha da pessoa.
  function abrirPeloEndereco() {
    const m = /colab=([^&]+)/.exec(location.hash || "");
    if (!m) return;
    const id = decodeURIComponent(m[1]); let n = 0;
    const t = setInterval(() => {
      n++;
      /* S e verColab do script original (expostos em window.__colab) */
      const P = window.__colab;
      if (P && P.S.colab && P.S.colab.length && document.querySelector("#app:not([hidden])")) {
        clearInterval(t); try { P.verColab(id); } catch (e) { /* pessoa não encontrada */ }
        history.replaceState(null, "", location.pathname);
      } else if (n > 80) clearInterval(t);
    }, 250);
  }
  abrirPeloEndereco();
  window.addEventListener("hashchange", abrirPeloEndereco);
})();
