-- ============================================================================
-- UPCYCLE — 20b: alur pembayaran pesanan marketplace.
--
-- Perubahan utama:
-- 1. Penjual menyimpan rekening penerimaan (pribadi atau organisasi).
-- 2. Metode bayar dipilih saat checkout: transfer bank atau tunai/COD.
-- 3. Transfer wajib unggah bukti, lalu diverifikasi penjual sebelum "Dibayar".
-- 4. Tunai dibayar saat serah terima; kas organisasi dicatat saat pesanan
--    selesai, bukan saat warga menekan tombol bayar.
-- 5. Rekening penjual hanya dapat dibaca pembeli pada pesanan transfernya
--    melalui RPC SECURITY DEFINER.
--
-- Jalankan 20261114000200_marketplace_payment_status.sql LEBIH DULU.
-- File ini idempoten dan aman dijalankan berulang.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Rekening penerimaan penjual.
--    Penjual warga memakai user_id; penjual industri memakai org_id sehingga
--    semua staf organisasi memakai rekening yang sama.
-- ----------------------------------------------------------------------------
create table if not exists public.payout_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  org_id uuid references public.organizations(id) on delete cascade,
  bank_nama text not null check (length(btrim(bank_nama)) > 0),
  nomor_rekening text not null check (nomor_rekening ~ '^[0-9]{6,30}$'),
  atas_nama text not null check (length(btrim(atas_nama)) > 0),
  aktif boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payout_accounts_single_owner check (
    (user_id is not null and org_id is null)
    or (user_id is null and org_id is not null)
  )
);

create unique index if not exists payout_accounts_user_key
  on public.payout_accounts(user_id)
  where user_id is not null;

create unique index if not exists payout_accounts_org_key
  on public.payout_accounts(org_id)
  where org_id is not null;

drop trigger if exists payout_accounts_set_updated_at on public.payout_accounts;
create trigger payout_accounts_set_updated_at
before update on public.payout_accounts
for each row execute function public.set_updated_at();

alter table public.payout_accounts enable row level security;

drop policy if exists "payout_accounts_select_own" on public.payout_accounts;
create policy "payout_accounts_select_own"
on public.payout_accounts for select
to authenticated
using (
  public.is_admin()
  or user_id = auth.uid()
  or (org_id is not null and org_id = public.get_my_org_id())
);

drop policy if exists "payout_accounts_insert_own" on public.payout_accounts;
create policy "payout_accounts_insert_own"
on public.payout_accounts for insert
to authenticated
with check (
  public.is_admin()
  or user_id = auth.uid()
  or (org_id is not null and org_id = public.get_my_org_id())
);

drop policy if exists "payout_accounts_update_own" on public.payout_accounts;
create policy "payout_accounts_update_own"
on public.payout_accounts for update
to authenticated
using (
  public.is_admin()
  or user_id = auth.uid()
  or (org_id is not null and org_id = public.get_my_org_id())
)
with check (
  public.is_admin()
  or user_id = auth.uid()
  or (org_id is not null and org_id = public.get_my_org_id())
);

drop policy if exists "payout_accounts_delete_own" on public.payout_accounts;
create policy "payout_accounts_delete_own"
on public.payout_accounts for delete
to authenticated
using (
  public.is_admin()
  or user_id = auth.uid()
  or (org_id is not null and org_id = public.get_my_org_id())
);

revoke all on table public.payout_accounts from anon, authenticated;
grant select, insert, update, delete on table public.payout_accounts to authenticated;

