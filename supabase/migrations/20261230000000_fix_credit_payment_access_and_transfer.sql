begin;

CREATE OR REPLACE FUNCTION public.record_credit_sale_payment(p_credit_sale_id uuid, p_cash_amount numeric DEFAULT 0, p_transfer_amount numeric DEFAULT 0, p_cash_vault_id uuid DEFAULT NULL::uuid, p_account_id uuid DEFAULT NULL::uuid, p_payment_date date DEFAULT CURRENT_DATE, p_notes text DEFAULT NULL::text, p_idempotency_key text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_user_id uuid := auth.uid();
    v_sale public.credit_sales%ROWTYPE;
    v_payment_id uuid;
    v_cash_transaction_id uuid;
    v_transfer_transaction_id uuid;
    v_total_paid numeric(18,2);
    v_total_reversed numeric(18,2);
    v_balance_due numeric(18,2);
    v_payment_amount numeric(18,2);
    v_existing public.credit_sale_payments%ROWTYPE;
    v_owner_id uuid;
    v_cash_currency text;
    v_account_currency text;
BEGIN
    -- Authentication
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    -- Validate input
    IF p_idempotency_key IS NULL
       OR length(trim(p_idempotency_key)) = 0 THEN
        RAISE EXCEPTION 'An idempotency key is required';
    END IF;

    IF p_payment_date IS NULL THEN
        RAISE EXCEPTION 'Payment date is required';
    END IF;

    IF COALESCE(p_cash_amount, 0) < 0
       OR COALESCE(p_transfer_amount, 0) < 0 THEN
        RAISE EXCEPTION 'Payment amounts cannot be negative';
    END IF;

    v_payment_amount :=
        ROUND(COALESCE(p_cash_amount, 0), 2)
        + ROUND(COALESCE(p_transfer_amount, 0), 2);

    IF v_payment_amount <= 0 THEN
        RAISE EXCEPTION 'Payment amount must be greater than zero';
    END IF;

    -- Lock sale to prevent concurrent overpayments
    SELECT *
    INTO v_sale
    FROM public.credit_sales
    WHERE id = p_credit_sale_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Credit sale not found';
    END IF;

    -- Verify business owner
    SELECT owner_id
    INTO v_owner_id
    FROM public.businesses
    WHERE id = v_sale.business_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Business not found';
    END IF;

    -- Authorize owner or permitted assistant
    IF v_owner_id <> v_user_id
       AND NOT public.has_business_module_permission(
           v_sale.business_id,
           'sales',
           'create'
       ) THEN
        RAISE EXCEPTION 'You do not have permission to record payments';
    END IF;

    -- Check retry before processing another payment
    SELECT *
    INTO v_existing
    FROM public.credit_sale_payments
    WHERE credit_sale_id = p_credit_sale_id
      AND idempotency_key = p_idempotency_key;

    IF FOUND THEN
        RETURN jsonb_build_object(
            'success', true,
            'duplicate', true,
            'payment_id', v_existing.id,
            'amount', v_existing.amount,
            'currency', v_existing.currency,
            'cash_transaction_id', v_existing.cash_transaction_id,
            'transfer_transaction_id', v_existing.transfer_transaction_id
        );
    END IF;

    -- Calculate valid payments and reversals
    SELECT COALESCE(SUM(amount), 0)
    INTO v_total_paid
    FROM public.credit_sale_payments
    WHERE credit_sale_id = p_credit_sale_id;

    SELECT COALESCE(SUM(r.amount), 0)
    INTO v_total_reversed
    FROM public.credit_sale_payment_reversals r
    JOIN public.credit_sale_payments p
      ON p.id = r.payment_id
    WHERE p.credit_sale_id = p_credit_sale_id;

    v_balance_due :=
        v_sale.total_amount
        - v_total_paid
        + v_total_reversed;

    IF v_balance_due <= 0 THEN
        RAISE EXCEPTION 'This credit sale has already been paid';
    END IF;

    IF v_payment_amount > v_balance_due THEN
        RAISE EXCEPTION
            'Overpayment rejected. Outstanding balance: %',
            v_balance_due;
    END IF;

    -- Validate cash allocation
    IF COALESCE(p_cash_amount, 0) > 0 THEN
        IF p_cash_vault_id IS NULL THEN
            RAISE EXCEPTION 'Select a Cash Vault for the cash payment';
        END IF;

        SELECT currency
        INTO v_cash_currency
        FROM public.cash_vaults
        WHERE id = p_cash_vault_id
          AND user_id = v_owner_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Cash Vault not found or inaccessible';
        END IF;

        IF v_cash_currency <> v_sale.currency THEN
            RAISE EXCEPTION 'Cash Vault currency does not match sale currency';
        END IF;

        -- Assistants must have access to the selected vault
        IF v_user_id <> v_owner_id
           AND NOT EXISTS (
               SELECT 1
               FROM public.cash_vault_access cva
               JOIN public.business_members bm
                 ON bm.user_id = cva.member_user_id
                AND bm.business_id = v_sale.business_id
                AND bm.accepted_at IS NOT NULL
               WHERE cva.cash_vault_id = p_cash_vault_id
                 AND cva.member_user_id = v_user_id
           ) THEN
            RAISE EXCEPTION 'You do not have access to this Cash Vault';
        END IF;
    ELSIF p_cash_vault_id IS NOT NULL THEN
        RAISE EXCEPTION 'Cash Vault supplied without a cash payment';
    END IF;

    -- Validate bank transfer allocation
    IF COALESCE(p_transfer_amount, 0) > 0 AND p_account_id IS NOT NULL THEN
        IF p_account_id IS NULL THEN
            RAISE EXCEPTION 'Select a bank account for the transfer';
        END IF;

        SELECT currency
        INTO v_account_currency
        FROM public.accounts
        WHERE id = p_account_id
          AND business_id = v_sale.business_id
          AND is_active IS TRUE
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Bank account not found or inactive';
        END IF;

        IF v_account_currency <> v_sale.currency THEN
            RAISE EXCEPTION 'Bank account currency does not match sale currency';
        END IF;
    ELSIF p_account_id IS NOT NULL THEN
        RAISE EXCEPTION 'Bank account supplied without a transfer payment';
    END IF;

    -- Create cash transaction and update Cash Vault
    IF COALESCE(p_cash_amount, 0) > 0 THEN
        v_cash_transaction_id := gen_random_uuid();

        INSERT INTO public.transactions (
            id,
            user_id,
            type,
            amount,
            category,
            description,
            date,
            business_id,
            reference,
            status,
            currency,
            exchange_rate,
            amount_base,
            notes,
            source,
            cash_vault_id
        )
        VALUES (
            v_cash_transaction_id,
            v_user_id,
            'income',
            p_cash_amount,
            'Credit Sale Payment',
            'Cash payment for credit sale: ' || v_sale.customer_name,
            p_payment_date,
            v_sale.business_id,
            'CSP-' || v_cash_transaction_id::text,
            'completed',
            v_sale.currency,
            1,
            p_cash_amount,
            p_notes,
            'manual',
            p_cash_vault_id
        );

        UPDATE public.cash_vaults
        SET balance = COALESCE(balance, 0) + p_cash_amount
        WHERE id = p_cash_vault_id;
    END IF;

    -- Create transfer transaction and update bank account
    IF COALESCE(p_transfer_amount, 0) > 0 THEN
        v_transfer_transaction_id := gen_random_uuid();

        INSERT INTO public.transactions (
            id,
            user_id,
            type,
            amount,
            category,
            description,
            date,
            business_id,
            account_id,
            reference,
            status,
            currency,
            exchange_rate,
            amount_base,
            notes,
            source
        )
        VALUES (
            v_transfer_transaction_id,
            v_user_id,
            'income',
            p_transfer_amount,
            'Credit Sale Payment',
            'Bank transfer payment for credit sale: ' || v_sale.customer_name,
            p_payment_date,
            v_sale.business_id,
            p_account_id,
            'CSP-' || v_transfer_transaction_id::text,
            'completed',
            v_sale.currency,
            1,
            p_transfer_amount,
            p_notes,
            'manual'
        );

        
    END IF;

    -- Save immutable payment record
    INSERT INTO public.credit_sale_payments (
        credit_sale_id,
        business_id,
        user_id,
        currency,
        amount,
        cash_amount,
        transfer_amount,
        cash_vault_id,
        account_id,
        payment_date,
        notes,
        idempotency_key,
        transaction_id,
        cash_transaction_id,
        transfer_transaction_id
    )
    VALUES (
        p_credit_sale_id,
        v_sale.business_id,
        v_user_id,
        v_sale.currency,
        v_payment_amount,
        COALESCE(p_cash_amount, 0),
        COALESCE(p_transfer_amount, 0),
        p_cash_vault_id,
        p_account_id,
        p_payment_date,
        p_notes,
        p_idempotency_key,
        COALESCE(v_cash_transaction_id, v_transfer_transaction_id),
        v_cash_transaction_id,
        v_transfer_transaction_id
    )
    RETURNING id INTO v_payment_id;

    RETURN jsonb_build_object(
        'success', true,
        'duplicate', false,
        'payment_id', v_payment_id,
        'credit_sale_id', p_credit_sale_id,
        'amount', v_payment_amount,
        'cash_amount', COALESCE(p_cash_amount, 0),
        'transfer_amount', COALESCE(p_transfer_amount, 0),
        'cash_transaction_id', v_cash_transaction_id,
        'transfer_transaction_id', v_transfer_transaction_id,
        'balance_due', v_balance_due - v_payment_amount,
        'currency', v_sale.currency,
        'status',
            CASE
                WHEN v_balance_due - v_payment_amount = 0 THEN 'paid'
                ELSE 'part_paid'
            END
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.reverse_credit_sale_payment(p_payment_id uuid, p_reason text, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_user_id uuid := auth.uid();
    v_payment public.credit_sale_payments%ROWTYPE;
    v_sale public.credit_sales%ROWTYPE;
    v_existing public.credit_sale_payment_reversals%ROWTYPE;

    v_owner_id uuid;
    v_cash_balance numeric;
    v_reversed_amount numeric(18,2);
    v_balance_due numeric(18,2);

    v_reversal_id uuid := gen_random_uuid();
    v_cash_transaction_id uuid;
    v_transfer_transaction_id uuid;

    v_cash_amount numeric(18,2);
    v_transfer_amount numeric(18,2);
BEGIN
    -- Authentication
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_payment_id IS NULL THEN
        RAISE EXCEPTION 'Payment ID is required';
    END IF;

    IF p_reason IS NULL OR length(trim(p_reason)) = 0 THEN
        RAISE EXCEPTION 'A reversal reason is required';
    END IF;

    IF p_idempotency_key IS NULL
       OR length(trim(p_idempotency_key)) = 0 THEN
        RAISE EXCEPTION 'An idempotency key is required';
    END IF;

    -- Find payment to identify its parent sale
    SELECT *
    INTO v_payment
    FROM public.credit_sale_payments
    WHERE id = p_payment_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment not found';
    END IF;

    -- Lock parent sale first, consistent with payment RPC
    SELECT *
    INTO v_sale
    FROM public.credit_sales
    WHERE id = v_payment.credit_sale_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Credit sale not found';
    END IF;

    -- Lock payment
    SELECT *
    INTO v_payment
    FROM public.credit_sale_payments
    WHERE id = p_payment_id
    FOR UPDATE;

    -- Verify business ownership
    SELECT owner_id
    INTO v_owner_id
    FROM public.businesses
    WHERE id = v_sale.business_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Business not found';
    END IF;

    -- Owner or assistant with sales update permission
    IF v_owner_id <> v_user_id
       AND NOT public.has_business_module_permission(
           v_sale.business_id,
           'sales',
           'update'
       ) THEN
        RAISE EXCEPTION 'You do not have permission to reverse payments';
    END IF;

    -- Idempotency check
    SELECT *
    INTO v_existing
    FROM public.credit_sale_payment_reversals
    WHERE payment_id = p_payment_id
      AND idempotency_key = p_idempotency_key;

    IF FOUND THEN
        RETURN jsonb_build_object(
            'success', true,
            'duplicate', true,
            'reversal_id', v_existing.id,
            'payment_id', p_payment_id,
            'amount', v_existing.amount
        );
    END IF;

    -- This RPC performs a full payment reversal.
    -- Reject another reversal of an already reversed payment.
    SELECT COALESCE(SUM(amount), 0)
    INTO v_reversed_amount
    FROM public.credit_sale_payment_reversals
    WHERE payment_id = p_payment_id;

    IF v_reversed_amount > 0 THEN
        RAISE EXCEPTION 'This payment has already been reversed';
    END IF;

    v_cash_amount := COALESCE(v_payment.cash_amount, 0);
    v_transfer_amount := COALESCE(v_payment.transfer_amount, 0);

    IF v_cash_amount + v_transfer_amount <> v_payment.amount THEN
        RAISE EXCEPTION 'Payment allocation is inconsistent';
    END IF;

    -- Validate and lock Cash Vault
    IF v_cash_amount > 0 THEN
        PERFORM 1
        FROM public.cash_vaults
        WHERE id = v_payment.cash_vault_id
          AND user_id = v_owner_id
          AND currency = v_payment.currency
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Original Cash Vault is unavailable';
        END IF;

        -- Assistants must still have access to the original vault
        IF v_user_id <> v_owner_id
           AND NOT EXISTS (
               SELECT 1
               FROM public.cash_vault_access cva
               JOIN public.business_members bm
                 ON bm.user_id = cva.member_user_id
                AND bm.business_id = v_sale.business_id
                AND bm.accepted_at IS NOT NULL
               WHERE cva.cash_vault_id = v_payment.cash_vault_id
                 AND cva.member_user_id = v_user_id
           ) THEN
            RAISE EXCEPTION 'You do not have access to the original Cash Vault';
        END IF;

        SELECT balance
        INTO v_cash_balance
        FROM public.cash_vaults
        WHERE id = v_payment.cash_vault_id;

        IF COALESCE(v_cash_balance, 0) < v_cash_amount THEN
            RAISE EXCEPTION
                'Cash Vault has insufficient balance to reverse this payment';
        END IF;
    END IF;

    -- Validate and lock original bank account
    IF v_transfer_amount > 0 AND v_payment.account_id IS NOT NULL THEN
        PERFORM 1
        FROM public.accounts
        WHERE id = v_payment.account_id
          AND business_id = v_sale.business_id
          AND currency = v_payment.currency
          AND is_active IS TRUE
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Original bank account is unavailable';
        END IF;
    END IF;

    -- Generate compensating cash transaction
    IF v_cash_amount > 0 THEN
        v_cash_transaction_id := gen_random_uuid();

        INSERT INTO public.transactions (
            id,
            user_id,
            type,
            amount,
            category,
            description,
            date,
            business_id,
            reference,
            status,
            currency,
            exchange_rate,
            amount_base,
            notes,
            source,
            cash_vault_id
        )
        VALUES (
            v_cash_transaction_id,
            v_user_id,
            'expense',
            v_cash_amount,
            'Credit Sale Payment Reversal',
            'Reversal of credit sale payment: ' || v_sale.customer_name,
            CURRENT_DATE,
            v_sale.business_id,
            'CSREV-' || v_reversal_id::text || '-CASH',
            'completed',
            v_payment.currency,
            1,
            v_cash_amount,
            p_reason,
            'manual',
            v_payment.cash_vault_id
        );

        UPDATE public.cash_vaults
        SET balance = balance - v_cash_amount
        WHERE id = v_payment.cash_vault_id;
    END IF;

    -- Generate compensating bank transaction
    IF v_transfer_amount > 0 AND v_payment.account_id IS NOT NULL THEN
        v_transfer_transaction_id := gen_random_uuid();

        INSERT INTO public.transactions (
            id,
            user_id,
            type,
            amount,
            category,
            description,
            date,
            business_id,
            account_id,
            reference,
            status,
            currency,
            exchange_rate,
            amount_base,
            notes,
            source
        )
        VALUES (
            v_transfer_transaction_id,
            v_user_id,
            'expense',
            v_transfer_amount,
            'Credit Sale Payment Reversal',
            'Reversal of credit sale payment: ' || v_sale.customer_name,
            CURRENT_DATE,
            v_sale.business_id,
            v_payment.account_id,
            'CSREV-' || v_reversal_id::text || '-BANK',
            'completed',
            v_payment.currency,
            1,
            v_transfer_amount,
            p_reason,
            'manual'
        );

        UPDATE public.accounts
        SET current_balance = COALESCE(current_balance, 0) - v_transfer_amount
        WHERE id = v_payment.account_id;
    END IF;

    -- Save immutable reversal record
    INSERT INTO public.credit_sale_payment_reversals (
        id,
        payment_id,
        business_id,
        user_id,
        amount,
        cash_amount,
        transfer_amount,
        reason,
        idempotency_key,
        cash_transaction_id,
        transfer_transaction_id
    )
    VALUES (
        v_reversal_id,
        p_payment_id,
        v_sale.business_id,
        v_user_id,
        v_payment.amount,
        v_cash_amount,
        v_transfer_amount,
        trim(p_reason),
        p_idempotency_key,
        v_cash_transaction_id,
        v_transfer_transaction_id
    );

    -- Calculate restored debt
    SELECT COALESCE(SUM(p.amount), 0)
         - COALESCE((
             SELECT SUM(r.amount)
             FROM public.credit_sale_payment_reversals r
             JOIN public.credit_sale_payments rp
               ON rp.id = r.payment_id
             WHERE rp.credit_sale_id = v_sale.id
         ), 0)
    INTO v_reversed_amount
    FROM public.credit_sale_payments p
    WHERE p.credit_sale_id = v_sale.id;

    v_balance_due := v_sale.total_amount - v_reversed_amount;

    RETURN jsonb_build_object(
        'success', true,
        'duplicate', false,
        'reversal_id', v_reversal_id,
        'payment_id', p_payment_id,
        'credit_sale_id', v_sale.id,
        'reversed_amount', v_payment.amount,
        'cash_amount', v_cash_amount,
        'transfer_amount', v_transfer_amount,
        'cash_transaction_id', v_cash_transaction_id,
        'transfer_transaction_id', v_transfer_transaction_id,
        'balance_due', v_balance_due,
        'currency', v_sale.currency,
        'status',
            CASE
                WHEN v_balance_due = v_sale.total_amount THEN 'unpaid'
                WHEN v_balance_due = 0 THEN 'paid'
                ELSE 'part_paid'
            END
    );
END;
$function$;

commit;
