BEGIN;

-- A single server receipt per device entry. Existing business records are not
-- changed; new offline syncs add receipts keyed to their own business and UUID.
CREATE TABLE IF NOT EXISTS public.offline_sync_receipts (
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  entry_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id),
  entry_kind text NOT NULL CHECK (entry_kind IN ('inventory_sale', 'credit_sale', 'credit_payment', 'manual_transaction')),
  client_recorded_at timestamptz NOT NULL,
  synced_at timestamptz NOT NULL DEFAULT now(),
  result jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (business_id, entry_id)
);
ALTER TABLE public.offline_sync_receipts ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.offline_sync_receipts TO authenticated;

DO $receipt_policy$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'offline_sync_receipts'
      AND policyname = 'offline_sync_receipts_business_view'
  ) THEN
    CREATE POLICY offline_sync_receipts_business_view
      ON public.offline_sync_receipts FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.businesses b
          WHERE b.id = offline_sync_receipts.business_id
            AND (b.owner_id = auth.uid()
              OR public.has_business_module_permission(b.id, 'transactions', 'view')
              OR public.has_business_module_permission(b.id, 'sales', 'view'))
        )
      );
  END IF;
END;
$receipt_policy$;

-- Keep the existing paid-sale function and its validation. Only the stock
-- guard and stock deduction change when this transaction-local flag is set by
-- the authenticated offline-sync wrapper below.
DO $allow_offline_shortage$
DECLARE
  v_definition text;
  v_stock_guard text := 'IF COALESCE(v_product.available_stock, 0) < v_required_stock THEN';
  v_stock_guard_new text := 'IF COALESCE(v_product.available_stock, 0) < v_required_stock AND current_setting(''monietar.allow_stock_shortage'', true) IS DISTINCT FROM ''true'' THEN';
  v_stock_update text := 'current_stock = current_stock - v_required_stock::integer,';
  v_stock_update_new text := 'current_stock = CASE WHEN current_setting(''monietar.allow_stock_shortage'', true) = ''true'' THEN GREATEST(current_stock - v_required_stock::integer, 0) ELSE current_stock - v_required_stock::integer END,';
BEGIN
  v_definition := pg_get_functiondef(
    'public.record_inventory_sale_multi_with_payment(jsonb,text,numeric,date,text,text,text,numeric,numeric,uuid)'::regprocedure
  );
  IF position(v_stock_guard IN v_definition) = 0
     OR position(v_stock_update IN v_definition) = 0 THEN
    RAISE EXCEPTION 'The existing sale function has changed. Review it before applying offline sales support.';
  END IF;
  v_definition := replace(v_definition, v_stock_guard, v_stock_guard_new);
  v_definition := replace(v_definition, v_stock_update, v_stock_update_new);
  EXECUTE v_definition;
END;
$allow_offline_shortage$;

