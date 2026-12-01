drop function if exists public.record_inventory_sale(
  uuid,
  numeric,
  numeric,
  text,
  date,
  text,
  text,
  text
);

create function public.record_inventory_sale(
  p_product_id uuid,
  p_quantity numeric,
  p_unit_price numeric,
  p_currency text,
  p_sale_date date default current_date,
  p_customer_name text default null,
  p_customer_reference text default null,
  p_notes text default null,
  p_exchange_rate numeric default null
)
returns public.sales
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_user_id uuid;
  v_product public.products%rowtype;
  v_transaction public.transactions%rowtype;
  v_sale public.sales%rowtype;
  v_total numeric(18, 2);
  v_base_total numeric(18, 2);
  v_exchange_rate numeric;
  v_currency text;
  v_reference text;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'You need to be signed in to record a sale.';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Sale quantity must be greater than zero.';
  end if;

  if p_unit_price is null or p_unit_price < 0 then
    raise exception 'Unit price cannot be negative.';
  end if;

  if p_currency is null or trim(p_currency) = '' then
    raise exception 'Sale currency is required.';
  end if;

  v_currency := upper(trim(p_currency));

  if v_currency not in ('NGN', 'XOF') then
    raise exception 'Only NGN and XOF sales are supported.';
  end if;

  if v_currency = 'NGN' then
    v_exchange_rate := 1;
  else
    if p_exchange_rate is null or p_exchange_rate <= 0 then
      raise exception 'Enter the actual agreed exchange rate in NGN per 1 XOF.';
    end if;

    v_exchange_rate := p_exchange_rate;
  end if;

  select *
  into v_product
  from public.products
  where id = p_product_id
    and user_id = v_user_id
    and is_active = true
  for update;

  if not found then
    raise exception 'The selected product could not be found in your inventory.';
  end if;

  if upper(trim(coalesce(v_product.currency, ''))) <> v_currency then
    raise exception 'Sale currency must match the product currency.';
  end if;

  if not v_product.is_service then
    if p_quantity <> trunc(p_quantity) then
      raise exception 'Inventory quantity must be a whole number.';
    end if;

    if coalesce(v_product.available_stock, 0) < p_quantity then
      raise exception
        'Not enough stock. Only % units are available.',
        coalesce(v_product.available_stock, 0);
    end if;

    if v_product.cost_price is null then
      raise exception 'Add a cost price to this inventory product before recording a sale.';
    end if;
  end if;

  v_total := round(p_quantity * p_unit_price, 2);
  v_base_total := round(v_total * v_exchange_rate, 2);

  v_reference :=
    'SALE-' ||
    upper(
      substr(
        replace(gen_random_uuid()::text, '-', ''),
        1,
        12
      )
    );

  insert into public.transactions (
    user_id,
    type,
    amount,
    category,
    description,
    date,
    reference,
    status,
    currency,
    exchange_rate,
    amount_base,
    notes,
    source,
    is_deleted
  )
  values (
    v_user_id,
    'income',
    v_total,
    'Sales',
    'Sale of ' || v_product.name,
    coalesce(p_sale_date, current_date),
    v_reference,
    'completed',
    v_currency,
    v_exchange_rate,
    v_base_total,
    p_notes,
    'inventory_sale',
    false
  )
  returning *
  into v_transaction;

  insert into public.sales (
    user_id,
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
    notes,
    unit_cost,
    unit_cost_currency
  )
  values (
    v_user_id,
    v_product.id,
    v_transaction.id,
    p_quantity,
    p_unit_price,
    v_total,
    v_currency,
    'completed',
    coalesce(p_sale_date, current_date),
    nullif(trim(p_customer_name), ''),
    nullif(trim(p_customer_reference), ''),
    p_notes,
    v_product.cost_price,
    upper(trim(v_product.currency))
  )
  returning *
  into v_sale;

  if not v_product.is_service then
    update public.products
    set
      current_stock = current_stock - p_quantity::integer,
      updated_at = now()
    where id = v_product.id
      and user_id = v_user_id;
  end if;

  return v_sale;
end;
$function$;

revoke all on function public.record_inventory_sale(
  uuid,
  numeric,
  numeric,
  text,
  date,
  text,
  text,
  text,
  numeric
) from public;

grant execute on function public.record_inventory_sale(
  uuid,
  numeric,
  numeric,
  text,
  date,
  text,
  text,
  text,
  numeric
) to authenticated;

notify pgrst, 'reload schema';
