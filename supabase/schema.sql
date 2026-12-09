--
-- PostgreSQL database dump
--

\restrict yLYnyDENhoUcqyxyAdOW51fcMozWxdCnJKULu30cZnjYAeEpihXapalYc8R4wVK

-- Dumped from database version 17.6
-- Dumped by pg_dump version 17.12

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: discount_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.discount_type AS ENUM (
    'percentage',
    'fixed'
);


--
-- Name: notification_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.notification_status AS ENUM (
    'sent',
    'failed'
);


--
-- Name: order_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.order_status AS ENUM (
    'draft',
    'awaiting_payment_submission',
    'awaiting_payment_verification',
    'payment_verified',
    'packed',
    'out_for_delivery',
    'delivered',
    'cancelled'
);


--
-- Name: payment_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payment_status AS ENUM (
    'none',
    'submitted',
    'verified',
    'rejected'
);


--
-- Name: surface; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.surface AS ENUM (
    'web',
    'mobile',
    'both'
);


--
-- Name: user_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.user_role AS ENUM (
    'customer',
    'admin',
    'ops',
    'content_manager'
);


--
-- Name: auto_promote_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.auto_promote_admin() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  admin_email text;
BEGIN
  -- Only compare if we have an email
  IF NEW.email IS NULL THEN
    RETURN NEW;
  END IF;
  -- Look up admin email from vault-style config; fall back to constant
  SELECT current_setting('app.admin_email', true) INTO admin_email;
  IF admin_email IS NULL OR admin_email = '' THEN
    -- Hardcoded fallback: matches ADMIN_EMAIL secret. Update if changed.
    admin_email := 'admin@cent.rw';
  END IF;
  IF lower(NEW.email) = lower(admin_email) THEN
    NEW.role := 'admin'::user_role;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: cart_clear(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cart_clear(p_cart_id uuid, p_session_token text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not exists (select 1 from carts where id = p_cart_id and session_token = p_session_token) then
    raise exception 'Invalid cart session';
  end if;

  delete from cart_items where cart_id = p_cart_id;
end;
$$;


--
-- Name: cart_get_items(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cart_get_items(p_cart_id uuid, p_session_token text) RETURNS TABLE(id uuid, quantity integer, variant_id uuid, size text, color text, price_cents integer, stock integer, variant_active boolean, product_id uuid, product_slug text, product_name text, image_url text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not exists (select 1 from carts c where c.id = p_cart_id and c.session_token = p_session_token) then
    raise exception 'Invalid cart session';
  end if;

  return query
    select
      ci.id, ci.quantity, v.id, v.size, v.color, v.price_cents, v.stock, v.is_active,
      p.id, p.slug, p.name,
      (select m.url from product_media m
        where m.product_id = p.id and (m.variant_id = v.id or m.variant_id is null)
        order by (m.is_primary is not true), m.sort_order
        limit 1)
    from cart_items ci
    join product_variants v on v.id = ci.variant_id
    join products p on p.id = v.product_id
    where ci.cart_id = p_cart_id;
end;
$$;


--
-- Name: cart_get_or_create(text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cart_get_or_create(p_session_token text, p_customer_id uuid DEFAULT NULL::uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_id uuid;
begin
  select c.id into v_id from carts c where c.session_token = p_session_token;
  if v_id is not null then
    if p_customer_id is not null then
      update carts set customer_id = p_customer_id where id = v_id and customer_id is null;
    end if;
    return v_id;
  end if;

  insert into carts (session_token, customer_id, expires_at)
  values (p_session_token, p_customer_id, now() + interval '7 days')
  returning id into v_id;

  return v_id;
end;
$$;


--
-- Name: cart_merge_customer_cart(text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cart_merge_customer_cart(p_session_token text, p_customer_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_current_cart_id uuid;
  v_old_cart record;
  v_item record;
  v_existing_id uuid;
  v_existing_qty int;
begin
  select c.id into v_current_cart_id from carts c where c.session_token = p_session_token;
  if v_current_cart_id is null then
    return;
  end if;

  update carts set customer_id = p_customer_id where id = v_current_cart_id and customer_id is null;

  for v_old_cart in
    select c.id from carts c
    where c.customer_id = p_customer_id and c.id <> v_current_cart_id
  loop
    for v_item in select ci.variant_id, ci.quantity, ci.unit_price_cents from cart_items ci where ci.cart_id = v_old_cart.id
    loop
      select ci.id, ci.quantity into v_existing_id, v_existing_qty
        from cart_items ci where ci.cart_id = v_current_cart_id and ci.variant_id = v_item.variant_id;

      if v_existing_id is not null then
        update cart_items set quantity = v_existing_qty + v_item.quantity, updated_at = now() where id = v_existing_id;
      else
        insert into cart_items (cart_id, variant_id, quantity, unit_price_cents)
          values (v_current_cart_id, v_item.variant_id, v_item.quantity, v_item.unit_price_cents);
      end if;
    end loop;

    delete from cart_items where cart_id = v_old_cart.id;
    delete from carts where id = v_old_cart.id;
  end loop;
end;
$$;


--
-- Name: cart_remove_item(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cart_remove_item(p_item_id uuid, p_session_token text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not exists (
    select 1 from cart_items ci join carts c on c.id = ci.cart_id
    where ci.id = p_item_id and c.session_token = p_session_token
  ) then
    raise exception 'Invalid cart session';
  end if;

  delete from cart_items where id = p_item_id;
end;
$$;


--
-- Name: cart_update_item_qty(uuid, text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cart_update_item_qty(p_item_id uuid, p_session_token text, p_quantity integer) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not exists (
    select 1 from cart_items ci join carts c on c.id = ci.cart_id
    where ci.id = p_item_id and c.session_token = p_session_token
  ) then
    raise exception 'Invalid cart session';
  end if;

  if p_quantity <= 0 then
    delete from cart_items where id = p_item_id;
  else
    update cart_items set quantity = p_quantity, updated_at = now() where id = p_item_id;
  end if;
end;
$$;


--
-- Name: cart_upsert_item(uuid, text, uuid, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cart_upsert_item(p_cart_id uuid, p_session_token text, p_variant_id uuid, p_quantity integer, p_unit_price_cents integer) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_existing_id uuid;
  v_existing_qty int;
  v_new_id uuid;
begin
  if not exists (select 1 from carts where id = p_cart_id and session_token = p_session_token) then
    raise exception 'Invalid cart session';
  end if;

  select id, quantity into v_existing_id, v_existing_qty
    from cart_items where cart_id = p_cart_id and variant_id = p_variant_id;

  if v_existing_id is not null then
    update cart_items set quantity = v_existing_qty + p_quantity, updated_at = now()
      where id = v_existing_id;
    return v_existing_id;
  end if;

  insert into cart_items (cart_id, variant_id, quantity, unit_price_cents)
    values (p_cart_id, p_variant_id, p_quantity, p_unit_price_cents)
    returning id into v_new_id;
  return v_new_id;
end;
$$;


--
-- Name: fn_reduce_stock_on_order(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_reduce_stock_on_order() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  UPDATE product_variants
     SET stock = GREATEST(0, stock - NEW.quantity)
   WHERE id = NEW.variant_id;
  RETURN NEW;
END;
$$;


--
-- Name: get_public_order(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_public_order(p_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  result jsonb;
  short text := upper(replace(p_token, '-', ''));
  v_order record;
  v_caller_role text;
begin
  select o.id, o.customer_id, c.profile_id
  into v_order
  from orders o
  join customers c on c.id = o.customer_id
  where o.public_token = p_token or o.short_token = short
  limit 1;

  if v_order.id is null then
    return null;
  end if;

  -- Guest orders (no linked account) stay reachable by token alone — that's
  -- the only credential a guest has. Orders tied to a registered account
  -- require the caller to be signed in as that owner, or staff.
  if v_order.profile_id is not null then
    if auth.uid() is null or auth.uid() <> v_order.profile_id then
      select role into v_caller_role from profiles where id = auth.uid();
      if v_caller_role is null or v_caller_role not in ('admin', 'ops') then
        return null;
      end if;
    end if;
  end if;

  select jsonb_build_object(
    'id', o.id,
    'public_token', o.public_token,
    'short_token', o.short_token,
    'status', o.status,
    'payment_status', o.payment_status,
    'total_cents', o.total_cents,
    'subtotal_cents', o.subtotal_cents,
    'shipping_cents', o.shipping_cents,
    'discount_cents', o.discount_cents,
    'shipping_address', o.shipping_address,
    'note', o.note,
    'created_at', o.created_at,
    'updated_at', o.updated_at,
    'customers', (select jsonb_build_object(
      'id', c.id,
      'email', c.email,
      'full_name', coalesce(nullif(c.full_name, ''), c.guest_name),
      'phone', coalesce(c.phone, c.guest_phone)
    ) from customers c where c.id = o.customer_id),
    'payment_channels', (select jsonb_build_object('id', pc.id, 'name', pc.name, 'number', pc.number)
      from payment_channels pc where pc.id = o.payment_channel_id),
    'order_items', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', oi.id, 'product_name', oi.product_name, 'size', oi.size, 'color', oi.color,
      'unit_price_cents', oi.unit_price_cents, 'quantity', oi.quantity, 'image_url', oi.image_url
    )), '[]'::jsonb) from order_items oi where oi.order_id = o.id),
    'payment_submissions', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', ps.id, 'payer_name', ps.payer_name, 'payer_phone', ps.payer_phone,
      'reference_code', ps.reference_code, 'amount_paid_cents', ps.amount_paid_cents,
      'proof_storage_path', ps.proof_storage_path, 'created_at', ps.created_at, 'status', ps.status
    )), '[]'::jsonb) from payment_submissions ps where ps.order_id = o.id)
  ) into result
  from orders o
  where o.id = v_order.id;

  return result;
end;
$$;


--
-- Name: handle_new_user(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data->>'full_name')
  on conflict (id) do update set
    email = excluded.email,
    full_name = coalesce(nullif(public.profiles.full_name, ''), excluded.full_name);
  return new;
end;
$$;


--
-- Name: is_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;


--
-- Name: is_staff(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_staff() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('admin','ops','content_manager'));
$$;


--
-- Name: set_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: addresses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.addresses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    full_name text NOT NULL,
    phone text NOT NULL,
    district text NOT NULL,
    sector text NOT NULL,
    street text,
    landmark text,
    country text DEFAULT 'RW'::text NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    actor_id uuid,
    action text NOT NULL,
    resource_type text NOT NULL,
    resource_id text NOT NULL,
    data jsonb,
    ip text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: blog_categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.blog_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: blog_posts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.blog_posts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    slug text NOT NULL,
    excerpt text,
    body text NOT NULL,
    cover_image_url text,
    category_id uuid,
    author_id uuid,
    is_published boolean DEFAULT false NOT NULL,
    published_at timestamp with time zone,
    meta_title text,
    meta_description text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: cart_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cart_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cart_id uuid NOT NULL,
    variant_id uuid NOT NULL,
    quantity integer DEFAULT 1 NOT NULL,
    unit_price_cents integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT cart_items_quantity_check CHECK ((quantity > 0))
);


--
-- Name: carts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.carts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid,
    session_token text,
    expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    description text,
    parent_id uuid,
    image_url text,
    sort_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: collaborators; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.collaborators (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    slug text NOT NULL,
    name text NOT NULL,
    brand_name text,
    description text,
    logo_url text,
    banner_url text,
    is_active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: collections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.collections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    description text,
    image_url text,
    is_active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: contact_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contact_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    full_name text NOT NULL,
    email text NOT NULL,
    phone text,
    subject text,
    body text NOT NULL,
    is_read boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: customers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    profile_id uuid,
    email text NOT NULL,
    full_name text NOT NULL,
    phone text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_guest boolean DEFAULT false,
    guest_name text,
    guest_email text,
    guest_phone text
);


--
-- Name: email_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sent_by uuid,
    type text NOT NULL,
    subject text NOT NULL,
    recipient_type text NOT NULL,
    recipient_count integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: faq_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.faq_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    question text NOT NULL,
    answer text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: inventory_movements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    variant_id uuid NOT NULL,
    delta integer NOT NULL,
    reason text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: notification_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    type text NOT NULL,
    recipient text NOT NULL,
    order_id uuid,
    status public.notification_status NOT NULL,
    provider text DEFAULT 'resend'::text NOT NULL,
    provider_id text,
    error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: order_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    variant_id uuid,
    product_name text NOT NULL,
    size text,
    color text,
    image_url text,
    quantity integer NOT NULL,
    unit_price_cents integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT order_items_quantity_check CHECK ((quantity > 0))
);


--
-- Name: order_status_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_status_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    from_status public.order_status,
    to_status public.order_status NOT NULL,
    changed_by uuid,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    public_token text DEFAULT encode(extensions.gen_random_bytes(16), 'hex'::text) NOT NULL,
    customer_id uuid NOT NULL,
    status public.order_status DEFAULT 'draft'::public.order_status NOT NULL,
    payment_status public.payment_status DEFAULT 'none'::public.payment_status NOT NULL,
    payment_channel_id uuid,
    promotion_id uuid,
    shipping_address jsonb NOT NULL,
    subtotal_cents integer NOT NULL,
    shipping_cents integer DEFAULT 0 NOT NULL,
    discount_cents integer DEFAULT 0 NOT NULL,
    total_cents integer NOT NULL,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    short_token text GENERATED ALWAYS AS (upper("substring"(replace(public_token, '-'::text, ''::text), 1, 6))) STORED,
    CONSTRAINT orders_subtotal_cents_check CHECK ((subtotal_cents >= 0)),
    CONSTRAINT orders_total_cents_check CHECK ((total_cents >= 0))
);


--
-- Name: payment_channels; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_channels (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    number text NOT NULL,
    logo_url text,
    instructions text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: payment_submissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_submissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    payer_name text NOT NULL,
    payer_phone text NOT NULL,
    reference_code text,
    amount_paid_cents integer NOT NULL,
    paid_at timestamp with time zone NOT NULL,
    proof_storage_path text,
    status public.payment_status DEFAULT 'submitted'::public.payment_status NOT NULL,
    reviewed_by uuid,
    review_note text,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payment_submissions_amount_paid_cents_check CHECK ((amount_paid_cents > 0))
);


--
-- Name: product_media; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_media (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    url text NOT NULL,
    alt text,
    sort_order integer DEFAULT 0 NOT NULL,
    is_primary boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    variant_id uuid
);


--
-- Name: product_variants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_variants (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    size text,
    color text,
    sku text,
    price_cents integer NOT NULL,
    stock integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT product_variants_price_cents_check CHECK ((price_cents >= 0)),
    CONSTRAINT product_variants_stock_check CHECK ((stock >= 0))
);


--
-- Name: products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    description text,
    category_id uuid,
    collection_id uuid,
    is_featured boolean DEFAULT false NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    show_in_shop boolean DEFAULT true NOT NULL,
    show_on_rack boolean DEFAULT true NOT NULL,
    surface public.surface DEFAULT 'both'::public.surface NOT NULL,
    meta_title text,
    meta_description text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    collaborator_id uuid
);


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    role public.user_role DEFAULT 'customer'::public.user_role NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    email text,
    full_name text,
    phone text,
    avatar_url text,
    job_title text
);


--
-- Name: promotions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.promotions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    description text,
    discount_type public.discount_type NOT NULL,
    discount_value integer NOT NULL,
    min_order_cents integer DEFAULT 0 NOT NULL,
    max_uses integer,
    uses_count integer DEFAULT 0 NOT NULL,
    valid_from timestamp with time zone DEFAULT now(),
    valid_until timestamp with time zone,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    scope text DEFAULT 'site_wide'::text NOT NULL,
    apply_to_page text DEFAULT 'all'::text NOT NULL,
    CONSTRAINT promotions_apply_to_page_check CHECK ((apply_to_page = ANY (ARRAY['all'::text, 'shop'::text, 'featured'::text, 'product'::text]))),
    CONSTRAINT promotions_discount_value_check CHECK ((discount_value > 0)),
    CONSTRAINT promotions_scope_check CHECK ((scope = ANY (ARRAY['site_wide'::text, 'featured_only'::text, 'specific_products'::text])))
);


--
-- Name: promo_codes; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.promo_codes WITH (security_invoker='on') AS
 SELECT id,
    code,
        CASE
            WHEN (discount_type = 'percentage'::public.discount_type) THEN discount_value
            ELSE NULL::integer
        END AS discount_pct,
    max_uses,
    uses_count AS times_used,
    valid_until AS expires_at,
    is_active,
    created_at
   FROM public.promotions;


--
-- Name: promotion_products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.promotion_products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    promotion_id uuid NOT NULL,
    product_id uuid NOT NULL
);


