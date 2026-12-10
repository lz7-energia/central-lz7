// Barra da Central (branca desde o redesenho de 10/12/2026) no topo das páginas próprias (Comissões, Financiamento, Conciliação, Planner), para todas
// parecerem a mesma Central: logo, nome do módulo e volta. Não é fixa (rola junto), para não mexer nos topos e menus
// fixos de cada plataforma. A plataforma de Colaboradores já tem o cabeçalho no padrão (central-tema.css).

const CSS = `<style>
.barra-central{background:#fff;color:#1c2421;border-bottom:1px solid #e6e9e7;font:500 15px/1.2 "Inter",system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;position:relative;z-index:30}
.barra-central-dentro{display:flex;align-items:center;gap:14px;min-height:56px;padding:0 max(20px,env(safe-area-inset-right,0px)) 0 max(20px,env(safe-area-inset-left,0px));max-width:1440px;margin:0 auto}
.barra-central a{color:inherit;text-decoration:none}
.barra-central .bc-logo{display:flex;align-items:center;gap:10px;font-weight:700}
.barra-central .bc-logo img{height:22px;width:auto;display:block;background:#124735;padding:5px 8px;border-radius:8px;box-sizing:content-box}
.barra-central .bc-logo span{font-weight:700}
.barra-central .bc-mod{font-weight:500;color:#5c6762;padding-left:12px;border-left:1px solid #e6e9e7}
.barra-central .bc-dir{margin-left:auto;display:flex;gap:6px;align-items:center}
.barra-central .bc-botao{border:1px solid #dfe4e1;border-radius:999px;padding:6px 14px;font-size:.88rem;white-space:nowrap;background:#fff}
.barra-central .bc-botao:hover{border-color:#124735;color:#124735}
.barra-central .bc-link{padding:6px 10px;border-radius:8px;font-size:.9rem;color:#5c6762;white-space:nowrap}
.barra-central .bc-link:hover{color:#124735;background:#f1f4f2}
@media (max-width:700px){.barra-central .bc-link{display:none}.barra-central .bc-logo span{display:none}}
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
