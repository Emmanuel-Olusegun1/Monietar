BEGIN;

ALTER TABLE public.cash_vaults
  ADD COLUMN IF NOT EXISTS accepts_new_entries boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.cash_vault_can_accept_entries(
  p_user_id uuid,
  p_cash_vault_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_plan text;
  v_can_accept boolean;
BEGIN
  IF p_user_id IS NULL OR p_cash_vault_id IS NULL THEN
    RETURN false;
  END IF;

  v_plan := public.current_plan_for_user(p_user_id);

  WITH ranked_vaults AS (
    SELECT
      cv.id,
      cv.is_included,
      row_number() OVER (
        PARTITION BY cv.is_included
        ORDER BY cv.created_at, cv.id
      ) AS same_type_rank,
      row_number() OVER (
        ORDER BY cv.is_included, cv.created_at, cv.id
      ) AS total_rank
    FROM public.cash_vaults AS cv
    WHERE cv.user_id = p_user_id
      AND cv.purchase_status = 'active'
  )
  SELECT CASE
    WHEN v_plan = 'borderless_pro' THEN
      NOT rv.is_included OR rv.same_type_rank <= 3
    WHEN v_plan = 'growing_merchant' THEN
      NOT rv.is_included OR rv.same_type_rank <= 2
    ELSE
      rv.total_rank <= 3
      AND (NOT rv.is_included OR rv.same_type_rank <= 1)
  END
  INTO v_can_accept
  FROM ranked_vaults AS rv
  WHERE rv.id = p_cash_vault_id;

  RETURN COALESCE(v_can_accept, false);
END;
$function$;

REVOKE ALL ON FUNCTION public.cash_vault_can_accept_entries(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cash_vault_can_accept_entries(uuid, uuid)
  TO service_role;

CREATE OR REPLACE FUNCTION public.sync_cash_vault_plan_for_user(
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_plan text;
  v_included_limit integer;
  v_included_count integer;
  v_vault_count integer;
  v_created_count integer := 0;
  v_capacity numeric(18,2);
  v_currency text;
  v_name text;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'A user is required to synchronize Cash Vault access.';
  END IF;

  PERFORM 1
  FROM auth.users
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cash Vault owner not found.';
  END IF;

  v_plan := public.current_plan_for_user(p_user_id);
  v_included_limit := CASE v_plan
    WHEN 'borderless_pro' THEN 3
    WHEN 'growing_merchant' THEN 2
    ELSE 1
  END;
  v_capacity := CASE v_plan
    WHEN 'borderless_pro' THEN 100000
    WHEN 'growing_merchant' THEN 500000
    ELSE 100000
  END;

  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE is_included)::integer
  INTO v_vault_count, v_included_count
  FROM public.cash_vaults
  WHERE user_id = p_user_id;

  SELECT currency
  INTO v_currency
  FROM public.cash_vaults
  WHERE user_id = p_user_id
  ORDER BY created_at, id
  LIMIT 1;
  v_currency := COALESCE(v_currency, 'NGN');

  WHILE v_included_count < v_included_limit
    AND (v_plan <> 'retail_starter' OR v_vault_count < 3)
  LOOP
    v_name := CASE
      WHEN v_vault_count = 0 THEN 'Main Cash Vault'
      ELSE format('Cash Vault %s', v_vault_count + 1)
    END;

    INSERT INTO public.cash_vaults (
      user_id,
      name,
      currency,
      balance,
      capacity,
      capacity_limit,
      is_included,
      purchase_status,
      purchase_amount,
      accepts_new_entries
    )
    VALUES (
      p_user_id,
      v_name,
      v_currency,
      0,
      v_capacity,
      CASE WHEN v_plan = 'borderless_pro' THEN NULL ELSE v_capacity END,
      true,
      'active',
      0,
      true
    );

    v_included_count := v_included_count + 1;
    v_vault_count := v_vault_count + 1;
    v_created_count := v_created_count + 1;
  END LOOP;

  WITH vault_limits AS (
    SELECT
      cv.id,
      CASE
        WHEN v_plan = 'borderless_pro' THEN NULL::numeric
        WHEN v_plan = 'retail_starter' THEN LEAST(
          v_capacity + COALESCE(applied.amount, 0),
          300000
        )
        ELSE v_capacity + COALESCE(applied.amount, 0)
      END AS effective_limit
    FROM public.cash_vaults AS cv
    LEFT JOIN LATERAL (
      SELECT sum(r.quantity) AS amount
      FROM public.cash_vault_entitlement_redemptions AS r
      WHERE r.cash_vault_id = cv.id
        AND r.entitlement_key = 'cash_vault_capacity_units'
    ) AS applied ON true
    WHERE cv.user_id = p_user_id
  )
  UPDATE public.cash_vaults AS cv
  SET
    accepts_new_entries =
      public.cash_vault_can_accept_entries(p_user_id, cv.id),
    capacity = CASE
      WHEN v_plan = 'borderless_pro' THEN cv.capacity
      ELSE limits.effective_limit
    END,
    capacity_limit = limits.effective_limit
  FROM vault_limits AS limits
  WHERE cv.id = limits.id
    AND (
      cv.accepts_new_entries IS DISTINCT FROM
        public.cash_vault_can_accept_entries(p_user_id, cv.id)
      OR cv.capacity_limit IS DISTINCT FROM limits.effective_limit
      OR (
        v_plan <> 'borderless_pro'
        AND cv.capacity IS DISTINCT FROM limits.effective_limit
      )
    );

  RETURN jsonb_build_object(
    'success', true,
    'plan', v_plan,
    'includedVaults', v_included_count,
    'totalVaults', v_vault_count,
    'createdVaults', v_created_count
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_cash_vault_plan_for_user(uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_my_cash_vault_plan()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.businesses
    WHERE owner_id = v_user_id
  ) AND NOT EXISTS (
    SELECT 1
    FROM public.cash_vaults
    WHERE user_id = v_user_id
  ) THEN
    RETURN jsonb_build_object('success', true, 'skipped', true);
  END IF;

  RETURN public.sync_cash_vault_plan_for_user(v_user_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_my_cash_vault_plan()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_my_cash_vault_plan()
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.sync_cash_vault_plan_after_subscription_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid;
BEGIN
  v_user_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.user_id ELSE NEW.user_id END;

  IF EXISTS (
    SELECT 1
    FROM auth.users
    WHERE id = v_user_id
  ) AND (
    EXISTS (
      SELECT 1
      FROM public.cash_vaults
      WHERE user_id = v_user_id
    )
    OR public.current_plan_for_user(v_user_id) <> 'retail_starter'
  ) THEN
    PERFORM public.sync_cash_vault_plan_for_user(v_user_id);
  END IF;

  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_cash_vault_plan_after_subscription_change()
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.validate_cash_vault_addon_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_plan text;
  v_quantity numeric(18,2);
  v_vault_count integer;
  v_unused_vaults numeric(18,2);
  v_pending_vaults numeric(18,2);
  v_cash_vault_id uuid;
  v_applied_capacity numeric(18,2);
  v_unused_capacity numeric(18,2);
  v_pending_capacity numeric(18,2);
BEGIN
  IF NEW.product_type NOT IN ('cash_vault', 'capacity_upgrade') THEN
    RETURN NEW;
  END IF;

  PERFORM 1
  FROM auth.users
  WHERE id = NEW.user_id
  FOR UPDATE;

  v_plan := public.current_plan_for_user(NEW.user_id);
  v_quantity := CASE
    WHEN COALESCE(NEW.metadata->>'quantity', '') ~ '^[0-9]+$'
      THEN GREATEST((NEW.metadata->>'quantity')::numeric, 1)
    ELSE 1
  END;

  IF NEW.product_type = 'cash_vault' THEN
    IF v_plan <> 'retail_starter' THEN
      RETURN NEW;
    END IF;

    SELECT count(*)::integer
    INTO v_vault_count
    FROM public.cash_vaults
    WHERE user_id = NEW.user_id;

    SELECT COALESCE(sum(GREATEST(e.quantity - COALESCE(used.quantity, 0), 0)), 0)
    INTO v_unused_vaults
    FROM public.user_entitlements AS e
    LEFT JOIN LATERAL (
      SELECT sum(r.quantity) AS quantity
      FROM public.cash_vault_entitlement_redemptions AS r
      WHERE r.entitlement_id = e.id
    ) AS used ON true
    WHERE e.user_id = NEW.user_id
      AND e.entitlement_key = 'additional_cash_vaults'
      AND (e.expires_at IS NULL OR e.expires_at > now());

    SELECT COALESCE(sum(
      CASE
        WHEN COALESCE(po.metadata->>'quantity', '') ~ '^[0-9]+$'
          THEN GREATEST((po.metadata->>'quantity')::numeric, 1)
        ELSE 1
      END
    ), 0)
    INTO v_pending_vaults
    FROM public.payment_orders AS po
    WHERE po.user_id = NEW.user_id
      AND po.product_type = 'cash_vault'
      AND po.status IN ('pending', 'succeeded')
      AND po.fulfilled_at IS NULL
      AND (po.expires_at IS NULL OR po.expires_at > now());

    IF v_vault_count + v_unused_vaults + v_pending_vaults + v_quantity > 3 THEN
      RAISE EXCEPTION
        'Retail Starter supports up to three Cash Vaults. Upgrade your plan to purchase more.';
    END IF;

    RETURN NEW;
  END IF;

  IF v_plan <> 'retail_starter' THEN
    IF v_plan = 'borderless_pro' THEN
      RAISE EXCEPTION 'Borderless Pro already includes unlimited Cash Vault capacity.';
    END IF;
    RAISE EXCEPTION
      'Growing Merchant includes 500,000 units of capacity per vault. New capacity add-ons are available on Retail Starter.';
  END IF;

  IF COALESCE(NEW.metadata->>'cash_vault_id', '')
       !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Choose a Cash Vault for the capacity upgrade.';
  END IF;
  v_cash_vault_id := (NEW.metadata->>'cash_vault_id')::uuid;

  IF NOT EXISTS (
    SELECT 1
    FROM public.cash_vaults
    WHERE id = v_cash_vault_id
      AND user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'Cash Vault not found for this capacity upgrade.';
  END IF;

  SELECT COALESCE(sum(r.quantity), 0)
  INTO v_applied_capacity
  FROM public.cash_vault_entitlement_redemptions AS r
  WHERE r.cash_vault_id = v_cash_vault_id
    AND r.entitlement_key = 'cash_vault_capacity_units';

  SELECT COALESCE(sum(GREATEST(e.quantity - COALESCE(used.quantity, 0), 0)), 0)
  INTO v_unused_capacity
  FROM public.user_entitlements AS e
  LEFT JOIN LATERAL (
    SELECT sum(r.quantity) AS quantity
    FROM public.cash_vault_entitlement_redemptions AS r
    WHERE r.entitlement_id = e.id
  ) AS used ON true
  WHERE e.user_id = NEW.user_id
    AND e.entitlement_key = 'cash_vault_capacity_units'
    AND (e.expires_at IS NULL OR e.expires_at > now())
    AND COALESCE(e.metadata->>'cash_vault_id', '') IN (
      '',
      v_cash_vault_id::text
    );

  SELECT COALESCE(sum(
    CASE
      WHEN COALESCE(po.metadata->>'quantity', '') ~ '^[0-9]+$'
        THEN GREATEST((po.metadata->>'quantity')::numeric, 1) * 10000
      ELSE 10000
    END
  ), 0)
  INTO v_pending_capacity
  FROM public.payment_orders AS po
  WHERE po.user_id = NEW.user_id
    AND po.product_type = 'capacity_upgrade'
    AND po.status IN ('pending', 'succeeded')
    AND po.fulfilled_at IS NULL
    AND (po.expires_at IS NULL OR po.expires_at > now())
    AND COALESCE(po.metadata->>'cash_vault_id', '') IN (
      '',
      v_cash_vault_id::text
    );

  IF 100000
     + v_applied_capacity
     + v_unused_capacity
     + v_pending_capacity
     + v_quantity * 10000 > 300000 THEN
    RAISE EXCEPTION
      'Retail Starter Cash Vaults can hold up to 300,000 units, including purchased capacity.';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.validate_cash_vault_addon_order()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS validate_cash_vault_addon_order
  ON public.payment_orders;
CREATE TRIGGER validate_cash_vault_addon_order
  BEFORE INSERT ON public.payment_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_cash_vault_addon_order();

CREATE OR REPLACE FUNCTION public.attach_capacity_vault_to_entitlement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_cash_vault_id text;
BEGIN
  IF NEW.entitlement_key <> 'cash_vault_capacity_units'
     OR NEW.source_payment_order_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT po.metadata->>'cash_vault_id'
  INTO v_cash_vault_id
  FROM public.payment_orders AS po
  WHERE po.id = NEW.source_payment_order_id
    AND po.user_id = NEW.user_id
    AND po.product_type = 'capacity_upgrade';

  IF NULLIF(v_cash_vault_id, '') IS NOT NULL THEN
    NEW.metadata := COALESCE(NEW.metadata, '{}'::jsonb)
      || jsonb_build_object('cash_vault_id', v_cash_vault_id);
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.attach_capacity_vault_to_entitlement()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS attach_capacity_vault_to_entitlement
  ON public.user_entitlements;
CREATE TRIGGER attach_capacity_vault_to_entitlement
  BEFORE INSERT ON public.user_entitlements
  FOR EACH ROW
  EXECUTE FUNCTION public.attach_capacity_vault_to_entitlement();

DROP TRIGGER IF EXISTS cash_vault_sync_after_subscription_change
  ON public.subscriptions;
CREATE TRIGGER cash_vault_sync_after_subscription_change
  AFTER INSERT OR UPDATE OR DELETE ON public.subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_cash_vault_plan_after_subscription_change();

CREATE OR REPLACE FUNCTION public.enforce_cash_vault_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_plan text;
  v_base_capacity numeric(18,2);
  v_applied_capacity numeric(18,2);
  v_effective_limit numeric(18,2);
  v_is_adjustment boolean := false;
BEGIN
  v_plan := public.current_plan_for_user(NEW.user_id);
  v_base_capacity := CASE v_plan
    WHEN 'borderless_pro' THEN 100000
    WHEN 'growing_merchant' THEN 500000
    ELSE 100000
  END;

  SELECT COALESCE(sum(r.quantity), 0)
  INTO v_applied_capacity
  FROM public.cash_vault_entitlement_redemptions AS r
  WHERE r.cash_vault_id = NEW.id
    AND r.entitlement_key = 'cash_vault_capacity_units';

  v_effective_limit := CASE
    WHEN v_plan = 'borderless_pro' THEN NULL
    WHEN v_plan = 'retail_starter' THEN LEAST(
      v_base_capacity + v_applied_capacity,
      300000
    )
    ELSE v_base_capacity + v_applied_capacity
  END;

  NEW.capacity_limit := v_effective_limit;
  IF v_effective_limit IS NOT NULL THEN
    NEW.capacity := v_effective_limit;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF v_effective_limit IS NOT NULL
       AND COALESCE(NEW.balance, 0) > v_effective_limit THEN
      RAISE EXCEPTION
        'Cash Vault capacity exceeded. Maximum capacity is %.',
        v_effective_limit;
    END IF;
    RETURN NEW;
  END IF;

  IF COALESCE(NEW.balance, 0) > COALESCE(OLD.balance, 0) THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.transactions AS t
      WHERE t.cash_vault_id = NEW.id
        AND t.status = 'completed'
        AND t.created_at >= transaction_timestamp()
        AND (
          COALESCE(t.reference, '') LIKE 'REV-%'
          OR COALESCE(t.reference, '') LIKE 'ADJ-%'
          OR COALESCE(t.reference, '') LIKE 'CSREV-%'
        )
    )
    INTO v_is_adjustment;

    IF NOT v_is_adjustment
       AND NOT public.cash_vault_can_accept_entries(NEW.user_id, NEW.id) THEN
      RAISE EXCEPTION
        'This Cash Vault cannot accept new entries on your current plan. Use an eligible vault or upgrade your plan.';
    END IF;

    IF NOT v_is_adjustment
       AND v_effective_limit IS NOT NULL
       AND COALESCE(NEW.balance, 0) > v_effective_limit THEN
      RAISE EXCEPTION
        'Cash Vault capacity exceeded. Maximum capacity is %.',
        v_effective_limit;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_cash_vault_capacity()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_cash_vault_capacity_trigger
  ON public.cash_vaults;
CREATE TRIGGER enforce_cash_vault_capacity_trigger
  BEFORE INSERT OR UPDATE OF balance, capacity_limit
  ON public.cash_vaults
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_cash_vault_capacity();

CREATE OR REPLACE FUNCTION public.create_cash_vault(
  p_name text DEFAULT 'Cash Vault'::text,
  p_currency text DEFAULT 'NGN'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_plan text;
  v_vault_count integer;
  v_included_count integer;
  v_included_limit integer;
  v_base_capacity numeric(18,2);
  v_is_included boolean;
  v_entitlement record;
  v_redeemed numeric(18,2);
  v_vault public.cash_vaults%ROWTYPE;
  v_redemption_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF upper(coalesce(p_currency, '')) NOT IN ('NGN', 'XOF') THEN
    RAISE EXCEPTION 'Only NGN and XOF Cash Vaults are supported.';
  END IF;

  PERFORM 1
  FROM auth.users
  WHERE id = v_user_id
  FOR UPDATE;

  v_plan := public.current_plan_for_user(v_user_id);
  v_included_limit := CASE v_plan
    WHEN 'borderless_pro' THEN 3
    WHEN 'growing_merchant' THEN 2
    ELSE 1
  END;
  v_base_capacity := CASE v_plan
    WHEN 'borderless_pro' THEN 100000
    WHEN 'growing_merchant' THEN 500000
    ELSE 100000
  END;

  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE is_included)::integer
  INTO v_vault_count, v_included_count
  FROM public.cash_vaults
  WHERE user_id = v_user_id;

  IF v_plan = 'retail_starter' AND v_vault_count >= 3 THEN
    RAISE EXCEPTION
      'Retail Starter supports up to three Cash Vaults. Upgrade your plan to create more.';
  END IF;

  v_is_included := v_included_count < v_included_limit;

  IF NOT v_is_included THEN
    FOR v_entitlement IN
      SELECT id, quantity
      FROM public.user_entitlements
      WHERE user_id = v_user_id
        AND entitlement_key = 'additional_cash_vaults'
        AND (expires_at IS NULL OR expires_at > now())
      ORDER BY created_at, id
      FOR UPDATE
    LOOP
      SELECT COALESCE(sum(quantity), 0)
      INTO v_redeemed
      FROM public.cash_vault_entitlement_redemptions
      WHERE entitlement_id = v_entitlement.id;

      IF v_entitlement.quantity - v_redeemed >= 1 THEN
        INSERT INTO public.cash_vault_entitlement_redemptions (
          user_id,
          entitlement_id,
          entitlement_key,
          quantity
        )
        VALUES (
          v_user_id,
          v_entitlement.id,
          'additional_cash_vaults',
          1
        )
        RETURNING id INTO v_redemption_id;
        EXIT;
      END IF;
    END LOOP;

    IF v_redemption_id IS NULL THEN
      RAISE EXCEPTION
        'No unused additional Cash Vault entitlement is available. Complete a purchase first.';
    END IF;
  END IF;

  INSERT INTO public.cash_vaults (
    user_id,
    name,
    currency,
    balance,
    capacity,
    capacity_limit,
    is_included,
    purchase_status,
    purchase_amount,
    accepts_new_entries
  )
  VALUES (
    v_user_id,
    coalesce(nullif(trim(p_name), ''), 'Cash Vault'),
    upper(p_currency),
    0,
    v_base_capacity,
    CASE WHEN v_plan = 'borderless_pro' THEN NULL ELSE v_base_capacity END,
    v_is_included,
    'active',
    CASE WHEN v_is_included THEN 0 ELSE 500 END,
    true
  )
  RETURNING * INTO v_vault;

  IF v_redemption_id IS NOT NULL THEN
    UPDATE public.cash_vault_entitlement_redemptions
    SET cash_vault_id = v_vault.id
    WHERE id = v_redemption_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'vault', to_jsonb(v_vault)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_cash_vault(text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_cash_vault(text, text)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.apply_cash_vault_capacity(
  p_cash_vault_id uuid,
  p_capacity_units numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_plan text;
  v_base_capacity numeric(18,2);
  v_applied_capacity numeric(18,2);
  v_vault public.cash_vaults%ROWTYPE;
  v_entitlement record;
  v_redeemed numeric(18,2);
  v_remaining numeric(18,2);
  v_to_consume numeric(18,2);
  v_new_limit numeric(18,2);
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_capacity_units IS NULL
     OR p_capacity_units <= 0
     OR mod(p_capacity_units, 10000) <> 0 THEN
    RAISE EXCEPTION
      'Capacity must be applied in increments of 10,000 units.';
  END IF;

  SELECT *
  INTO v_vault
  FROM public.cash_vaults
  WHERE id = p_cash_vault_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cash Vault not found.';
  END IF;

  v_plan := public.current_plan_for_user(v_user_id);
  IF v_plan = 'borderless_pro' THEN
    RAISE EXCEPTION 'This Cash Vault already has unlimited capacity.';
  END IF;

  v_base_capacity := CASE
    WHEN v_plan = 'growing_merchant' THEN 500000
    ELSE 100000
  END;

  SELECT COALESCE(sum(quantity), 0)
  INTO v_applied_capacity
  FROM public.cash_vault_entitlement_redemptions
  WHERE cash_vault_id = v_vault.id
    AND entitlement_key = 'cash_vault_capacity_units';

  IF v_plan = 'retail_starter'
     AND v_base_capacity + v_applied_capacity + p_capacity_units > 300000 THEN
    RAISE EXCEPTION
      'Retail Starter Cash Vaults can hold up to 300,000 units, including purchased capacity.';
  END IF;

  v_remaining := p_capacity_units;

  FOR v_entitlement IN
    SELECT id, quantity
    FROM public.user_entitlements
    WHERE user_id = v_user_id
      AND entitlement_key = 'cash_vault_capacity_units'
      AND (
        COALESCE(metadata->>'cash_vault_id', '') = ''
        OR metadata->>'cash_vault_id' = v_vault.id::text
      )
      AND (expires_at IS NULL OR expires_at > now())
    ORDER BY created_at, id
    FOR UPDATE
  LOOP
    SELECT COALESCE(sum(quantity), 0)
    INTO v_redeemed
    FROM public.cash_vault_entitlement_redemptions
    WHERE entitlement_id = v_entitlement.id;

    v_to_consume := least(
      greatest(v_entitlement.quantity - v_redeemed, 0),
      v_remaining
    );

    IF v_to_consume > 0 THEN
      INSERT INTO public.cash_vault_entitlement_redemptions (
        user_id,
        entitlement_id,
        entitlement_key,
        quantity,
        cash_vault_id
      )
      VALUES (
        v_user_id,
        v_entitlement.id,
        'cash_vault_capacity_units',
        v_to_consume,
        v_vault.id
      );

      v_remaining := v_remaining - v_to_consume;
    END IF;

    EXIT WHEN v_remaining = 0;
  END LOOP;

  IF v_remaining > 0 THEN
    RAISE EXCEPTION
      'Insufficient unused capacity entitlement. Complete a capacity purchase first.';
  END IF;

  v_new_limit := v_base_capacity + v_applied_capacity + p_capacity_units;

  UPDATE public.cash_vaults
  SET
    capacity = v_new_limit,
    capacity_limit = v_new_limit
  WHERE id = v_vault.id
    AND user_id = v_user_id
  RETURNING * INTO v_vault;

  RETURN jsonb_build_object(
    'success', true,
    'vault', to_jsonb(v_vault),
    'added_capacity', p_capacity_units
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.apply_cash_vault_capacity(uuid, numeric)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_cash_vault_capacity(uuid, numeric)
  TO authenticated, service_role;

DROP POLICY IF EXISTS "Users can insert own cash vaults"
  ON public.cash_vaults;
DROP POLICY IF EXISTS "Users can update own cash vaults"
  ON public.cash_vaults;
DROP POLICY IF EXISTS "Users can delete own cash vaults"
  ON public.cash_vaults;

REVOKE INSERT, UPDATE, DELETE ON TABLE public.cash_vaults
  FROM anon, authenticated;

DO $sync_cash_vault_plans$
DECLARE
  v_user record;
BEGIN
  FOR v_user IN
    SELECT user_id
    FROM public.cash_vaults
    UNION
    SELECT user_id
    FROM public.subscriptions
    WHERE status = 'active'
      AND (starts_at IS NULL OR starts_at <= now())
      AND (ends_at IS NULL OR ends_at > now())
  LOOP
    PERFORM public.sync_cash_vault_plan_for_user(v_user.user_id);
  END LOOP;
END;
$sync_cash_vault_plans$;

COMMIT;
