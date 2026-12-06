import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { cookies } from "next/headers";
import { publicEnv } from "./env";
import { createClient } from "./supabase/server";

/** Garante usuário logado E administrador. Usar em todo layout/página/ação do painel. */
export const requireAdmin = cache(async () => {
  await cookies(); // rota dinâmica
  if (!publicEnv().configured) redirect("/login");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: isAdmin, error } = await supabase.rpc("is_admin");
  if (error || !isAdmin) redirect("/login?erro=sem-acesso");

  return { supabase, user };
});