CREATE OR REPLACE FUNCTION public.record_offline_sync_receipt(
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
DECLARE
  v_actor uuid := auth.uid();
  v_owner_id uuid;
  v_receipt public.offline_sync_receipts%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Sign in before syncing entries.'; END IF;
  IF p_entry_id IS NULL OR p_recorded_at IS NULL THEN RAISE EXCEPTION 'This saved entry is missing its time or unique ID.'; END IF;
  IF p_kind NOT IN ('credit_sale', 'credit_payment') THEN RAISE EXCEPTION 'This entry type cannot use this sync receipt.'; END IF;
  SELECT b.owner_id INTO v_owner_id FROM public.businesses b WHERE b.id = p_business_id AND b.is_active IS TRUE;
  IF v_owner_id IS NULL THEN RAISE EXCEPTION 'This business is not available.'; END IF;
  IF v_actor <> v_owner_id AND NOT public.has_business_module_permission(p_business_id, 'sales', 'create') THEN
    RAISE EXCEPTION 'Your account cannot add sales for this business.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_business_id::text || ':' || p_entry_id::text, 0));
  SELECT r.* INTO v_receipt FROM public.offline_sync_receipts r
  WHERE r.business_id = p_business_id AND r.entry_id = p_entry_id;
  IF FOUND THEN
    IF v_receipt.entry_kind <> p_kind OR v_receipt.user_id <> v_actor THEN
      RAISE EXCEPTION 'This entry ID has already been used.';
    END IF;
    RETURN jsonb_build_object('success', true, 'duplicate', true, 'recorded_at', v_receipt.client_recorded_at, 'synced_at', v_receipt.synced_at, 'result', v_receipt.result);
  END IF;

  INSERT INTO public.offline_sync_receipts(business_id, entry_id, user_id, entry_kind, client_recorded_at, result)
  VALUES (p_business_id, p_entry_id, v_actor, p_kind, p_recorded_at, COALESCE(p_result, '{}'::jsonb))
  RETURNING * INTO v_receipt;
  RETURN jsonb_build_object('success', true, 'duplicate', false, 'recorded_at', v_receipt.client_recorded_at, 'synced_at', v_receipt.synced_at, 'result', v_receipt.result);
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_inventory_sale_multi_with_payment_once(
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
DECLARE
  v_actor uuid := auth.uid();
  v_business_id uuid;
  v_result jsonb;
  v_receipt public.offline_sync_receipts%ROWTYPE;
  v_shortages jsonb := '[]'::jsonb;
  v_notes text := NULLIF(trim(p_notes), '');
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Sign in before syncing this sale.'; END IF;
  IF p_entry_id IS NULL OR p_recorded_at IS NULL THEN RAISE EXCEPTION 'This saved sale is missing its time or unique ID.'; END IF;
  SELECT p.business_id INTO v_business_id
  FROM public.products p
  WHERE p.id = (p_items->0->>'product_id')::uuid;
  IF v_business_id IS NULL THEN RAISE EXCEPTION 'The sale products are not linked to a business.'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_business_id::text || ':' || p_entry_id::text, 0));
  SELECT r.* INTO v_receipt FROM public.offline_sync_receipts r
  WHERE r.business_id = v_business_id AND r.entry_id = p_entry_id;
  IF FOUND THEN
    IF v_receipt.entry_kind <> 'inventory_sale' OR v_receipt.user_id <> v_actor THEN
      RAISE EXCEPTION 'This entry ID has already been used.';
    END IF;
    RETURN v_receipt.result || jsonb_build_object('success', true, 'duplicate', true, 'recorded_at', v_receipt.client_recorded_at, 'synced_at', v_receipt.synced_at);
  END IF;

  IF p_allow_stock_shortage THEN
    PERFORM 1
    FROM public.products p
    JOIN (
      SELECT (i->>'product_id')::uuid AS product_id, SUM((i->>'quantity')::numeric) AS quantity
      FROM jsonb_array_elements(p_items) i GROUP BY (i->>'product_id')::uuid
    ) q ON q.product_id = p.id
    WHERE p.business_id = v_business_id
    ORDER BY p.id FOR UPDATE OF p;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'product_id', p.id, 'product_name', p.name,
      'requested', q.quantity, 'available', GREATEST(COALESCE(p.available_stock, 0), 0),
      'shortage', q.quantity - GREATEST(COALESCE(p.available_stock, 0), 0)
    )), '[]'::jsonb)
    INTO v_shortages
    FROM public.products p
    JOIN (
      SELECT (i->>'product_id')::uuid AS product_id, SUM((i->>'quantity')::numeric) AS quantity
      FROM jsonb_array_elements(p_items) i GROUP BY (i->>'product_id')::uuid
    ) q ON q.product_id = p.id
    WHERE p.business_id = v_business_id
      AND NOT COALESCE(p.is_service, false)
      AND COALESCE(p.available_stock, 0) < q.quantity;

    IF jsonb_array_length(v_shortages) > 0 THEN
      v_notes := concat_ws(E'\n', v_notes,
        'Recorded offline. Stock was short when this sale synced: ' ||
        (SELECT string_agg(x->>'product_name' || ' short by ' || (x->>'shortage'), ', ')
         FROM jsonb_array_elements(v_shortages) x));
    END IF;
    PERFORM set_config('monietar.allow_stock_shortage', 'true', true);
  END IF;

  v_result := public.record_inventory_sale_multi_with_payment(
    p_items, p_currency, p_exchange_rate, p_sale_date, p_customer_name,
    p_customer_reference, v_notes, p_cash_amount, p_transfer_amount, p_cash_vault_id
  );
  v_result := v_result || jsonb_build_object('stock_shortages', v_shortages);
  INSERT INTO public.offline_sync_receipts(business_id, entry_id, user_id, entry_kind, client_recorded_at, result)
  VALUES (v_business_id, p_entry_id, v_actor, 'inventory_sale', p_recorded_at, v_result)
  RETURNING * INTO v_receipt;
  RETURN v_result || jsonb_build_object('duplicate', false, 'recorded_at', v_receipt.client_recorded_at, 'synced_at', v_receipt.synced_at);
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_manual_transaction_once(
  p_entry_id uuid,
  p_business_id uuid,
  p_recorded_at timestamptz,
  p_type text,
  p_amount numeric,
  p_amount_base numeric,
  p_exchange_rate numeric,
  p_currency text,
  p_category text,
  p_description text,
  p_date date,
  p_account_id uuid DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_reference text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_owner_id uuid;
  v_existing public.transactions%ROWTYPE;
  v_receipt public.offline_sync_receipts%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Sign in before syncing this entry.'; END IF;
  IF p_entry_id IS NULL OR p_recorded_at IS NULL THEN RAISE EXCEPTION 'This saved entry is missing its time or unique ID.'; END IF;
  IF p_type NOT IN ('income', 'expense') OR p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Enter a valid amount and choose money in or money out.'; END IF;
  IF NULLIF(trim(p_category), '') IS NULL OR p_date IS NULL THEN RAISE EXCEPTION 'Add a category and date before saving.'; END IF;
  SELECT b.owner_id INTO v_owner_id FROM public.businesses b WHERE b.id = p_business_id AND b.is_active IS TRUE;
  IF v_owner_id IS NULL THEN RAISE EXCEPTION 'This business is not available.'; END IF;
  IF v_actor <> v_owner_id AND NOT public.has_business_module_permission(p_business_id, 'transactions', 'create') THEN
    RAISE EXCEPTION 'Your account cannot add transactions for this business.';
  END IF;
  IF p_account_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.accounts a WHERE a.id = p_account_id AND a.business_id = p_business_id
  ) THEN RAISE EXCEPTION 'The selected account does not belong to this business.'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_business_id::text || ':' || p_entry_id::text, 0));
  SELECT t.* INTO v_existing FROM public.transactions t WHERE t.id = p_entry_id;
  IF FOUND THEN
    IF v_existing.business_id <> p_business_id OR v_existing.user_id <> v_actor
       OR v_existing.type <> p_type OR v_existing.amount <> p_amount
       OR v_existing.date <> p_date THEN
      RAISE EXCEPTION 'This entry ID has already been used for different information.';
    END IF;
    SELECT r.* INTO v_receipt FROM public.offline_sync_receipts r
    WHERE r.business_id = p_business_id AND r.entry_id = p_entry_id;
    RETURN jsonb_build_object('success', true, 'duplicate', true, 'transaction_id', p_entry_id,
      'recorded_at', COALESCE(v_receipt.client_recorded_at, p_recorded_at), 'synced_at', COALESCE(v_receipt.synced_at, v_existing.created_at));
  END IF;

  INSERT INTO public.transactions (
    id, user_id, business_id, type, amount, amount_base, currency,
    exchange_rate, category, description, date, account_id, status,
    reference, notes, is_deleted, source
  ) VALUES (
    p_entry_id, v_actor, p_business_id, p_type, p_amount, p_amount_base,
    upper(trim(p_currency)), COALESCE(p_exchange_rate, 1), trim(p_category),
    NULLIF(trim(p_description), ''), p_date, p_account_id, 'completed',
    NULLIF(trim(p_reference), ''), NULLIF(trim(p_notes), ''), false, 'manual'
  );
  INSERT INTO public.offline_sync_receipts(business_id, entry_id, user_id, entry_kind, client_recorded_at, result)
  VALUES (p_business_id, p_entry_id, v_actor, 'manual_transaction', p_recorded_at,
    jsonb_build_object('transaction_id', p_entry_id));
  SELECT r.* INTO v_receipt FROM public.offline_sync_receipts r
  WHERE r.business_id = p_business_id AND r.entry_id = p_entry_id;
  RETURN jsonb_build_object('success', true, 'duplicate', false, 'transaction_id', p_entry_id,
    'recorded_at', v_receipt.client_recorded_at, 'synced_at', v_receipt.synced_at);
END;
$function$;

REVOKE ALL ON FUNCTION public.record_offline_sync_receipt(uuid, uuid, text, timestamptz, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_offline_sync_receipt(uuid, uuid, text, timestamptz, jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.record_inventory_sale_multi_with_payment_once(uuid, timestamptz, boolean, jsonb, text, numeric, date, text, text, text, numeric, numeric, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_inventory_sale_multi_with_payment_once(uuid, timestamptz, boolean, jsonb, text, numeric, date, text, text, text, numeric, numeric, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.record_manual_transaction_once(uuid, uuid, timestamptz, text, numeric, numeric, numeric, text, text, text, date, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_manual_transaction_once(uuid, uuid, timestamptz, text, numeric, numeric, numeric, text, text, text, date, uuid, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
