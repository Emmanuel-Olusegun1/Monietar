BEGIN;

CREATE TABLE IF NOT EXISTS public.plan_feature_entitlements (
  feature_key text PRIMARY KEY,
  minimum_plan text NOT NULL
    CHECK (minimum_plan IN ('growing_merchant', 'borderless_pro'))
);

ALTER TABLE public.plan_feature_entitlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.plan_feature_entitlements
  FROM PUBLIC, anon, authenticated;

INSERT INTO public.plan_feature_entitlements (feature_key, minimum_plan)
VALUES
  ('team_access', 'growing_merchant'),
  ('end_of_day_summary', 'growing_merchant'),
  ('low_stock_email_alerts', 'growing_merchant'),
  ('inventory_restock_suggestions', 'growing_merchant'),
  ('inventory_movement_analytics', 'growing_merchant'),
  ('live_profit_loss', 'growing_merchant'),
  ('detailed_cash_flow', 'growing_merchant'),
  ('advanced_analytics', 'growing_merchant'),
  ('cash_vault_capacity_500k', 'growing_merchant'),
  ('watermark_free_receipts', 'growing_merchant'),
  ('unlimited_bank_transactions', 'borderless_pro'),
  ('unlimited_cash_vault_capacity', 'borderless_pro'),
  ('dual_currency_ledger', 'borderless_pro'),
  ('exchange_rate_history', 'borderless_pro'),
  ('financial_statement_exports', 'growing_merchant'),
  ('ai_accounting_assistant', 'borderless_pro'),
  ('ai_voice_reports', 'borderless_pro')
ON CONFLICT (feature_key) DO UPDATE
SET minimum_plan = EXCLUDED.minimum_plan;