-- Helper internal: hanya menyisakan digit nomor rekening.
create or replace function public.normalize_bank_account(p_nomor text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(coalesce(p_nomor, ''), '[^0-9]', '', 'g')
$$;

revoke all on function public.normalize_bank_account(text)
  from public, anon, authenticated;

-- Simpan rekening milik sendiri. Organisasi dipilih otomatis dari profil.
create or replace function public.save_payout_account(
  p_bank_nama text,
  p_nomor_rekening text,
  p_atas_nama text
)
returns public.payout_accounts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := public.get_my_role();
  v_user uuid := auth.uid();
  v_org uuid := public.get_my_org_id();
  v_bank text := nullif(btrim(p_bank_nama), '');
  v_nomor text := public.normalize_bank_account(p_nomor_rekening);
  v_atas text := nullif(btrim(p_atas_nama), '');
  v_row public.payout_accounts%rowtype;
begin
  if v_user is null then
    raise exception 'Harus login terlebih dahulu.';
  end if;

  if v_role not in (
    'warga'::public.app_role,
    'industri'::public.app_role
  ) then
    raise exception 'Hanya akun penjual yang dapat menyimpan rekening penerimaan.';
  end if;

  if v_bank is null or length(v_bank) < 2 then
    raise exception 'Nama bank wajib diisi minimal 2 karakter.';
  end if;

  if v_nomor !~ '^[0-9]{6,30}$' then
    raise exception 'Nomor rekening harus 6–30 digit angka.';
  end if;

  if v_atas is null or length(v_atas) < 2 then
    raise exception 'Nama pemilik rekening wajib diisi.';
  end if;

  if v_org is not null then
    insert into public.payout_accounts (
      org_id, bank_nama, nomor_rekening, atas_nama, aktif
    ) values (
      v_org, v_bank, v_nomor, v_atas, true
    )
    on conflict (org_id) where org_id is not null do update
    set bank_nama = excluded.bank_nama,
        nomor_rekening = excluded.nomor_rekening,
        atas_nama = excluded.atas_nama,
        aktif = true
    returning * into v_row;
  else
    insert into public.payout_accounts (
      user_id, bank_nama, nomor_rekening, atas_nama, aktif
    ) values (
      v_user, v_bank, v_nomor, v_atas, true
    )
    on conflict (user_id) where user_id is not null do update
    set bank_nama = excluded.bank_nama,
        nomor_rekening = excluded.nomor_rekening,
        atas_nama = excluded.atas_nama,
        aktif = true
    returning * into v_row;
  end if;

  return v_row;
end;
$$;

-- Rekening milik pengguna yang sedang login.
create or replace function public.get_my_payout_account()
returns public.payout_accounts
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid := public.get_my_org_id();
  v_row public.payout_accounts%rowtype;
begin
  if v_org is not null then
    select * into v_row
    from public.payout_accounts pa
    where pa.org_id = v_org
      and pa.aktif
    limit 1;
  else
    select * into v_row
    from public.payout_accounts pa
    where pa.user_id = auth.uid()
      and pa.aktif
    limit 1;
  end if;

  if not found then
    return null;
  end if;

  return v_row;
end;
$$;

-- Cek ringan untuk checkout: apakah penjual sudah punya rekening aktif.
create or replace function public.seller_payout_available(
  p_penjual_id uuid,
  p_org_id uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.payout_accounts pa
    where pa.aktif
      and (
        (p_org_id is not null and pa.org_id = p_org_id)
        or (p_org_id is null and pa.user_id = p_penjual_id)
      )
  )
$$;

-- Rekening untuk satu pesanan. Hanya pembeli pesanan tersebut, penjualnya,
-- staf organisasi penjual, atau admin yang boleh membaca.
create or replace function public.get_order_payout_account(p_order_id uuid)
returns public.payout_accounts
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_order public.product_orders%rowtype;
  v_row public.payout_accounts%rowtype;
  v_is_buyer boolean;
  v_is_seller boolean;
begin
  select * into v_order
  from public.product_orders
  where id = p_order_id;

  if not found then
    raise exception 'Pesanan tidak ditemukan.';
  end if;

  v_is_buyer := v_order.pembeli_id = auth.uid();
  v_is_seller := v_order.penjual_id = auth.uid()
    or (
      v_order.penjual_org_id is not null
      and v_order.penjual_org_id = public.get_my_org_id()
    );

  if not (v_is_buyer or v_is_seller or public.is_admin()) then
    raise exception 'Anda tidak berhak melihat rekening pesanan ini.';
  end if;

  if v_is_buyer
     and not v_is_seller
     and not public.is_admin()
     and (
       v_order.metode_bayar is distinct from 'transfer'::public.payment_method
       or v_order.status = 'dibatalkan'::public.product_order_status
     ) then
    raise exception 'Rekening penjual hanya tersedia untuk pesanan transfer yang aktif.';
  end if;

  if v_order.penjual_org_id is not null then
    select * into v_row
    from public.payout_accounts pa
    where pa.org_id = v_order.penjual_org_id
      and pa.aktif
    limit 1;
  else
    select * into v_row
    from public.payout_accounts pa
    where pa.user_id = v_order.penjual_id
      and pa.aktif
    limit 1;
  end if;

  if not found then
    return null;
  end if;

  return v_row;
end;
$$;

revoke all on function public.save_payout_account(text, text, text)
  from public, anon, authenticated;
revoke all on function public.get_my_payout_account()
  from public, anon, authenticated;
revoke all on function public.seller_payout_available(uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.get_order_payout_account(uuid)
  from public, anon, authenticated;

grant execute on function public.save_payout_account(text, text, text)
  to authenticated;
grant execute on function public.get_my_payout_account()
  to authenticated;
grant execute on function public.seller_payout_available(uuid, uuid)
  to authenticated;
grant execute on function public.get_order_payout_account(uuid)
  to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Kolom bukti & verifikasi pembayaran pesanan.
-- ----------------------------------------------------------------------------
alter table public.product_orders
  add column if not exists bukti_bayar_url text,
  add column if not exists bukti_bayar_at timestamptz,
  add column if not exists pembayaran_diverifikasi_at timestamptz,
  add column if not exists pembayaran_ditolak_at timestamptz,
  add column if not exists alasan_bayar_ditolak text;

comment on column public.product_orders.bukti_bayar_url is
  'Path storage bukti transfer yang diunggah pembeli.';
comment on column public.product_orders.pembayaran_diverifikasi_at is
  'Waktu penjual memverifikasi pembayaran transfer.';
comment on column public.product_orders.pembayaran_ditolak_at is
  'Waktu penjual menolak bukti pembayaran.';
comment on column public.product_orders.alasan_bayar_ditolak is
  'Alasan penjual menolak bukti pembayaran.';

-- Pesanan lama yang belum dibayar belum punya metode bayar. Defaultkan ke tunai
-- agar tetap bisa dikirim dan diselesaikan tanpa bergantung rekening penjual.
update public.product_orders
set metode_bayar = 'tunai'::public.payment_method
where metode_bayar is null
  and status = 'menunggu_pembayaran'::public.product_order_status;

-- ----------------------------------------------------------------------------
-- 3. Checkout: metode bayar wajib dipilih. Transfer hanya tersedia bila
--    penjual sudah menyimpan rekening.
-- ----------------------------------------------------------------------------
drop function if exists public.create_product_order(jsonb, text, text, text);

create or replace function public.create_product_order(
  p_items jsonb,
  p_nomor_wa text,
  p_alamat text,
  p_catatan text default null,
  p_metode public.payment_method default null
)
returns public.product_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := public.get_my_role();
  v_item jsonb;
  v_product public.products%rowtype;
  v_seller public.profiles%rowtype;
  v_order public.product_orders%rowtype;
  v_qty integer;
  v_count integer := 0;
  v_subtotal integer;
  v_total bigint := 0;
  v_seller_id uuid;
  v_nomor_wa text := nullif(btrim(p_nomor_wa), '');
  v_alamat text := nullif(btrim(p_alamat), '');
  v_catatan text := nullif(btrim(p_catatan), '');
begin
  if v_role is distinct from 'warga'::public.app_role then
    raise exception 'Hanya warga yang dapat membuat pesanan produk.';
  end if;

  if p_metode is null then
    raise exception 'Pilih metode pembayaran: transfer bank atau tunai.';
  end if;

  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'Minimal satu produk wajib dipilih.';
  end if;

  if v_nomor_wa is null
     or v_nomor_wa !~ '^(\+62|62|0)8[1-9][0-9]{6,10}$' then
    raise exception 'Nomor WhatsApp tidak valid.';
  end if;

  if v_alamat is null or length(v_alamat) < 5 then
    raise exception 'Alamat pengiriman wajib diisi.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as e(item)
    group by e.item ->> 'product_id'
    having count(*) > 1
  ) then
    raise exception 'Produk tidak boleh duplikat dalam satu pesanan.';
  end if;

  -- Validasi dan kunci seluruh produk sebelum pesanan dibuat.
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Format item pesanan tidak valid.';
    end if;

    begin
      v_qty := nullif(btrim(v_item ->> 'jumlah'), '')::integer;
    exception when others then
      raise exception 'Jumlah produk tidak valid.';
    end;

    if v_qty is null or v_qty <= 0 then
      raise exception 'Jumlah produk harus lebih dari 0.';
    end if;

    select * into v_product
    from public.products p
    where p.id = nullif(btrim(v_item ->> 'product_id'), '')::uuid
    for update;

    if not found then
      raise exception 'Produk tidak ditemukan.';
    end if;

    if v_product.status <> 'aktif'::public.product_status then
      raise exception 'Produk % sudah tidak aktif.', v_product.nama;
    end if;

    if v_product.stok < v_qty then
      raise exception 'Stok % hanya tersisa %.', v_product.nama, v_product.stok;
    end if;

    if v_product.penjual_id = auth.uid() then
      raise exception 'Anda tidak dapat membeli produk sendiri.';
    end if;

    if v_count = 0 then
      v_seller_id := v_product.penjual_id;
    elsif v_product.penjual_id <> v_seller_id then
      raise exception 'Satu pesanan hanya dapat berisi produk dari satu penjual.';
    end if;

    v_subtotal := v_product.harga * v_qty;
    if v_subtotal <= 0 then
      raise exception 'Subtotal produk harus lebih dari 0.';
    end if;

    v_total := v_total + v_subtotal::bigint;
    v_count := v_count + 1;
  end loop;

  if v_total > 2147483647 then
    raise exception 'Total pesanan terlalu besar.';
  end if;

  select * into v_seller
  from public.profiles p
  where p.id = v_seller_id;

  if not found or v_seller.role not in (
    'warga'::public.app_role,
    'industri'::public.app_role
  ) then
    raise exception 'Penjual produk tidak valid.';
  end if;

  if v_seller.role = 'industri'::public.app_role and (
    v_seller.org_id is null
    or not exists (
      select 1
      from public.organizations o
      where o.id = v_seller.org_id
        and o.status = 'verified'::public.verification_status
    )
  ) then
    raise exception 'Organisasi penjual belum terverifikasi.';
  end if;

  if p_metode = 'transfer'::public.payment_method
     and not public.seller_payout_available(v_seller.id, v_seller.org_id) then
    raise exception 'Penjual belum mengisi rekening penerimaan. Pilih tunai/bayar di tempat atau hubungi penjual.';
  end if;

  insert into public.product_orders (
    nomor, pembeli_id, penjual_id, penjual_org_id, status,
    subtotal, total, metode_bayar, nomor_wa, alamat, catatan
  ) values (
    'PRD-' || to_char(now() at time zone 'Asia/Jakarta', 'YYMMDD-HH24MISS') || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4)),
    auth.uid(),
    v_seller.id,
    v_seller.org_id,
    'menunggu_pembayaran'::public.product_order_status,
    v_total::integer,
    v_total::integer,
    p_metode,
    v_nomor_wa,
    v_alamat,
    v_catatan
  )
  returning * into v_order;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'jumlah')::integer;

    select * into v_product
    from public.products p
    where p.id = (v_item ->> 'product_id')::uuid;

    v_subtotal := v_product.harga * v_qty;

    insert into public.product_order_items (
      order_id, product_id, nama_produk, harga_satuan, jumlah, subtotal,
      kondisi_produk
    ) values (
      v_order.id, v_product.id, v_product.nama, v_product.harga, v_qty,
      v_subtotal, v_product.kondisi
    );

    update public.products
    set stok = stok - v_qty
    where id = v_product.id;
  end loop;

  if v_seller.org_id is not null then
    perform public.notify_org_staff(
      v_seller.org_id,
      'Pesanan produk baru',
      format(
        'Pesanan %s dari %s menunggu %s.',
        v_order.nomor,
        (select p.nama from public.profiles p where p.id = auth.uid()),
        case when p_metode = 'transfer'::public.payment_method
          then 'pembayaran transfer'
          else 'pembayaran tunai saat serah terima'
        end
      ),
      'produk',
      '/industri/produk?tab=pesanan'
    );
  else
    perform public.notify_user(
      v_seller.id,
      'Pesanan produk baru',
      format(
        'Pesanan %s dari %s menunggu %s.',
        v_order.nomor,
        (select p.nama from public.profiles p where p.id = auth.uid()),
        case when p_metode = 'transfer'::public.payment_method
          then 'pembayaran transfer'
          else 'pembayaran tunai saat serah terima'
        end
      ),
      'produk',
      '/warga/produk?tab=pesanan'
    );
  end if;

  return v_order;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Transfer: pembeli mengunggah bukti, status masuk menunggu verifikasi.