--
-- Name: receipts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.receipts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    receipt_number text NOT NULL,
    storage_path text NOT NULL,
    issued_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    image_path text
);


--
-- Name: site_sections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.site_sections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    key text NOT NULL,
    surface public.surface DEFAULT 'both'::public.surface NOT NULL,
    title text,
    body text,
    data jsonb,
    is_active boolean DEFAULT true NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: staff_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    profile_id uuid NOT NULL,
    role public.user_role NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: stock_notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    variant_id uuid NOT NULL,
    email text NOT NULL,
    size text,
    color text,
    notified_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: subscribers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subscribers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    name text,
    is_active boolean DEFAULT true NOT NULL,
    subscribed_at timestamp with time zone DEFAULT now() NOT NULL,
    unsubscribed_at timestamp with time zone,
    source text DEFAULT 'website'::text
);


--
-- Name: addresses addresses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.addresses
    ADD CONSTRAINT addresses_pkey PRIMARY KEY (id);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: blog_categories blog_categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_categories
    ADD CONSTRAINT blog_categories_pkey PRIMARY KEY (id);


--
-- Name: blog_categories blog_categories_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_categories
    ADD CONSTRAINT blog_categories_slug_key UNIQUE (slug);


--
-- Name: blog_posts blog_posts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_posts
    ADD CONSTRAINT blog_posts_pkey PRIMARY KEY (id);


