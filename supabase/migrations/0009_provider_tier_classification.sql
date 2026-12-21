-- Preserve historical Mistral observations while removing them from the free API catalog.
alter table public.provider_availability
  drop constraint if exists provider_availability_tier_type_check;

alter table public.provider_availability
  add constraint provider_availability_tier_type_check
  check (tier_type in ('always_free', 'trial_credit', 'paid_only'));

update public.provider_availability
set tier_type = 'paid_only',
    is_available = false
where provider_slug = 'mistral';

update public.provider_availability
set tier_type = 'trial_credit'
where provider_slug = 'cohere'
  and tier_type = 'always_free';