CREATE OR REPLACE FUNCTION public.plan_rank(p_plan text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE p_plan
    WHEN 'retail_starter' THEN 0
    WHEN 'growing_merchant' THEN 1
    WHEN 'borderless_pro' THEN 2
    ELSE -1
  END;
$function$;

CREATE OR REPLACE FUNCTION public.current_plan_for_user(p_user_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_plan text;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN 'retail_starter';
  END IF;

  IF auth.uid() IS NOT NULL AND auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'You may only check your own subscription.'
      USING ERRCODE = '42501';
  END IF;

  SELECT s.plan
  INTO v_plan
  FROM public.subscriptions AS s
  WHERE s.user_id = p_user_id
    AND s.status = 'active'
    AND (s.starts_at IS NULL OR s.starts_at <= now())
    AND (s.ends_at IS NULL OR s.ends_at > now())
  ORDER BY s.starts_at DESC NULLS LAST, s.created_at DESC
  LIMIT 1;

  RETURN COALESCE(v_plan, 'retail_starter');
END;
$function$;

CREATE OR REPLACE FUNCTION public.plan_feature_enabled_for_user(
  p_user_id uuid,
  p_feature_key text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.plan_feature_entitlements AS e
    CROSS JOIN LATERAL (
      SELECT s.plan
      FROM public.subscriptions AS s
      WHERE s.user_id = p_user_id
        AND s.status = 'active'
        AND (s.starts_at IS NULL OR s.starts_at <= now())
        AND (s.ends_at IS NULL OR s.ends_at > now())
      ORDER BY s.starts_at DESC NULLS LAST, s.created_at DESC
      LIMIT 1
    ) AS current_subscription
    WHERE e.feature_key = p_feature_key
      AND public.plan_rank(current_subscription.plan)
        >= public.plan_rank(e.minimum_plan)
  );
$function$;

CREATE OR REPLACE FUNCTION public.has_plan_feature_for_user(
  p_user_id uuid,
  p_feature_key text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF p_user_id IS NULL THEN
    RETURN false;
  END IF;

  IF auth.uid() IS NOT NULL AND auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'You may only check your own plan features.'
      USING ERRCODE = '42501';
  END IF;

  RETURN public.plan_feature_enabled_for_user(p_user_id, p_feature_key);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_plan_access_for_user(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_plan text;
  v_subscription jsonb;
  v_features jsonb;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'A user is required to check plan access.'
      USING ERRCODE = '22023';
  END IF;

  IF auth.uid() IS NOT NULL AND auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'You may only check your own plan access.'
      USING ERRCODE = '42501';
  END IF;

  v_plan := public.current_plan_for_user(p_user_id);

  SELECT jsonb_build_object(
    'id', s.id,
    'plan', s.plan,
    'billing_cycle', s.billing_cycle,
    'currency', s.currency,
    'amount', s.amount,
    'status', s.status,
    'starts_at', s.starts_at,
    'ends_at', s.ends_at,
    'cancelled_at', s.cancelled_at
  )
  INTO v_subscription
  FROM public.subscriptions AS s
  WHERE s.user_id = p_user_id
    AND s.plan = v_plan
    AND s.status = 'active'
    AND (s.starts_at IS NULL OR s.starts_at <= now())
    AND (s.ends_at IS NULL OR s.ends_at > now())
  ORDER BY s.starts_at DESC NULLS LAST, s.created_at DESC
  LIMIT 1;

  SELECT COALESCE(
    jsonb_object_agg(
      e.feature_key,
      public.plan_rank(v_plan) >= public.plan_rank(e.minimum_plan)
    ),
    '{}'::jsonb
  )
  INTO v_features
  FROM public.plan_feature_entitlements AS e;

  RETURN jsonb_build_object(
    'plan', v_plan,
    'features', v_features,
    'subscription', v_subscription
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.plan_rank(text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.current_plan_for_user(uuid)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.plan_feature_enabled_for_user(uuid, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.has_plan_feature_for_user(uuid, text)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_plan_access_for_user(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_plan_for_user(uuid)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.plan_feature_enabled_for_user(uuid, text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.has_plan_feature_for_user(uuid, text)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_plan_access_for_user(uuid)
  TO authenticated, service_role;

DO $centralize_team_plan_check$
DECLARE
  v_function regprocedure := to_regprocedure(
    'public.has_business_module_permission(uuid,text,text)'
  );
  v_arguments text;
BEGIN
  IF v_function IS NULL THEN
    RAISE EXCEPTION
      'The business permission function was not found; review the deployed schema before centralizing plan checks.';
  END IF;

  v_arguments := pg_get_function_arguments(v_function);
  IF v_arguments IS NULL THEN
    RAISE EXCEPTION
      'Could not read the business permission function arguments; preserve its deployed signature before centralizing plan checks.';
  END IF;

  EXECUTE format($ddl$
    CREATE OR REPLACE FUNCTION
      public.has_business_module_permission(%s)
    RETURNS boolean
    LANGUAGE plpgsql
    STABLE
    SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $function$
    DECLARE
      v_actor uuid := auth.uid();
      v_owner_id uuid;
    BEGIN
      IF v_actor IS NULL OR p_business_id IS NULL THEN
        RETURN false;
      END IF;

      SELECT b.owner_id
      INTO v_owner_id
      FROM public.businesses b
      WHERE b.id = p_business_id;

      IF v_owner_id IS NULL THEN
        RETURN false;
      END IF;

      IF v_actor = v_owner_id THEN
        RETURN true;
      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM public.business_members bm
        WHERE bm.business_id = p_business_id
          AND bm.user_id = v_actor
          AND bm.is_owner IS FALSE
          AND bm.accepted_at IS NOT NULL
          AND bm.disabled_at IS NULL
          AND bm.removed_at IS NULL
      ) THEN
        RETURN false;
      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM public.businesses b
        WHERE b.id = p_business_id
          AND b.is_active IS TRUE
      ) OR NOT public.plan_feature_enabled_for_user(
        v_owner_id,
        'team_access'
      ) THEN
        RETURN false;
      END IF;

      RETURN p_module = 'sales' AND p_action = 'create';
    END;
    $function$;
  $ddl$, v_arguments);
END;
$centralize_team_plan_check$;

CREATE OR REPLACE FUNCTION public.fulfill_payment_order(
  p_payment_order_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_order public.payment_orders%ROWTYPE;
  v_billing_cycle text;
  v_quantity integer;
  v_entitlement_key text;
  v_entitlement_quantity integer;
  v_plan text;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_receipt_transaction_id uuid;
BEGIN
  SELECT *
  INTO v_order
  FROM public.payment_orders
  WHERE id = p_payment_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment order not found.';
  END IF;

  IF v_order.status <> 'succeeded' THEN
    RAISE EXCEPTION 'Payment has not been confirmed as successful.';
  END IF;

  IF v_order.fulfilled_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', true,
      'alreadyFulfilled', true,
      'paymentOrderId', v_order.id
    );
  END IF;

  v_quantity := GREATEST(
    1,
    COALESCE((v_order.metadata->>'quantity')::integer, 1)
  );

  IF v_order.product_type = 'subscription' THEN
    v_plan := v_order.product_code;

    IF v_plan NOT IN ('growing_merchant', 'borderless_pro') THEN
      RAISE EXCEPTION 'Unsupported subscription plan: %', v_plan;
    END IF;

    v_billing_cycle := COALESCE(
      v_order.metadata->>'billingCycle',
      v_order.metadata->>'billing_cycle',
      'monthly'
    );

    IF v_billing_cycle NOT IN ('monthly', 'yearly') THEN
      RAISE EXCEPTION 'Invalid subscription billing cycle.';
    END IF;

    PERFORM 1
    FROM auth.users
    WHERE id = v_order.user_id
    FOR UPDATE;

    SELECT CASE
      WHEN COALESCE(bool_or(s.ends_at IS NULL), false) THEN now()
      ELSE GREATEST(COALESCE(MAX(s.ends_at), now()), now())
    END
    INTO v_starts_at
    FROM public.subscriptions AS s
    WHERE s.user_id = v_order.user_id
      AND s.status = 'active'
      AND (s.ends_at IS NULL OR s.ends_at > now());

    v_ends_at := CASE
      WHEN v_billing_cycle = 'yearly'
        THEN v_starts_at + interval '1 year'
      ELSE v_starts_at + interval '1 month'
    END;

    INSERT INTO public.subscriptions (
      user_id,
      payment_order_id,
      plan,
      billing_cycle,
      currency,
      amount,
      status,
      starts_at,
      ends_at
    )
    VALUES (
      v_order.user_id,
      v_order.id,
      v_plan,
      v_billing_cycle,
      v_order.currency,
      v_order.amount,
      'active',
      v_starts_at,
      v_ends_at
    );

    UPDATE public.users
    SET
      plan = CASE
        WHEN v_plan = 'growing_merchant' THEN 'pro'
        WHEN v_plan = 'borderless_pro' THEN 'premium'
        ELSE plan
      END,
      updated_at = now()
    WHERE id = v_order.user_id
      AND v_starts_at <= now();

    v_entitlement_key := 'subscription_plan';
    v_entitlement_quantity := 1;

  ELSIF v_order.product_type = 'cash_vault' THEN
    v_entitlement_key := 'additional_cash_vaults';
    v_entitlement_quantity := v_quantity;

  ELSIF v_order.product_type = 'capacity_upgrade' THEN
    v_entitlement_key := 'cash_vault_capacity_units';
    v_entitlement_quantity := v_quantity * 10000;

  ELSIF v_order.product_type = 'receipt_export' THEN
    IF v_order.product_code <> 'receipt_watermark_removal' THEN
      RAISE EXCEPTION 'Unsupported receipt export product.';
    END IF;

    IF COALESCE(
      v_order.metadata->>'receiptTransactionId',
      ''
    ) !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'Invalid receipt transaction ID.';
    END IF;

    v_receipt_transaction_id :=
      (v_order.metadata->>'receiptTransactionId')::uuid;

    IF NOT EXISTS (
      SELECT 1
      FROM public.transactions
      WHERE id = v_receipt_transaction_id
        AND user_id = v_order.user_id
    ) THEN
      RAISE EXCEPTION 'Receipt transaction not found for this user.';
    END IF;

    v_entitlement_key := 'receipt_watermark_removal';
    v_entitlement_quantity := 1;

  ELSE
    RAISE EXCEPTION 'Unsupported payment product type: %',
      v_order.product_type;
  END IF;

  INSERT INTO public.user_entitlements (
    user_id,
    source_payment_order_id,
    entitlement_key,
    quantity,
    metadata
  )
  VALUES (
    v_order.user_id,
    v_order.id,
    v_entitlement_key,
    v_entitlement_quantity,
    jsonb_build_object(
      'productType', v_order.product_type,
      'productCode', v_order.product_code,
      'currency', v_order.currency,
      'amount', v_order.amount,
      'billingCycle', v_billing_cycle,
      'originalQuantity', v_quantity
    ) ||
    CASE
      WHEN v_receipt_transaction_id IS NOT NULL THEN
        jsonb_build_object(
          'receiptTransactionId',
          v_receipt_transaction_id
        )
      ELSE '{}'::jsonb
    END
  );

  UPDATE public.payment_orders
  SET fulfilled_at = now()
  WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'success', true,
    'alreadyFulfilled', false,
    'paymentOrderId', v_order.id,
    'productType', v_order.product_type,
    'entitlement', v_entitlement_key
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_paid_inventory_insights(
  p_business_id uuid,
  p_period_days integer
)
RETURNS TABLE (
  product_id uuid,
  product_name text,
  currency text,
  current_stock numeric,
  available_stock numeric,
  reorder_level numeric,
  sold_units numeric,
  average_daily_sales numeric,
  suggested_quantity integer,
  has_sales_history boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign in to view inventory insights.'
      USING ERRCODE = '42501';
  END IF;

  IF p_period_days IS NULL OR p_period_days NOT IN (7, 30) THEN
    RAISE EXCEPTION 'Select a 7- or 30-day period.'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.businesses AS b
    WHERE b.id = p_business_id
      AND b.owner_id = v_actor
      AND b.is_active IS TRUE
  ) THEN
    RAISE EXCEPTION 'Only the business owner can view inventory insights.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT public.has_plan_feature_for_user(
    v_actor,
    'inventory_restock_suggestions'
  ) OR NOT public.has_plan_feature_for_user(
    v_actor,
    'inventory_movement_analytics'
  ) THEN
    RAISE EXCEPTION 'Inventory insights require Growing Merchant or Borderless Pro.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH sales_by_product AS (
    SELECT
      s.product_id,
      SUM(GREATEST(s.quantity, 0))::numeric AS sold_units
    FROM public.sales AS s
    WHERE s.business_id = p_business_id
      AND s.product_id IS NOT NULL
      AND lower(s.status) = 'completed'
      AND s.sale_date >= CURRENT_DATE - (p_period_days - 1)
      AND s.sale_date <= CURRENT_DATE
      AND NOT EXISTS (
        SELECT 1
        FROM public.sale_reversals AS r
        WHERE r.business_id = p_business_id
          AND (
            (s.credit_sale_id IS NOT NULL AND r.credit_sale_id = s.credit_sale_id)
            OR (
              s.credit_sale_id IS NULL
              AND s.transaction_id IS NOT NULL
              AND r.source_sale_transaction_id = s.transaction_id
            )
          )
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.transaction_reversals AS r
        WHERE r.original_transaction_id = s.transaction_id
          AND r.correction_version = (
            SELECT MAX(latest.correction_version)
            FROM public.transaction_reversals AS latest
            WHERE latest.original_transaction_id = s.transaction_id
          )
          AND r.corrected_amount = 0
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.credit_sale_amount_corrections AS c
        WHERE c.credit_sale_id = s.credit_sale_id
          AND c.correction_version = (
            SELECT MAX(latest.correction_version)
            FROM public.credit_sale_amount_corrections AS latest
            WHERE latest.credit_sale_id = s.credit_sale_id
          )
          AND c.corrected_amount = 0
      )
    GROUP BY s.product_id
  )
  SELECT
    p.id,
    p.name,
    upper(COALESCE(NULLIF(trim(p.currency), ''), 'NGN')),
    COALESCE(p.current_stock, 0)::numeric,
    COALESCE(p.available_stock, 0)::numeric,
    GREATEST(
      COALESCE(p.reorder_level, 0),
      COALESCE(p.minimum_stock, 0)
    )::numeric,
    COALESCE(s.sold_units, 0),
    COALESCE(s.sold_units, 0) / p_period_days,
    CASE
      WHEN COALESCE(s.sold_units, 0) > 0 THEN
        GREATEST(
          CEIL(
            COALESCE(s.sold_units, 0) / p_period_days * p_period_days
              - COALESCE(p.available_stock, 0)
          ),
          0
        )::integer
      ELSE NULL
    END,
    COALESCE(s.sold_units, 0) > 0
  FROM public.products AS p
  LEFT JOIN sales_by_product AS s ON s.product_id = p.id
  WHERE p.business_id = p_business_id
    AND p.user_id = v_actor
    AND COALESCE(p.is_active, true) IS TRUE
    AND COALESCE(p.is_service, false) IS FALSE
  ORDER BY COALESCE(s.sold_units, 0) DESC, p.name;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_paid_inventory_insights(uuid, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_paid_inventory_insights(uuid, integer)
  TO authenticated, service_role;

COMMIT;