--    RPC lama pay_product_order dihapus agar tidak bisa menandai "dibayar"
--    tanpa bukti dan verifikasi penjual.
-- ----------------------------------------------------------------------------
drop function if exists public.pay_product_order(uuid, public.payment_method);

create or replace function public.submit_product_payment_proof(
  p_order_id uuid,
  p_path text
)
returns public.product_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.product_orders%rowtype;
  v_path text := nullif(btrim(p_path), '');
begin
  select * into v_order
  from public.product_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Pesanan tidak ditemukan.';
  end if;

  if v_order.pembeli_id <> auth.uid() then
    raise exception 'Pesanan ini bukan milik Anda.';
  end if;

  if v_order.status <> 'menunggu_pembayaran'::public.product_order_status then
    raise exception 'Pesanan ini tidak menunggu pembayaran transfer.';
  end if;

  if v_order.metode_bayar is distinct from 'transfer'::public.payment_method then
    raise exception 'Pesanan tunai dibayar saat barang diterima.';
  end if;

  if v_path is null
     or left(v_path, length(p_order_id::text) + 1) <> p_order_id::text || '/'
  then
    raise exception 'Unggah bukti transfer terlebih dahulu.';
  end if;

  update public.product_orders
  set status = 'menunggu_verifikasi'::public.product_order_status,
      bukti_bayar_url = v_path,
      bukti_bayar_at = now(),
      pembayaran_ditolak_at = null,
      alasan_bayar_ditolak = null
  where id = p_order_id
  returning * into v_order;

  if v_order.penjual_org_id is not null then
    perform public.notify_org_staff(
      v_order.penjual_org_id,
      'Bukti transfer menunggu verifikasi',
      format(
        'Warga mengunggah bukti transfer untuk pesanan %s sebesar Rp%s. Periksa mutasi lalu verifikasi.',
        v_order.nomor,
        trim(to_char(v_order.total, 'FM999G999G999'))
      ),
      'produk',
      '/industri/produk?tab=pesanan'
    );
  else
    perform public.notify_user(
      v_order.penjual_id,
      'Bukti transfer menunggu verifikasi',
      format(
        'Warga mengunggah bukti transfer untuk pesanan %s sebesar Rp%s. Periksa mutasi lalu verifikasi.',
        v_order.nomor,
        trim(to_char(v_order.total, 'FM999G999G999'))
      ),
      'produk',
      '/warga/produk?tab=pesanan'
    );
  end if;

  return v_order;
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Penjual memverifikasi atau menolak bukti transfer. Kas organisasi baru
--    dicatat saat pembayaran benar-benar diverifikasi.
-- ----------------------------------------------------------------------------
create or replace function public.verify_product_payment(
  p_order_id uuid,
  p_terima boolean,
  p_alasan text default null
)
returns public.product_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.product_orders%rowtype;
  v_alasan text := nullif(btrim(p_alasan), '');
