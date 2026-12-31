BEGIN;

-- Keep the original immutable transaction and add linked entries that make
-- the corrected amount the value used by balances and reports.
ALTER TABLE public.transaction_reversals
  ADD COLUMN IF NOT EXISTS corrected_amount numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS corrected_transaction_id uuid REFERENCES public.transactions(id),
  ADD COLUMN IF NOT EXISTS correction_version integer NOT NULL DEFAULT 1;
ALTER TABLE public.transaction_reversals
  DROP CONSTRAINT IF EXISTS transaction_reversals_original_unique;
CREATE UNIQUE INDEX IF NOT EXISTS transaction_reversals_original_version_unique
  ON public.transaction_reversals (original_transaction_id, correction_version);

CREATE TABLE IF NOT EXISTS public.credit_sale_amount_corrections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  credit_sale_id uuid NOT NULL REFERENCES public.credit_sales(id),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  previous_amount numeric(18,2) NOT NULL CHECK (previous_amount > 0),
  corrected_amount numeric(18,2) NOT NULL CHECK (corrected_amount > 0),
  correction_version integer NOT NULL DEFAULT 1 CHECK (correction_version > 0),
  reason text NOT NULL CHECK (length(trim(reason)) > 0),
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT credit_sale_amount_corrections_key_unique UNIQUE (business_id, idempotency_key)
);
ALTER TABLE public.credit_sale_amount_corrections
  ADD COLUMN IF NOT EXISTS correction_version integer NOT NULL DEFAULT 1;
ALTER TABLE public.credit_sale_amount_corrections
  DROP CONSTRAINT IF EXISTS credit_sale_amount_corrections_sale_unique;
CREATE UNIQUE INDEX IF NOT EXISTS credit_sale_amount_corrections_sale_version_unique
  ON public.credit_sale_amount_corrections (credit_sale_id, correction_version);
ALTER TABLE public.credit_sale_amount_corrections ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.credit_sale_amount_corrections TO authenticated, service_role;

DO $correction_policy$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'credit_sale_amount_corrections'
      AND policyname = 'credit_sale_amount_corrections_select_business_access'
  ) THEN
    CREATE POLICY credit_sale_amount_corrections_select_business_access
      ON public.credit_sale_amount_corrections FOR SELECT
      USING (EXISTS (
        SELECT 1 FROM public.businesses b
        WHERE b.id = credit_sale_amount_corrections.business_id
          AND (b.owner_id = auth.uid()
            OR public.has_business_module_permission(b.id, 'sales', 'view'))
      ));
  END IF;
END;
$correction_policy$;

DO $correction_trigger$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.credit_sale_amount_corrections'::regclass
      AND tgname = 'credit_sale_amount_corrections_immutable'
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER credit_sale_amount_corrections_immutable
      BEFORE UPDATE OR DELETE ON public.credit_sale_amount_corrections
      FOR EACH ROW EXECUTE FUNCTION public.prevent_credit_record_mutation();
  END IF;
END;
$correction_trigger$;

CREATE OR REPLACE FUNCTION public.prevent_credit_sale_overpayment_after_correction()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  v_corrected_total numeric(18,2);
  v_paid_total numeric(18,2);
BEGIN
  SELECT c.corrected_amount INTO v_corrected_total
  FROM public.credit_sale_amount_corrections c
  WHERE c.credit_sale_id = NEW.credit_sale_id
  ORDER BY c.correction_version DESC
  LIMIT 1;
  IF NOT FOUND THEN RETURN NEW; END IF;

  PERFORM 1 FROM public.credit_sales cs WHERE cs.id = NEW.credit_sale_id FOR UPDATE;
  SELECT COALESCE(SUM(p.amount), 0) - COALESCE((
    SELECT SUM(r.amount)
    FROM public.credit_sale_payment_reversals r
    JOIN public.credit_sale_payments rp ON rp.id = r.payment_id
    WHERE rp.credit_sale_id = NEW.credit_sale_id
  ), 0)
  INTO v_paid_total
  FROM public.credit_sale_payments p
  WHERE p.credit_sale_id = NEW.credit_sale_id;

  IF v_paid_total + NEW.amount > v_corrected_total THEN
    RAISE EXCEPTION 'This payment is more than the corrected sale amount still owed.';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS credit_sale_corrected_amount_payment_guard ON public.credit_sale_payments;
