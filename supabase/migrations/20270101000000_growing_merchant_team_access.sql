BEGIN;

ALTER TABLE public.business_members
  ADD COLUMN IF NOT EXISTS disabled_at timestamptz,
  ADD COLUMN IF NOT EXISTS removed_at timestamptz;

DO $permission_function$
DECLARE
  v_arguments text;
BEGIN
  v_arguments := pg_get_function_arguments(
    to_regprocedure(
      'public.has_business_module_permission(uuid,text,text)'
    )
  );

  IF v_arguments IS NULL THEN
    v_arguments :=
      'p_business_id uuid, p_module text, p_action text';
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
        JOIN public.subscriptions s ON s.user_id = b.owner_id
        WHERE b.id = p_business_id
          AND b.is_active IS TRUE
          AND s.status = 'active'
          AND s.plan IN ('growing_merchant', 'borderless_pro')
          AND (s.starts_at IS NULL OR s.starts_at <= now())
          AND (s.ends_at IS NULL OR s.ends_at > now())
      ) THEN
        RETURN false;
      END IF;

      RETURN p_module = 'sales' AND p_action = 'create';
    END;
    $function$;
  $ddl$, v_arguments);
END;
$permission_function$;

REVOKE ALL ON FUNCTION public.has_business_module_permission(uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_business_module_permission(uuid, text, text)
  TO authenticated, service_role;

DO $business_row_policies$
DECLARE
  v_table record;
  v_owner_expression text;
  v_has_user_id boolean;
  v_existing_policy boolean;
BEGIN
  FOR v_table IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN information_schema.columns col
      ON col.table_schema = n.nspname
     AND col.table_name = c.relname
     AND col.column_name = 'business_id'
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND c.relname NOT IN ('businesses')
  LOOP
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.columns col
      WHERE col.table_schema = 'public'
        AND col.table_name = v_table.relname
        AND col.column_name = 'user_id'
    ) INTO v_has_user_id;

    v_owner_expression := format(
      'EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = %I.business_id AND b.owner_id = auth.uid())',
      v_table.relname
    );

    IF v_has_user_id THEN
      v_owner_expression := v_owner_expression || format(
        ' OR (%I.business_id IS NULL AND %I.user_id = auth.uid())',
        v_table.relname,
        v_table.relname
      );
    END IF;

    EXECUTE format(
      'ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',
      v_table.relname
    );

    SELECT EXISTS (
      SELECT 1
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = v_table.relname
        AND policyname = 'monietar_business_owner_access'
    ) INTO v_existing_policy;

    IF NOT v_existing_policy THEN
      EXECUTE format(
        'CREATE POLICY monietar_business_owner_access ON public.%I AS PERMISSIVE FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',
        v_table.relname,
        v_owner_expression,
        v_owner_expression
      );
    END IF;

    SELECT EXISTS (
      SELECT 1
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = v_table.relname
        AND policyname = 'monietar_business_owner_guard'
    ) INTO v_existing_policy;

    IF NOT v_existing_policy THEN
      EXECUTE format(
        'CREATE POLICY monietar_business_owner_guard ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',
        v_table.relname,
        v_owner_expression,
        v_owner_expression
      );
    END IF;
  END LOOP;
END;
$business_row_policies$;

DO $business_table_policy$
BEGIN
  ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'businesses'
      AND policyname = 'monietar_business_owner_access'
  ) THEN
    CREATE POLICY monietar_business_owner_access
      ON public.businesses AS PERMISSIVE FOR ALL TO authenticated
      USING (owner_id = auth.uid())
      WITH CHECK (owner_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'businesses'
      AND policyname = 'monietar_business_owner_guard'
  ) THEN
    CREATE POLICY monietar_business_owner_guard
      ON public.businesses AS RESTRICTIVE FOR ALL TO authenticated
      USING (owner_id = auth.uid())
      WITH CHECK (owner_id = auth.uid());
  END IF;
END;
$business_table_policy$;

