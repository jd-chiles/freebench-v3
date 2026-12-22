-- Keep anonymous newsletter signup insert-only even if platform default grants change.
grant usage on schema public to anon, authenticated;
revoke all privileges on table public.newsletter_subscribers from public, anon, authenticated;
grant insert on table public.newsletter_subscribers to anon, authenticated;

