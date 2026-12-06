/** Número no formato do WhatsApp (só dígitos, com 55 do Brasil). */
export function foneWhats(t?: string | null) {
  const d = String(t || "").replace(/\D/g, "");
  if (!d) return null;
  return d.startsWith("55") && d.length >= 12 ? d : `55${d}`;
}

/** Link do WhatsApp com a mensagem pronta (sem número abre para escolher o contato). */
export function linkWhats(tel: string | null | undefined, texto: string) {
  const f = foneWhats(tel);
  return `https://wa.me/${f ?? ""}?text=${encodeURIComponent(texto)}`;
}
