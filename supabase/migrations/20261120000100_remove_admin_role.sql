-- ============================================================================
-- UPCYCLE — 21: hapus peran admin dari alur aplikasi.
--
-- Keputusan:
-- - Pendaftaran mandiri selalu menjadi warga.
-- - Akun BSU/BSI disiapkan manual lewat database oleh petugas BSI.
-- - Fitur admin dibagi: BSU mengelola master jenis sampah; BSI mengelola
--   verifikasi organisasi dan pengguna.
-- - Nilai enum 'admin' tetap ada agar tipe enum tidak perlu dibangun ulang,
--   tetapi baris profil tidak boleh memakainya lagi (check constraint).
-- - public.is_admin() dipertahankan namanya karena masih dipakai banyak policy
--   lama, tetapi sekarang berarti "petugas BSI".
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Konversi profil admin lama menjadi warga. verified_by pada organizations
--    merujuk auth.users, bukan profiles, sehingga riwayat verifikasi tetap ada.
-- ----------------------------------------------------------------------------
drop trigger if exists profiles_validate_role_org on public.profiles;

update public.profiles
set role = 'warga',
    org_id = null
where role = 'admin'::public.app_role;

-- ----------------------------------------------------------------------------
-- 2. Blokir nilai admin untuk profil baru maupun perubahan berikutnya.
-- ----------------------------------------------------------------------------
alter table public.profiles
  drop constraint if exists profiles_role_not_admin;

alter table public.profiles
  add constraint profiles_role_not_admin
  check (role <> 'admin'::public.app_role);

-- ----------------------------------------------------------------------------
-- 3. Validasi peran: admin ditolak dengan pesan yang jelas; warga tanpa
--    organisasi; bsu/bsi/industri wajib terhubung ke organisasi yang cocok.
-- ----------------------------------------------------------------------------
create or replace function public.validate_profile_role_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_type public.org_type;
begin
  if new.role = 'admin'::public.app_role then
    raise exception 'Peran admin sudah dihapus. Gunakan warga, bsu, bsi, atau industri.';
  end if;

  if new.role in ('bsu', 'bsi', 'industri') then
    if new.org_id is null then
      raise exception 'Peran % wajib terhubung ke organisasi.', new.role;
    end if;

    select o.tipe into v_org_type
    from public.organizations o
    where o.id = new.org_id;

    if v_org_type is null then
      raise exception 'Organisasi tidak ditemukan.';
    end if;

    if (new.role = 'bsu' and v_org_type <> 'bsu')
       or (new.role = 'bsi' and v_org_type <> 'bsi')
       or (new.role = 'industri' and v_org_type <> 'industri') then
      raise exception 'Peran % tidak cocok dengan tipe organisasi %.', new.role, v_org_type;
    end if;
  elsif new.org_id is not null then
    raise exception 'Peran warga tidak boleh terhubung ke organisasi usaha.';
  end if;

  return new;
end;
$$;

create trigger profiles_validate_role_org
before insert or update on public.profiles
for each row execute function public.validate_profile_role_org();

-- ----------------------------------------------------------------------------
-- 4. Registrasi mandiri selalu warga. Metadata klien tidak menentukan peran.
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nama text;
begin
  v_nama := nullif(btrim(new.raw_user_meta_data ->> 'nama'), '');
  if v_nama is null then
    v_nama := split_part(coalesce(new.email, 'Pengguna'), '@', 1);
  end if;

  insert into public.profiles (id, nama, role)
  values (new.id, v_nama, 'warga'::public.app_role)
  on conflict (id) do nothing;

  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Helper lama is_admin() sekarang berarti petugas BSI. Nama dipertahankan
--    agar policy yang dibuat migrasi sebelumnya tetap berlaku.
-- ----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.role = 'bsi'::public.app_role from public.profiles p where p.id = auth.uid()),
    false
  )
$$;

create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'ID profil tidak dapat diubah.';
  end if;

  -- auth.uid() null = migrasi/service SQL; jalur aplikasi selalu punya uid.
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Peran hanya dapat diubah oleh petugas BSI.';
    end if;
    if new.org_id is distinct from old.org_id then
      raise exception 'Keanggotaan organisasi hanya dapat diubah oleh petugas BSI.';
    end if;
  end if;

  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Policy pengelolaan profil dan organisasi kini milik BSI.
-- ----------------------------------------------------------------------------
drop policy if exists profiles_update_admin on public.profiles;
create policy profiles_update_bsi
on public.profiles for update
to authenticated
using (public.is_admin())
with check (public.is_admin());

drop policy if exists organizations_insert_admin on public.organizations;
create policy organizations_insert_bsi
on public.organizations for insert
to authenticated
with check (public.is_admin());

drop policy if exists organizations_update_admin on public.organizations;
create policy organizations_update_bsi
on public.organizations for update
to authenticated
using (public.is_admin())
with check (public.is_admin());

-- ----------------------------------------------------------------------------
-- 7. Master jenis sampah pindah ke BSU. BSI tidak boleh menulis waste_types
--    meskipun public.is_admin() sekarang menunjuk ke BSI.
-- ----------------------------------------------------------------------------
drop policy if exists waste_types_insert_admin on public.waste_types;
create policy waste_types_insert_bsu
on public.waste_types for insert
to authenticated
with check (public.get_my_role() = 'bsu'::public.app_role);

drop policy if exists waste_types_update_admin on public.waste_types;
create policy waste_types_update_bsu
on public.waste_types for update
to authenticated
using (public.get_my_role() = 'bsu'::public.app_role)
with check (public.get_my_role() = 'bsu'::public.app_role);

-- ----------------------------------------------------------------------------
-- 8. Hak akses fungsi helper baru/berubah.
-- ----------------------------------------------------------------------------
revoke all on function public.is_admin() from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;
revoke all on function public.validate_profile_role_org() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.protect_profile_privileges() from public, anon, authenticated;
