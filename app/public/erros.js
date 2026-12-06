/* Central LZ7: manda os erros de tela para /api/erro (aparecem em Sistema → Erros das telas). Ignora ruído conhecido. */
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
})();