begin
  select * into v_order
  from public.product_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Pesanan tidak ditemukan.';
  end if;

  if not (
    v_order.penjual_id = auth.uid()
    or (
      v_order.penjual_org_id is not null
      and v_order.penjual_org_id = public.get_my_org_id()
    )
  ) then
    raise exception 'Pesanan ini bukan milik Anda.';
  end if;

  if v_order.status <> 'menunggu_verifikasi'::public.product_order_status then
    raise exception 'Pesanan ini tidak menunggu verifikasi pembayaran.';
  end if;

  if p_terima is null then
    raise exception 'Pilih terima atau tolak bukti pembayaran.';
  end if;

  if not p_terima and v_alasan is null then
    raise exception 'Tuliskan alasan bukti pembayaran ditolak.';
  end if;

  if p_terima then
    update public.product_orders
    set status = 'dibayar'::public.product_order_status,
        dibayar_at = coalesce(dibayar_at, now()),
        pembayaran_diverifikasi_at = now(),
        pembayaran_ditolak_at = null,
        alasan_bayar_ditolak = null
    where id = p_order_id
    returning * into v_order;

    if v_order.penjual_org_id is not null
       and not exists (
         select 1
         from public.ledger_entries l
         where l.ref_type = 'product_order'
           and l.ref_id = v_order.id
           and l.kategori = 'penjualan_produk'
       ) then
      insert into public.ledger_entries (
        org_id, arah, kategori, jumlah, ref_type, ref_id, keterangan, dicatat_oleh
      ) values (
        v_order.penjual_org_id,
        'masuk'::public.ledger_direction,
        'penjualan_produk',
        v_order.total,
        'product_order',
        v_order.id,
        format('Penjualan produk %s', v_order.nomor),
        auth.uid()
      );
    end if;

    perform public.notify_user(
      v_order.pembeli_id,
      'Pembayaran diverifikasi',
      format(
        'Pembayaran pesanan %s sudah diterima penjual. Barang akan segera disiapkan.',
        v_order.nomor
      ),
      'produk',
      '/warga/pesanan'
    );
  else
    update public.product_orders
    set status = 'menunggu_pembayaran'::public.product_order_status,
        pembayaran_diverifikasi_at = null,
        pembayaran_ditolak_at = now(),
        alasan_bayar_ditolak = v_alasan
    where id = p_order_id
    returning * into v_order;

    perform public.notify_user(
      v_order.pembeli_id,
      'Bukti pembayaran belum diterima',
      format(
        'Penjual belum menerima pembayaran pesanan %s. Alasan: %s. Periksa kembali lalu unggah bukti baru.',
        v_order.nomor,
        v_alasan
      ),
      'produk',
      '/warga/pesanan'
    );
  end if;

  return v_order;
