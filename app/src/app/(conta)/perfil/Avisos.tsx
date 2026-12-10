"use client";

import { useEffect, useState, useTransition } from "react";
import { salvarPrefs, type Prefs } from "./avisos-acoes";

const b64 = (s: string) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...r].map((c) => c.charCodeAt(0))); };

export function Avisos({ inicial, email, aparelhos }: { inicial: Prefs; email: string; aparelhos: number }) {
  const [p, setP] = useState(inicial);
  const [msg, setMsg] = useState<{ ok?: string; erro?: string } | null>(null);
  const [pend, start] = useTransition();
  const [estado, setEstado] = useState<"carregando" | "sem-suporte" | "ios-instalar" | "bloqueado" | "ligado" | "desligado">("carregando");

  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const instalado = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) { setEstado(ios && !instalado ? "ios-instalar" : "sem-suporte"); return; }
      if (Notification.permission === "denied") { setEstado("bloqueado"); return; }
      const reg = await navigator.serviceWorker.register("/sw.js");
      const s = await reg.pushManager.getSubscription();
      setEstado(s ? "ligado" : "desligado");
    })().catch(() => setEstado("sem-suporte"));
  }, []);

  const mudar = (x: Partial<Prefs>) => { const novo = { ...p, ...x }; setP(novo); start(async () => setMsg(await salvarPrefs(novo))); };

  const ligar = () => start(async () => {
    try {
      const { chave } = await (await fetch("/api/push/chave")).json();
      if (!chave) { setMsg({ erro: "Os avisos no celular ainda não foram ligados no servidor." }); return; }
      if ((await Notification.requestPermission()) !== "granted") { setEstado("bloqueado"); return; }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(chave) });
      const r = await fetch("/api/push/inscrever", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ inscricao: s.toJSON(), aparelho: navigator.userAgent.replace(/\s*\(.*?\)\s*/g, " ").slice(0, 120) }) });
      const j = await r.json();
      if (!r.ok) { setMsg({ erro: j.erro }); await s.unsubscribe(); return; }
      setEstado("ligado"); setMsg({ ok: "Avisos ligados neste aparelho." });
    } catch { setMsg({ erro: "Não foi possível ligar os avisos neste aparelho." }); }
  });
  const desligar = () => start(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const s = await reg?.pushManager.getSubscription();
    if (s) { await fetch("/api/push/inscrever", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: s.endpoint }) }); await s.unsubscribe(); }
    setEstado("desligado"); setMsg({ ok: "Avisos desligados neste aparelho." });
  });
  const testar = () => start(async () => { const r = await fetch("/api/push/teste", { method: "POST" }); setMsg(await r.json()); });

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div>
        <strong>Resumo do dia por e-mail</strong>
        <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}>
          <input type="checkbox" checked={p.email_diario} disabled={pend} onChange={(e) => mudar({ email_diario: e.target.checked })} />
          Mandar o meu dia para {email}
        </label>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 6 }}>
          <label className="pequeno">Às <select className="campo" style={{ width: "auto", display: "inline-block" }} value={p.hora} disabled={pend} onChange={(e) => mudar({ hora: Number(e.target.value) })}>
            {[5, 6, 7, 8, 9, 10, 11, 12].map((h) => <option key={h} value={h}>{h}h</option>)}</select></label>
          <label className="pequeno" style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={p.sabado} disabled={pend} onChange={(e) => mudar({ sabado: e.target.checked })} />também no sábado</label>
        </div>
      </div>
      <div>
        <strong>Avisos no celular / computador</strong>
        <p className="pequeno mudo" style={{ margin: "4px 0 8px" }}>
          {estado === "ligado" && "Ligados neste aparelho."}
          {estado === "desligado" && "Desligados neste aparelho."}
          {estado === "bloqueado" && "Este navegador bloqueou os avisos da Central. Libere nas configurações do navegador (ícone do cadeado) e volte aqui."}
          {estado === "ios-instalar" && "No iPhone: toque em Compartilhar → \"Adicionar à Tela de Início\", abra a Central pelo ícone novo e volte aqui para ligar."}
          {estado === "sem-suporte" && "Este navegador não recebe avisos. Use o Chrome (Android/computador) ou instale no iPhone pela Tela de Início."}
          {aparelhos > 0 && ` Você tem ${aparelhos} aparelho(s) inscrito(s).`}
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {estado === "desligado" && <button className="botao" disabled={pend} onClick={ligar}>Ligar avisos neste aparelho</button>}
          {estado === "ligado" && <button className="botao secundario" disabled={pend} onClick={desligar}>Desligar neste aparelho</button>}
          {(estado === "ligado" || aparelhos > 0) && <button className="botao secundario" disabled={pend} onClick={testar}>Mandar um teste</button>}
        </div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
          <input type="checkbox" checked={p.push_diario} disabled={pend} onChange={(e) => mudar({ push_diario: e.target.checked })} />Resumo do dia (na mesma hora do e-mail)
        </label>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input type="checkbox" checked={p.push_planner} disabled={pend} onChange={(e) => mudar({ push_planner: e.target.checked })} />Tarefas e calls que me passarem no planner
        </label>
      </div>
      {msg && <p className={msg.erro ? "erro" : "pequeno mudo"} style={{ margin: 0 }}>{msg.erro || msg.ok}</p>}
    </div>
  );
}
