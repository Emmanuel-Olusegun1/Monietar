BEGIN;

-- A reversal is a new immutable record. Original sales and transactions remain
-- in place so the reason and full history can always be reviewed.
CREATE TABLE IF NOT EXISTS public.sale_reversals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  source_sale_transaction_id uuid REFERENCES public.transactions(id),
  credit_sale_id uuid REFERENCES public.credit_sales(id),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL,
  reason text NOT NULL CHECK (length(trim(reason)) > 0),
  idempotency_key text NOT NULL,
  original_sale_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  reversal_transaction_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sale_reversals_one_source_check CHECK (
    (source_sale_transaction_id IS NULL) <> (credit_sale_id IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS sale_reversals_idempotency_unique
  ON public.sale_reversals (business_id, idempotency_key);
CREATE UNIQUE INDEX IF NOT EXISTS sale_reversals_transaction_unique
  ON public.sale_reversals (source_sale_transaction_id)
  WHERE source_sale_transaction_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS sale_reversals_credit_sale_unique
  ON public.sale_reversals (credit_sale_id)
  WHERE credit_sale_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.transaction_reversals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  original_transaction_id uuid NOT NULL REFERENCES public.transactions(id),
  reversal_transaction_id uuid NOT NULL REFERENCES public.transactions(id),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL,
  reason text NOT NULL CHECK (length(trim(reason)) > 0),
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transaction_reversals_original_unique UNIQUE (original_transaction_id),
  CONSTRAINT transaction_reversals_idempotency_unique UNIQUE (business_id, idempotency_key)
);

ALTER TABLE public.sale_reversals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_reversals ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.sale_reversals, public.transaction_reversals TO authenticated, service_role;

DO $policies$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'sale_reversals'
      AND policyname = 'sale_reversals_select_business_access'
  ) THEN
    CREATE POLICY sale_reversals_select_business_access
      ON public.sale_reversals FOR SELECT
      USING (EXISTS (
        SELECT 1 FROM public.businesses b
        WHERE b.id = sale_reversals.business_id
          AND (b.owner_id = auth.uid()
            OR public.has_business_module_permission(b.id, 'sales', 'view')
            OR public.has_business_module_permission(b.id, 'transactions', 'view'))
      ));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'transaction_reversals'
      AND policyname = 'transaction_reversals_select_business_access'
  ) THEN
    CREATE POLICY transaction_reversals_select_business_access
      ON public.transaction_reversals FOR SELECT
      USING (EXISTS (
        SELECT 1 FROM public.businesses b
        WHERE b.id = transaction_reversals.business_id
          AND (b.owner_id = auth.uid()
            OR public.has_business_module_permission(b.id, 'transactions', 'view'))
      ));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'transactions'
      AND policyname = 'Business members can view permitted transactions'
  ) THEN
    CREATE POLICY "Business members can view permitted transactions"
      ON public.transactions FOR SELECT
      USING (EXISTS (
        SELECT 1 FROM public.businesses b
        WHERE b.id = transactions.business_id
          AND (b.owner_id = auth.uid()
            OR public.has_business_module_permission(b.id, 'transactions', 'view'))
      ));
  END IF;
END;
$policies$;

CREATE OR REPLACE FUNCTION public.prevent_credit_sale_item_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION
    'Saved sales cannot be changed or deleted. Create a reversal instead.'
    USING ERRCODE = '55000';
END;
$function$;

DO $triggers$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.sale_reversals'::regclass
      AND tgname = 'sale_reversals_immutable'
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER sale_reversals_immutable
      BEFORE UPDATE OR DELETE ON public.sale_reversals
      FOR EACH ROW EXECUTE FUNCTION public.prevent_credit_record_mutation();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.transaction_reversals'::regclass
      AND tgname = 'transaction_reversals_immutable'
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER transaction_reversals_immutable
      BEFORE UPDATE OR DELETE ON public.transaction_reversals
      FOR EACH ROW EXECUTE FUNCTION public.prevent_credit_record_mutation();
  END IF;
END;
$triggers$;