end;
$$;

revoke all on function public.submit_product_payment_proof(uuid, text)
  from public, anon, authenticated;
revoke all on function public.verify_product_payment(uuid, boolean, text)
  from public, anon, authenticated;

grant execute on function public.submit_product_payment_proof(uuid, text)
  to authenticated;
grant execute on function public.verify_product_payment(uuid, boolean, text)
  to authenticated;

-- ----------------------------------------------------------------------------
-- 6. Pembatalan: bukti transfer yang sedang diverifikasi harus diselesaikan
--    terlebih dahulu, agar uang warga tidak menggantung.
-- ----------------------------------------------------------------------------
create or replace function public.cancel_product_order(p_order_id uuid)
returns public.product_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.product_orders%rowtype;
  v_item record;
  v_is_buyer boolean;
  v_is_seller boolean;
  v_was_paid boolean;
  v_seller_role public.app_role;
begin
  select * into v_order
  from public.product_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Pesanan tidak ditemukan.';
  end if;

  v_is_buyer := v_order.pembeli_id = auth.uid();
  v_is_seller := v_order.penjual_id = auth.uid()
    or (
      v_order.penjual_org_id is not null
      and v_order.penjual_org_id = public.get_my_org_id()
    );

  if not (v_is_buyer or v_is_seller) then
    raise exception 'Anda tidak berhak membatalkan pesanan ini.';
  end if;

  if v_order.status = 'dibatalkan'::public.product_order_status then
    raise exception 'Pesanan sudah dibatalkan.';
  end if;

  if v_order.status in (
    'dikirim'::public.product_order_status,
    'selesai'::public.product_order_status
  ) then
    raise exception 'Pesanan yang sudah dikirim tidak dapat dibatalkan.';
  end if;

  if v_order.status = 'menunggu_verifikasi'::public.product_order_status then
    raise exception 'Verifikasi bukti pembayaran terlebih dahulu sebelum membatalkan pesanan.';
  end if;

  if v_order.status = 'dibayar'::public.product_order_status
     and not v_is_seller then
    raise exception 'Pesanan yang sudah dibayar hanya dapat dibatalkan penjual.';
  end if;

  v_was_paid := v_order.status = 'dibayar'::public.product_order_status;

  for v_item in
    select product_id, jumlah
    from public.product_order_items
    where order_id = p_order_id
  loop
    update public.products
    set stok = stok + v_item.jumlah
    where id = v_item.product_id;
  end loop;

  if v_was_paid
     and v_order.penjual_org_id is not null
     and not exists (
       select 1
       from public.ledger_entries l
       where l.ref_type = 'product_order_cancel'
         and l.ref_id = v_order.id
         and l.kategori = 'koreksi'
     ) then
    insert into public.ledger_entries (
      org_id, arah, kategori, jumlah, ref_type, ref_id, keterangan, dicatat_oleh
    ) values (
      v_order.penjual_org_id,
      'keluar'::public.ledger_direction,
      'koreksi',
      v_order.total,
      'product_order_cancel',
      v_order.id,
      format('Pembatalan pesanan produk %s', v_order.nomor),
      auth.uid()
    );
  end if;

  update public.product_orders
  set status = 'dibatalkan'::public.product_order_status
  where id = p_order_id
  returning * into v_order;

  select p.role into v_seller_role
  from public.profiles p
  where p.id = v_order.penjual_id;

  perform public.notify_user(
    case when v_is_seller then v_order.pembeli_id else v_order.penjual_id end,
    'Pesanan produk dibatalkan',
    format(
      'Pesanan %s dibatalkan oleh %s. Stok telah dikembalikan.',
      v_order.nomor,
      case when v_is_seller then 'penjual' else 'warga' end
    ),
    'produk',
    case
      when v_is_seller then '/warga/pesanan'
      when v_seller_role = 'industri'::public.app_role
        then '/industri/produk?tab=pesanan'
      else '/warga/produk?tab=pesanan'
    end
  );

  return v_order;
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. Pengiriman: transfer harus sudah dibayar; tunai boleh dikirim lebih dulu.
-- ----------------------------------------------------------------------------
create or replace function public.ship_product_order(p_order_id uuid)
returns public.product_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.product_orders%rowtype;
  v_tunai boolean;