--
-- Name: blog_posts blog_posts_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_posts
    ADD CONSTRAINT blog_posts_slug_key UNIQUE (slug);


--
-- Name: cart_items cart_items_cart_id_variant_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT cart_items_cart_id_variant_id_key UNIQUE (cart_id, variant_id);


--
-- Name: cart_items cart_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT cart_items_pkey PRIMARY KEY (id);


--
-- Name: carts carts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carts
    ADD CONSTRAINT carts_pkey PRIMARY KEY (id);


--
-- Name: carts carts_session_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carts
    ADD CONSTRAINT carts_session_token_key UNIQUE (session_token);


--
-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);


--
-- Name: categories categories_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_slug_key UNIQUE (slug);


--
-- Name: collaborators collaborators_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collaborators
    ADD CONSTRAINT collaborators_pkey PRIMARY KEY (id);


--
-- Name: collaborators collaborators_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collaborators
    ADD CONSTRAINT collaborators_slug_key UNIQUE (slug);


--
-- Name: collections collections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collections
    ADD CONSTRAINT collections_pkey PRIMARY KEY (id);


--
-- Name: collections collections_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collections
    ADD CONSTRAINT collections_slug_key UNIQUE (slug);


--
-- Name: contact_messages contact_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_messages
    ADD CONSTRAINT contact_messages_pkey PRIMARY KEY (id);


--
-- Name: customers customers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);


--
-- Name: email_logs email_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_logs
    ADD CONSTRAINT email_logs_pkey PRIMARY KEY (id);


--
-- Name: faq_items faq_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.faq_items
    ADD CONSTRAINT faq_items_pkey PRIMARY KEY (id);


--
-- Name: inventory_movements inventory_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_pkey PRIMARY KEY (id);


