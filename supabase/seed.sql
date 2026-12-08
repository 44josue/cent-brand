--
-- PostgreSQL database dump
--

\restrict xSmlOeVgdPF7qrjMNooFASNCX4whUvghVtruU7f4kbdvdELp74S7jFa9Ie9b2EO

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
-- Data for Name: blog_categories; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: blog_posts; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: categories; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.categories (id, name, slug, description, parent_id, image_url, sort_order, is_active, created_at, updated_at) VALUES ('b5a31653-ff1d-4bb1-b3f0-0ed5aeaa298d', 'T-Shirt', 't-shirt', NULL, NULL, NULL, 1, true, '2026-08-08 11:50:06.154865+00', '2026-08-08 11:50:06.154865+00');
INSERT INTO public.categories (id, name, slug, description, parent_id, image_url, sort_order, is_active, created_at, updated_at) VALUES ('a6863a3c-73e7-427b-87df-9765e4b7b73a', 'Shirt', 'shirt', NULL, NULL, NULL, 2, true, '2026-08-08 11:50:06.154865+00', '2026-08-08 11:50:06.154865+00');
INSERT INTO public.categories (id, name, slug, description, parent_id, image_url, sort_order, is_active, created_at, updated_at) VALUES ('b0ddfd44-a9dd-4611-b200-816482013c53', 'Hoodie', 'hoodie', NULL, NULL, NULL, 3, true, '2026-08-08 11:50:06.154865+00', '2026-08-08 11:50:06.154865+00');
INSERT INTO public.categories (id, name, slug, description, parent_id, image_url, sort_order, is_active, created_at, updated_at) VALUES ('b464979a-87dc-4bc3-a963-fb4f635f7c52', 'Sweatshirt', 'sweatshirt', NULL, NULL, NULL, 4, true, '2026-08-08 11:50:06.154865+00', '2026-08-08 11:50:06.154865+00');
INSERT INTO public.categories (id, name, slug, description, parent_id, image_url, sort_order, is_active, created_at, updated_at) VALUES ('cc7f8e1e-cf46-4fa1-89a3-09e598a738ac', 'Pants', 'pants', NULL, NULL, NULL, 5, true, '2026-08-08 11:50:06.154865+00', '2026-08-08 11:50:06.154865+00');
INSERT INTO public.categories (id, name, slug, description, parent_id, image_url, sort_order, is_active, created_at, updated_at) VALUES ('7ae06a38-9903-407a-9580-7b70a59709d6', 'Shorts', 'shorts', NULL, NULL, NULL, 6, true, '2026-08-08 11:50:06.154865+00', '2026-08-08 11:50:06.154865+00');
INSERT INTO public.categories (id, name, slug, description, parent_id, image_url, sort_order, is_active, created_at, updated_at) VALUES ('b1541797-f819-49ce-aa98-ae14dd780440', 'Jacket', 'jacket', NULL, NULL, NULL, 7, true, '2026-08-08 11:50:06.154865+00', '2026-08-08 11:50:06.154865+00');
INSERT INTO public.categories (id, name, slug, description, parent_id, image_url, sort_order, is_active, created_at, updated_at) VALUES ('0d6a86f6-c603-4b66-bb44-823e1c94295f', 'Shoes', 'shoes', NULL, NULL, NULL, 8, true, '2026-08-08 11:50:06.154865+00', '2026-08-08 11:50:06.154865+00');
INSERT INTO public.categories (id, name, slug, description, parent_id, image_url, sort_order, is_active, created_at, updated_at) VALUES ('9bd1c9f6-2aaa-4319-bcb9-a34da64e623d', 'Cap', 'cap', NULL, NULL, NULL, 9, true, '2026-08-08 11:50:06.154865+00', '2026-08-08 11:50:06.154865+00');
INSERT INTO public.categories (id, name, slug, description, parent_id, image_url, sort_order, is_active, created_at, updated_at) VALUES ('6fb40dd5-5644-40cb-bf5a-85fb0a3b06a0', 'Accessories', 'accessories', NULL, NULL, NULL, 10, true, '2026-08-08 11:50:06.154865+00', '2026-08-08 11:50:06.154865+00');


