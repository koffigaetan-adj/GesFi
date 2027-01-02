-- GesFi : ce qui manque à la base. Ne modifie rien.
-- Neon > SQL Editor > choisissez la branche > collez tout > Run.
-- Aucune ligne de résultat sauf « Tout est en place » : la base est à jour.
with attendu(t, colonnes) as (values
  ('account', 'id accountId providerId userId accessToken refreshToken idToken accessTokenExpiresAt refreshTokenExpiresAt scope password createdAt updatedAt'),
  ('balance_check', 'id user_id wallet_id checked_on balance gap operation_id created_at'),
  ('budget', 'user_id category amount currency'),
  ('debt', 'id user_id label creditor currency note created_at direction operation_id'),
  ('installment', 'id user_id debt_id due_date amount operation_id'),
  ('note', 'id user_id title body pinned updated_at'),
  ('operation', 'id user_id kind wallet_id to_wallet_id amount to_amount category label occurred_on created_at parent_id origin_amount origin_currency'),
  ('rateLimit', 'id key count lastRequest'),
  ('receipt', 'operation_id user_id data'),
  ('recurring', 'id user_id kind wallet_id to_wallet_id amount to_amount category label day_of_month next_due created_at origin_amount origin_currency freq'),
  ('session', 'id expiresAt token createdAt updatedAt ipAddress userAgent userId'),
  ('twoFactor', 'id secret backupCodes userId verified failedVerificationCount lockedUntil'),
  ('user', 'id name email emailVerified image createdAt updatedAt twoFactorEnabled'),
  ('user_settings', 'user_id xof_per_eur display_currency check_frequency check_day remind_days email_reminders last_reminder usd_per_eur'),
  ('verification', 'id identifier value expiresAt createdAt updatedAt'),
  ('wallet', 'id user_id parent_id name currency kind initial_balance goal archived created_at bank tontine goal_date position')
),
manques as (
  select 'colonne manquante : ' || t || '.' || c as probleme
  from attendu, unnest(string_to_array(colonnes, ' ')) as c
  where not exists (select 1 from information_schema.columns i
                    where i.table_schema = current_schema() and i.table_name = t and i.column_name = c)
  union all
  select 'valeur « ' || v.valeur || ' » pas encore autorisée : ' || v.nom
  from (values ('user_settings_display_currency_check', 'USD'), ('wallet_currency_check', 'USD'),
               ('debt_currency_check', 'USD'), ('budget_currency_check', 'USD'), ('wallet_kind_check', 'tontine')) as v(nom, valeur)
  where not exists (select 1 from pg_constraint p
                    where p.conname = v.nom and p.connamespace = current_schema()::regnamespace
                      and pg_get_constraintdef(p.oid) like '%' || v.valeur || '%')
)
select probleme as resultat from manques
union all
select 'Tout est en place' where not exists (select 1 from manques);