--
-- Name: notification_logs notification_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_logs
    ADD CONSTRAINT notification_logs_pkey PRIMARY KEY (id);


--
-- Name: order_items order_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_pkey PRIMARY KEY (id);


--
-- Name: order_status_history order_status_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_status_history
    ADD CONSTRAINT order_status_history_pkey PRIMARY KEY (id);


--
-- Name: orders orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);


--
-- Name: orders orders_public_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_public_token_key UNIQUE (public_token);


--
-- Name: payment_channels payment_channels_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_channels
    ADD CONSTRAINT payment_channels_pkey PRIMARY KEY (id);


--
-- Name: payment_submissions payment_submissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_submissions
    ADD CONSTRAINT payment_submissions_pkey PRIMARY KEY (id);


--
-- Name: product_media product_media_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_media
    ADD CONSTRAINT product_media_pkey PRIMARY KEY (id);


--
-- Name: product_variants product_variants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_variants
    ADD CONSTRAINT product_variants_pkey PRIMARY KEY (id);


--
-- Name: product_variants product_variants_sku_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_variants
    ADD CONSTRAINT product_variants_sku_key UNIQUE (sku);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: products products_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_slug_key UNIQUE (slug);


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);


--
-- Name: promotion_products promotion_products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_products
    ADD CONSTRAINT promotion_products_pkey PRIMARY KEY (id);


--
-- Name: promotion_products promotion_products_promotion_id_product_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_products
    ADD CONSTRAINT promotion_products_promotion_id_product_id_key UNIQUE (promotion_id, product_id);


--
-- Name: promotions promotions_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotions
    ADD CONSTRAINT promotions_code_key UNIQUE (code);


--
-- Name: promotions promotions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotions
    ADD CONSTRAINT promotions_pkey PRIMARY KEY (id);


--
-- Name: receipts receipts_order_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.receipts
    ADD CONSTRAINT receipts_order_id_key UNIQUE (order_id);


--
-- Name: receipts receipts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.receipts
    ADD CONSTRAINT receipts_pkey PRIMARY KEY (id);


--
-- Name: receipts receipts_receipt_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.receipts
    ADD CONSTRAINT receipts_receipt_number_key UNIQUE (receipt_number);


--
-- Name: site_sections site_sections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.site_sections
    ADD CONSTRAINT site_sections_pkey PRIMARY KEY (id);


--
-- Name: staff_roles staff_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_roles
    ADD CONSTRAINT staff_roles_pkey PRIMARY KEY (id);


--
-- Name: staff_roles staff_roles_profile_id_role_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_roles
    ADD CONSTRAINT staff_roles_profile_id_role_key UNIQUE (profile_id, role);


--
-- Name: stock_notifications stock_notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_notifications
    ADD CONSTRAINT stock_notifications_pkey PRIMARY KEY (id);


--
-- Name: stock_notifications stock_notifications_variant_id_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_notifications
    ADD CONSTRAINT stock_notifications_variant_id_email_key UNIQUE (variant_id, email);


--
-- Name: subscribers subscribers_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscribers
    ADD CONSTRAINT subscribers_email_key UNIQUE (email);


--
-- Name: subscribers subscribers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscribers
    ADD CONSTRAINT subscribers_pkey PRIMARY KEY (id);


--
-- Name: addresses_customer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX addresses_customer_idx ON public.addresses USING btree (customer_id);


--
-- Name: audit_logs_actor_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_logs_actor_idx ON public.audit_logs USING btree (actor_id);


--
-- Name: audit_logs_resource_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_logs_resource_idx ON public.audit_logs USING btree (resource_type, resource_id);


--
-- Name: blog_posts_published_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX blog_posts_published_idx ON public.blog_posts USING btree (is_published, published_at DESC);


--
-- Name: carts_customer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX carts_customer_idx ON public.carts USING btree (customer_id);


--
-- Name: carts_session_token_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX carts_session_token_idx ON public.carts USING btree (session_token);


--
-- Name: customers_email_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX customers_email_idx ON public.customers USING btree (email);


--
-- Name: customers_profile_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX customers_profile_idx ON public.customers USING btree (profile_id) WHERE (profile_id IS NOT NULL);


--
-- Name: idx_product_media_variant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_product_media_variant_id ON public.product_media USING btree (variant_id);


--
-- Name: idx_stock_notifications_variant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_notifications_variant ON public.stock_notifications USING btree (variant_id) WHERE (notified_at IS NULL);


--
-- Name: inventory_movements_variant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inventory_movements_variant_idx ON public.inventory_movements USING btree (variant_id);


--
-- Name: notification_logs_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notification_logs_order_idx ON public.notification_logs USING btree (order_id);


--
-- Name: order_items_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_items_order_idx ON public.order_items USING btree (order_id);


--
-- Name: order_status_history_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_status_history_order_idx ON public.order_status_history USING btree (order_id);


--
-- Name: orders_customer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_customer_idx ON public.orders USING btree (customer_id);


--
-- Name: orders_public_token_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_public_token_idx ON public.orders USING btree (public_token);


--
-- Name: orders_short_token_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_short_token_idx ON public.orders USING btree (short_token);


--
-- Name: orders_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_status_idx ON public.orders USING btree (status);


--
-- Name: payment_submissions_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payment_submissions_order_idx ON public.payment_submissions USING btree (order_id);


--
-- Name: product_media_product_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_media_product_idx ON public.product_media USING btree (product_id);


--
-- Name: product_variants_product_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_variants_product_idx ON public.product_variants USING btree (product_id);


--
-- Name: products_category_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_category_idx ON public.products USING btree (category_id);


--
-- Name: products_collection_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_collection_idx ON public.products USING btree (collection_id);


--
-- Name: products_featured_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_featured_idx ON public.products USING btree (is_featured) WHERE (is_featured = true);


--
-- Name: receipts_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX receipts_order_idx ON public.receipts USING btree (order_id);


--
-- Name: site_sections_key_surface_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX site_sections_key_surface_idx ON public.site_sections USING btree (key, surface);


--
-- Name: blog_posts blog_posts_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER blog_posts_updated_at BEFORE UPDATE ON public.blog_posts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: cart_items cart_items_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER cart_items_updated_at BEFORE UPDATE ON public.cart_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: carts carts_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER carts_updated_at BEFORE UPDATE ON public.carts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: categories categories_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER categories_updated_at BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: collections collections_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER collections_updated_at BEFORE UPDATE ON public.collections FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: customers customers_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER customers_updated_at BEFORE UPDATE ON public.customers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: faq_items faq_items_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER faq_items_updated_at BEFORE UPDATE ON public.faq_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: orders orders_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER orders_updated_at BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: payment_channels payment_channels_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payment_channels_updated_at BEFORE UPDATE ON public.payment_channels FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: product_variants product_variants_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER product_variants_updated_at BEFORE UPDATE ON public.product_variants FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: products products_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER products_updated_at BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: profiles profiles_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: promotions promotions_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER promotions_updated_at BEFORE UPDATE ON public.promotions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: profiles trg_auto_promote_admin; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_auto_promote_admin BEFORE INSERT OR UPDATE OF email ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.auto_promote_admin();