begin
  select * into v_order
  from public.product_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Pesanan tidak ditemukan.';
  end if;

  if not (
    v_order.penjual_id = auth.uid()
    or (
      v_order.penjual_org_id is not null
      and v_order.penjual_org_id = public.get_my_org_id()
    )
  ) then
    raise exception 'Pesanan ini bukan milik organisasi Anda.';
  end if;

  v_tunai := v_order.metode_bayar = 'tunai'::public.payment_method;

  if v_order.status <> 'dibayar'::public.product_order_status
     and not (
       v_order.status = 'menunggu_pembayaran'::public.product_order_status
       and v_tunai
     ) then
    raise exception 'Pesanan transfer harus dibayar terlebih dahulu. Pesanan tunai dapat dikirim tanpa prabayar.';
  end if;

  update public.product_orders
  set status = 'dikirim'::public.product_order_status
  where id = p_order_id
  returning * into v_order;

  perform public.notify_user(
    v_order.pembeli_id,
    'Pesanan produk dikirim',
    case when v_tunai
      then format(
        'Pesanan %s sedang dikirim. Siapkan pembayaran tunai saat barang diterima, lalu konfirmasi di aplikasi.',
        v_order.nomor
      )
      else format(
        'Pesanan %s sedang dikirim. Konfirmasi setelah barang diterima.',
        v_order.nomor
      )
    end,
    'produk',
    '/warga/pesanan'
  );

  return v_order;
