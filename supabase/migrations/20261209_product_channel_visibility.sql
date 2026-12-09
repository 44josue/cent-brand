-- Per-channel product visibility: an admin decides whether a product shows on
-- the Shop, on The Rack, on both, or nowhere (is_active = false keeps it in the
-- system but hidden). Existing products keep showing on both.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS show_in_shop boolean DEFAULT true NOT NULL,
  ADD COLUMN IF NOT EXISTS show_on_rack boolean DEFAULT true NOT NULL;

COMMENT ON COLUMN public.products.show_in_shop IS 'Listed on the Shop (grid, home carousel, search, related products).';
COMMENT ON COLUMN public.products.show_on_rack IS 'Hung on The Rack.';
