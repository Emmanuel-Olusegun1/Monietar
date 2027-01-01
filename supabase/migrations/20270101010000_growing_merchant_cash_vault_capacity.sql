BEGIN;

UPDATE public.cash_vaults AS cv
SET capacity_limit = GREATEST(COALESCE(cv.capacity_limit, 0), 500000)
WHERE EXISTS (
  SELECT 1
  FROM public.subscriptions AS s
  WHERE s.user_id = cv.user_id
    AND s.plan = 'growing_merchant'
    AND s.status = 'active'
    AND (s.starts_at IS NULL OR s.starts_at <= now())
    AND (s.ends_at IS NULL OR s.ends_at > now())
)
AND NOT EXISTS (
  SELECT 1
  FROM public.subscriptions AS s
  WHERE s.user_id = cv.user_id
    AND s.plan = 'borderless_pro'
    AND s.status = 'active'
    AND (s.starts_at IS NULL OR s.starts_at <= now())
    AND (s.ends_at IS NULL OR s.ends_at > now())
);

COMMIT;
