-- Login unificado da Meta (apps novos desde o fim de outubro de 2026): o token de acesso é um
-- "token de usuário do sistema" que pode não ter validade. A data de vencimento passa a ser opcional.
alter table public.instagram_credentials alter column expires_at drop not null;

comment on column public.instagram_credentials.expires_at is
  'Vencimento do token. Vazio = não vence (configuração da Meta com validade "Nunca").';
comment on column public.instagram_credentials.refreshed_at is
  'Último aviso de vencimento enviado (evita repetir o aviso).';
