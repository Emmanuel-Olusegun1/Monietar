begin;

CREATE OR REPLACE FUNCTION public.record_inventory_sale_multi_with_payment(p_items jsonb, p_currency text, p_exchange_rate numeric, p_sale_date date, p_customer_name text, p_customer_reference text, p_notes text, p_cash_amount numeric, p_transfer_amount numeric, p_cash_vault_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid;
  v_business_id uuid;
  v_business_owner_id uuid;
  v_currency text;
  v_rate numeric(18, 6);
  v_total numeric(18, 2) := 0;
  v_item_count integer := 0;
  v_locked_count integer := 0;
  v_product public.products%rowtype;
  v_item jsonb;
  v_product_id uuid;
  v_quantity numeric;
  v_unit_price numeric;
  v_line_total numeric(18, 2);
  v_required_stock numeric;
  v_transaction public.transactions%rowtype;
  v_transfer_transaction public.transactions%rowtype;
  v_cash_vault public.cash_vaults%rowtype;
  v_cash_amount numeric(18,2);
  v_transfer_amount numeric(18,2);
  v_sale_ids uuid[] := ARRAY[]::uuid[];
  v_sale_id uuid;
  v_product_names text[] := ARRAY[]::text[];
  v_reference text;
  v_is_member boolean := false;
BEGIN
  v_user_id := auth.uid();

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'You need to be signed in to record a sale.';
  END IF;

  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Add at least one product to this sale.';
  END IF;

  v_currency := upper(trim(p_currency));

  IF v_currency NOT IN ('NGN', 'XOF') THEN
    RAISE EXCEPTION 'Only NGN and XOF sales are supported.';
  END IF;

  v_rate := COALESCE(p_exchange_rate, 1);

  IF v_rate <= 0 THEN
    RAISE EXCEPTION 'The exchange rate must be greater than zero.';
  END IF;

  IF v_currency = 'NGN' THEN
    v_rate := 1;
  END IF;

  /*
   * Validate every sale line before creating financial records.
   */
  FOR v_item IN
    SELECT value
    FROM jsonb_array_elements(p_items)
  LOOP
    IF NOT (v_item ? 'product_id')
       OR NOT (v_item ? 'quantity')
       OR NOT (v_item ? 'unit_price') THEN
      RAISE EXCEPTION
        'Each sale item must contain a product, quantity and unit price.';
    END IF;

    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::numeric;
    v_unit_price := (v_item->>'unit_price')::numeric;

    IF v_quantity IS NULL OR v_quantity <= 0 THEN
      RAISE EXCEPTION
        'Every product quantity must be greater than zero.';
    END IF;

    IF v_unit_price IS NULL OR v_unit_price < 0 THEN
      RAISE EXCEPTION
        'Product selling prices cannot be negative.';
    END IF;

    v_total := v_total + round(v_quantity * v_unit_price, 2);
    v_item_count := v_item_count + 1;
  END LOOP;

  v_total := round(v_total, 2);

  v_cash_amount := round(COALESCE(p_cash_amount, 0), 2);
  v_transfer_amount := round(COALESCE(p_transfer_amount, 0), 2);
  IF v_cash_amount < 0 OR v_transfer_amount < 0 OR v_cash_amount + v_transfer_amount <> v_total THEN
    RAISE EXCEPTION 'Cash and transfer payments must add up to the full sale total.';
  END IF;
  IF v_cash_amount > 0 AND p_cash_vault_id IS NULL THEN
    RAISE EXCEPTION 'Select the Cash Vault that received the cash.';
  END IF;
  IF v_cash_amount = 0 AND p_cash_vault_id IS NOT NULL THEN
    RAISE EXCEPTION 'Cash Vault supplied without a cash payment.';
  END IF;

  /*
   * Lock requested products in a consistent order.
   * Product ownership is checked against the business owner,
   * not necessarily the authenticated user.
   */
  FOR v_product IN
    SELECT p.*
    FROM public.products p
    JOIN (
      SELECT DISTINCT (value->>'product_id')::uuid AS product_id
      FROM jsonb_array_elements(p_items)
    ) requested
      ON requested.product_id = p.id
    WHERE p.is_active = true
    ORDER BY p.id
    FOR UPDATE OF p
  LOOP
    v_locked_count := v_locked_count + 1;

    IF v_product.business_id IS NULL THEN
      RAISE EXCEPTION
        'The selected product is not linked to a business.';
    END IF;

    IF v_business_id IS NULL THEN
      v_business_id := v_product.business_id;

      SELECT b.owner_id
      INTO v_business_owner_id
      FROM public.businesses b
      WHERE b.id = v_business_id
        AND b.is_active = true;

      IF v_business_owner_id IS NULL THEN
        RAISE EXCEPTION 'The product business could not be found.';
      END IF;
    ELSIF v_product.business_id IS DISTINCT FROM v_business_id THEN
      RAISE EXCEPTION
        'All products in one sale must belong to the same business.';
    END IF;

    IF v_product.user_id IS DISTINCT FROM v_business_owner_id THEN
      RAISE EXCEPTION
        'The selected product does not belong to its business owner.';
    END IF;

    IF upper(trim(COALESCE(v_product.currency, ''))) <> v_currency THEN
      RAISE EXCEPTION
        'The currency of product "%" does not match the sale currency.',
        v_product.name;
    END IF;

    IF NOT COALESCE(v_product.is_service, false) THEN
      SELECT COALESCE(
        SUM((value->>'quantity')::numeric),
        0
      )
      INTO v_required_stock
      FROM jsonb_array_elements(p_items)
      WHERE (value->>'product_id')::uuid = v_product.id;

      IF v_required_stock <> trunc(v_required_stock) THEN
        RAISE EXCEPTION
          'Inventory quantity for "%" must be a whole number.',
          v_product.name;
      END IF;

      IF COALESCE(v_product.available_stock, 0) < v_required_stock THEN
        RAISE EXCEPTION
          'Not enough stock for "%". Only % units are available.',
          v_product.name,
          COALESCE(v_product.available_stock, 0);
      END IF;
    END IF;

    IF NOT (v_product.name = ANY(v_product_names)) THEN
      v_product_names :=
        array_append(v_product_names, v_product.name);
    END IF;
  END LOOP;

  IF v_locked_count <> (
    SELECT COUNT(DISTINCT (value->>'product_id')::uuid)
    FROM jsonb_array_elements(p_items)
  ) THEN
    RAISE EXCEPTION
      'One or more selected products could not be found in the active business inventory.';
  END IF;

  /*
   * Verify that the authenticated user is either the owner
   * or an accepted assistant with Sales.create permission.
   */
  IF v_business_owner_id IS DISTINCT FROM v_user_id THEN

    SELECT EXISTS (
      SELECT 1
      FROM public.business_members bm
      WHERE bm.business_id = v_business_id
        AND bm.user_id = v_user_id
        AND bm.accepted_at IS NOT NULL
        AND COALESCE(bm.is_owner, false) = false
    )
    INTO v_is_member;

    IF NOT v_is_member THEN
      RAISE EXCEPTION
        'You are not an accepted member of this business.';
    END IF;

  END IF;

  IF NOT public.has_business_module_permission(
    v_business_id,
    'sales',
    'create'
  ) THEN
    RAISE EXCEPTION
      'You do not have permission to record sales for this business.';
  END IF;

  v_reference :=
    'SALE-' ||
    upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  IF v_cash_amount > 0 THEN
    SELECT cv.*
    INTO v_cash_vault
    FROM public.cash_vaults cv
    WHERE cv.id = p_cash_vault_id
      AND cv.user_id = v_business_owner_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Cash Vault not found for this business.';
    END IF;
    IF upper(trim(v_cash_vault.currency)) <> v_currency THEN
      RAISE EXCEPTION 'Cash Vault currency does not match the sale.';
    END IF;
    IF v_user_id <> v_business_owner_id AND NOT EXISTS (
      SELECT 1
      FROM public.cash_vault_access cva
      JOIN public.business_members bm
        ON bm.business_id = v_business_id
       AND bm.user_id = cva.member_user_id
      WHERE cva.cash_vault_id = p_cash_vault_id
        AND cva.business_id = v_business_id
        AND cva.member_user_id = v_user_id
        AND bm.accepted_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'You do not have access to this Cash Vault.';
    END IF;

    INSERT INTO public.transactions (
      user_id, business_id, cash_vault_id, type, amount, amount_base,
      currency, exchange_rate, category, description, date, reference,
      status, notes, source, is_deleted
    )
    VALUES (
      v_user_id, v_business_id, v_cash_vault.id, 'income', v_cash_amount,
      round(v_cash_amount * v_rate, 2), v_currency, v_rate, 'Cash sale',
      'Cash received for sale ' || v_reference,
      COALESCE(p_sale_date, CURRENT_DATE), v_reference || '-CASH',
      'completed', p_notes, 'manual', false
    )
    RETURNING * INTO v_transaction;

    UPDATE public.cash_vaults
    SET balance = COALESCE(balance, 0) + v_cash_amount
    WHERE id = v_cash_vault.id;
  END IF;

  IF v_transfer_amount > 0 THEN
    INSERT INTO public.transactions (
      user_id, business_id, type, amount, amount_base,
      currency, exchange_rate, category, description, date, reference,
      status, notes, source, is_deleted
    )
    VALUES (
      v_user_id, v_business_id, 'income', v_transfer_amount,
      round(v_transfer_amount * v_rate, 2), v_currency, v_rate,
      'Bank transfer sale', 'Transfer received for sale ' || v_reference,
      COALESCE(p_sale_date, CURRENT_DATE), v_reference || '-TRANSFER',
      'completed', p_notes, 'manual', false
    )
    RETURNING * INTO v_transfer_transaction;

    IF v_cash_amount = 0 THEN
      v_transaction := v_transfer_transaction;
    END IF;
  END IF;
  /*
   * Create one sales row per item.
   * Every row belongs to the business and records
   * the actual user who performed the sale.
   */
  FOR v_item IN
    SELECT value
    FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::numeric;
    v_unit_price := (v_item->>'unit_price')::numeric;
    v_line_total := round(v_quantity * v_unit_price, 2);

    INSERT INTO public.sales (
      user_id,
      business_id,
      product_id,
      transaction_id,
      quantity,
      unit_price,
      total_amount,
      currency,
      status,
      sale_date,
      customer_name,
      customer_reference,
      notes
    )
    VALUES (
      v_user_id,
      v_business_id,
      v_product_id,
      v_transaction.id,
      v_quantity,
      v_unit_price,
      v_line_total,
      v_currency,
      'completed',
      COALESCE(p_sale_date, CURRENT_DATE),
      NULLIF(trim(p_customer_name), ''),
      NULLIF(trim(p_customer_reference), ''),
      p_notes
    )
    RETURNING id INTO v_sale_id;

    v_sale_ids := array_append(v_sale_ids, v_sale_id);
  END LOOP;

  /*
   * Deduct stock once per physical product.
   * Product ownership remains with the business owner.
   */
  FOR v_product IN
    SELECT p.*
    FROM public.products p
    JOIN (
      SELECT
        (value->>'product_id')::uuid AS product_id,
        SUM((value->>'quantity')::numeric) AS quantity
      FROM jsonb_array_elements(p_items)
      GROUP BY (value->>'product_id')::uuid
    ) requested
      ON requested.product_id = p.id
    WHERE p.business_id = v_business_id
      AND p.user_id = v_business_owner_id
      AND NOT COALESCE(p.is_service, false)
  LOOP
    SELECT SUM((value->>'quantity')::numeric)
    INTO v_required_stock
    FROM jsonb_array_elements(p_items)
    WHERE (value->>'product_id')::uuid = v_product.id;

    UPDATE public.products
    SET
      current_stock = current_stock - v_required_stock::integer,
      updated_at = now()
    WHERE id = v_product.id
      AND business_id = v_business_id
      AND user_id = v_business_owner_id;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'transaction_id', v_transaction.id,
    'reference', v_reference,
    'total_amount', v_total,
    'currency', v_currency,
    'exchange_rate', v_rate,
    'amount_base', round(v_total * v_rate, 2),
    'item_count', v_item_count,
    'sale_ids', to_jsonb(v_sale_ids)
  );
END;
$function$
;

REVOKE ALL ON FUNCTION public.record_inventory_sale_multi_with_payment(jsonb, text, numeric, date, text, text, text, numeric, numeric, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_inventory_sale_multi_with_payment(jsonb, text, numeric, date, text, text, text, numeric, numeric, uuid) TO authenticated;

commit;
