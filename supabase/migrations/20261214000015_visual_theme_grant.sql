-- Correção da migration 14: o painel (usuário logado) só altera as colunas de application_settings
-- liberadas uma a uma. Faltava liberar a do tema visual ("permission denied for table application_settings").
grant update (visual_theme) on public.application_settings to authenticated;