--
-- Data for Name: collaborators; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: collections; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.collections (id, name, slug, description, image_url, is_active, sort_order, created_at, updated_at) VALUES ('946df1d4-c726-468e-b822-8df29499b2c6', 'Prynce Africa', 'prynce-africa', 'Wear what you stand for.', NULL, true, 0, '2026-08-08 12:33:54.522834+00', '2026-08-08 12:33:54.522834+00');


--
-- Data for Name: faq_items; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: payment_channels; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.payment_channels (id, name, number, logo_url, instructions, is_active, sort_order, created_at, updated_at) VALUES ('21325563-9d99-4a5a-b4bc-ae3c6254665b', 'MTN MoMo', '0794084321', NULL, 'Send to 0794084321 · Include order number as reference', true, 1, '2026-08-08 11:51:24.515236+00', '2026-08-10 09:51:28.809883+00');
INSERT INTO public.payment_channels (id, name, number, logo_url, instructions, is_active, sort_order, created_at, updated_at) VALUES ('fb433dd8-daf3-4238-b3d4-8d6f15e13388', 'Bank Transfer', 'TBD', NULL, 'Account details: [bank name, account number, account name]', false, 3, '2026-08-08 11:51:24.515236+00', '2026-08-12 09:04:56.181685+00');
INSERT INTO public.payment_channels (id, name, number, logo_url, instructions, is_active, sort_order, created_at, updated_at) VALUES ('18821b80-90f9-477b-a704-ba9c998e425e', 'Airtel Money', '0794084321', NULL, 'Send to 0794084321 · Include order number as reference', false, 2, '2026-08-08 11:51:24.515236+00', '2026-08-12 09:04:56.181685+00');


--
-- Data for Name: products; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.products (id, name, slug, description, category_id, collection_id, is_featured, is_active, surface, meta_title, meta_description, created_at, updated_at, collaborator_id) VALUES ('83f1b9c5-060d-452f-aa08-3073fcb413e8', 'Bow Cent Tee', 'Bow', '', 'b5a31653-ff1d-4bb1-b3f0-0ed5aeaa298d', NULL, true, true, 'both', NULL, NULL, '2026-08-08 12:40:31.897265+00', '2026-10-03 14:29:07.473411+00', NULL);
INSERT INTO public.products (id, name, slug, description, category_id, collection_id, is_featured, is_active, surface, meta_title, meta_description, created_at, updated_at, collaborator_id) VALUES ('8c6ed0f5-7c5b-4b5b-9c91-1ea7ea4afd81', 'Cent Bow Tee 2', 'cent-bow-tee-2', '', 'b5a31653-ff1d-4bb1-b3f0-0ed5aeaa298d', NULL, false, true, 'both', NULL, NULL, '2026-10-05 08:59:42.666458+00', '2026-10-06 08:48:03.303744+00', NULL);
INSERT INTO public.products (id, name, slug, description, category_id, collection_id, is_featured, is_active, surface, meta_title, meta_description, created_at, updated_at, collaborator_id) VALUES ('fd935aa5-5828-462d-b72b-bcc6f3906be1', 'After Hours', 'after-hours', '', 'b464979a-87dc-4bc3-a963-fb4f635f7c52', NULL, true, true, 'both', NULL, NULL, '2026-08-08 13:10:29.964741+00', '2026-10-23 17:20:36.921186+00', NULL);