CREATE OR REPLACE FUNCTION public.record_team_credit_sale_payment(
  p_credit_sale_id uuid,
  p_cash_amount numeric DEFAULT 0,
  p_transfer_amount numeric DEFAULT 0,
  p_cash_vault_id uuid DEFAULT NULL,
  p_account_id uuid DEFAULT NULL,
  p_payment_date date DEFAULT CURRENT_DATE,
  p_notes text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_sale public.credit_sales%ROWTYPE;
  v_owner_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign in before recording a payment.';
  END IF;

  SELECT cs.*
  INTO v_sale
  FROM public.credit_sales cs
  WHERE cs.id = p_credit_sale_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Credit sale not found.';
  END IF;

  SELECT b.owner_id
  INTO v_owner_id
  FROM public.businesses b
  WHERE b.id = v_sale.business_id
    AND b.is_active IS TRUE;

  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Business not found or inactive.';
  END IF;

  IF v_actor <> v_owner_id
     AND (
       v_sale.user_id IS DISTINCT FROM v_actor
       OR NOT public.has_business_module_permission(
         v_sale.business_id, 'sales', 'create'
       )
     ) THEN
    RAISE EXCEPTION 'You do not have permission to record a payment for this customer.';
  END IF;

  RETURN public.record_credit_sale_payment(
    p_credit_sale_id,
    p_cash_amount,
    p_transfer_amount,
    p_cash_vault_id,
    p_account_id,
    p_payment_date,
    p_notes,
    p_idempotency_key
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.record_team_credit_sale_payment(
  uuid, numeric, numeric, uuid, uuid, date, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_team_credit_sale_payment(
  uuid, numeric, numeric, uuid, uuid, date, text, text
) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.record_credit_sale_payment(
  uuid, numeric, numeric, uuid, uuid, date, text, text
) FROM authenticated;

DO $inventory_sale_price_guard$
DECLARE
  v_definition text;
  v_old text := $old$
    IF v_product.user_id IS DISTINCT FROM v_business_owner_id THEN
      RAISE EXCEPTION
        'The selected product does not belong to its business owner.';
    END IF;
$old$;
  v_new text := $new$
    IF v_product.user_id IS DISTINCT FROM v_business_owner_id THEN
      RAISE EXCEPTION
        'The selected product does not belong to its business owner.';
    END IF;

    IF v_user_id <> v_business_owner_id
       AND EXISTS (
         SELECT 1
         FROM jsonb_array_elements(p_items) item
         WHERE (item->>'product_id')::uuid = v_product.id
           AND (item->>'unit_price')::numeric
             IS DISTINCT FROM v_product.selling_price
       ) THEN
      RAISE EXCEPTION 'Only the business owner can change product prices.';
    END IF;
$new$;
BEGIN
  v_definition := pg_get_functiondef(
    'public.record_inventory_sale_multi_with_payment(jsonb,text,numeric,date,text,text,text,numeric,numeric,uuid)'::regprocedure
  );

  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION
      'The inventory sale function changed. Review it before applying assistant price restrictions.';
  END IF;

  EXECUTE replace(v_definition, v_old, v_new);
END;
$inventory_sale_price_guard$;

CREATE OR REPLACE FUNCTION public.record_inventory_sale_multi_with_payment_once_for_actor(
  p_recorded_by uuid,
  p_entry_id uuid,
  p_recorded_at timestamptz,
  p_allow_stock_shortage boolean,
  p_items jsonb,
  p_currency text,
  p_exchange_rate numeric,
  p_sale_date date,
  p_customer_name text,
  p_customer_reference text,
  p_notes text,
  p_cash_amount numeric,
  p_transfer_amount numeric,
  p_cash_vault_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR p_recorded_by IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Sign in as the person who recorded this offline sale.';
  END IF;

  RETURN public.record_inventory_sale_multi_with_payment_once(
    p_entry_id,
    p_recorded_at,
    p_allow_stock_shortage,
    p_items,
    p_currency,
    p_exchange_rate,
    p_sale_date,
    p_customer_name,
    p_customer_reference,
    p_notes,
    p_cash_amount,
    p_transfer_amount,
    p_cash_vault_id
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_offline_sync_receipt_for_actor(
  p_recorded_by uuid,
  p_business_id uuid,
  p_entry_id uuid,
  p_kind text,
  p_recorded_at timestamptz,
  p_result jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR p_recorded_by IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Sign in as the person who recorded this offline entry.';
  END IF;

  RETURN public.record_offline_sync_receipt(
    p_business_id,
    p_entry_id,
    p_kind,
    p_recorded_at,
    p_result
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.record_inventory_sale_multi_with_payment_once(
  uuid, timestamptz, boolean, jsonb, text, numeric, date, text, text,
  text, numeric, numeric, uuid
) FROM authenticated;
REVOKE ALL ON FUNCTION public.record_offline_sync_receipt(
  uuid, uuid, text, timestamptz, jsonb
) FROM authenticated;
REVOKE ALL ON FUNCTION public.record_inventory_sale_multi_with_payment_once_for_actor(
  uuid, uuid, timestamptz, boolean, jsonb, text, numeric, date, text, text,
  text, numeric, numeric, uuid
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_inventory_sale_multi_with_payment_once_for_actor(
  uuid, uuid, timestamptz, boolean, jsonb, text, numeric, date, text, text,
  text, numeric, numeric, uuid
) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.record_offline_sync_receipt_for_actor(
  uuid, uuid, uuid, text, timestamptz, jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_offline_sync_receipt_for_actor(
  uuid, uuid, uuid, text, timestamptz, jsonb
) TO authenticated, service_role;

DO $owner_only_cash_vault_movement$
DECLARE
  v_function record;
  v_definition text;
  v_guarded_definition text;
  v_found boolean := false;
BEGIN
  FOR v_function IN
    SELECT p.oid
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_language l ON l.oid = p.prolang
    WHERE n.nspname = 'public'
      AND p.proname = 'record_cash_vault_movement'
      AND l.lanname = 'plpgsql'
      AND p.proargnames @> ARRAY['p_business_id']
  LOOP
    v_found := true;
    v_definition := pg_get_functiondef(v_function.oid);
    v_guarded_definition := regexp_replace(
      v_definition,
      '\mBEGIN\M',
      $guard$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = p_business_id
      AND b.owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Only the business owner can manage Cash Vault movements.';
  END IF;
$guard$,
      'i'
    );

    IF v_guarded_definition = v_definition THEN
      RAISE EXCEPTION
        'Could not add the owner-only Cash Vault movement guard.';
    END IF;

    EXECUTE v_guarded_definition;
  END LOOP;

  IF NOT v_found THEN
    RAISE EXCEPTION
      'The Cash Vault movement function was not found. Review its deployed definition before applying team access.';
  END IF;
END;
$owner_only_cash_vault_movement$;

NOTIFY pgrst, 'reload schema';
COMMIT;