CREATE TRIGGER credit_sale_corrected_amount_payment_guard
  BEFORE INSERT ON public.credit_sale_payments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_credit_sale_overpayment_after_correction();

CREATE OR REPLACE FUNCTION public.correct_credit_sale_amount(
  p_credit_sale_id uuid,
  p_correct_amount numeric,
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
  v_paid_total numeric(18,2);
  v_existing public.credit_sale_amount_corrections%ROWTYPE;
  v_previous public.credit_sale_amount_corrections%ROWTYPE;
  v_payment public.credit_sale_payments%ROWTYPE;
  v_current_amount numeric(18,2);
  v_correction_id uuid := gen_random_uuid();
  v_payments_reversed integer := 0;
  v_result jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Sign in before correcting a credit sale.'; END IF;
  IF p_correct_amount IS NULL OR p_correct_amount < 0 THEN RAISE EXCEPTION 'Enter zero or a positive corrected amount.'; END IF;
  IF NULLIF(trim(p_reason), '') IS NULL THEN RAISE EXCEPTION 'Say why this sale needs correcting.'; END IF;
  IF NULLIF(trim(p_idempotency_key), '') IS NULL THEN RAISE EXCEPTION 'A retry key is required.'; END IF;

  SELECT * INTO v_sale FROM public.credit_sales WHERE id = p_credit_sale_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Credit sale not found.'; END IF;
  SELECT b.owner_id INTO v_owner_id FROM public.businesses b WHERE b.id = v_sale.business_id;
  IF v_actor <> v_owner_id
     AND NOT public.has_business_module_permission(v_sale.business_id, 'sales', 'update') THEN
    RAISE EXCEPTION 'You do not have permission to correct this credit sale.';
  END IF;

  SELECT * INTO v_existing FROM public.credit_sale_amount_corrections
  WHERE business_id = v_sale.business_id AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN jsonb_build_object('success', true, 'duplicate', true,
      'correction_id', v_existing.id, 'corrected_amount', v_existing.corrected_amount);
  END IF;
  IF p_correct_amount = 0 THEN
    FOR v_payment IN
      SELECT p.*
      FROM public.credit_sale_payments p
      WHERE p.credit_sale_id = p_credit_sale_id
        AND NOT EXISTS (
          SELECT 1 FROM public.credit_sale_payment_reversals r
          WHERE r.payment_id = p.id
        )
      ORDER BY p.created_at, p.id
      FOR UPDATE
    LOOP
      v_result := public.reverse_credit_sale_payment(
        v_payment.id,
        trim(p_reason),
        p_idempotency_key || '-payment-' || replace(v_payment.id::text, '-', '')
      );
      v_payments_reversed := v_payments_reversed + 1;
    END LOOP;

    v_result := public.reverse_credit_sale(p_credit_sale_id, trim(p_reason), p_idempotency_key);
    RETURN v_result || jsonb_build_object('payments_reversed', v_payments_reversed);
  END IF;
  IF EXISTS (SELECT 1 FROM public.sale_reversals r WHERE r.credit_sale_id = p_credit_sale_id) THEN
    RAISE EXCEPTION 'This credit sale has already been reversed.';
  END IF;
  SELECT * INTO v_previous
  FROM public.credit_sale_amount_corrections c
  WHERE c.credit_sale_id = p_credit_sale_id
  ORDER BY c.correction_version DESC
  LIMIT 1;
  v_current_amount := COALESCE(v_previous.corrected_amount, v_sale.total_amount);
  IF p_correct_amount = v_current_amount THEN
    RAISE EXCEPTION 'Enter an amount different from the current corrected amount.';
  END IF;

  SELECT COALESCE(SUM(p.amount), 0) - COALESCE((
    SELECT SUM(r.amount)
    FROM public.credit_sale_payment_reversals r
    JOIN public.credit_sale_payments rp ON rp.id = r.payment_id
    WHERE rp.credit_sale_id = p_credit_sale_id
  ), 0)
  INTO v_paid_total
  FROM public.credit_sale_payments p
  WHERE p.credit_sale_id = p_credit_sale_id;
  IF p_correct_amount < v_paid_total THEN
    RAISE EXCEPTION 'The corrected sale amount is less than the payments already kept. Correct or reverse those payments first.';
  END IF;

  INSERT INTO public.credit_sale_amount_corrections (
    id, business_id, credit_sale_id, user_id, previous_amount,
    corrected_amount, correction_version, reason, idempotency_key
  ) VALUES (
    v_correction_id, v_sale.business_id, v_sale.id, v_actor,
    v_current_amount, p_correct_amount,
    COALESCE(v_previous.correction_version, 0) + 1,
    trim(p_reason), p_idempotency_key
  );
  RETURN jsonb_build_object('success', true, 'duplicate', false,
    'correction_id', v_correction_id, 'credit_sale_id', v_sale.id,
    'previous_amount', v_current_amount, 'corrected_amount', p_correct_amount,
    'paid_amount', v_paid_total, 'balance_due', p_correct_amount - v_paid_total,
    'currency', v_sale.currency);
END;
$function$;

CREATE OR REPLACE FUNCTION public.correct_transaction_entry(
  p_transaction_id uuid,
  p_correct_amount numeric,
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
  v_business_id uuid;
  v_owner_id uuid;
  v_existing public.transaction_reversals%ROWTYPE;
  v_previous public.transaction_reversals%ROWTYPE;
  v_payment public.credit_sale_payments%ROWTYPE;
  v_payment_reversal public.credit_sale_payment_reversals%ROWTYPE;
  v_sale_total numeric(18,2);
  v_original_total numeric(18,2);
  v_target_remaining numeric(18,2);
  v_target_share numeric(18,2);
  v_delta numeric(18,2);
  v_delta_remaining numeric(18,2);
  v_current_amount numeric(18,2);
  v_adjustment_amount numeric(18,2);
  v_correction_version integer;
  v_effect numeric(18,2);
  v_reversal_id uuid := gen_random_uuid();
  v_reversal_transaction_id uuid;
  v_adjustment_transaction_id uuid;
  v_corrected_transaction_id uuid;
  v_primary_transaction_id uuid;
  v_reference_base text;
  v_sale_ids uuid[];
  v_related public.transactions%ROWTYPE;
  v_related_count integer := 0;
  v_related_index integer := 0;
  v_cash_amount numeric(18,2);
  v_transfer_amount numeric(18,2);
  v_result jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Sign in before correcting an entry.'; END IF;
  IF p_transaction_id IS NULL THEN RAISE EXCEPTION 'Choose an entry to correct.'; END IF;
  IF p_correct_amount IS NULL OR p_correct_amount < 0 THEN
    RAISE EXCEPTION 'Enter zero or a positive corrected amount.';
  END IF;
  IF NULLIF(trim(p_reason), '') IS NULL THEN RAISE EXCEPTION 'Say why this entry needs correcting.'; END IF;
  IF NULLIF(trim(p_idempotency_key), '') IS NULL THEN RAISE EXCEPTION 'A retry key is required.'; END IF;

  SELECT t.* INTO v_original
  FROM public.transactions t WHERE t.id = p_transaction_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Entry not found.'; END IF;
  v_business_id := v_original.business_id;

  -- Older manual transaction entries may not have a business_id. Recover it
  -- from the linked account first, then from the creator's owned business.
  IF v_business_id IS NULL AND v_original.account_id IS NOT NULL THEN
    SELECT a.business_id INTO v_business_id
    FROM public.accounts a
    WHERE a.id = v_original.account_id;
  END IF;
  IF v_business_id IS NULL THEN
    SELECT b.id INTO v_business_id
    FROM public.businesses b
    WHERE b.owner_id = v_original.user_id
    ORDER BY b.created_at ASC
    LIMIT 1;
  END IF;

  SELECT b.owner_id INTO v_owner_id
  FROM public.businesses b WHERE b.id = v_business_id;
  IF v_owner_id IS NULL THEN RAISE EXCEPTION 'Business not found.'; END IF;
  IF v_actor <> v_owner_id
     AND NOT public.has_business_module_permission(v_business_id, 'transactions', 'update')
     AND NOT public.has_business_module_permission(v_business_id, 'sales', 'update') THEN
    RAISE EXCEPTION 'You do not have permission to correct this entry.';
  END IF;

  SELECT * INTO v_existing
  FROM public.transaction_reversals
  WHERE business_id = v_business_id AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'success', true, 'duplicate', true, 'correction_id', v_existing.id,
      'corrected_amount', v_existing.corrected_amount,
      'reversal_transaction_id', v_existing.reversal_transaction_id,
      'corrected_transaction_id', v_existing.corrected_transaction_id
    );
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.transaction_reversals r
    WHERE r.reversal_transaction_id = p_transaction_id
       OR r.corrected_transaction_id = p_transaction_id
  ) OR EXISTS (
    SELECT 1 FROM public.sale_reversals r
    WHERE p_transaction_id = ANY(r.reversal_transaction_ids)
  ) OR COALESCE(v_original.reference, '') LIKE 'CSREV-%'
     OR COALESCE(v_original.reference, '') LIKE 'REVSALE-%'
     OR COALESCE(v_original.reference, '') LIKE 'REV-%'
     OR COALESCE(v_original.reference, '') LIKE 'CORR-%'
     OR COALESCE(v_original.reference, '') LIKE 'ADJ-%' THEN
    RAISE EXCEPTION 'This entry is already part of a correction. Correct the original entry instead.';
  END IF;
  IF v_original.status <> 'completed' OR v_original.type NOT IN ('income', 'expense') THEN
    RAISE EXCEPTION 'Only a completed income or expense entry can be corrected.';
  END IF;

  -- A credit repayment is undone and recorded again at the corrected amount.
  SELECT cp.* INTO v_payment
  FROM public.credit_sale_payments cp
  WHERE cp.cash_transaction_id = p_transaction_id
     OR cp.transfer_transaction_id = p_transaction_id
  LIMIT 1 FOR UPDATE;
  IF FOUND THEN
    IF EXISTS (
      SELECT 1 FROM public.credit_sale_payment_reversals r
      WHERE r.payment_id = v_payment.id
    ) THEN RAISE EXCEPTION 'This repayment has already been corrected.'; END IF;

    v_result := public.reverse_credit_sale_payment(
      v_payment.id, trim(p_reason), p_idempotency_key || '-reverse'
    );
    SELECT r.* INTO v_payment_reversal
    FROM public.credit_sale_payment_reversals r
    WHERE r.payment_id = v_payment.id;

    IF p_correct_amount > 0 THEN
      IF v_payment.amount <= 0 THEN RAISE EXCEPTION 'This repayment cannot be corrected.'; END IF;
      v_cash_amount := round(p_correct_amount * COALESCE(v_payment.cash_amount, 0) / v_payment.amount, 2);
      v_transfer_amount := p_correct_amount - v_cash_amount;
      v_result := public.record_credit_sale_payment(
        v_payment.credit_sale_id, v_cash_amount, v_transfer_amount,
        CASE WHEN v_cash_amount > 0 THEN v_payment.cash_vault_id ELSE NULL END,
        CASE WHEN v_transfer_amount > 0 THEN v_payment.account_id ELSE NULL END,
        v_payment.payment_date, 'Corrected entry: ' || trim(p_reason),
        p_idempotency_key || '-replacement'
      );
      IF COALESCE((v_result->>'success')::boolean, false) IS NOT TRUE THEN
        RAISE EXCEPTION 'The corrected repayment was not saved.';
      END IF;
      v_corrected_transaction_id := COALESCE(
        NULLIF(v_result->>'cash_transaction_id', '')::uuid,
        NULLIF(v_result->>'transfer_transaction_id', '')::uuid
      );
    END IF;

    INSERT INTO public.transaction_reversals (
      id, business_id, user_id, original_transaction_id,
      reversal_transaction_id, corrected_transaction_id,
      amount, corrected_amount, currency, reason, idempotency_key
    ) VALUES (
      v_reversal_id, v_business_id, v_actor,
      COALESCE(v_payment.cash_transaction_id, v_payment.transfer_transaction_id),
      COALESCE(v_payment_reversal.cash_transaction_id, v_payment_reversal.transfer_transaction_id),
      v_corrected_transaction_id, v_payment.amount, p_correct_amount,
      v_payment.currency, trim(p_reason), p_idempotency_key
    );

    RETURN jsonb_build_object(
      'success', true, 'duplicate', false, 'correction_id', v_reversal_id,
      'original_amount', v_payment.amount, 'corrected_amount', p_correct_amount,
      'reversal_transaction_id', COALESCE(v_payment_reversal.cash_transaction_id, v_payment_reversal.transfer_transaction_id),
      'corrected_transaction_id', v_corrected_transaction_id
    );
  END IF;

  -- A paid sale can be corrected as one amount even when it was paid by both
  -- cash and transfer. Keep each original payment path and adjust its balance.
  v_reference_base := regexp_replace(COALESCE(v_original.reference, ''), '-(CASH|TRANSFER)$', '');
  SELECT s.transaction_id, COALESCE(SUM(s.total_amount), 0), array_agg(s.id)
  INTO v_primary_transaction_id, v_sale_total, v_sale_ids
  FROM public.sales s
  WHERE s.transaction_id = p_transaction_id AND s.credit_sale_id IS NULL
  GROUP BY s.transaction_id;

  IF v_primary_transaction_id IS NULL AND v_reference_base <> '' THEN
    SELECT s.transaction_id, COALESCE(SUM(s.total_amount), 0), array_agg(s.id)
    INTO v_primary_transaction_id, v_sale_total, v_sale_ids
    FROM public.sales s
    JOIN public.transactions st ON st.id = s.transaction_id
    WHERE s.business_id = v_business_id AND s.credit_sale_id IS NULL
      AND st.reference IN (v_reference_base || '-CASH', v_reference_base || '-TRANSFER')
    GROUP BY s.transaction_id;
  END IF;

  IF v_primary_transaction_id IS NOT NULL THEN
    IF v_reference_base = '' THEN
      SELECT regexp_replace(COALESCE(reference, ''), '-(CASH|TRANSFER)$', '')
      INTO v_reference_base FROM public.transactions WHERE id = v_primary_transaction_id;
    END IF;
    SELECT t.id INTO v_corrected_transaction_id
    FROM public.transactions t
    WHERE t.business_id = v_business_id AND t.reference = v_reference_base || '-CASH'
    LIMIT 1;
    IF v_corrected_transaction_id IS NOT NULL THEN
      v_primary_transaction_id := v_corrected_transaction_id;
    ELSE
      SELECT t.id INTO v_corrected_transaction_id
      FROM public.transactions t
      WHERE t.business_id = v_business_id AND t.reference = v_reference_base || '-TRANSFER'
      LIMIT 1;
      IF v_corrected_transaction_id IS NOT NULL THEN
        v_primary_transaction_id := v_corrected_transaction_id;
      END IF;
    END IF;

    IF EXISTS (SELECT 1 FROM public.sale_reversals r WHERE r.source_sale_transaction_id = v_primary_transaction_id) THEN
      RAISE EXCEPTION 'This sale has already been fully reversed.';
    END IF;

    SELECT * INTO v_previous
    FROM public.transaction_reversals r
    WHERE r.original_transaction_id = v_primary_transaction_id
    ORDER BY r.correction_version DESC
    LIMIT 1;
    v_current_amount := COALESCE(v_previous.corrected_amount, v_sale_total);
    IF p_correct_amount = v_current_amount THEN
      RAISE EXCEPTION 'Enter an amount different from the current corrected amount.';
    END IF;
    v_correction_version := COALESCE(v_previous.correction_version, 0) + 1;
    v_delta := p_correct_amount - v_current_amount;

    SELECT COUNT(*), COALESCE(SUM(t.amount), 0)
    INTO v_related_count, v_original_total
    FROM public.transactions t
    WHERE t.business_id = v_business_id AND t.type = 'income' AND t.status = 'completed'
      AND (t.id = v_primary_transaction_id OR t.reference IN (v_reference_base || '-CASH', v_reference_base || '-TRANSFER'));
    IF v_original_total <= 0 THEN RAISE EXCEPTION 'No received money was found for this sale.'; END IF;

    v_delta_remaining := v_delta;
    FOR v_related IN
      SELECT t.* FROM public.transactions t
      WHERE t.business_id = v_business_id AND t.type = 'income' AND t.status = 'completed'
        AND (t.id = v_primary_transaction_id OR t.reference IN (v_reference_base || '-CASH', v_reference_base || '-TRANSFER'))
      ORDER BY t.id FOR UPDATE
    LOOP
      v_related_index := v_related_index + 1;
      IF v_related_index = v_related_count THEN
        v_target_share := v_delta_remaining;
      ELSE
        v_target_share := round(v_delta * v_related.amount / v_original_total, 2);
        v_delta_remaining := v_delta_remaining - v_target_share;
      END IF;
      IF v_target_share <> 0 THEN
        v_adjustment_transaction_id := gen_random_uuid();
        INSERT INTO public.transactions (
          id, user_id, business_id, cash_vault_id, account_id, type,
          amount, amount_base, currency, exchange_rate, category, description,
          date, reference, status, notes, source, is_deleted
        ) VALUES (
          v_adjustment_transaction_id, v_actor, v_business_id,
          v_related.cash_vault_id, v_related.account_id,
          CASE WHEN v_target_share > 0 THEN 'income' ELSE 'expense' END,
          abs(v_target_share), round(abs(v_target_share) * COALESCE(v_related.exchange_rate, 1), 2),
          v_related.currency, COALESCE(v_related.exchange_rate, 1),
          'Sale correction', 'Sale amount changed from ' || v_current_amount::text || ' to ' || p_correct_amount::text, v_related.date,
          'ADJ-' || v_reversal_id::text || '-' || v_related_index::text,
          'completed', trim(p_reason), 'manual', false
        );
        IF v_reversal_transaction_id IS NULL THEN
          v_reversal_transaction_id := v_adjustment_transaction_id;
          v_corrected_transaction_id := v_adjustment_transaction_id;
        END IF;
      END IF;

      IF v_related.cash_vault_id IS NOT NULL THEN
        UPDATE public.cash_vaults SET balance = COALESCE(balance, 0) + v_target_share
        WHERE id = v_related.cash_vault_id;
      END IF;
      IF v_related.account_id IS NOT NULL THEN
        UPDATE public.accounts SET current_balance = COALESCE(current_balance, 0) + v_target_share
        WHERE id = v_related.account_id;
      END IF;
    END LOOP;

    IF p_correct_amount = 0 AND v_current_amount > 0 THEN
      UPDATE public.products p
      SET current_stock = COALESCE(p.current_stock, 0) + items.quantity,
          updated_at = now()
      FROM (
        SELECT s.product_id, SUM(s.quantity)::integer AS quantity
        FROM public.sales s
        WHERE s.id = ANY(v_sale_ids) AND s.product_id IS NOT NULL
        GROUP BY s.product_id
      ) items
      WHERE p.id = items.product_id
        AND p.business_id = v_business_id
        AND NOT COALESCE(p.is_service, false);
    ELSIF v_current_amount = 0 AND p_correct_amount > 0 THEN
      IF EXISTS (
        SELECT 1
        FROM (
          SELECT s.product_id, SUM(s.quantity)::integer AS quantity
          FROM public.sales s
          WHERE s.id = ANY(v_sale_ids) AND s.product_id IS NOT NULL
          GROUP BY s.product_id
        ) items
        JOIN public.products p ON p.id = items.product_id
        WHERE NOT COALESCE(p.is_service, false)
          AND COALESCE(p.available_stock, 0) < items.quantity
      ) THEN
        RAISE EXCEPTION 'There is not enough stock to put this sale back. Record a new sale if the goods have already been sold.';
      END IF;
      UPDATE public.products p
      SET current_stock = COALESCE(p.current_stock, 0) - items.quantity,
          updated_at = now()
      FROM (
        SELECT s.product_id, SUM(s.quantity)::integer AS quantity
        FROM public.sales s
        WHERE s.id = ANY(v_sale_ids) AND s.product_id IS NOT NULL
        GROUP BY s.product_id
      ) items
      WHERE p.id = items.product_id
        AND p.business_id = v_business_id
        AND NOT COALESCE(p.is_service, false);
    END IF;

    INSERT INTO public.transaction_reversals (
      id, business_id, user_id, original_transaction_id,
      reversal_transaction_id, corrected_transaction_id,
      amount, corrected_amount, correction_version, currency, reason, idempotency_key
    ) VALUES (
      v_reversal_id, v_business_id, v_actor, v_primary_transaction_id,
      v_reversal_transaction_id, v_corrected_transaction_id,
      v_current_amount, p_correct_amount, v_correction_version,
      v_original.currency, trim(p_reason), p_idempotency_key
    );
    RETURN jsonb_build_object(
      'success', true, 'duplicate', false, 'correction_id', v_reversal_id,
      'previous_amount', v_current_amount, 'corrected_amount', p_correct_amount,
      'original_sale_ids', to_jsonb(v_sale_ids)
    );
  END IF;

  -- Manual entries and Cash Vault movements use the same auditable thread.
  SELECT * INTO v_previous
  FROM public.transaction_reversals r
  WHERE r.original_transaction_id = p_transaction_id
  ORDER BY r.correction_version DESC
  LIMIT 1;
  v_current_amount := COALESCE(v_previous.corrected_amount, v_original.amount);
  IF p_correct_amount = v_current_amount THEN
    RAISE EXCEPTION 'Enter an amount different from the current corrected amount.';
  END IF;
  v_correction_version := COALESCE(v_previous.correction_version, 0) + 1;
  v_delta := p_correct_amount - v_current_amount;
  v_effect := CASE WHEN v_original.type = 'income' THEN v_delta ELSE -v_delta END;
  v_reversal_transaction_id := gen_random_uuid();
  INSERT INTO public.transactions (
    id, user_id, business_id, cash_vault_id, account_id, type,
    amount, amount_base, currency, exchange_rate, category, description,
    date, reference, status, notes, source, is_deleted
  ) VALUES (
    v_reversal_transaction_id, v_actor, v_business_id,
    v_original.cash_vault_id, v_original.account_id,
    CASE WHEN v_effect > 0 THEN 'income' ELSE 'expense' END,
    abs(v_effect), round(abs(v_effect) * COALESCE(v_original.exchange_rate, 1), 2),
    v_original.currency, COALESCE(v_original.exchange_rate, 1),
    'Entry correction', 'Amount changed from ' || v_current_amount::text || ' to ' || p_correct_amount::text, v_original.date,
    'ADJ-' || v_reversal_id::text, 'completed', trim(p_reason), 'manual', false
  );
  v_corrected_transaction_id := v_reversal_transaction_id;

  IF v_original.cash_vault_id IS NOT NULL THEN
    UPDATE public.cash_vaults SET balance = COALESCE(balance, 0) + v_effect
    WHERE id = v_original.cash_vault_id;
  END IF;
  IF v_original.account_id IS NOT NULL THEN
    UPDATE public.accounts SET current_balance = COALESCE(current_balance, 0) + v_effect
    WHERE id = v_original.account_id;
  END IF;

  INSERT INTO public.transaction_reversals (
    id, business_id, user_id, original_transaction_id,
    reversal_transaction_id, corrected_transaction_id,
    amount, corrected_amount, correction_version, currency, reason, idempotency_key
  ) VALUES (
    v_reversal_id, v_business_id, v_actor, p_transaction_id,
    v_reversal_transaction_id, v_corrected_transaction_id,
    v_current_amount, p_correct_amount, v_correction_version, v_original.currency,
    trim(p_reason), p_idempotency_key
  );

  RETURN jsonb_build_object(
    'success', true, 'duplicate', false, 'correction_id', v_reversal_id,
    'original_transaction_id', p_transaction_id,
    'reversal_transaction_id', v_reversal_transaction_id,
    'corrected_transaction_id', v_corrected_transaction_id,
    'previous_amount', v_current_amount, 'corrected_amount', p_correct_amount,
    'currency', v_original.currency
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.correct_transaction_entry(uuid, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.correct_transaction_entry(uuid, numeric, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.correct_credit_sale_amount(uuid, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.correct_credit_sale_amount(uuid, numeric, text, text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
