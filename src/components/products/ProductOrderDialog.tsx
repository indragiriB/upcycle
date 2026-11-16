import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  Landmark,
  Package,
  ShoppingBag,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Textarea';
import {
  useCreateProductOrder,
  useSellerPayoutAvailability,
} from '@/hooks/useProducts';
import {
  isValidWhatsApp,
  normalizedWhatsApp,
} from '@/lib/deposits';
import { formatCurrency } from '@/lib/utils';
import type {
  PaymentMethod,
  ProductOrderRecord,
  ProductRecord,
} from '@/types/database';

export function ProductOrderDialog({
  open,
  onClose,
  product,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  product: ProductRecord | null;
  onCreated: (order: ProductOrderRecord) => void;
}) {
  const [jumlah, setJumlah] = useState('1');
  const [nomorWa, setNomorWa] = useState('');
  const [alamat, setAlamat] = useState('');
  const [catatan, setCatatan] = useState('');
  const [metode, setMetode] = useState<PaymentMethod>('transfer');
  const [error, setError] = useState<string | null>(null);
  const mutation = useCreateProductOrder();
  const payoutQuery = useSellerPayoutAvailability(
    product?.penjual_id ?? null,
    product?.penjual_org_id ?? null,
  );

  const hasPayoutAccount = payoutQuery.data === true;
  const checkingPayout = payoutQuery.isLoading;

  useEffect(() => {
    if (!open) return;
    setJumlah('1');
    setNomorWa('');
    setAlamat('');
    setCatatan('');
    setMetode('transfer');
    setError(null);
  }, [open, product?.id]);

  useEffect(() => {
    if (!open || !payoutQuery.isSuccess) return;
    if (!payoutQuery.data) setMetode('tunai');
  }, [open, payoutQuery.isSuccess, payoutQuery.data]);

  const jumlahValue = Number(jumlah);
  const total =
    product && Number.isFinite(jumlahValue) && jumlahValue > 0
      ? product.harga * jumlahValue
      : 0;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!product) return;

    if (metode === 'transfer' && !hasPayoutAccount) {
      setError(
        'Penjual belum mengisi rekening penerimaan. Pilih tunai/bayar di tempat atau hubungi penjual.',
      );
      return;
    }

    if (
      !Number.isInteger(jumlahValue) ||
      jumlahValue <= 0 ||
      jumlahValue > product.stok
    ) {
      setError(
        product.stok > 0
          ? `Jumlah harus antara 1 dan ${product.stok} ${product.satuan}.`
          : 'Stok produk ini sedang habis.',
      );
      return;
    }

    if (!isValidWhatsApp(nomorWa)) {
      setError('Nomor WhatsApp tidak valid. Contoh: 081234567890.');
      return;
    }

    if (alamat.trim().length < 5) {
      setError('Alamat pengiriman wajib diisi minimal 5 karakter.');
      return;
    }

    try {
      const order = await mutation.mutateAsync({
        items: [{ product_id: product.id, jumlah: jumlahValue }],
        nomorWa: normalizedWhatsApp(nomorWa),
        alamat: alamat.trim(),
        catatan: catatan.trim(),
        metodeBayar: metode,
      });
      onCreated(order);
      onClose();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Pesanan gagal dibuat. Coba lagi.',
      );
    }
  };

  if (!product) return null;

  const sellerName = product.org?.nama ?? product.penjual?.nama ?? 'Penjual';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Buat pesanan produk"
      description="Pilih cara bayar. Stok dikunci setelah pesanan dibuat dan pembayaran tercatat menunggu sampai sesuai metode."
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-red-100 bg-red-50 px-3.5 py-3 text-[11px] leading-5 text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="flex gap-3 rounded-[20px] bg-[#f8faf7] p-3">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white">
            {product.foto_urls[0] ? (
              <img
                src={product.foto_urls[0]}
                alt={product.nama}
                className="h-full w-full object-cover"
              />
            ) : (
              <Package className="h-7 w-7 text-muted" />
            )}
          </div>
          <div className="min-w-0">
            <p className="line-clamp-2 text-sm font-bold text-ink">
              {product.nama}
            </p>
            <p className="mt-0.5 text-[11px] leading-5 text-muted">
              {sellerName} · stok {product.stok} {product.satuan}
            </p>
            <p className="mt-1 text-sm font-extrabold text-brand-800">
              {formatCurrency(product.harga)}
              <span className="text-[9px] font-medium text-muted">
                /{product.satuan}
              </span>
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-[0.7fr_1.3fr]">
          <Input
            label="Jumlah"
            type="number"
            min={1}
            max={product.stok}
            step={1}
            required
            value={jumlah}
            onChange={(event) => setJumlah(event.target.value)}
            trailing={
              <span className="text-[10px] font-medium text-muted">
                {product.satuan}
              </span>
            }
          />
          <Input
            label="Nomor WhatsApp"
            required
            value={nomorWa}
            onChange={(event) => setNomorWa(event.target.value)}
            placeholder="081234567890"
            inputMode="tel"
            hint="Dipakai penjual untuk mengonfirmasi pengiriman."
          />
        </div>

        <Textarea
          label="Alamat pengiriman"
          rows={3}
          required
          value={alamat}
          onChange={(event) => setAlamat(event.target.value)}
          placeholder="Nama penerima, alamat lengkap, kota, dan kode pos."
        />

        <Textarea
          label="Catatan (opsional)"
          rows={2}
          value={catatan}
          onChange={(event) => setCatatan(event.target.value)}
          placeholder="Contoh: kirim setelah jam 15.00."
        />

        <div>
          <p className="mb-2 text-[13px] font-semibold text-ink">
            Metode pembayaran
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={checkingPayout || !hasPayoutAccount}
              onClick={() => setMetode('transfer')}
              className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-left transition-colors ${
                metode === 'transfer'
                  ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-500/10'
                  : 'border-black/[0.07] bg-[#f7f9f6] hover:border-black/15'
              } disabled:cursor-not-allowed disabled:opacity-60`}
            >
              <Landmark className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-[12px] font-bold text-ink">
                  Transfer bank
                  {metode === 'transfer' && hasPayoutAccount && (
                    <CheckCircle2 className="h-3.5 w-3.5 text-brand-600" />
                  )}
                </span>
                <span className="mt-0.5 block text-[11px] leading-5 text-muted">
                  {checkingPayout
                    ? 'Memeriksa rekening penjual…'
                    : hasPayoutAccount
                      ? 'Rekening penjual muncul setelah pesanan dibuat. Unggah bukti transfer.'
                      : 'Penjual belum mengisi rekening penerimaan.'}
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMetode('tunai')}
              className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-left transition-colors ${
                metode === 'tunai'
                  ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-500/10'
                  : 'border-black/[0.07] bg-[#f7f9f6] hover:border-black/15'
              }`}
            >
              <Banknote className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-[12px] font-bold text-ink">
                  Tunai / bayar di tempat
                  {metode === 'tunai' && (
                    <CheckCircle2 className="h-3.5 w-3.5 text-brand-600" />
                  )}
                </span>
                <span className="mt-0.5 block text-[11px] leading-5 text-muted">
                  Bayar saat barang diterima. Penjual boleh mengirim lebih dulu.
                </span>
              </span>
            </button>
          </div>
          {!checkingPayout && !hasPayoutAccount && (
            <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[11px] leading-5 text-amber-800">
              Penjual belum mengisi rekening. Pilih tunai/bayar di tempat atau
              hubungi penjual lewat WhatsApp.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-3 rounded-2xl bg-brand-50 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-brand-900/60">
              Total pembayaran
            </p>
            <p className="text-lg font-extrabold text-brand-900">
              {formatCurrency(total)}
            </p>
            <p className="text-[11px] leading-4 text-brand-900/60">
              {metode === 'transfer'
                ? 'Transfer ke rekening penjual setelah pesanan dibuat.'
                : 'Dibayar tunai saat barang diterima.'}
            </p>
          </div>
          <Button
            type="submit"
            className="w-full sm:w-auto"
            loading={mutation.isPending}
            disabled={checkingPayout}
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            Buat pesanan
          </Button>
        </div>
      </form>
    </Modal>
  );
}
