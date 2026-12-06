import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  ImagePlus,
  Info,
  MapPin,
  Navigation,
  Phone,
  Recycle,
  Scale,
  Store,
  Trash2,
  Truck,
} from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useVerifiedBsuOrganizations } from '@/hooks/useOrganizations';
import { useActiveBuyPrices, useWasteTypes } from '@/hooks/usePrices';
import { useCreateDeposit } from '@/hooks/useDeposits';
import {
  removeDepositPhoto,
  uploadDepositPhoto,
  validateDepositPhoto,
} from '@/lib/deposit-storage';
import {
  clearDepositDraft,
  readDepositDraft,
  readLastWhatsApp,
  rememberWhatsApp,
  saveDepositDraft,
} from '@/lib/deposit-draft';
import { isValidWhatsApp, normalizedWhatsApp } from '@/lib/deposits';
import { compressImageToDataUrl } from '@/lib/images';
import {
  enqueueOfflineDeposit,
  isOfflineError,
} from '@/lib/offline-deposits';
import {
  formatCurrency,
  formatNumber,
  mapsUrl,
  toNumber,
} from '@/lib/utils';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { Badge } from '@/components/ui/Badge';
import { SetorTabs } from '@/components/deposits/SetorTabs';
import type { DepositMethod } from '@/types/database';

