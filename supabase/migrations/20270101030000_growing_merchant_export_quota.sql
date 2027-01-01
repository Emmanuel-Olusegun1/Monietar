BEGIN;

INSERT INTO public.plan_feature_entitlements (feature_key, minimum_plan)
VALUES ('financial_statement_exports', 'growing_merchant')
ON CONFLICT (feature_key) DO UPDATE
SET minimum_plan = EXCLUDED.minimum_plan;

CREATE TABLE IF NOT EXISTS public.transaction_export_weekly_usage (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  week_start date NOT NULL,
  export_count integer NOT NULL DEFAULT 0 CHECK (export_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, week_start)
);

ALTER TABLE public.transaction_export_weekly_usage
  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.transaction_export_weekly_usage
  FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.transaction_export_weekly_usage
  TO service_role;

CREATE OR REPLACE FUNCTION public.consume_transaction_export_quota(
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_plan text;
  v_week_start date;
  v_export_count integer;
  v_reset_at timestamptz;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'A user is required to check export usage.';
  END IF;

  IF auth.uid() IS NOT NULL AND auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'You may only export your own transactions.'
      USING ERRCODE = '42501';
  END IF;

  v_plan := public.current_plan_for_user(p_user_id);

  IF v_plan = 'borderless_pro' THEN
    RETURN jsonb_build_object(
      'allowed', true,
      'plan', v_plan,
      'unlimited', true
    );
  END IF;

  IF v_plan <> 'growing_merchant' THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'plan', v_plan,
      'upgradeRequired', true
    );
  END IF;

  v_week_start := date_trunc(
    'week',
    timezone('Africa/Lagos', now())
  )::date;
  v_reset_at := ((v_week_start + 7)::timestamp AT TIME ZONE 'Africa/Lagos');

  INSERT INTO public.transaction_export_weekly_usage (
    user_id,
    week_start,
    export_count
  )
  VALUES (p_user_id, v_week_start, 0)
  ON CONFLICT (user_id, week_start) DO NOTHING;

  UPDATE public.transaction_export_weekly_usage
  SET
    export_count = export_count + 1,
    updated_at = now()
  WHERE user_id = p_user_id
    AND week_start = v_week_start
    AND export_count < 5
  RETURNING export_count INTO v_export_count;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'allowed', true,
      'plan', v_plan,
      'used', v_export_count,
      'limit', 5,
      'remaining', 5 - v_export_count,
      'week_start', v_week_start,
      'reset_at', v_reset_at
    );
  END IF;

  SELECT quota_usage.export_count
  INTO v_export_count
  FROM public.transaction_export_weekly_usage AS quota_usage
  WHERE quota_usage.user_id = p_user_id
    AND quota_usage.week_start = v_week_start;

  RETURN jsonb_build_object(
    'allowed', false,
    'plan', v_plan,
    'quotaReached', true,
    'used', COALESCE(v_export_count, 5),
    'limit', 5,
    'remaining', 0,
    'week_start', v_week_start,
    'reset_at', v_reset_at
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.consume_transaction_export_quota(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_transaction_export_quota(uuid)
  TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
