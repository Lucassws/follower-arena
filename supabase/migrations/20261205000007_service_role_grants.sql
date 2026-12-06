-- Permissões explícitas para o servidor (service_role: scripts, worker e rotas do painel).
--
-- Projetos novos do Supabase não dão mais acesso automático às tabelas criadas pelo SQL Editor.
-- Sem isto o servidor recebe "permission denied for table ...". O service_role só existe no
-- servidor (chave secreta); o navegador usa anon/authenticated, que continuam restritos pelo RLS
-- e pelas permissões das migrations anteriores.
--
-- Pode rodar mais de uma vez sem problema.

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- O que for criado depois (próximas migrations) já nasce liberado para o servidor
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
