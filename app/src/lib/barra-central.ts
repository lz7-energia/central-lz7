// Barra verde da Central no topo das páginas próprias (Comissões, Financiamento, Conciliação, Planner), para todas
// parecerem a mesma Central: logo, nome do módulo e volta. Não é fixa (rola junto), para não mexer nos topos e menus
// fixos de cada plataforma. A plataforma de Colaboradores já tem o cabeçalho no padrão (central-tema.css).

const CSS = `<style>
.barra-central{background:#124735;color:#fff;font:500 15px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;position:relative;z-index:30}
.barra-central-dentro{display:flex;align-items:center;gap:14px;min-height:52px;padding:0 max(20px,env(safe-area-inset-right,0px)) 0 max(20px,env(safe-area-inset-left,0px));max-width:1440px;margin:0 auto}
.barra-central a{color:#fff;text-decoration:none}
.barra-central .bc-logo{display:flex;align-items:center;gap:10px}
.barra-central .bc-logo img{height:26px;width:auto;display:block}
.barra-central .bc-logo span{font-weight:500;opacity:.85;padding-left:10px;border-left:1px solid rgba(255,255,255,.3)}
.barra-central .bc-mod{font-weight:600;font-size:1rem}
.barra-central .bc-dir{margin-left:auto;display:flex;gap:8px;align-items:center}
.barra-central .bc-botao{border:1px solid rgba(255,255,255,.45);border-radius:999px;padding:5px 12px;font-size:.88rem;white-space:nowrap}
.barra-central .bc-botao:hover{background:rgba(255,255,255,.12)}
.barra-central .bc-link{padding:5px 10px;border-radius:8px;font-size:.92rem;opacity:.85;white-space:nowrap}
.barra-central .bc-link:hover{opacity:1;background:rgba(255,255,255,.1)}
@media print{.barra-central{display:none}}
</style>`;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** CSS (vai no <head>) e a barra (logo no começo do <body>). `voltar` = tela da Central para onde o botão leva. */
export function barraCentral(modulo: string, voltar = { href: "/inicio", rotulo: "Início" }, links: { href: string; rotulo: string }[] = []) {
  return {
    css: CSS,
    html: `<header class="barra-central"><div class="barra-central-dentro">
  <a class="bc-logo" href="/inicio" title="Início da Central"><img src="/logo-lz7-branco.png" alt="LZ7" width="376" height="156"><span>Central</span></a>
  <span class="bc-mod">${esc(modulo)}</span>
  <span class="bc-dir">${links.map((l) => `<a class="bc-link" href="${esc(l.href)}">${esc(l.rotulo)}</a>`).join("")}<a class="bc-botao" href="${esc(voltar.href)}">‹ ${esc(voltar.rotulo)}</a></span>
</div></header>`,
  };
}