--
-- Data for Name: product_variants; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('ed084b28-8436-4d9c-b401-ef85abaa4e0b', '83f1b9c5-060d-452f-aa08-3073fcb413e8', 'S', 'White', NULL, 2000000, 9, true, '2026-08-08 12:43:02.368986+00', '2026-10-03 14:09:34.251409+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('3bf23b96-3d1b-4f95-8612-19f3d620cbd5', '83f1b9c5-060d-452f-aa08-3073fcb413e8', 'L', 'White', NULL, 2000000, 10, true, '2026-10-03 14:10:41.919336+00', '2026-10-03 14:10:41.919336+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('940c506c-700e-4cc8-9b5f-2493d145b6df', '83f1b9c5-060d-452f-aa08-3073fcb413e8', 'XL', 'White', NULL, 2000000, 10, true, '2026-10-03 14:11:14.635235+00', '2026-10-03 14:11:14.635235+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('51df6e1c-4961-48fe-a54d-7d9146bac5ab', '83f1b9c5-060d-452f-aa08-3073fcb413e8', 'XXL', 'White', NULL, 2000000, 10, true, '2026-10-03 14:11:44.836744+00', '2026-10-03 14:11:44.836744+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('7c29e1e2-5250-47a4-a954-8c20146ea127', 'fd935aa5-5828-462d-b72b-bcc6f3906be1', 'S', 'White', NULL, 2600000, 10, true, '2026-08-08 13:12:38.07202+00', '2026-10-03 14:16:01.135987+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('ae7cc3d8-5344-4ee4-897b-1f09a3a91495', 'fd935aa5-5828-462d-b72b-bcc6f3906be1', 'M', 'White', NULL, 2500000, 10, true, '2026-10-03 14:03:28.76198+00', '2026-10-03 14:16:02.464933+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('4e84c28a-6e93-4611-951e-372f2e330b8b', 'fd935aa5-5828-462d-b72b-bcc6f3906be1', 'L', 'White', NULL, 2500000, 10, true, '2026-10-03 14:03:30.317724+00', '2026-10-03 14:16:03.706364+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('37a12d5d-5000-4ff7-b63e-698015c630b0', 'fd935aa5-5828-462d-b72b-bcc6f3906be1', 'XL', 'White', NULL, 2500000, 10, true, '2026-10-03 14:03:31.949634+00', '2026-10-03 14:16:06.38474+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('0dee07c2-99e4-451a-87dd-2c2cfb9c217d', 'fd935aa5-5828-462d-b72b-bcc6f3906be1', 'XXL', 'White', NULL, 2500000, 10, true, '2026-10-03 14:03:33.881172+00', '2026-10-03 14:16:08.244332+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('db378cfa-18dc-40f5-9527-f81284041b0e', '83f1b9c5-060d-452f-aa08-3073fcb413e8', 'M', 'White', NULL, 2000000, 10, true, '2026-10-03 14:10:06.920941+00', '2026-10-03 14:29:01.023718+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('632fb8c3-0ad1-4827-98a8-f92f37035cd9', '8c6ed0f5-7c5b-4b5b-9c91-1ea7ea4afd81', 'XXL', 'White', NULL, 2000000, 10, true, '2026-10-06 08:44:45.717882+00', '2026-10-06 08:45:49.287193+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('77130182-d184-46ee-9727-63a271bbb341', '8c6ed0f5-7c5b-4b5b-9c91-1ea7ea4afd81', 'XL', 'White', NULL, 2000000, 10, true, '2026-10-06 08:44:24.626547+00', '2026-10-06 08:45:50.590402+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('3a85951d-7bb8-4db4-922a-21b37147cd7e', '8c6ed0f5-7c5b-4b5b-9c91-1ea7ea4afd81', 'L', 'White', NULL, 2000000, 10, true, '2026-10-06 08:44:00.429352+00', '2026-10-06 08:45:52.323733+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('6c033181-2b01-4485-b49a-2f8ebe315151', '8c6ed0f5-7c5b-4b5b-9c91-1ea7ea4afd81', 'M', 'White', NULL, 2000000, 10, true, '2026-10-06 08:43:35.219156+00', '2026-10-06 08:45:54.223277+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('ab92759f-00f6-4e25-9ca3-8f9e8c9e8834', '8c6ed0f5-7c5b-4b5b-9c91-1ea7ea4afd81', 'S', 'White', NULL, 2000000, 9, true, '2026-10-06 08:43:07.860508+00', '2026-10-06 08:52:30.17122+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('f5c81db2-634d-479b-a869-bc7b87796c0c', 'fd935aa5-5828-462d-b72b-bcc6f3906be1', 'XXL', 'Cream', NULL, 2500000, 61, true, '2026-10-23 12:46:22.944796+00', '2026-10-23 17:20:28.516505+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('ed8d168b-699d-4a82-8d24-90464c2700fd', 'fd935aa5-5828-462d-b72b-bcc6f3906be1', 'XL', 'Cream', NULL, 2500000, 10, true, '2026-10-23 12:46:24.994989+00', '2026-10-23 17:20:30.021151+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('d2c22867-68d9-4ac0-bcf0-6ddcdd85258c', 'fd935aa5-5828-462d-b72b-bcc6f3906be1', 'L', 'Cream', NULL, 2500000, 10, true, '2026-10-23 12:46:28.245506+00', '2026-10-23 17:20:31.448977+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('e612832d-c31c-4d16-a557-e69a66815188', 'fd935aa5-5828-462d-b72b-bcc6f3906be1', 'M', 'Cream', NULL, 2500000, 10, true, '2026-10-23 12:46:30.680889+00', '2026-10-23 17:20:32.978706+00');
INSERT INTO public.product_variants (id, product_id, size, color, sku, price_cents, stock, is_active, created_at, updated_at) VALUES ('6c42ac35-4166-4dee-9d70-6de3772bfb4b', 'fd935aa5-5828-462d-b72b-bcc6f3906be1', 'S', 'Cream', NULL, 2500000, 10, true, '2026-10-23 12:46:34.654033+00', '2026-10-23 17:20:34.274236+00');


--
-- Data for Name: product_media; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.product_media (id, product_id, url, alt, sort_order, is_primary, created_at, variant_id) VALUES ('1f29204c-3e11-4817-a1c4-c9b96ccf2c8b', 'fd935aa5-5828-462d-b72b-bcc6f3906be1', 'https://tgkikvzyxvtdvaukutju.supabase.co/storage/v1/object/public/product-images/products/fd935aa5-5828-462d-b72b-bcc6f3906be1/images/1786194665047.jpeg', NULL, 99, false, '2026-08-08 13:11:08.14266+00', NULL);
INSERT INTO public.product_media (id, product_id, url, alt, sort_order, is_primary, created_at, variant_id) VALUES ('84218c81-6e37-40ba-8754-ad3038e1f700', '83f1b9c5-060d-452f-aa08-3073fcb413e8', 'https://tgkikvzyxvtdvaukutju.supabase.co/storage/v1/object/public/product-images/products/83f1b9c5-060d-452f-aa08-3073fcb413e8/images/1791037620204.jpeg', NULL, 99, true, '2026-10-03 14:27:01.232037+00', NULL);
INSERT INTO public.product_media (id, product_id, url, alt, sort_order, is_primary, created_at, variant_id) VALUES ('43fd3dcf-469c-4921-b7ba-3471a473c3bf', '83f1b9c5-060d-452f-aa08-3073fcb413e8', 'https://tgkikvzyxvtdvaukutju.supabase.co/storage/v1/object/public/product-images/products/83f1b9c5-060d-452f-aa08-3073fcb413e8/images/1791037628917.jpeg', NULL, 99, false, '2026-10-03 14:27:10.069049+00', NULL);
INSERT INTO public.product_media (id, product_id, url, alt, sort_order, is_primary, created_at, variant_id) VALUES ('0df6ac2d-7532-48e0-960c-7abc3a3183b3', '8c6ed0f5-7c5b-4b5b-9c91-1ea7ea4afd81', 'https://tgkikvzyxvtdvaukutju.supabase.co/storage/v1/object/public/product-images/products/8c6ed0f5-7c5b-4b5b-9c91-1ea7ea4afd81/images/1791276045410.png', NULL, 99, false, '2026-10-06 08:40:46.253745+00', NULL);
INSERT INTO public.product_media (id, product_id, url, alt, sort_order, is_primary, created_at, variant_id) VALUES ('6defaf36-d594-49c6-b237-ca21a23a2d36', '8c6ed0f5-7c5b-4b5b-9c91-1ea7ea4afd81', 'https://tgkikvzyxvtdvaukutju.supabase.co/storage/v1/object/public/product-images/products/8c6ed0f5-7c5b-4b5b-9c91-1ea7ea4afd81/images/1791276062536.png', NULL, 99, false, '2026-10-06 08:41:03.952891+00', NULL);


--
-- Data for Name: promotions; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.promotions (id, code, description, discount_type, discount_value, min_order_cents, max_uses, uses_count, valid_from, valid_until, is_active, created_at, updated_at, scope, apply_to_page) VALUES ('1706fff0-f96f-4f6b-8f35-710c471adc13', 'SUMMER25', 'Summer sale - 25% off', 'percentage', 25, 3, 50, 0, '2026-05-25 09:50:00+00', '2026-05-28 09:50:00+00', true, '2026-05-24 06:50:52.119851+00', '2026-05-24 06:50:52.119851+00', 'specific_products', 'all');
INSERT INTO public.promotions (id, code, description, discount_type, discount_value, min_order_cents, max_uses, uses_count, valid_from, valid_until, is_active, created_at, updated_at, scope, apply_to_page) VALUES ('9a5f0a26-3b9b-43cd-87cf-34e88b2eba74', 'QATEST10', 'QA test promo, 10 percent off', 'percentage', 10, 0, NULL, 0, '2026-07-18 09:23:59.37+00', NULL, true, '2026-07-18 09:24:00.21068+00', '2026-07-18 09:24:00.21068+00', 'site_wide', 'all');
INSERT INTO public.promotions (id, code, description, discount_type, discount_value, min_order_cents, max_uses, uses_count, valid_from, valid_until, is_active, created_at, updated_at, scope, apply_to_page) VALUES ('acfdaa93-8c32-4552-a34c-44462cb80a3e', 'FAS', '78%OFF', 'percentage', 78, 0, 1, 0, '2026-07-18 17:04:00+00', '2026-07-20 17:04:00+00', true, '2026-07-18 15:04:59.89926+00', '2026-07-18 15:04:59.89926+00', 'specific_products', 'shop');


--
-- Data for Name: promotion_products; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: site_sections; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.site_sections (id, key, surface, title, body, data, is_active, updated_by, updated_at) VALUES ('426844fe-072b-4e0f-be9f-e66fbc0b1dc1', 'home_hero', 'web', 'Every Cent Matters', 'Premium streetwear crafted in Rwanda. Built for those who move with purpose.', NULL, true, NULL, '2026-05-22 10:04:06.808516+00');
INSERT INTO public.site_sections (id, key, surface, title, body, data, is_active, updated_by, updated_at) VALUES ('27d3b11c-494e-47e9-892c-a192e8ef95c6', 'home_hero', 'mobile', 'Every Cent Matters', 'Premium streetwear. Built for purpose.', NULL, true, NULL, '2026-05-22 10:04:06.808516+00');
INSERT INTO public.site_sections (id, key, surface, title, body, data, is_active, updated_by, updated_at) VALUES ('c9458e81-e4f3-4379-b8c3-1ad77cf42bcf', 'footer_tagline', 'web', NULL, 'Premium streetwear crafted in Rwanda.', NULL, true, NULL, '2026-05-22 10:04:06.808516+00');
INSERT INTO public.site_sections (id, key, surface, title, body, data, is_active, updated_by, updated_at) VALUES ('05cf1088-5ac0-4199-aaf5-411712af7a4e', 'contact_info', 'both', NULL, '{"email":"info@cent.rw","phone":"+250 788 123 456","whatsapp":"","location":"Kigali, Rwanda","instagram":"https://www.instagram.com/cen.t_brand/","tiktok":""}', NULL, true, NULL, '2026-05-23 22:38:32.610456+00');
INSERT INTO public.site_sections (id, key, surface, title, body, data, is_active, updated_by, updated_at) VALUES ('c0835561-b234-4bc4-8b9e-74bc341e0ddd', 'about_story', 'both', 'Our Story', 'CENT was born from the belief that every cent of effort, every cent of craft, and every cent of community matters.', NULL, true, NULL, '2026-05-22 10:04:06.808516+00');
INSERT INTO public.site_sections (id, key, surface, title, body, data, is_active, updated_by, updated_at) VALUES ('76bf90cf-7627-4918-864c-cbd41755fdf5', 'cms_media_library', 'both', 'CMS media library', '{"images":[{"id":"801d8190-5964-428d-9ed0-247e9f46b367","url":"https://tgkikvzyxvtdvaukutju.supabase.co/storage/v1/object/public/cms-images/1786879034909-aw9g9w.jpg","storage_path":"1786879034909-aw9g9w.jpg","is_live":true,"section_key":"about_mission"},{"id":"f7675c39-985d-434a-971a-e6e8058c9c3c","url":"https://tgkikvzyxvtdvaukutju.supabase.co/storage/v1/object/public/cms-images/1787078093216-v8yeqq.jpg","storage_path":"1787078093216-v8yeqq.jpg","is_live":true,"section_key":"about_story"},{"id":"359422b1-4c10-4468-8235-8cd57c297825","url":"https://tgkikvzyxvtdvaukutju.supabase.co/storage/v1/object/public/cms-images/1787078876289-3vtlbs.jpg","storage_path":"1787078876289-3vtlbs.jpg","is_live":true,"section_key":"every_cent_matters"}]}', NULL, true, NULL, '2026-05-29 14:01:45.438406+00');


--
-- Data for Name: buckets; Type: TABLE DATA; Schema: storage; Owner: -
--

INSERT INTO storage.buckets (id, name, owner, created_at, updated_at, public, avif_autodetection, file_size_limit, allowed_mime_types, owner_id, type, versioning_status, lifecycle_configuration, lifecycle_configuration_generation) VALUES ('product-media', 'product-media', NULL, '2026-05-22 10:03:22.561991+00', '2026-05-22 10:03:22.561991+00', true, false, NULL, NULL, NULL, 'STANDARD', 'DISABLED', NULL, NULL);
INSERT INTO storage.buckets (id, name, owner, created_at, updated_at, public, avif_autodetection, file_size_limit, allowed_mime_types, owner_id, type, versioning_status, lifecycle_configuration, lifecycle_configuration_generation) VALUES ('receipts', 'receipts', NULL, '2026-05-22 10:03:22.561991+00', '2026-05-22 10:03:22.561991+00', false, false, NULL, NULL, NULL, 'STANDARD', 'DISABLED', NULL, NULL);
INSERT INTO storage.buckets (id, name, owner, created_at, updated_at, public, avif_autodetection, file_size_limit, allowed_mime_types, owner_id, type, versioning_status, lifecycle_configuration, lifecycle_configuration_generation) VALUES ('blog-covers', 'blog-covers', NULL, '2026-05-22 10:03:22.561991+00', '2026-05-22 10:03:22.561991+00', true, false, NULL, NULL, NULL, 'STANDARD', 'DISABLED', NULL, NULL);
INSERT INTO storage.buckets (id, name, owner, created_at, updated_at, public, avif_autodetection, file_size_limit, allowed_mime_types, owner_id, type, versioning_status, lifecycle_configuration, lifecycle_configuration_generation) VALUES ('brand-assets', 'brand-assets', NULL, '2026-05-22 10:03:22.561991+00', '2026-05-22 10:03:22.561991+00', true, false, NULL, NULL, NULL, 'STANDARD', 'DISABLED', NULL, NULL);
INSERT INTO storage.buckets (id, name, owner, created_at, updated_at, public, avif_autodetection, file_size_limit, allowed_mime_types, owner_id, type, versioning_status, lifecycle_configuration, lifecycle_configuration_generation) VALUES ('product-images', 'product-images', NULL, '2026-05-24 06:01:05.774205+00', '2026-05-24 06:01:05.774205+00', true, false, 52428800, '{image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime}', NULL, 'STANDARD', 'DISABLED', NULL, NULL);
INSERT INTO storage.buckets (id, name, owner, created_at, updated_at, public, avif_autodetection, file_size_limit, allowed_mime_types, owner_id, type, versioning_status, lifecycle_configuration, lifecycle_configuration_generation) VALUES ('cms-images', 'cms-images', NULL, '2026-05-29 14:01:07.862748+00', '2026-05-29 14:01:07.862748+00', true, false, NULL, NULL, NULL, 'STANDARD', 'DISABLED', NULL, NULL);
INSERT INTO storage.buckets (id, name, owner, created_at, updated_at, public, avif_autodetection, file_size_limit, allowed_mime_types, owner_id, type, versioning_status, lifecycle_configuration, lifecycle_configuration_generation) VALUES ('payment-proofs', 'payment-proofs', NULL, '2026-05-22 10:03:22.561991+00', '2026-05-22 10:03:22.561991+00', false, false, NULL, NULL, NULL, 'STANDARD', 'DISABLED', NULL, NULL);


--
-- PostgreSQL database dump complete
--

\unrestrict xSmlOeVgdPF7qrjMNooFASNCX4whUvghVtruU7f4kbdvdELp74S7jFa9Ie9b2EO

