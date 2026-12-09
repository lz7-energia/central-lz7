/* Central LZ7: manda os erros de tela para /api/erro (Sistema → Erros das telas; ignora ruído conhecido)
   e cada tela aberta para /api/uso (Sistema → Uso das telas). */
(function () {
  if (window.__centralErros) return; window.__centralErros = true;
  var vistos = {}, n = 0;
  var ruido = /ResizeObserver loop|Script error\.?$|Load failed|NetworkError|Failed to fetch|AbortError|chrome-extension:|moz-extension:/i;
  function enviar(msg, det) {
    msg = String(msg || "").slice(0, 500);
    if (!msg || ruido.test(msg) || ruido.test(String(det || "")) || vistos[msg] || n >= 20) return;
    vistos[msg] = 1; n++;
    try {
      fetch("/api/erro", { method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
        body: JSON.stringify({ pagina: location.pathname + location.hash, mensagem: msg, detalhe: String(det || "").slice(0, 4000) }) });
    } catch (e) { /* nada */ }
  }
  window.addEventListener("error", function (e) { enviar(e.message, (e.error && e.error.stack) || (e.filename + ":" + e.lineno)); });
  window.addEventListener("unhandledrejection", function (e) { var r = e.reason || {}; enviar(r.message || String(r), r.stack); });
  window.centralErro = enviar;

  // Uso das telas: a tela atual, ao abrir e a cada troca de endereço (navegação do Next e hash das páginas próprias).
  var ultima = "";
  function uso() {
    var r = location.pathname + location.hash;
    if (r === ultima) return; ultima = r;
    try { fetch("/api/uso", { method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true, body: JSON.stringify({ rota: r }) }); } catch (e) { /* nada */ }
  }
  var push = history.pushState, troca = history.replaceState;
  history.pushState = function () { var x = push.apply(this, arguments); setTimeout(uso, 0); return x; };
  history.replaceState = function () { var x = troca.apply(this, arguments); setTimeout(uso, 0); return x; };
  window.addEventListener("popstate", uso);
  window.addEventListener("hashchange", uso);
  if (document.readyState === "complete") uso(); else window.addEventListener("load", uso);
})();
