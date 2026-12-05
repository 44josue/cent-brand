-- Objects outside the public schema that the site depends on.
-- Generated from the live project; pair with schema.sql.

-- ── auth.users triggers (profile creation / admin auto-promote) ──
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- ── storage.objects policies ──
CREATE POLICY admin_all_storage ON storage.objects AS PERMISSIVE FOR ALL TO public USING (is_admin());
CREATE POLICY anon_upload_payment_proofs ON storage.objects AS PERMISSIVE FOR INSERT TO anon, authenticated WITH CHECK ((bucket_id = 'payment-proofs'::text));
CREATE POLICY "auth delete cms images" ON storage.objects AS PERMISSIVE FOR DELETE TO public USING (((bucket_id = 'cms-images'::text) AND (auth.role() = 'authenticated'::text)));
CREATE POLICY "auth delete product images" ON storage.objects AS PERMISSIVE FOR DELETE TO public USING (((bucket_id = 'product-images'::text) AND (auth.role() = 'authenticated'::text)));
CREATE POLICY "auth upload cms images" ON storage.objects AS PERMISSIVE FOR INSERT TO public WITH CHECK (((bucket_id = 'cms-images'::text) AND (auth.role() = 'authenticated'::text)));
CREATE POLICY "auth upload product images" ON storage.objects AS PERMISSIVE FOR INSERT TO public WITH CHECK (((bucket_id = 'product-images'::text) AND (auth.role() = 'authenticated'::text)));
CREATE POLICY customer_read_own_receipt ON storage.objects AS PERMISSIVE FOR SELECT TO public USING (((bucket_id = 'receipts'::text) AND is_staff()));
CREATE POLICY customer_upload_payment_proof ON storage.objects AS PERMISSIVE FOR INSERT TO public WITH CHECK (((bucket_id = 'payment-proofs'::text) AND (auth.role() = 'authenticated'::text)));
CREATE POLICY "public read cms images" ON storage.objects AS PERMISSIVE FOR SELECT TO public USING ((bucket_id = 'cms-images'::text));
CREATE POLICY "public read product images" ON storage.objects AS PERMISSIVE FOR SELECT TO public USING ((bucket_id = 'product-images'::text));
CREATE POLICY public_read_blog_covers ON storage.objects AS PERMISSIVE FOR SELECT TO public USING ((bucket_id = 'blog-covers'::text));
CREATE POLICY public_read_brand_assets ON storage.objects AS PERMISSIVE FOR SELECT TO public USING ((bucket_id = 'brand-assets'::text));
CREATE POLICY public_read_product_media ON storage.objects AS PERMISSIVE FOR SELECT TO public USING ((bucket_id = 'product-media'::text));
CREATE POLICY staff_read_payment_proofs ON storage.objects AS PERMISSIVE FOR SELECT TO public USING (((bucket_id = 'payment-proofs'::text) AND is_staff()));
CREATE POLICY staff_read_receipts_storage ON storage.objects AS PERMISSIVE FOR SELECT TO public USING (((bucket_id = 'receipts'::text) AND is_staff()));
CREATE POLICY staff_write_receipts ON storage.objects AS PERMISSIVE FOR INSERT TO public WITH CHECK (((bucket_id = 'receipts'::text) AND is_staff()));
CREATE POLICY staff_write_receipts_storage ON storage.objects AS PERMISSIVE FOR INSERT TO public WITH CHECK (((bucket_id = 'receipts'::text) AND is_staff()));
