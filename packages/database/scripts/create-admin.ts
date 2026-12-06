/**
 * Cria (ou promove) um usuário administrador do painel.
 *
 *   npm run admin:create -- --email voce@exemplo.com --password "uma-senha-forte"
 *
 * Se o e-mail já existir no Supabase Auth, apenas dá acesso de admin.
 */
import { parseArgs } from "node:util";
import { createServiceClient } from "../src/server";
import { loadRootEnv } from "./env";

loadRootEnv();

const { values } = parseArgs({
  options: { email: { type: "string" }, password: { type: "string" } },
});

const email = values.email?.trim().toLowerCase();
if (!email) {
  console.error('Uso: npm run admin:create -- --email voce@exemplo.com --password "senha"');
  process.exit(1);
}

const supabase = createServiceClient();

async function findUserId(target: string): Promise<string | null> {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const found = data.users.find((u) => u.email?.toLowerCase() === target);
    if (found) return found.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

let userId = await findUserId(email);

if (!userId) {
  if (!values.password || values.password.length < 10) {
    console.error("Usuário novo: informe --password com pelo menos 10 caracteres.");
    process.exit(1);
  }
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password: values.password,
    email_confirm: true,
  });
  if (error) throw error;
  userId = data.user.id;
  console.log(`Usuário criado: ${email}`);
}

const { error } = await supabase.from("admin_users").upsert({ user_id: userId, email });
if (error) throw error;
console.log(`✔ ${email} agora é administrador do painel.`);