end;
$$;

-- ----------------------------------------------------------------------------
-- 8. Penyelesaian: untuk tunai, pembayaran dicatat saat warga mengonfirmasi
--    barang diterima. Untuk transfer, kas sudah dicatat saat verifikasi.
-- ----------------------------------------------------------------------------
create or replace function public.complete_product_order(p_order_id uuid)
returns public.product_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.product_orders%rowtype;
  v_seller_role public.app_role;
  v_tunai boolean;
begin
  select * into v_order
  from public.product_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Pesanan tidak ditemukan.';
  end if;

  if v_order.pembeli_id <> auth.uid() then
    raise exception 'Pesanan ini bukan milik Anda.';
  end if;

  if v_order.status <> 'dikirim'::public.product_order_status then
    raise exception 'Pesanan belum dikirim oleh penjual.';
  end if;

  v_tunai := v_order.metode_bayar = 'tunai'::public.payment_method;

  update public.product_orders
  set status = 'selesai'::public.product_order_status,
      selesai_at = now(),
      dibayar_at = case
        when v_tunai then coalesce(dibayar_at, now())
        else dibayar_at
      end
  where id = p_order_id
  returning * into v_order;

  if v_tunai
     and v_order.penjual_org_id is not null
     and not exists (
       select 1
       from public.ledger_entries l
       where l.ref_type = 'product_order'
         and l.ref_id = v_order.id
         and l.kategori = 'penjualan_produk'
     ) then
    insert into public.ledger_entries (
      org_id, arah, kategori, jumlah, ref_type, ref_id, keterangan, dicatat_oleh
    ) values (
      v_order.penjual_org_id,
      'masuk'::public.ledger_direction,
      'penjualan_produk',
      v_order.total,
      'product_order',
      v_order.id,
      format('Penjualan produk %s (tunai)', v_order.nomor),
      auth.uid()
    );
  end if;

  select p.role into v_seller_role
  from public.profiles p
  where p.id = v_order.penjual_id;

  perform public.notify_user(
    v_order.penjual_id,
    'Pesanan produk selesai',
    case when v_tunai
      then format(
        'Warga telah menerima pesanan %s dan membayar tunai. Kas penjualan sudah dicatat.',
        v_order.nomor
      )
      else format(
        'Warga telah mengonfirmasi pesanan %s selesai.',
        v_order.nomor
      )
    end,
    'produk',
    case
      when v_seller_role = 'industri'::public.app_role
        then '/industri/produk?tab=pesanan'
      else '/warga/produk?tab=pesanan'
    end
  );

  return v_order;
