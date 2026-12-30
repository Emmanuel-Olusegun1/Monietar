BEGIN;

ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS item_label text;

CREATE OR REPLACE FUNCTION public.record_credit_sale_total(
  p_business_id uuid,
  p_total_amount numeric,
  p_currency text,
  p_customer_name text,
  p_idempotency_key text,
  p_customer_phone text DEFAULT NULL,
  p_sale_date date DEFAULT CURRENT_DATE,
  p_due_date date DEFAULT NULL,
  p_initial_cash_amount numeric DEFAULT 0,
  p_initial_transfer_amount numeric DEFAULT 0,
  p_cash_vault_id uuid DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_owner_id uuid;
  v_currency text := upper(trim(COALESCE(p_currency, '')));
  v_total numeric(18,2) := round(COALESCE(p_total_amount, 0), 2);
  v_cash numeric(18,2) := round(COALESCE(p_initial_cash_amount, 0), 2);
  v_transfer numeric(18,2) := round(COALESCE(p_initial_transfer_amount, 0), 2);
  v_credit_sale_id uuid;
  v_sale_id uuid;
  v_cash_transaction_id uuid;
  v_transfer_transaction_id uuid;
  v_reference text;
  v_vault public.cash_vaults%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign in before recording a credit sale.';
  END IF;

  IF p_business_id IS NULL THEN
    RAISE EXCEPTION 'Business is required.';
  END IF;

  SELECT b.owner_id
  INTO v_owner_id
  FROM public.businesses b
  WHERE b.id = p_business_id
    AND b.is_active IS TRUE;

  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Business not found or inactive.';
  END IF;

  IF v_actor <> v_owner_id
     AND NOT public.has_business_module_permission(
       p_business_id, 'sales', 'create'
     ) THEN
    RAISE EXCEPTION 'You do not have permission to record credit sales.';
  END IF;

  IF NULLIF(trim(p_idempotency_key), '') IS NULL THEN
    RAISE EXCEPTION 'An idempotency key is required.';
  END IF;

  SELECT cs.id
  INTO v_credit_sale_id
  FROM public.credit_sales cs
  WHERE cs.business_id = p_business_id
    AND cs.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'success', true,
      'duplicate', true,
      'credit_sale_id', v_credit_sale_id
    );
  END IF;

  IF NULLIF(trim(p_customer_name), '') IS NULL THEN
    RAISE EXCEPTION 'Enter the customer name.';
  END IF;

  IF v_total <= 0 OR p_total_amount <> v_total THEN
    RAISE EXCEPTION 'Enter a sale total greater than zero with no more than two decimal places.';
  END IF;

  -- Total-only credit sales do not have an agreed exchange-rate field yet.
  -- Keep this path in NGN until that rate can be recorded accurately.
  IF v_currency <> 'NGN' THEN
    RAISE EXCEPTION 'Total-only credit sales are currently available in NGN.';
  END IF;

  IF p_sale_date IS NULL THEN
    RAISE EXCEPTION 'Sale date is required.';
  END IF;

  IF p_due_date IS NOT NULL AND p_due_date < p_sale_date THEN
    RAISE EXCEPTION 'The due date cannot be before the sale date.';
  END IF;

  IF v_cash < 0 OR v_transfer < 0 OR v_cash + v_transfer > v_total THEN
    RAISE EXCEPTION 'The payment received cannot be more than the sale total.';
  END IF;

  IF v_cash > 0 THEN
    IF p_cash_vault_id IS NULL THEN
      RAISE EXCEPTION 'Select the Cash Vault that received the cash.';
    END IF;

    SELECT cv.*
    INTO v_vault
    FROM public.cash_vaults cv
    WHERE cv.id = p_cash_vault_id
      AND cv.user_id = v_owner_id
      AND upper(trim(cv.currency)) = v_currency
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Cash Vault not found for this business or currency.';
    END IF;

    IF v_actor <> v_owner_id AND NOT EXISTS (
      SELECT 1
      FROM public.cash_vault_access cva
      JOIN public.business_members bm
        ON bm.business_id = cva.business_id
       AND bm.user_id = cva.member_user_id
       AND bm.accepted_at IS NOT NULL
      WHERE cva.business_id = p_business_id
        AND cva.cash_vault_id = p_cash_vault_id
        AND cva.member_user_id = v_actor
    ) THEN
      RAISE EXCEPTION 'You do not have access to this Cash Vault.';
    END IF;
  ELSIF p_cash_vault_id IS NOT NULL THEN
    RAISE EXCEPTION 'A Cash Vault was selected without a cash payment.';
  END IF;

  v_reference := 'CR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  INSERT INTO public.credit_sales (
    business_id, user_id, customer_name, customer_phone, currency,
    total_amount, sale_date, due_date, notes, idempotency_key
  )
  VALUES (
    p_business_id, v_actor, trim(p_customer_name),
    NULLIF(trim(p_customer_phone), ''), v_currency,
    v_total, p_sale_date, p_due_date, NULLIF(trim(p_notes), ''),
    p_idempotency_key
  )
  ON CONFLICT (business_id, idempotency_key) DO NOTHING
  RETURNING id INTO v_credit_sale_id;

  IF v_credit_sale_id IS NULL THEN
    SELECT cs.id
    INTO v_credit_sale_id
    FROM public.credit_sales cs
    WHERE cs.business_id = p_business_id
      AND cs.idempotency_key = p_idempotency_key;

    RETURN jsonb_build_object(
      'success', true,
      'duplicate', true,
      'credit_sale_id', v_credit_sale_id
    );
  END IF;

  INSERT INTO public.sales (
    user_id, business_id, product_id, transaction_id, credit_sale_id,
    item_label, quantity, unit_price, total_amount, currency, status,
    sale_date, customer_name, customer_reference, notes
  )
  VALUES (
    v_actor, p_business_id, NULL, NULL, v_credit_sale_id,
    'Total-only sale', 1, v_total, v_total, v_currency, 'completed',
    p_sale_date, trim(p_customer_name), NULL,
    NULLIF(trim(p_notes), '')
  )
  RETURNING id INTO v_sale_id;

  IF v_cash > 0 THEN
    v_cash_transaction_id := gen_random_uuid();

    INSERT INTO public.transactions (
      id, user_id, business_id, cash_vault_id, type, amount, amount_base,
      currency, exchange_rate, category, description, date, reference,
      status, notes, source, is_deleted
    )
    VALUES (
      v_cash_transaction_id, v_actor, p_business_id, p_cash_vault_id,
      'income', v_cash, v_cash, v_currency, 1,
      'Initial credit sale payment', 'Cash received for credit sale ' || v_reference,
      p_sale_date, v_reference || '-CASH', 'completed',
      NULLIF(trim(p_notes), ''), 'manual', false
    );

    UPDATE public.cash_vaults
    SET balance = COALESCE(balance, 0) + v_cash
    WHERE id = p_cash_vault_id;
  END IF;

  IF v_transfer > 0 THEN
    v_transfer_transaction_id := gen_random_uuid();

    INSERT INTO public.transactions (
      id, user_id, business_id, type, amount, amount_base, currency,
      exchange_rate, category, description, date, reference, status,
      notes, source, is_deleted
    )
    VALUES (
      v_transfer_transaction_id, v_actor, p_business_id, 'income',
      v_transfer, v_transfer, v_currency, 1,
      'Initial credit sale payment', 'Transfer received for credit sale ' || v_reference,
      p_sale_date, v_reference || '-TRANSFER', 'completed',
      NULLIF(trim(p_notes), ''), 'manual', false
    );
  END IF;

  IF v_cash + v_transfer > 0 THEN
    INSERT INTO public.credit_sale_payments (
      credit_sale_id, business_id, user_id, currency, amount,
      cash_amount, transfer_amount, cash_vault_id, account_id,
      payment_date, notes, idempotency_key, transaction_id,
      cash_transaction_id, transfer_transaction_id
    )
    VALUES (
      v_credit_sale_id, p_business_id, v_actor, v_currency, v_cash + v_transfer,
      v_cash, v_transfer, CASE WHEN v_cash > 0 THEN p_cash_vault_id END,
      NULL, p_sale_date, NULLIF(trim(p_notes), ''),
      p_idempotency_key || ':initial',
      COALESCE(v_cash_transaction_id, v_transfer_transaction_id),
      v_cash_transaction_id, v_transfer_transaction_id
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'duplicate', false,
    'credit_sale_id', v_credit_sale_id,
    'sale_id', v_sale_id,
    'reference', v_reference,
    'total_amount', v_total,
    'initial_paid', v_cash + v_transfer,
    'balance_due', v_total - v_cash - v_transfer,
    'currency', v_currency
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.record_credit_sale_total(
  uuid, numeric, text, text, text, text, date, date,
  numeric, numeric, uuid, text
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.record_credit_sale_total(
  uuid, numeric, text, text, text, text, date, date,
  numeric, numeric, uuid, text
) TO authenticated, service_role;

COMMIT;
