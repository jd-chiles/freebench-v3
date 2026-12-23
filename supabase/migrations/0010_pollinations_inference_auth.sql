-- Pollinations catalog access is anonymous, but inference requires a user key
-- and positive eligible balance, including for zero-price models. OVHcloud's
-- anonymous API access is backed by time-limited Public Cloud trial credits.
update public.provider_availability
set tier_type = 'trial_credit',
    rpm_limit = '20 RPM shared across free models',
    rpd_limit = '2,000 requests per rolling 24 hours shared across free models',
    rpm_int = 20,
    rpd_int = 2000,
    signup_url = 'https://enter.pollinations.ai/keys'
where provider_slug = 'pollinations'
  and tier_type <> 'paid_only';

update public.provider_availability
set tier_type = 'trial_credit',
    rpd_limit = 'Time-limited Public Cloud trial credits'
where provider_slug = 'ovhcloud'
  and tier_type <> 'paid_only';
