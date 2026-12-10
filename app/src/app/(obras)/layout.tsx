import { redirect } from "next/navigation";
import { perfilAtual } from "@/lib/supabase/server";
import { Moldura } from "@/components/Moldura";

// Central de Obras: qualquer perfil ativo (obras, equipe, admin e diretoria).
export default async function LayoutObras({ children }: { children: React.ReactNode }) {
  const perfil = await perfilAtual();
  if (!perfil) redirect("/entrar");
  return (
    <Moldura perfil={perfil} central={"obras"} classe="central-obras">{children}</Moldura>
  );
}