--
-- Name: order_items trg_reduce_stock; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_reduce_stock AFTER INSERT ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.fn_reduce_stock_on_order();


--
-- Name: addresses addresses_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.addresses
    ADD CONSTRAINT addresses_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;


--
-- Name: audit_logs audit_logs_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: blog_posts blog_posts_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_posts
    ADD CONSTRAINT blog_posts_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: blog_posts blog_posts_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blog_posts
    ADD CONSTRAINT blog_posts_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.blog_categories(id) ON DELETE SET NULL;


--
-- Name: cart_items cart_items_cart_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT cart_items_cart_id_fkey FOREIGN KEY (cart_id) REFERENCES public.carts(id) ON DELETE CASCADE;


--
-- Name: cart_items cart_items_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT cart_items_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id) ON DELETE CASCADE;


--
-- Name: carts carts_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carts
    ADD CONSTRAINT carts_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE SET NULL;


--
-- Name: categories categories_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.categories(id) ON DELETE SET NULL;


--
-- Name: customers customers_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: email_logs email_logs_sent_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_logs
    ADD CONSTRAINT email_logs_sent_by_fkey FOREIGN KEY (sent_by) REFERENCES public.profiles(id);


--
-- Name: inventory_movements inventory_movements_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: inventory_movements inventory_movements_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id) ON DELETE CASCADE;


--
-- Name: notification_logs notification_logs_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_logs
    ADD CONSTRAINT notification_logs_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;


--
-- Name: order_items order_items_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: order_items order_items_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id) ON DELETE SET NULL;


--
-- Name: order_status_history order_status_history_changed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_status_history
    ADD CONSTRAINT order_status_history_changed_by_fkey FOREIGN KEY (changed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: order_status_history order_status_history_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_status_history
    ADD CONSTRAINT order_status_history_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: orders orders_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);


--
-- Name: orders orders_payment_channel_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_payment_channel_id_fkey FOREIGN KEY (payment_channel_id) REFERENCES public.payment_channels(id) ON DELETE SET NULL;


--
-- Name: orders orders_promotion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_promotion_id_fkey FOREIGN KEY (promotion_id) REFERENCES public.promotions(id) ON DELETE SET NULL;


--
-- Name: payment_submissions payment_submissions_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_submissions
    ADD CONSTRAINT payment_submissions_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: payment_submissions payment_submissions_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_submissions
    ADD CONSTRAINT payment_submissions_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: product_media product_media_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_media
    ADD CONSTRAINT product_media_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: product_media product_media_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_media
    ADD CONSTRAINT product_media_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id) ON DELETE CASCADE;


--
-- Name: product_variants product_variants_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_variants
    ADD CONSTRAINT product_variants_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: products products_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;


--
-- Name: products products_collaborator_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_collaborator_id_fkey FOREIGN KEY (collaborator_id) REFERENCES public.collaborators(id) ON DELETE SET NULL;


--
-- Name: products products_collection_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_collection_id_fkey FOREIGN KEY (collection_id) REFERENCES public.collections(id) ON DELETE SET NULL;


--
-- Name: profiles profiles_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: promotion_products promotion_products_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_products
    ADD CONSTRAINT promotion_products_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: promotion_products promotion_products_promotion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_products
    ADD CONSTRAINT promotion_products_promotion_id_fkey FOREIGN KEY (promotion_id) REFERENCES public.promotions(id) ON DELETE CASCADE;


--
-- Name: receipts receipts_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.receipts
    ADD CONSTRAINT receipts_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: receipts receipts_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.receipts
    ADD CONSTRAINT receipts_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: site_sections site_sections_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.site_sections
    ADD CONSTRAINT site_sections_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: staff_roles staff_roles_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_roles
    ADD CONSTRAINT staff_roles_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: staff_roles staff_roles_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_roles
    ADD CONSTRAINT staff_roles_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: stock_notifications stock_notifications_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_notifications
    ADD CONSTRAINT stock_notifications_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: stock_notifications stock_notifications_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_notifications
    ADD CONSTRAINT stock_notifications_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id) ON DELETE CASCADE;


--
-- Name: stock_notifications Authenticated select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated select" ON public.stock_notifications FOR SELECT USING (((auth.role() = 'authenticated'::text) OR (auth.role() = 'service_role'::text)));


--
-- Name: collaborators Collaborators are publicly readable; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Collaborators are publicly readable" ON public.collaborators FOR SELECT USING (true);


--
-- Name: stock_notifications Public insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Public insert" ON public.stock_notifications FOR INSERT WITH CHECK (true);


--
-- Name: stock_notifications Service update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Service update" ON public.stock_notifications FOR UPDATE USING ((auth.role() = 'service_role'::text));


--
-- Name: addresses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.addresses ENABLE ROW LEVEL SECURITY;

--
-- Name: promotion_products admin read promotion_products; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "admin read promotion_products" ON public.promotion_products FOR SELECT USING (true);


--
-- Name: profiles admin_all_profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY admin_all_profiles ON public.profiles USING (public.is_admin());


--
-- Name: audit_logs admin_audit_logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY admin_audit_logs ON public.audit_logs USING (public.is_admin());


--
-- Name: contact_messages admin_contact_messages; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY admin_contact_messages ON public.contact_messages USING (public.is_staff());


--
-- Name: inventory_movements admin_inventory; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY admin_inventory ON public.inventory_movements USING (public.is_staff());


--
-- Name: notification_logs admin_notification_logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY admin_notification_logs ON public.notification_logs USING (public.is_staff());


--
-- Name: order_status_history admin_order_status_history; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY admin_order_status_history ON public.order_status_history USING (public.is_staff());


--
-- Name: payment_channels admin_payment_channels; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY admin_payment_channels ON public.payment_channels USING (public.is_admin());


--
-- Name: promotions admin_promotions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY admin_promotions ON public.promotions USING (public.is_admin());


--
-- Name: staff_roles admin_staff_roles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY admin_staff_roles ON public.staff_roles USING (public.is_admin());


--
-- Name: categories admin_write_categories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY admin_write_categories ON public.categories USING (public.is_admin());


--
-- Name: collaborators admin_write_collaborators; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY admin_write_collaborators ON public.collaborators USING (public.is_admin()) WITH CHECK (public.is_admin());


