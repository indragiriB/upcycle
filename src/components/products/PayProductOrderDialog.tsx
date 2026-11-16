import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  Copy,
  FileImage,
  Landmark,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import {
  useOrderPayoutAccount,
  useSubmitProductPaymentProof,
} from '@/hooks/useProducts';
import {
  formatBankAccount,
  getOrderPaymentProofSignedUrl,
  uploadOrderPaymentProof,
  validateOrderPaymentProof,
} from '@/lib/order-payment';
import { formatCurrency, formatDateTime } from '@/lib/utils';
import type { ProductOrderRecord } from '@/types/database';

export function PayProductOrderDialog({
  open,
  onClose,
  order,
  onSubmitted,
}: {
  open: boolean;
  onClose: () => void;
  order: ProductOrderRecord | null;
  onSubmitted?: (order: ProductOrderRecord) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mutation = useSubmitProductPaymentProof();
  const payoutQuery = useOrderPayoutAccount(
    order?.id ?? null,
    open && order?.metode_bayar === 'transfer',
  );

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setError(null);
    setCopied(false);
  }, [open, order?.id]);

  const payout = payoutQuery.data ?? null;

  const handleCopy = async () => {
    if (!payout) return;
    setError(null);
    try {
      await navigator.clipboard.writeText(payout.nomor_rekening);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('Nomor rekening gagal disalin. Salin manual dari layar.');
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (!order) return;

    if (!file) {
      setError('Pilih foto bukti transfer terlebih dahulu.');
      return;
    }

    const validation = validateOrderPaymentProof(file);
    if (validation) {
      setError(validation);
      return;
    }

    try {
      const path = await uploadOrderPaymentProof(order.id, file);
      const updated = await mutation.mutateAsync({
        orderId: order.id,
        path,
      });
      onSubmitted?.(updated);
      onClose();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Bukti transfer gagal dikirim.',
      );
    }
  };

  if (!order) return null;

  const sellerName =
    order.penjual_org?.nama ?? order.penjual?.nama ?? 'Penjual';
  const isTunai = order.metode_bayar === 'tunai';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isTunai ? 'Pembayaran tunai' : 'Selesaikan pembayaran transfer'}
      description={
        isTunai
          ? 'Pesanan tunai dibayar saat barang diterima. Tidak perlu unggah bukti sekarang.'
          : 'Transfer sesuai nominal, lalu unggah bukti. Penjual akan memverifikasi sebelum status menjadi Dibayar.'
      }
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-red-100 bg-red-50 px-3.5 py-3 text-[11px] leading-5 text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="rounded-2xl bg-[#f8faf7] p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
            {order.nomor}
          </p>
          <p className="mt-1 text-sm font-bold text-ink">{sellerName}</p>
          <p className="mt-2 text-xl font-extrabold text-brand-900">
            {formatCurrency(order.total)}
          </p>
          <p className="mt-1 text-[11px] leading-5 text-muted">
            Transfer nominal pas agar penjual mudah mencocokkan mutasi.
          </p>
        </div>

        {isTunai ? (
          <div className="flex items-start gap-2.5 rounded-2xl bg-brand-50 px-4 py-3.5 text-[11px] leading-5 text-brand-900">
            <Banknote className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Bayar tunai saat barang diterima. Setelah itu buka pesanan ini dan
              tekan <span className="font-bold">“Barang diterima &amp; bayar tunai”</span>{' '}
              agar pesanan selesai dan pembayaran tercatat.
            </p>
          </div>
        ) : payoutQuery.isLoading ? (
          <div className="rounded-2xl border border-black/[0.05] px-4 py-6 text-center text-[11px] text-muted">
            Memuat rekening penjual…
          </div>
        ) : payoutQuery.isError ? (
          <div className="space-y-2 rounded-2xl border border-red-100 bg-red-50 px-4 py-3.5 text-[11px] leading-5 text-red-700">
            <p className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              Rekening penjual belum bisa dimuat. Pastikan migrasi pembayaran
              sudah diterapkan.
            </p>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void payoutQuery.refetch()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Coba lagi
            </Button>
          </div>
        ) : !payout ? (
          <div className="flex items-start gap-2.5 rounded-2xl bg-amber-50 px-4 py-3.5 text-[11px] leading-5 text-amber-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            Penjual belum mengisi rekening penerimaan. Hubungi penjual lewat
            WhatsApp atau batalkan pesanan lalu pilih tunai.
          </div>
        ) : (
          <>
            {order.pembayaran_ditolak_at && order.alasan_bayar_ditolak && (
              <div className="rounded-2xl bg-amber-50 px-4 py-3 text-[11px] leading-5 text-amber-800">
                <p className="font-bold">Bukti sebelumnya belum diterima</p>
                <p className="mt-1">{order.alasan_bayar_ditolak}</p>
                <p className="mt-1 text-[10px]">
                  Diperiksa {formatDateTime(order.pembayaran_ditolak_at)}.
                  Periksa mutasi lalu unggah bukti baru.
                </p>
              </div>
            )}

            <div className="rounded-2xl border border-brand-100 bg-brand-50/60 p-4">
              <div className="flex items-center gap-2 text-brand-800">
                <Landmark className="h-4 w-4" />
                <p className="text-[11px] font-bold uppercase tracking-[0.1em]">
                  Rekening tujuan transfer
                </p>
              </div>
              <dl className="mt-3 space-y-2.5 text-[12px]">
                <div className="flex flex-col gap-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                  <dt className="text-muted">Bank</dt>
                  <dd className="break-words font-bold text-ink sm:text-right">
                    {payout.bank_nama}
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                  <dt className="text-muted">Nomor rekening</dt>
                  <dd className="flex min-w-0 items-center gap-1.5 font-extrabold tracking-wide text-ink sm:justify-end sm:text-right">
                    <span className="break-all">
                      {formatBankAccount(payout.nomor_rekening)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy()}
                      className="shrink-0 rounded-lg p-1 text-brand-700 transition-colors hover:bg-white"
                      aria-label="Salin nomor rekening"
                      title="Salin nomor rekening"
                    >
                      {copied ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                  <dt className="text-muted">Atas nama</dt>
                  <dd className="break-words font-semibold text-ink sm:text-right">
                    {payout.atas_nama}
                  </dd>
                </div>
                <div className="flex items-end justify-between gap-3 border-t border-brand-100 pt-2">
                  <dt className="text-muted">Nominal</dt>
                  <dd className="text-right text-sm font-extrabold text-brand-900">
                    {formatCurrency(order.total)}
                  </dd>
                </div>
              </dl>
              {copied && (
                <p className="mt-2 text-[10px] font-semibold text-brand-700">
                  Nomor rekening disalin.
                </p>
              )}
            </div>

            {order.bukti_bayar_url && (
              <button
                type="button"
                onClick={() => {
                  void getOrderPaymentProofSignedUrl(order.bukti_bayar_url!)
                    .then((url) =>
                      window.open(url, '_blank', 'noopener,noreferrer'),
                    )
                    .catch((failure: unknown) =>
                      setError(
                        failure instanceof Error
                          ? failure.message
                          : 'Bukti transfer tidak bisa dibuka.',
                      ),
                    );
                }}
                className="inline-flex items-center gap-1.5 py-1 text-[11px] font-semibold text-brand-700 hover:text-brand-800"
              >
                <FileImage className="h-3.5 w-3.5" />
                Lihat bukti transfer sebelumnya
              </button>
            )}

            <div>
              <p className="mb-2 text-[13px] font-semibold text-ink">
                Bukti transfer
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(event) => {
                  const selected = event.target.files?.[0] ?? null;
                  event.target.value = '';
                  setError(null);
                  if (!selected) return;
                  const validation = validateOrderPaymentProof(selected);
                  if (validation) {
                    setFile(null);
                    setError(validation);
                    return;
                  }
                  setFile(selected);
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={mutation.isPending}
                className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-black/15 bg-[#f8faf7] px-4 py-3.5 text-left transition-colors hover:border-brand-400 hover:bg-brand-50/50 disabled:opacity-60"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand-700 ring-1 ring-black/[0.05]">
                  {file ? (
                    <FileImage className="h-4 w-4" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[12px] font-bold text-ink">
                    {file ? file.name : 'Pilih foto bukti transfer'}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-5 text-muted">
                    JPG, PNG, atau WebP · maksimal 5 MB
                  </span>
                </span>
              </button>
            </div>

            <div className="flex items-start gap-2 rounded-2xl bg-amber-50 px-3.5 py-3 text-[11px] leading-5 text-amber-800">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Pembayaran dicatat sebagai “Menunggu verifikasi” sampai penjual
              mencocokkan mutasi. Setelah diverifikasi, status berubah menjadi
              Dibayar.
            </div>
          </>
        )}

        <div className="sticky bottom-0 -mx-5 -mb-4 flex flex-col-reverse gap-2 border-t border-black/[0.06] bg-white/95 px-5 py-3 backdrop-blur sm:-mx-6 sm:-mb-5 sm:flex-row sm:justify-end sm:px-6">
          <Button
            type="button"
            variant="secondary"
            className="w-full sm:w-auto"
            onClick={onClose}
            disabled={mutation.isPending}
          >
            {payout ? 'Nanti saja' : 'Tutup'}
          </Button>
          {!isTunai && payout && (
            <Button
              type="submit"
              className="w-full sm:w-auto"
              loading={mutation.isPending}
              disabled={!file}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Saya sudah transfer
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}
