-- ============================================================================
-- UPCYCLE — 20a: status baru untuk verifikasi pembayaran pesanan produk.
--
-- Nilai enum dipisah ke migrasi sendiri agar aman dijalankan di Supabase SQL
-- Editor: PostgreSQL tidak mengizinkan nilai enum baru dipakai pada transaksi
-- yang sama saat nilai tersebut ditambahkan.
--
-- Jalankan file ini LEBIH DULU, lalu 20261114000300_marketplace_payment_flow.sql.
-- ============================================================================

alter type public.product_order_status
  add value if not exists 'menunggu_verifikasi' after 'menunggu_pembayaran';

notify pgrst, 'reload schema';