--
-- Name: collections admin_write_collections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY admin_write_collections ON public.collections USING (public.is_admin());


--
-- Name: product_media admin_write_media; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY admin_write_media ON public.product_media USING (public.is_admin());


--
-- Name: products admin_write_products; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY admin_write_products ON public.products USING (public.is_admin());


--
-- Name: product_variants admin_write_variants; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY admin_write_variants ON public.product_variants USING (public.is_admin());


--
-- Name: promotions anon_read_active_promotions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY anon_read_active_promotions ON public.promotions FOR SELECT TO authenticated, anon USING ((is_active = true));


--
-- Name: audit_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: blog_categories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.blog_categories ENABLE ROW LEVEL SECURITY;

--
-- Name: blog_posts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;

--
-- Name: cart_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;

--
-- Name: carts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;

--
-- Name: categories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

--
-- Name: collaborators; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.collaborators ENABLE ROW LEVEL SECURITY;

--
-- Name: collections; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;

--
-- Name: contact_messages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;

--
-- Name: customers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

--
-- Name: email_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: faq_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.faq_items ENABLE ROW LEVEL SECURITY;

--
-- Name: customers guest_insert_customer; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY guest_insert_customer ON public.customers FOR INSERT WITH CHECK (((is_guest = true) AND (profile_id IS NULL)));


--
-- Name: inventory_movements; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;

--
-- Name: notification_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notification_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: order_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

--
-- Name: order_status_history; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;

--
-- Name: orders; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

--
-- Name: addresses own_addresses_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY own_addresses_all ON public.addresses USING ((customer_id IN ( SELECT customers.id
   FROM public.customers
  WHERE (customers.profile_id = auth.uid()))));


--
-- Name: customers own_customer_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY own_customer_read ON public.customers FOR SELECT USING ((profile_id = auth.uid()));


--
-- Name: customers own_customer_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY own_customer_update ON public.customers FOR UPDATE USING ((profile_id = auth.uid()));


--
-- Name: order_status_history own_order_history_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY own_order_history_read ON public.order_status_history FOR SELECT USING ((order_id IN ( SELECT orders.id
   FROM public.orders
  WHERE (orders.customer_id IN ( SELECT customers.id
           FROM public.customers
          WHERE (customers.profile_id = auth.uid()))))));


--
-- Name: order_items own_order_items_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY own_order_items_read ON public.order_items FOR SELECT USING ((order_id IN ( SELECT orders.id
   FROM public.orders
  WHERE (orders.customer_id IN ( SELECT customers.id
           FROM public.customers
          WHERE (customers.profile_id = auth.uid()))))));


--
-- Name: orders own_orders_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY own_orders_read ON public.orders FOR SELECT USING ((customer_id IN ( SELECT customers.id
   FROM public.customers
  WHERE (customers.profile_id = auth.uid()))));


--
-- Name: payment_submissions own_payment_submissions_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY own_payment_submissions_read ON public.payment_submissions FOR SELECT USING ((order_id IN ( SELECT orders.id
   FROM public.orders
  WHERE (orders.customer_id IN ( SELECT customers.id
           FROM public.customers
          WHERE (customers.profile_id = auth.uid()))))));


--
-- Name: profiles own_profile_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY own_profile_read ON public.profiles FOR SELECT USING ((id = auth.uid()));


--
-- Name: profiles own_profile_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY own_profile_update ON public.profiles FOR UPDATE USING ((id = auth.uid()));


--
-- Name: receipts own_receipts_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY own_receipts_read ON public.receipts FOR SELECT USING ((order_id IN ( SELECT orders.id
   FROM public.orders
  WHERE (orders.customer_id IN ( SELECT customers.id
           FROM public.customers
          WHERE (customers.profile_id = auth.uid()))))));


--
-- Name: payment_channels; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payment_channels ENABLE ROW LEVEL SECURITY;

--
-- Name: payment_submissions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payment_submissions ENABLE ROW LEVEL SECURITY;

--
-- Name: product_media; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.product_media ENABLE ROW LEVEL SECURITY;

--
-- Name: product_variants; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;

--
-- Name: products; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: promotion_products; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.promotion_products ENABLE ROW LEVEL SECURITY;

--
-- Name: promotions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;

--
-- Name: contact_messages public_insert_contact; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY public_insert_contact ON public.contact_messages FOR INSERT WITH CHECK (true);


--
-- Name: blog_categories public_read_blog_categories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY public_read_blog_categories ON public.blog_categories FOR SELECT USING (true);


--
-- Name: blog_posts public_read_blog_posts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY public_read_blog_posts ON public.blog_posts FOR SELECT USING ((is_published = true));


--
-- Name: categories public_read_categories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY public_read_categories ON public.categories FOR SELECT USING ((is_active = true));


--
-- Name: collections public_read_collections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY public_read_collections ON public.collections FOR SELECT USING ((is_active = true));


--
-- Name: faq_items public_read_faq; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY public_read_faq ON public.faq_items FOR SELECT USING ((is_active = true));


--
-- Name: product_media public_read_media; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY public_read_media ON public.product_media FOR SELECT USING (true);


--
-- Name: payment_channels public_read_payment_channels; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY public_read_payment_channels ON public.payment_channels FOR SELECT USING ((is_active = true));


--
-- Name: products public_read_products; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY public_read_products ON public.products FOR SELECT USING ((is_active = true));


--
-- Name: site_sections public_read_site_sections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY public_read_site_sections ON public.site_sections FOR SELECT USING ((is_active = true));


--
-- Name: product_variants public_read_variants; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY public_read_variants ON public.product_variants FOR SELECT USING ((is_active = true));


--
-- Name: subscribers public_subscribe_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY public_subscribe_insert ON public.subscribers FOR INSERT WITH CHECK (true);


--
-- Name: subscribers public_subscribe_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY public_subscribe_update ON public.subscribers FOR UPDATE USING (true) WITH CHECK (true);


--
-- Name: receipts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;

--
-- Name: site_sections; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.site_sections ENABLE ROW LEVEL SECURITY;

--
-- Name: cart_items staff_all_cart_items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_all_cart_items ON public.cart_items USING (public.is_staff()) WITH CHECK (public.is_staff());


--
-- Name: carts staff_all_carts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_all_carts ON public.carts USING (public.is_staff()) WITH CHECK (public.is_staff());


--
-- Name: customers staff_all_customers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_all_customers ON public.customers USING (public.is_staff());


--
-- Name: order_items staff_all_order_items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_all_order_items ON public.order_items USING (public.is_staff());


--
-- Name: orders staff_all_orders; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_all_orders ON public.orders USING (public.is_staff());