end;
$$;

revoke all on function public.create_product_order(
  jsonb, text, text, text, public.payment_method
) from public, anon, authenticated;
revoke all on function public.cancel_product_order(uuid)
  from public, anon, authenticated;
revoke all on function public.ship_product_order(uuid)
  from public, anon, authenticated;
revoke all on function public.complete_product_order(uuid)
  from public, anon, authenticated;

grant execute on function public.create_product_order(
  jsonb, text, text, text, public.payment_method
) to authenticated;
grant execute on function public.cancel_product_order(uuid)
  to authenticated;
grant execute on function public.ship_product_order(uuid)
  to authenticated;
grant execute on function public.complete_product_order(uuid)
  to authenticated;

-- ----------------------------------------------------------------------------
-- 9. Storage bukti transfer pesanan. Path: {order_id}/{berkas}
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'order-payment-proofs',
  'order-payment-proofs',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "order_payment_proofs_select" on storage.objects;
create policy "order_payment_proofs_select"
on storage.objects for select
to authenticated
using (
  bucket_id = 'order-payment-proofs'
  and exists (
    select 1
    from public.product_orders po
    where po.id::text = (storage.foldername(name))[1]
      and (
        po.pembeli_id = auth.uid()
        or po.penjual_id = auth.uid()
        or (
          po.penjual_org_id is not null
          and po.penjual_org_id = public.get_my_org_id()
        )
        or public.is_admin()
      )
  )
);

drop policy if exists "order_payment_proofs_insert" on storage.objects;
create policy "order_payment_proofs_insert"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'order-payment-proofs'
  and exists (
    select 1
    from public.product_orders po
    where po.id::text = (storage.foldername(name))[1]
      and po.pembeli_id = auth.uid()
  )
);

drop policy if exists "order_payment_proofs_delete" on storage.objects;
create policy "order_payment_proofs_delete"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'order-payment-proofs'
  and exists (
    select 1
    from public.product_orders po
    where po.id::text = (storage.foldername(name))[1]
      and (
        po.pembeli_id = auth.uid()
        or po.penjual_id = auth.uid()
        or (
          po.penjual_org_id is not null
          and po.penjual_org_id = public.get_my_org_id()
        )
        or public.is_admin()
      )
  )
);

notify pgrst, 'reload schema';