CREATE OR REPLACE FUNCTION public.reverse_credit_sale_payment(
  p_payment_id uuid,
  p_reason text,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_payment public.credit_sale_payments%ROWTYPE;
  v_sale public.credit_sales%ROWTYPE;
  v_owner_id uuid;
  v_existing public.credit_sale_payment_reversals%ROWTYPE;
  v_reversal_id uuid := gen_random_uuid();
  v_cash_transaction_id uuid;
  v_transfer_transaction_id uuid;
  v_cash numeric(18,2);
  v_transfer numeric(18,2);
  v_reversed numeric(18,2);
  v_balance_due numeric(18,2);
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Sign in before reversing a payment.'; END IF;
  IF p_payment_id IS NULL THEN RAISE EXCEPTION 'Payment is required.'; END IF;
  IF NULLIF(trim(p_reason), '') IS NULL THEN RAISE EXCEPTION 'Enter a reason for this correction.'; END IF;
  IF NULLIF(trim(p_idempotency_key), '') IS NULL THEN RAISE EXCEPTION 'A retry key is required.'; END IF;

  SELECT * INTO v_payment
  FROM public.credit_sale_payments
  WHERE id = p_payment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found.'; END IF;

  SELECT * INTO v_sale
  FROM public.credit_sales
  WHERE id = v_payment.credit_sale_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Credit sale not found.'; END IF;

  SELECT * INTO v_payment
  FROM public.credit_sale_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  SELECT b.owner_id INTO v_owner_id
  FROM public.businesses b
  WHERE b.id = v_sale.business_id;
  IF v_owner_id IS NULL THEN RAISE EXCEPTION 'Business not found.'; END IF;
  IF v_actor <> v_owner_id
     AND NOT public.has_business_module_permission(v_sale.business_id, 'sales', 'update') THEN
    RAISE EXCEPTION 'You do not have permission to reverse this payment.';
  END IF;

  SELECT * INTO v_existing
  FROM public.credit_sale_payment_reversals
  WHERE payment_id = p_payment_id
    AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN jsonb_build_object('success', true, 'duplicate', true,
      'reversal_id', v_existing.id, 'payment_id', p_payment_id,
      'amount', v_existing.amount);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.credit_sale_payment_reversals r
    WHERE r.payment_id = p_payment_id
  ) THEN
    RAISE EXCEPTION 'This payment has already been reversed.';
  END IF;

  v_cash := COALESCE(v_payment.cash_amount, 0);
  v_transfer := COALESCE(v_payment.transfer_amount, 0);
  IF v_cash + v_transfer <> v_payment.amount THEN
    RAISE EXCEPTION 'Payment allocation is inconsistent.';
  END IF;

  IF v_cash > 0 THEN
    PERFORM 1 FROM public.cash_vaults cv
    WHERE cv.id = v_payment.cash_vault_id
      AND cv.user_id = v_owner_id
      AND cv.currency = v_payment.currency
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Original Cash Vault is unavailable.'; END IF;

    IF v_actor <> v_owner_id AND NOT EXISTS (
      SELECT 1
      FROM public.cash_vault_access cva
      JOIN public.business_members bm
        ON bm.business_id = cva.business_id
       AND bm.user_id = cva.member_user_id
       AND bm.accepted_at IS NOT NULL
      WHERE cva.business_id = v_sale.business_id
        AND cva.cash_vault_id = v_payment.cash_vault_id
        AND cva.member_user_id = v_actor
    ) THEN
      RAISE EXCEPTION 'You do not have access to the original Cash Vault.';
    END IF;

    v_cash_transaction_id := gen_random_uuid();
    INSERT INTO public.transactions (
      id, user_id, business_id, type, amount, category, description, date,
      reference, status, currency, exchange_rate, amount_base, notes,
      source, cash_vault_id
    ) VALUES (
      v_cash_transaction_id, v_actor, v_sale.business_id, 'expense', v_cash,
      'Credit payment reversal', 'Correction of cash payment for ' || v_sale.customer_name,
      CURRENT_DATE, 'CSREV-' || v_reversal_id::text || '-CASH', 'completed',
      v_payment.currency, 1, v_cash, trim(p_reason), 'manual', v_payment.cash_vault_id
    );

    -- Keep the ledger correct even when the original cash has since been spent.
    UPDATE public.cash_vaults
    SET balance = COALESCE(balance, 0) - v_cash
    WHERE id = v_payment.cash_vault_id;
  END IF;

  IF v_transfer > 0 THEN
    IF v_payment.account_id IS NOT NULL THEN
      PERFORM 1 FROM public.accounts a
      WHERE a.id = v_payment.account_id
        AND a.business_id = v_sale.business_id
        AND a.currency = v_payment.currency
      FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Original account is unavailable.'; END IF;
    END IF;

    v_transfer_transaction_id := gen_random_uuid();
    INSERT INTO public.transactions (
      id, user_id, business_id, account_id, type, amount, category,
      description, date, reference, status, currency, exchange_rate,
      amount_base, notes, source
    ) VALUES (
      v_transfer_transaction_id, v_actor, v_sale.business_id, v_payment.account_id,
      'expense', v_transfer, 'Credit payment reversal',
      'Correction of transfer payment for ' || v_sale.customer_name,
      CURRENT_DATE, 'CSREV-' || v_reversal_id::text || '-TRANSFER', 'completed',
      v_payment.currency, 1, v_transfer, trim(p_reason), 'manual'
    );

    IF v_payment.account_id IS NOT NULL THEN
      UPDATE public.accounts
      SET current_balance = COALESCE(current_balance, 0) - v_transfer
      WHERE id = v_payment.account_id;
    END IF;
  END IF;

  INSERT INTO public.credit_sale_payment_reversals (
    id, payment_id, business_id, user_id, amount, cash_amount,
    transfer_amount, reason, idempotency_key, cash_transaction_id,
    transfer_transaction_id
  ) VALUES (
    v_reversal_id, p_payment_id, v_sale.business_id, v_actor,
    v_payment.amount, v_cash, v_transfer, trim(p_reason),
    p_idempotency_key, v_cash_transaction_id, v_transfer_transaction_id
  );

  SELECT COALESCE(SUM(p.amount), 0) - COALESCE((
    SELECT SUM(r.amount)
    FROM public.credit_sale_payment_reversals r
    JOIN public.credit_sale_payments rp ON rp.id = r.payment_id
    WHERE rp.credit_sale_id = v_sale.id
  ), 0)
  INTO v_reversed
  FROM public.credit_sale_payments p
  WHERE p.credit_sale_id = v_sale.id;

  v_balance_due := v_sale.total_amount - v_reversed;
  RETURN jsonb_build_object(
    'success', true, 'duplicate', false, 'reversal_id', v_reversal_id,
    'payment_id', p_payment_id, 'credit_sale_id', v_sale.id,
    'reversed_amount', v_payment.amount, 'cash_amount', v_cash,
    'transfer_amount', v_transfer, 'balance_due', v_balance_due,
    'currency', v_sale.currency
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.reverse_inventory_sale(
  p_sale_transaction_id uuid,
  p_reason text,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_owner_id uuid;
  v_business_id uuid;
  v_original public.transactions%ROWTYPE;
  v_payment_transaction public.transactions%ROWTYPE;
  v_reversal_id uuid := gen_random_uuid();
  v_reversal_transaction_ids uuid[] := ARRAY[]::uuid[];
  v_sale_ids uuid[] := ARRAY[]::uuid[];
  v_sale_total numeric(18,2);
  v_currency text;
  v_reference_base text;
  v_sale_date date;
  v_existing public.sale_reversals%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Sign in before correcting a sale.'; END IF;
  IF p_sale_transaction_id IS NULL THEN RAISE EXCEPTION 'Sale is required.'; END IF;
  IF NULLIF(trim(p_reason), '') IS NULL THEN RAISE EXCEPTION 'Enter a reason for this correction.'; END IF;
  IF NULLIF(trim(p_idempotency_key), '') IS NULL THEN RAISE EXCEPTION 'A retry key is required.'; END IF;

  SELECT t.* INTO v_original
  FROM public.transactions t
  WHERE t.id = p_sale_transaction_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sale money entry not found.'; END IF;

  SELECT s.business_id, COALESCE(SUM(s.total_amount), 0),
         array_agg(s.id), MIN(s.sale_date)
  INTO v_business_id, v_sale_total, v_sale_ids, v_sale_date
  FROM public.sales s
  WHERE s.transaction_id = p_sale_transaction_id
    AND s.credit_sale_id IS NULL;
  IF v_business_id IS NULL OR COALESCE(array_length(v_sale_ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'This is not a regular paid sale.';
  END IF;

  SELECT b.owner_id INTO v_owner_id
  FROM public.businesses b WHERE b.id = v_business_id;
  IF v_actor <> v_owner_id
     AND NOT public.has_business_module_permission(v_business_id, 'sales', 'update') THEN
    RAISE EXCEPTION 'You do not have permission to correct this sale.';
  END IF;

  SELECT * INTO v_existing FROM public.sale_reversals
  WHERE business_id = v_business_id AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN jsonb_build_object('success', true, 'duplicate', true,
      'reversal_id', v_existing.id, 'amount', v_existing.amount);
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.sale_reversals r
    WHERE r.source_sale_transaction_id = p_sale_transaction_id
  ) THEN
    RAISE EXCEPTION 'This sale has already been corrected.';
  END IF;

  IF v_original.type <> 'income' OR v_original.status <> 'completed' THEN
    RAISE EXCEPTION 'Only a completed paid sale can be reversed here.';
  END IF;

  v_currency := v_original.currency;
  v_reference_base := regexp_replace(COALESCE(v_original.reference, ''), '-(CASH|TRANSFER)$', '');

  -- A mixed sale has one cash and one transfer transaction. Both are reversed
  -- under this single sale correction.
  FOR v_payment_transaction IN
    SELECT t.*
    FROM public.transactions t
    WHERE t.business_id = v_business_id
      AND t.type = 'income'
      AND t.status = 'completed'
      AND (
        t.id = p_sale_transaction_id
        OR (v_reference_base <> ''
          AND t.reference IN (v_reference_base || '-CASH', v_reference_base || '-TRANSFER'))
      )
    ORDER BY t.id
    FOR UPDATE
  LOOP
    IF v_payment_transaction.cash_vault_id IS NOT NULL THEN
      UPDATE public.cash_vaults
      SET balance = COALESCE(balance, 0) - v_payment_transaction.amount
      WHERE id = v_payment_transaction.cash_vault_id;
    END IF;
    IF v_payment_transaction.account_id IS NOT NULL THEN
      UPDATE public.accounts
      SET current_balance = COALESCE(current_balance, 0) - v_payment_transaction.amount
      WHERE id = v_payment_transaction.account_id;
    END IF;

    DECLARE
      v_reversal_tx_id uuid := gen_random_uuid();
      v_method text := CASE
        WHEN v_payment_transaction.cash_vault_id IS NOT NULL THEN 'CASH'
        WHEN v_payment_transaction.account_id IS NOT NULL THEN 'TRANSFER'
        ELSE 'TRANSFER'
      END;
    BEGIN
      INSERT INTO public.transactions (
        id, user_id, business_id, cash_vault_id, account_id, type,
        amount, amount_base, currency, exchange_rate, category,
        description, date, reference, status, notes, source, is_deleted
      ) VALUES (
        v_reversal_tx_id, v_actor, v_business_id,
        v_payment_transaction.cash_vault_id, v_payment_transaction.account_id,
        'expense', v_payment_transaction.amount,
        COALESCE(v_payment_transaction.amount_base, v_payment_transaction.amount),
        v_payment_transaction.currency, COALESCE(v_payment_transaction.exchange_rate, 1),
        'Sale reversal', 'Correction of sale ' || COALESCE(v_original.reference, p_sale_transaction_id::text),
        CURRENT_DATE, 'REVSALE-' || v_reversal_id::text || '-' || v_method,
        'completed', trim(p_reason), 'manual', false
      );
      v_reversal_transaction_ids := array_append(v_reversal_transaction_ids, v_reversal_tx_id);
    END;
  END LOOP;

  IF COALESCE(array_length(v_reversal_transaction_ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'No received-money entries were found for this sale.';
  END IF;

  UPDATE public.products p
  SET current_stock = COALESCE(p.current_stock, 0) + items.quantity,
      updated_at = now()
  FROM (
    SELECT s.product_id, SUM(s.quantity)::integer AS quantity
    FROM public.sales s
    WHERE s.transaction_id = p_sale_transaction_id
      AND s.business_id = v_business_id
      AND s.product_id IS NOT NULL
    GROUP BY s.product_id
  ) items
  WHERE p.id = items.product_id
    AND p.business_id = v_business_id
    AND NOT COALESCE(p.is_service, false);

  INSERT INTO public.sale_reversals (
    id, business_id, user_id, source_sale_transaction_id, amount,
    currency, reason, idempotency_key, original_sale_ids,
    reversal_transaction_ids
  ) VALUES (
    v_reversal_id, v_business_id, v_actor, p_sale_transaction_id,
    v_sale_total, v_currency, trim(p_reason), p_idempotency_key,
    v_sale_ids, v_reversal_transaction_ids
  );

  RETURN jsonb_build_object(
    'success', true, 'duplicate', false, 'reversal_id', v_reversal_id,
    'source_sale_transaction_id', p_sale_transaction_id,
    'amount', v_sale_total, 'currency', v_currency,
    'reversal_transaction_ids', to_jsonb(v_reversal_transaction_ids),
    'sale_date', v_sale_date
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.reverse_credit_sale(
  p_credit_sale_id uuid,
  p_reason text,
  p_idempotency_key text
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
  v_reversal_id uuid := gen_random_uuid();
  v_sale_ids uuid[] := ARRAY[]::uuid[];
  v_existing public.sale_reversals%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Sign in before correcting a credit sale.'; END IF;
  IF NULLIF(trim(p_reason), '') IS NULL THEN RAISE EXCEPTION 'Enter a reason for this correction.'; END IF;
  IF NULLIF(trim(p_idempotency_key), '') IS NULL THEN RAISE EXCEPTION 'A retry key is required.'; END IF;

  SELECT * INTO v_sale FROM public.credit_sales
  WHERE id = p_credit_sale_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Credit sale not found.'; END IF;

  SELECT b.owner_id INTO v_owner_id
  FROM public.businesses b WHERE b.id = v_sale.business_id;
  IF v_actor <> v_owner_id
     AND NOT public.has_business_module_permission(v_sale.business_id, 'sales', 'update') THEN
    RAISE EXCEPTION 'You do not have permission to correct this credit sale.';
  END IF;

  SELECT * INTO v_existing FROM public.sale_reversals
  WHERE business_id = v_sale.business_id AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN jsonb_build_object('success', true, 'duplicate', true,
      'reversal_id', v_existing.id, 'amount', v_existing.amount);
  END IF;
  IF EXISTS (SELECT 1 FROM public.sale_reversals r WHERE r.credit_sale_id = p_credit_sale_id) THEN
    RAISE EXCEPTION 'This credit sale has already been corrected.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.credit_sale_payments p
    WHERE p.credit_sale_id = p_credit_sale_id
      AND COALESCE((
        SELECT SUM(r.amount)
        FROM public.credit_sale_payment_reversals r
        WHERE r.payment_id = p.id
      ), 0) < p.amount
  ) THEN
    RAISE EXCEPTION 'Reverse every payment before reversing this credit sale.';
  END IF;

  SELECT array_agg(s.id) INTO v_sale_ids
  FROM public.sales s
  WHERE s.credit_sale_id = p_credit_sale_id;

  UPDATE public.products p
  SET current_stock = COALESCE(p.current_stock, 0) + items.quantity,
      updated_at = now()
  FROM (
    SELECT s.product_id, SUM(s.quantity)::integer AS quantity
    FROM public.sales s
    WHERE s.credit_sale_id = p_credit_sale_id
      AND s.product_id IS NOT NULL
    GROUP BY s.product_id
  ) items
  WHERE p.id = items.product_id
    AND p.business_id = v_sale.business_id
    AND NOT COALESCE(p.is_service, false);

  INSERT INTO public.sale_reversals (
    id, business_id, user_id, credit_sale_id, amount, currency,
    reason, idempotency_key, original_sale_ids
  ) VALUES (
    v_reversal_id, v_sale.business_id, v_actor, p_credit_sale_id,
    v_sale.total_amount, v_sale.currency, trim(p_reason),
    p_idempotency_key, COALESCE(v_sale_ids, ARRAY[]::uuid[])
  );

  RETURN jsonb_build_object(
    'success', true, 'duplicate', false, 'reversal_id', v_reversal_id,
    'credit_sale_id', p_credit_sale_id, 'amount', v_sale.total_amount,
    'currency', v_sale.currency
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.reverse_transaction(
  p_transaction_id uuid,
  p_reason text,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_original public.transactions%ROWTYPE;
  v_owner_id uuid;
  v_payment_id uuid;
  v_sale_transaction_id uuid;
  v_business_id uuid;
  v_reversal_id uuid := gen_random_uuid();
  v_reversal_transaction_id uuid;
  v_existing public.transaction_reversals%ROWTYPE;
  v_reference_base text;
  v_date date;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Sign in before correcting an entry.'; END IF;
  IF p_transaction_id IS NULL THEN RAISE EXCEPTION 'Choose an entry to correct.'; END IF;
  IF NULLIF(trim(p_reason), '') IS NULL THEN RAISE EXCEPTION 'Enter a reason for this correction.'; END IF;
  IF NULLIF(trim(p_idempotency_key), '') IS NULL THEN RAISE EXCEPTION 'A retry key is required.'; END IF;

  SELECT t.* INTO v_original
  FROM public.transactions t WHERE t.id = p_transaction_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Entry not found.'; END IF;
  v_business_id := v_original.business_id;

  SELECT b.owner_id INTO v_owner_id
  FROM public.businesses b WHERE b.id = v_business_id;
  IF v_owner_id IS NULL THEN RAISE EXCEPTION 'Business not found.'; END IF;
  IF v_actor <> v_owner_id
     AND NOT public.has_business_module_permission(v_business_id, 'transactions', 'update')
     AND NOT public.has_business_module_permission(v_business_id, 'sales', 'update') THEN
    RAISE EXCEPTION 'You do not have permission to correct this entry.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.transaction_reversals r
    WHERE r.reversal_transaction_id = p_transaction_id
  ) OR EXISTS (
    SELECT 1 FROM public.sale_reversals r
    WHERE p_transaction_id = ANY(r.reversal_transaction_ids)
  ) OR EXISTS (
    SELECT 1 FROM public.credit_sale_payment_reversals r
    WHERE p_transaction_id IN (r.cash_transaction_id, r.transfer_transaction_id)
  ) OR COALESCE(v_original.reference, '') LIKE 'CSREV-%'
     OR COALESCE(v_original.reference, '') LIKE 'REVSALE-%'
     OR COALESCE(v_original.reference, '') LIKE 'REV-%' THEN
    RAISE EXCEPTION 'A reversal cannot be reversed.';
  END IF;

  SELECT cp.id INTO v_payment_id
  FROM public.credit_sale_payments cp
  WHERE cp.cash_transaction_id = p_transaction_id
     OR cp.transfer_transaction_id = p_transaction_id
  LIMIT 1;
  IF v_payment_id IS NOT NULL THEN
    RETURN public.reverse_credit_sale_payment(v_payment_id, p_reason, p_idempotency_key);
  END IF;

  SELECT s.transaction_id INTO v_sale_transaction_id
  FROM public.sales s
  WHERE s.transaction_id = p_transaction_id
    AND s.credit_sale_id IS NULL
  LIMIT 1;

  IF v_sale_transaction_id IS NULL THEN
    v_reference_base := regexp_replace(COALESCE(v_original.reference, ''), '-(CASH|TRANSFER)$', '');
    IF v_reference_base <> '' THEN
      SELECT s.transaction_id INTO v_sale_transaction_id
      FROM public.sales s
      JOIN public.transactions linked ON linked.id = s.transaction_id
      WHERE s.business_id = v_business_id
        AND s.credit_sale_id IS NULL
        AND linked.reference IN (v_reference_base || '-CASH', v_reference_base || '-TRANSFER')
      LIMIT 1;
    END IF;
  END IF;

  IF v_sale_transaction_id IS NOT NULL THEN
    RETURN public.reverse_inventory_sale(v_sale_transaction_id, p_reason, p_idempotency_key);
  END IF;

  SELECT * INTO v_existing FROM public.transaction_reversals
  WHERE business_id = v_business_id AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN jsonb_build_object('success', true, 'duplicate', true,
      'reversal_id', v_existing.id, 'reversal_transaction_id', v_existing.reversal_transaction_id);
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.transaction_reversals r
    WHERE r.original_transaction_id = p_transaction_id
  ) THEN
    RAISE EXCEPTION 'This entry has already been corrected.';
  END IF;
  IF v_original.status <> 'completed' OR v_original.type NOT IN ('income', 'expense') THEN
    RAISE EXCEPTION 'Only a completed income or expense entry can be corrected.';
  END IF;

  v_reversal_transaction_id := gen_random_uuid();
  v_date := CURRENT_DATE;

  INSERT INTO public.transactions (
    id, user_id, business_id, cash_vault_id, account_id, type,
    amount, amount_base, currency, exchange_rate, category, description,
    date, reference, status, notes, source, is_deleted
  ) VALUES (
    v_reversal_transaction_id, v_actor, v_business_id,
    v_original.cash_vault_id, v_original.account_id,
    CASE WHEN v_original.type = 'income' THEN 'expense' ELSE 'income' END,
    v_original.amount, COALESCE(v_original.amount_base, v_original.amount),
    v_original.currency, COALESCE(v_original.exchange_rate, 1),
    'Entry reversal', 'Correction of ' || COALESCE(v_original.description, v_original.category),
    v_date, 'REV-' || v_reversal_id::text, 'completed', trim(p_reason),
    'manual', false
  );

  IF v_original.cash_vault_id IS NOT NULL THEN
    UPDATE public.cash_vaults
    SET balance = COALESCE(balance, 0)
      + CASE WHEN v_original.type = 'income' THEN -v_original.amount ELSE v_original.amount END
    WHERE id = v_original.cash_vault_id;
  END IF;
  IF v_original.account_id IS NOT NULL THEN
    UPDATE public.accounts
    SET current_balance = COALESCE(current_balance, 0)
      + CASE WHEN v_original.type = 'income' THEN -v_original.amount ELSE v_original.amount END
    WHERE id = v_original.account_id;
  END IF;

  INSERT INTO public.transaction_reversals (
    id, business_id, user_id, original_transaction_id,
    reversal_transaction_id, amount, currency, reason, idempotency_key
  ) VALUES (
    v_reversal_id, v_business_id, v_actor, p_transaction_id,
    v_reversal_transaction_id, v_original.amount, v_original.currency,
    trim(p_reason), p_idempotency_key
  );

  RETURN jsonb_build_object(
    'success', true, 'duplicate', false, 'reversal_id', v_reversal_id,
    'original_transaction_id', p_transaction_id,
    'reversal_transaction_id', v_reversal_transaction_id,
    'amount', v_original.amount, 'currency', v_original.currency
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.reverse_credit_sale_payment(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reverse_credit_sale_payment(uuid, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.reverse_inventory_sale(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reverse_inventory_sale(uuid, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.reverse_credit_sale(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reverse_credit_sale(uuid, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.reverse_transaction(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reverse_transaction(uuid, text, text) TO authenticated, service_role;

COMMIT;