--
-- Name: payment_submissions staff_all_payment_submissions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_all_payment_submissions ON public.payment_submissions USING (public.is_staff());


--
-- Name: receipts staff_all_receipts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_all_receipts ON public.receipts USING (public.is_staff());


--
-- Name: stock_notifications staff_delete_stock_notifications; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_delete_stock_notifications ON public.stock_notifications FOR DELETE USING (public.is_staff());


--
-- Name: subscribers staff_delete_subscribers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_delete_subscribers ON public.subscribers FOR DELETE USING (public.is_staff());


--
-- Name: addresses staff_read_addresses; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_read_addresses ON public.addresses FOR SELECT USING (public.is_staff());


--
-- Name: email_logs staff_read_email_logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_read_email_logs ON public.email_logs FOR SELECT TO authenticated USING (public.is_staff());


--
-- Name: staff_roles staff_read_staff_roles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_read_staff_roles ON public.staff_roles FOR SELECT USING (public.is_staff());


--
-- Name: subscribers staff_read_subscribers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_read_subscribers ON public.subscribers FOR SELECT USING (public.is_staff());


--
-- Name: staff_roles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.staff_roles ENABLE ROW LEVEL SECURITY;

--
-- Name: blog_posts staff_write_blog; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_write_blog ON public.blog_posts USING (public.is_staff());


--
-- Name: blog_categories staff_write_blog_cats; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_write_blog_cats ON public.blog_categories USING (public.is_staff());


--
-- Name: faq_items staff_write_faq; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_write_faq ON public.faq_items USING (public.is_staff());


--
-- Name: promotion_products staff_write_promotion_products; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_write_promotion_products ON public.promotion_products USING (public.is_staff()) WITH CHECK (public.is_staff());


--
-- Name: site_sections staff_write_site_sections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY staff_write_site_sections ON public.site_sections USING (public.is_staff());


--
-- Name: stock_notifications; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.stock_notifications ENABLE ROW LEVEL SECURITY;

--
-- Name: subscribers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.subscribers ENABLE ROW LEVEL SECURITY;