export function DepositFormPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const appliedQuery = useRef(false);

  const bsuQuery = useVerifiedBsuOrganizations();
  const wasteTypesQuery = useWasteTypes();
  const pricesQuery = useActiveBuyPrices();
  const createDeposit = useCreateDeposit();

  const [draft] = useState(() =>
    profile ? readDepositDraft(profile.id) : null,
  );
  const [restoredDraft, setRestoredDraft] = useState(
    Boolean(
      draft &&
        (draft.wasteTypeId ||
          draft.berat ||
          draft.alamat ||
          draft.lokasiUrl ||
          draft.catatan),
    ),
  );
  const [bsuId, setBsuId] = useState(draft?.bsuId ?? '');
  const [metode, setMetode] = useState<DepositMethod>(
    draft?.metode ?? 'antar',
  );
  const [wasteTypeId, setWasteTypeId] = useState(draft?.wasteTypeId ?? '');
  const [berat, setBerat] = useState(draft?.berat ?? '');
  const [nomorWa, setNomorWa] = useState(
    draft?.nomorWa || (profile ? readLastWhatsApp(profile.id) : ''),
  );
  const [alamat, setAlamat] = useState(draft?.alamat ?? '');
  const [lokasiUrl, setLokasiUrl] = useState(draft?.lokasiUrl ?? '');
  const [lat, setLat] = useState<number | null>(draft?.lat ?? null);
  const [lng, setLng] = useState<number | null>(draft?.lng ?? null);
  const [catatan, setCatatan] = useState(draft?.catatan ?? '');
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [locationMessage, setLocationMessage] = useState<string | null>(null);
  const [gettingLocation, setGettingLocation] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  usePageTitle('Setor sampah');

  const bsuOptions = bsuQuery.data ?? [];
  const wasteTypes = wasteTypesQuery.data ?? [];
  const prices = pricesQuery.data ?? [];

  useEffect(() => {
    if (!bsuId && bsuOptions.length > 0) {
      setBsuId(bsuOptions[0].id);
    }
  }, [bsuId, bsuOptions]);

  // Jenis/BSU yang dipilih dari halaman harga ikut terbawa ke form.
  useEffect(() => {
    if (appliedQuery.current) return;
    if (bsuQuery.isLoading || wasteTypesQuery.isLoading) return;
    appliedQuery.current = true;

    const jenis = searchParams.get('jenis');
    if (jenis && wasteTypes.some((waste) => waste.id === jenis)) {
      setWasteTypeId(jenis);
    }
    const bsu = searchParams.get('bsu');
    if (bsu && bsuOptions.some((option) => option.id === bsu)) {
      setBsuId(bsu);
    }
  }, [
    bsuOptions,
    bsuQuery.isLoading,
    searchParams,
    wasteTypes,
    wasteTypesQuery.isLoading,
  ]);

  // Simpan draft agar isian tidak hilang saat halaman ter-refresh di HP.
  useEffect(() => {
    if (!profile) return;
    const timeout = window.setTimeout(() => {
      saveDepositDraft(profile.id, {
        bsuId,
        metode,
        wasteTypeId,
        berat,
        nomorWa,
        alamat,
        lokasiUrl,
        lat,
        lng,
        catatan,
      });
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [
    profile,
    bsuId,
    metode,
    wasteTypeId,
    berat,
    nomorWa,
    alamat,
    lokasiUrl,
    lat,
    lng,
    catatan,
  ]);

  useEffect(() => {
    if (!photo) {
      setPhotoPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const selectedBsu = bsuOptions.find((item) => item.id === bsuId) ?? null;
  const selectedWaste = wasteTypes.find((item) => item.id === wasteTypeId) ?? null;
  const selectedPrice = useMemo(
    () =>
      prices.find(
        (price) =>
          price.org_id === bsuId && price.waste_type_id === wasteTypeId,
      ) ?? null,
    [prices, bsuId, wasteTypeId],
  );
  const estimatedValue = selectedPrice
    ? Math.round((Number(berat) || 0) * toNumber(selectedPrice.harga_per_kg))
    : 0;

  if (!profile) return null;

  const handlePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const validation = validateDepositPhoto(file);
    if (validation) {
      setError(validation);
      return;
    }

    setError(null);
    setPhoto(file);
  };

  const handleUseLocation = () => {
    if (!navigator.geolocation) {
      setLocationMessage('Perangkat tidak mendukung pengambilan lokasi.');
      return;
    }

    setGettingLocation(true);
    setLocationMessage(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLat(Number(position.coords.latitude.toFixed(7)));
        setLng(Number(position.coords.longitude.toFixed(7)));
        setGettingLocation(false);
        setLocationMessage('Titik lokasi berhasil diambil.');
      },
      () => {
        setGettingLocation(false);
        setLocationMessage(
          'Lokasi tidak bisa diambil. Cukup isi alamat, atau izinkan akses lokasi.',
        );
      },
      { enableHighAccuracy: true, timeout: 12_000 },
    );
  };

  const handleResetDraft = () => {
    if (profile) clearDepositDraft(profile.id);
    setBsuId(bsuOptions[0]?.id ?? '');
    setMetode('antar');
    setWasteTypeId('');
    setBerat('');
    setNomorWa(profile ? readLastWhatsApp(profile.id) : '');
    setAlamat('');
    setLokasiUrl('');
    setLat(null);
    setLng(null);
    setCatatan('');
    setPhoto(null);
    setLocationMessage(null);
    setError(null);
    setRestoredDraft(false);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!bsuId) {
      setError('Pilih BSU tujuan terlebih dahulu.');
      return;
    }
    if (!selectedWaste) {
      setError('Pilih jenis sampah.');
      return;
    }
    const weight = Number(berat);
    if (!Number.isFinite(weight) || weight <= 0) {
      setError('Perkiraan berat harus lebih dari 0 kg.');
      return;
    }
    if (!isValidWhatsApp(nomorWa)) {
      setError('Nomor WhatsApp tidak valid. Gunakan format 08xx atau 62xx.');
      return;
    }
    if (metode === 'jemput' && !alamat.trim()) {
      setError('Alamat penjemputan wajib diisi untuk metode jemput.');
      return;
    }
    if (photo) {
      const validation = validateDepositPhoto(photo);
      if (validation) {
        setError(validation);
        return;
      }
    }

    setSubmitting(true);
    const depositId = crypto.randomUUID();
    let uploadedPath: string | null = null;

    const queueForLater = async (reason: string) => {
      const photoDataUrl = photo
        ? await compressImageToDataUrl(photo, { maxBytes: 380 * 1024 })
        : null;

      await enqueueOfflineDeposit({
        id: depositId,
        userId: profile.id,
        bsuId,
        metode,
        nomorWa: normalizedWhatsApp(nomorWa),
        lokasiUrl: lokasiUrl.trim() || null,
        lat,
        lng,
        alamat: alamat.trim() || null,
        estimasiJenis: selectedWaste.nama,
        estimasiBeratKg: Number(weight.toFixed(2)),
        catatan: catatan.trim() || null,
        photoDataUrl,
      });

      clearDepositDraft(profile.id);
      rememberWhatsApp(profile.id, normalizedWhatsApp(nomorWa));
      navigate('/warga/riwayat', {
        replace: true,
        state: { queued: true, reason },
      });
    };

    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        await queueForLater('offline');
        return;
      }

      if (photo) {
        uploadedPath = await uploadDepositPhoto(profile.id, depositId, photo);
      }

      try {
        await createDeposit.mutateAsync({
          id: depositId,
          wargaId: profile.id,
          bsuId,
          metode,
          nomorWa: normalizedWhatsApp(nomorWa),
          lokasiUrl: lokasiUrl.trim() || null,
          lat,
          lng,
          alamat: alamat.trim() || null,
          estimasiJenis: selectedWaste.nama,
          estimasiBeratKg: Number(weight.toFixed(2)),
          catatan: catatan.trim() || null,
          fotoUrl: uploadedPath,
        });
      } catch (failure) {
        if (uploadedPath) {
          try {
            await removeDepositPhoto(uploadedPath);
          } catch {
            // Abaikan kegagalan pembersihan; setoran tetap disimpan offline.
          }
        }
        throw failure;
      }

      navigate(`/warga/setoran/${depositId}`, {
        replace: true,
        state: { created: true },
      });
      clearDepositDraft(profile.id);
      rememberWhatsApp(profile.id, normalizedWhatsApp(nomorWa));
    } catch (failure) {
      if (isOfflineError(failure)) {
        try {
          await queueForLater('network');
          return;
        } catch (queueFailure) {
          setError(
            queueFailure instanceof Error
              ? queueFailure.message
              : 'Setoran offline gagal disimpan. Coba lagi.',
          );
          return;
        }
      }

      setError(
        failure instanceof Error
          ? failure.message
          : 'Setoran gagal dibuat. Coba lagi.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-4 pb-6">
      <PageHeader
        eyebrow="Warga"
        title="Setor sampah"
        description="Isi tiga hal saja: jenis sampah, berat, dan nomor WhatsApp. Sisanya boleh dilewati."
        backTo="/dashboard"
        backLabel="Kembali ke dashboard"
      />

      <SetorTabs />

      {restoredDraft && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand-100 bg-brand-50 px-4 py-3 text-sm leading-6 text-brand-900">
          <p className="flex items-start gap-2">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            Isian terakhirmu dipulihkan.
          </p>
          <button
            type="button"
            onClick={handleResetDraft}
            className="shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold text-brand-800 transition-colors hover:bg-brand-100"
          >
            Mulai baru
          </button>
        </div>
      )}

      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4" noValidate>
        <Card className="p-4 md:p-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <Recycle className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-ink">Apa yang mau disetor?</h2>
              <p className="text-xs text-muted">Pilih BSU, jenis, dan perkiraan berat.</p>
            </div>
          </div>

          <div className="mt-4 space-y-4">
            <Select
              label="BSU tujuan"
              value={bsuId}
              onChange={(event) => setBsuId(event.target.value)}
              disabled={bsuQuery.isLoading}
              hint={selectedBsu?.kota ?? undefined}
              required
            >
              <option value="">Pilih BSU</option>
              {bsuOptions.map((bsu) => (
                <option key={bsu.id} value={bsu.id}>
                  {bsu.nama}
                  {bsu.kota ? ` · ${bsu.kota}` : ''}
                </option>
              ))}
            </Select>

            <Select
              label="Jenis sampah"
              value={wasteTypeId}
              onChange={(event) => setWasteTypeId(event.target.value)}
              disabled={wasteTypesQuery.isLoading}
              required
            >
              <option value="">Pilih jenis sampah</option>
              {wasteTypes.map((waste) => (
                <option key={waste.id} value={waste.id}>
                  {waste.nama}
                  {waste.kategori ? ` · ${waste.kategori}` : ''}
                </option>
              ))}
            </Select>

            <Input
              label="Perkiraan berat (kg)"
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              value={berat}
              onChange={(event) => setBerat(event.target.value)}
              placeholder="Contoh: 8.5"
              icon={Scale}
              required
            />

            <div className="rounded-2xl border border-brand-100 bg-brand-50/70 px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-brand-800/70">
                Perkiraan pembayaran
              </p>
              <p className="mt-1 text-2xl font-extrabold tracking-tight text-brand-900">
                {formatCurrency(estimatedValue)}
              </p>
              <p className="mt-0.5 text-xs leading-5 text-brand-800/70">
                {selectedPrice
                  ? `${formatNumber(Number(berat) || 0, 2)} kg × ${formatCurrency(
                      toNumber(selectedPrice.harga_per_kg),
                    )}/kg. Harga final ditentukan saat penimbangan.`
                  : 'Pilih BSU dan jenis sampah untuk melihat perkiraan.'}
              </p>
            </div>
          </div>

          {bsuQuery.isError && (
            <p className="mt-3 rounded-2xl bg-red-50 px-4 py-3 text-sm leading-6 text-red-700">
              Daftar BSU gagal dimuat. Muat ulang halaman lalu coba lagi.
            </p>
          )}
        </Card>

        <Card className="p-4 md:p-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f2f5f1] text-ink">
              <Truck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-ink">Mau dijemput atau antar sendiri?</h2>
              <p className="text-xs text-muted">Pilih yang paling mudah untukmu.</p>
            </div>
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {(
              [
                {
                  value: 'antar' as DepositMethod,
                  title: 'Antar sendiri',
                  description: 'Datang langsung ke BSU, ditimbang, lalu dibayar.',
                  icon: Store,
                },
                {
                  value: 'jemput' as DepositMethod,
                  title: 'Dijemput BSU',
                  description: 'BSU datang ke alamatmu sesuai jadwal.',
                  icon: Truck,
                },
              ]
            ).map((option) => {
              const Icon = option.icon;
              const active = metode === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setMetode(option.value)}
                  className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition-colors ${
                    active
                      ? 'border-brand-500 bg-brand-50'
                      : 'border-black/[0.06] bg-[#fafbf8] hover:bg-[#f4f7f1]'
                  }`}
                >
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                      active ? 'bg-brand-600 text-white' : 'bg-white text-brand-700'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <span>
                    <span className="block text-sm font-bold text-ink">
                      {option.title}
                    </span>
                    <span className="mt-0.5 block text-xs leading-5 text-muted">
                      {option.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {metode === 'jemput' && (
            <div className="mt-4 space-y-4 rounded-[20px] border border-dashed border-black/10 bg-[#fafbf8] p-4">
              <Textarea
                label="Alamat penjemputan"
                value={alamat}
                onChange={(event) => setAlamat(event.target.value)}
                placeholder="Contoh: Jl. Melati No. 10, RT 02/RW 05, Jakarta Selatan"
                hint="Sertakan patokan yang mudah dikenali."
                required
              />

              <Input
                label="Tautan Google Maps (boleh dikosongkan)"
                type="url"
                value={lokasiUrl}
                onChange={(event) => setLokasiUrl(event.target.value)}
                placeholder="https://maps.app.goo.gl/..."
                icon={MapPin}
                hint="Buka Google Maps → Bagikan → Salin tautan."
              />

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={handleUseLocation}
                  loading={gettingLocation}
                >
                  <Navigation className="h-4 w-4" />
                  Ambil lokasi saat ini
                </Button>
                {lat !== null && lng !== null && (
                  <Badge tone="green" dot>
                    Titik lokasi siap
                  </Badge>
                )}
                {lat !== null && lng !== null && (
                  <a
                    href={mapsUrl(lat, lng) ?? '#'}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-semibold text-brand-700 hover:text-brand-800"
                  >
                    Lihat titik lokasi
                  </a>
                )}
              </div>

              {locationMessage && (
                <p className="flex items-start gap-2 rounded-xl bg-white px-3 py-2.5 text-xs leading-5 text-muted">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                  {locationMessage}
                </p>
              )}
            </div>
          )}
        </Card>

        <Card className="p-4 md:p-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <Phone className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-ink">Nomor WhatsApp</h2>
              <p className="text-xs text-muted">BSU akan menghubungi nomor ini.</p>
            </div>
          </div>

          <div className="mt-4">
            <Input
              label="Nomor WhatsApp"
              type="tel"
              inputMode="tel"
              value={nomorWa}
              onChange={(event) => setNomorWa(event.target.value)}
              placeholder="0812xxxxxxx"
              icon={Phone}
              autoComplete="tel"
              hint="Gunakan nomor aktif berformat 08xx atau 62xx."
              required
            />
          </div>

          <details className="group mt-4 rounded-2xl border border-black/[0.06] bg-[#fafbf8] px-4 py-3">
            <summary className="cursor-pointer list-none text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
              Tambahan (boleh dilewati)
              <span className="mt-0.5 block text-xs font-normal text-muted">
                Foto sampah dan catatan untuk BSU.
              </span>
            </summary>

            <div className="mt-4 space-y-4">
              <div>
                <p className="mb-2 text-sm font-semibold text-ink">Foto sampah</p>
                <div className="flex flex-wrap items-center gap-3">
                  {photoPreview ? (
                    <div className="relative h-28 w-36 overflow-hidden rounded-2xl border border-black/[0.06]">
                      <img
                        src={photoPreview}
                        alt="Pratinjau foto setoran"
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setPhoto(null)}
                        aria-label="Hapus foto"
                        className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-ink/70 text-white backdrop-blur-sm transition-colors hover:bg-ink"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex h-28 w-36 flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-black/15 bg-white text-muted transition-colors hover:border-brand-300 hover:bg-brand-50/50 hover:text-brand-800"
                    >
                      <ImagePlus className="h-6 w-6" />
                      <span className="text-xs font-semibold">Tambah foto</span>
                    </button>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                  <p className="max-w-[220px] text-xs leading-5 text-muted">
                    <span className="inline-flex items-center gap-1 font-semibold text-ink">
                      <Camera className="h-3.5 w-3.5 text-brand-600" />
                      JPG, PNG, atau WebP
                    </span>
                    <br />
                    Maksimal 5 MB.
                  </p>
                </div>
              </div>

              <Textarea
                label="Catatan untuk BSU"
                value={catatan}
                onChange={(event) => setCatatan(event.target.value)}
                placeholder="Contoh: sampah sudah dipilah."
                maxLength={240}
                className="min-h-[84px]"
              />
            </div>
          </details>
        </Card>

        {error && (
          <p className="flex items-start gap-2 rounded-2xl border border-red-100 bg-red-50 px-4 py-3.5 text-sm leading-6 text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </p>
        )}

        <div className="space-y-3 rounded-[22px] border border-black/[0.04] bg-white p-4 shadow-card">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted">Total perkiraan</span>
            <span className="text-lg font-extrabold text-brand-800">
              {formatCurrency(estimatedValue)}
            </span>
          </div>
          <Button
            type="submit"
            size="lg"
            loading={submitting}
            disabled={createDeposit.isPending}
            className="w-full"
          >
            Kirim setoran
            <ArrowRight className="h-4 w-4" />
          </Button>
          <p className="text-center text-xs leading-5 text-muted">
            Setoran berstatus <strong>diajukan</strong>. BSU akan menjadwalkan
            penjemputan atau menimbang saat kamu datang.
          </p>
        </div>
      </form>
    </div>
  );
}
