#!/usr/bin/env bash
# Database access through Docker (no local Postgres install needed).
# Reads DIRECT_URL from .env (gitignored).
#
#   scripts/db.sh psql                 interactive SQL shell
#   scripts/db.sh query "select 1"     run one statement
#   scripts/db.sh pull                 refresh supabase/schema.sql, seed.sql,
#                                      auth-storage.sql and private/full-data.sql
set -euo pipefail
cd "$(dirname "$0")/.."

[ -f .env ] || { echo "Missing .env — copy .env.example and add the password." >&2; exit 1; }
DIRECT_URL=$(grep -E '^DIRECT_URL=' .env | cut -d= -f2- | tr -d '"')
IMAGE=postgres:17-alpine
run() { docker run --rm -i "$IMAGE" "$@"; }

case "${1:-}" in
  psql)  docker run --rm -it "$IMAGE" psql "$DIRECT_URL" ;;
  query) run psql "$DIRECT_URL" -c "$2" ;;
  pull)
    mkdir -p supabase/private
    run pg_dump "$DIRECT_URL" --no-owner --schema-only -n public > supabase/schema.sql
    run pg_dump "$DIRECT_URL" --no-owner --data-only --column-inserts \
      -t public.categories -t public.collections -t public.collaborators -t public.products \
      -t public.product_variants -t public.product_media -t public.promotions -t public.promotion_products \
      -t public.payment_channels -t public.site_sections -t public.faq_items \
      -t public.blog_categories -t public.blog_posts -t storage.buckets > supabase/seed.sql
    run pg_dump "$DIRECT_URL" --no-owner --data-only -n public > supabase/private/full-data.sql
    run psql "$DIRECT_URL" -At > supabase/auth-storage.sql <<'SQL'
select '-- Objects outside the public schema that the site depends on.';
select '-- Generated from the live project; pair with schema.sql.';
select '';
select '-- ── auth.users triggers (profile creation / admin auto-promote) ──';
select pg_get_triggerdef(oid) || ';' from pg_trigger where tgrelid='auth.users'::regclass and not tgisinternal;
select '';
select '-- ── storage.objects policies ──';
select format('CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s%s%s;',
  policyname, schemaname, tablename, permissive, cmd, array_to_string(roles, ', '),
  coalesce(' USING (' || qual || ')', ''), coalesce(' WITH CHECK (' || with_check || ')', ''))
from pg_policies where schemaname='storage' order by tablename, policyname;
SQL
    echo "Pulled: supabase/schema.sql, seed.sql, auth-storage.sql, private/full-data.sql (gitignored)"
    ;;
  *) sed -n '2,9p' "$0"; exit 1 ;;
esac