--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: FUNCTION auto_promote_admin(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.auto_promote_admin() FROM PUBLIC;
GRANT ALL ON FUNCTION public.auto_promote_admin() TO service_role;


--
-- Name: FUNCTION cart_clear(p_cart_id uuid, p_session_token text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.cart_clear(p_cart_id uuid, p_session_token text) TO anon;
GRANT ALL ON FUNCTION public.cart_clear(p_cart_id uuid, p_session_token text) TO authenticated;
GRANT ALL ON FUNCTION public.cart_clear(p_cart_id uuid, p_session_token text) TO service_role;


--
-- Name: FUNCTION cart_get_items(p_cart_id uuid, p_session_token text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.cart_get_items(p_cart_id uuid, p_session_token text) TO anon;
GRANT ALL ON FUNCTION public.cart_get_items(p_cart_id uuid, p_session_token text) TO authenticated;
GRANT ALL ON FUNCTION public.cart_get_items(p_cart_id uuid, p_session_token text) TO service_role;


--
-- Name: FUNCTION cart_get_or_create(p_session_token text, p_customer_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.cart_get_or_create(p_session_token text, p_customer_id uuid) TO anon;
GRANT ALL ON FUNCTION public.cart_get_or_create(p_session_token text, p_customer_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.cart_get_or_create(p_session_token text, p_customer_id uuid) TO service_role;


--
-- Name: FUNCTION cart_merge_customer_cart(p_session_token text, p_customer_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.cart_merge_customer_cart(p_session_token text, p_customer_id uuid) TO anon;
GRANT ALL ON FUNCTION public.cart_merge_customer_cart(p_session_token text, p_customer_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.cart_merge_customer_cart(p_session_token text, p_customer_id uuid) TO service_role;


--
-- Name: FUNCTION cart_remove_item(p_item_id uuid, p_session_token text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.cart_remove_item(p_item_id uuid, p_session_token text) TO anon;
GRANT ALL ON FUNCTION public.cart_remove_item(p_item_id uuid, p_session_token text) TO authenticated;
GRANT ALL ON FUNCTION public.cart_remove_item(p_item_id uuid, p_session_token text) TO service_role;


--
-- Name: FUNCTION cart_update_item_qty(p_item_id uuid, p_session_token text, p_quantity integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.cart_update_item_qty(p_item_id uuid, p_session_token text, p_quantity integer) TO anon;
GRANT ALL ON FUNCTION public.cart_update_item_qty(p_item_id uuid, p_session_token text, p_quantity integer) TO authenticated;
GRANT ALL ON FUNCTION public.cart_update_item_qty(p_item_id uuid, p_session_token text, p_quantity integer) TO service_role;


--
-- Name: FUNCTION cart_upsert_item(p_cart_id uuid, p_session_token text, p_variant_id uuid, p_quantity integer, p_unit_price_cents integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.cart_upsert_item(p_cart_id uuid, p_session_token text, p_variant_id uuid, p_quantity integer, p_unit_price_cents integer) TO anon;
GRANT ALL ON FUNCTION public.cart_upsert_item(p_cart_id uuid, p_session_token text, p_variant_id uuid, p_quantity integer, p_unit_price_cents integer) TO authenticated;
GRANT ALL ON FUNCTION public.cart_upsert_item(p_cart_id uuid, p_session_token text, p_variant_id uuid, p_quantity integer, p_unit_price_cents integer) TO service_role;


--
-- Name: FUNCTION fn_reduce_stock_on_order(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.fn_reduce_stock_on_order() TO anon;
GRANT ALL ON FUNCTION public.fn_reduce_stock_on_order() TO authenticated;
GRANT ALL ON FUNCTION public.fn_reduce_stock_on_order() TO service_role;


--
-- Name: FUNCTION get_public_order(p_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_public_order(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_public_order(p_token text) TO anon;
GRANT ALL ON FUNCTION public.get_public_order(p_token text) TO authenticated;
GRANT ALL ON FUNCTION public.get_public_order(p_token text) TO service_role;


--
-- Name: FUNCTION handle_new_user(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
GRANT ALL ON FUNCTION public.handle_new_user() TO service_role;


--
-- Name: FUNCTION is_admin(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.is_admin() TO anon;
GRANT ALL ON FUNCTION public.is_admin() TO authenticated;
GRANT ALL ON FUNCTION public.is_admin() TO service_role;


--
-- Name: FUNCTION is_staff(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.is_staff() TO anon;
GRANT ALL ON FUNCTION public.is_staff() TO authenticated;
GRANT ALL ON FUNCTION public.is_staff() TO service_role;


--
-- Name: FUNCTION set_updated_at(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.set_updated_at() TO anon;
GRANT ALL ON FUNCTION public.set_updated_at() TO authenticated;
GRANT ALL ON FUNCTION public.set_updated_at() TO service_role;


--
-- Name: TABLE addresses; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.addresses TO anon;
GRANT ALL ON TABLE public.addresses TO authenticated;
GRANT ALL ON TABLE public.addresses TO service_role;


--
-- Name: TABLE audit_logs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.audit_logs TO anon;
GRANT ALL ON TABLE public.audit_logs TO authenticated;
GRANT ALL ON TABLE public.audit_logs TO service_role;


--
-- Name: TABLE blog_categories; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.blog_categories TO anon;
GRANT ALL ON TABLE public.blog_categories TO authenticated;
GRANT ALL ON TABLE public.blog_categories TO service_role;


--
-- Name: TABLE blog_posts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.blog_posts TO anon;
GRANT ALL ON TABLE public.blog_posts TO authenticated;
GRANT ALL ON TABLE public.blog_posts TO service_role;


--
-- Name: TABLE cart_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cart_items TO anon;
GRANT ALL ON TABLE public.cart_items TO authenticated;
GRANT ALL ON TABLE public.cart_items TO service_role;


--
-- Name: TABLE carts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.carts TO anon;
GRANT ALL ON TABLE public.carts TO authenticated;
GRANT ALL ON TABLE public.carts TO service_role;


--
-- Name: TABLE categories; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.categories TO anon;
GRANT ALL ON TABLE public.categories TO authenticated;
GRANT ALL ON TABLE public.categories TO service_role;


--
-- Name: TABLE collaborators; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.collaborators TO anon;
GRANT ALL ON TABLE public.collaborators TO authenticated;
GRANT ALL ON TABLE public.collaborators TO service_role;


--
-- Name: TABLE collections; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.collections TO anon;
GRANT ALL ON TABLE public.collections TO authenticated;
GRANT ALL ON TABLE public.collections TO service_role;


--
-- Name: TABLE contact_messages; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.contact_messages TO anon;
GRANT ALL ON TABLE public.contact_messages TO authenticated;
GRANT ALL ON TABLE public.contact_messages TO service_role;


--
-- Name: TABLE customers; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.customers TO anon;
GRANT ALL ON TABLE public.customers TO authenticated;
GRANT ALL ON TABLE public.customers TO service_role;


--
-- Name: TABLE email_logs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.email_logs TO anon;
GRANT ALL ON TABLE public.email_logs TO authenticated;
GRANT ALL ON TABLE public.email_logs TO service_role;


--
-- Name: TABLE faq_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.faq_items TO anon;
GRANT ALL ON TABLE public.faq_items TO authenticated;
GRANT ALL ON TABLE public.faq_items TO service_role;


--
-- Name: TABLE inventory_movements; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.inventory_movements TO anon;
GRANT ALL ON TABLE public.inventory_movements TO authenticated;
GRANT ALL ON TABLE public.inventory_movements TO service_role;


--
-- Name: TABLE notification_logs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.notification_logs TO anon;
GRANT ALL ON TABLE public.notification_logs TO authenticated;
GRANT ALL ON TABLE public.notification_logs TO service_role;


--
-- Name: TABLE order_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.order_items TO anon;
GRANT ALL ON TABLE public.order_items TO authenticated;
GRANT ALL ON TABLE public.order_items TO service_role;


--
-- Name: TABLE order_status_history; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.order_status_history TO anon;
GRANT ALL ON TABLE public.order_status_history TO authenticated;
GRANT ALL ON TABLE public.order_status_history TO service_role;


--
-- Name: TABLE orders; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.orders TO anon;
GRANT ALL ON TABLE public.orders TO authenticated;
GRANT ALL ON TABLE public.orders TO service_role;


--
-- Name: TABLE payment_channels; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.payment_channels TO anon;
GRANT ALL ON TABLE public.payment_channels TO authenticated;
GRANT ALL ON TABLE public.payment_channels TO service_role;


--
-- Name: TABLE payment_submissions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.payment_submissions TO anon;
GRANT ALL ON TABLE public.payment_submissions TO authenticated;
GRANT ALL ON TABLE public.payment_submissions TO service_role;


--
-- Name: TABLE product_media; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.product_media TO anon;
GRANT ALL ON TABLE public.product_media TO authenticated;
GRANT ALL ON TABLE public.product_media TO service_role;


--
-- Name: TABLE product_variants; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.product_variants TO anon;
GRANT ALL ON TABLE public.product_variants TO authenticated;
GRANT ALL ON TABLE public.product_variants TO service_role;


--
-- Name: TABLE products; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.products TO anon;
GRANT ALL ON TABLE public.products TO authenticated;
GRANT ALL ON TABLE public.products TO service_role;


--
-- Name: TABLE profiles; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.profiles TO anon;
GRANT ALL ON TABLE public.profiles TO authenticated;
GRANT ALL ON TABLE public.profiles TO service_role;


--
-- Name: TABLE promotions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.promotions TO anon;
GRANT ALL ON TABLE public.promotions TO authenticated;
GRANT ALL ON TABLE public.promotions TO service_role;


--
-- Name: TABLE promo_codes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.promo_codes TO anon;
GRANT ALL ON TABLE public.promo_codes TO authenticated;
GRANT ALL ON TABLE public.promo_codes TO service_role;


--
-- Name: TABLE promotion_products; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.promotion_products TO anon;
GRANT ALL ON TABLE public.promotion_products TO authenticated;
GRANT ALL ON TABLE public.promotion_products TO service_role;


--
-- Name: TABLE receipts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.receipts TO anon;
GRANT ALL ON TABLE public.receipts TO authenticated;
GRANT ALL ON TABLE public.receipts TO service_role;


--
-- Name: TABLE site_sections; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.site_sections TO anon;
GRANT ALL ON TABLE public.site_sections TO authenticated;
GRANT ALL ON TABLE public.site_sections TO service_role;


--
-- Name: TABLE staff_roles; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.staff_roles TO anon;
GRANT ALL ON TABLE public.staff_roles TO authenticated;
GRANT ALL ON TABLE public.staff_roles TO service_role;


--
-- Name: TABLE stock_notifications; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.stock_notifications TO anon;
GRANT ALL ON TABLE public.stock_notifications TO authenticated;
GRANT ALL ON TABLE public.stock_notifications TO service_role;


--
-- Name: TABLE subscribers; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.subscribers TO anon;
GRANT ALL ON TABLE public.subscribers TO authenticated;
GRANT ALL ON TABLE public.subscribers TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--

\unrestrict yLYnyDENhoUcqyxyAdOW51fcMozWxdCnJKULu30cZnjYAeEpihXapalYc8R4wVK

