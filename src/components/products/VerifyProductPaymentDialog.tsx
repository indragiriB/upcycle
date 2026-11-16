import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileImage,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { useVerifyProductPayment } from '@/hooks/useProducts';
import { getOrderPaymentProofSignedUrl } from '@/lib/order-payment';
import { formatCurrency, formatDateTime } from '@/lib/utils';
import type { ProductOrderRecord } from '@/types/database';

export function VerifyProductPaymentDialog({
  open,
  onClose,
  order,
  onVerified,
}: {
  open: boolean;
  onClose: () => void;
  order: ProductOrderRecord | null;
  onVerified?: (order: ProductOrderRecord, terima: boolean) => void;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [alasan, setAlasan] = useState('');
  const [error, setError] = useState<string | null>(null);
  const mutation = useVerifyProductPayment();

  useEffect(() => {
    if (!open) return;
    setRejecting(false);
    setAlasan('');
    setError(null);
  }, [open, order?.id]);

  const handleVerify = async (terima: boolean) => {
    setError(null);
    if (!order) return;

    if (!terima && alasan.trim().length < 4) {
      setError('Tuliskan alasan penolakan minimal 4 karakter.');
      return;
    }

    try {
      const updated = await mutation.mutateAsync({
        orderId: order.id,
        terima,
        alasan: terima ? undefined : alasan.trim(),
      });
      onVerified?.(updated, terima);
      onClose();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Verifikasi pembayaran gagal disimpan.',
      );
    }
  };

  if (!order) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Verifikasi bukti transfer"
      description="Cocokkan nominal dengan mutasi rekening. Status baru menjadi Dibayar setelah Anda menerima pembayaran."
      size="sm"
    >
      <div className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-red-100 bg-red-50 px-3.5 py-3 text-[11px] leading-5 text-red-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="rounded-2xl bg-[#f8faf7] p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
            {order.nomor}
          </p>
          <p className="mt-1 text-sm font-bold text-ink">
            {order.pembeli?.nama ?? 'Warga'}
          </p>
          <p className="mt-2 text-xl font-extrabold text-brand-900">
            {formatCurrency(order.total)}
          </p>
          {order.bukti_bayar_at && (
            <p className="mt-1 text-[11px] leading-5 text-muted">
              Bukti diunggah {formatDateTime(order.bukti_bayar_at)}.
            </p>
          )}
        </div>

        {order.bukti_bayar_url ? (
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
            className="flex w-full items-center gap-2.5 rounded-2xl border border-black/[0.07] bg-white px-4 py-3 text-left transition-colors hover:border-brand-300"
          >
            <FileImage className="h-4 w-4 shrink-0 text-brand-700" />
            <span className="text-[12px] font-semibold text-ink">
              Lihat foto bukti transfer
            </span>
          </button>
        ) : (
          <p className="rounded-2xl bg-amber-50 px-4 py-3 text-[11px] text-amber-800">
            Pesanan ini tidak memiliki berkas bukti transfer.
          </p>
        )}

        {rejecting ? (
          <Textarea
            label="Alasan bukti ditolak"
            rows={3}
            value={alasan}
            onChange={(event) => setAlasan(event.target.value)}
            placeholder="Contoh: nominal di mutasi belum masuk atau bukti bukan untuk pesanan ini."
            hint="Warga akan melihat alasan ini dan dapat mengunggah bukti baru."
          />
        ) : (
          <div className="flex items-start gap-2 rounded-2xl bg-amber-50 px-3.5 py-3 text-[11px] leading-5 text-amber-800">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {order.penjual_org_id
              ? 'Untuk penjual organisasi, kas penjualan baru dicatat saat Anda menekan “Pembayaran diterima”.'
              : 'Setelah diterima, status pesanan menjadi Dibayar. UPCYCLE tidak menahan dana pembeli.'}
          </div>
        )}

        <div className="sticky bottom-0 -mx-5 -mb-4 flex flex-col-reverse gap-2 border-t border-black/[0.06] bg-white/95 px-5 py-3 backdrop-blur sm:-mx-6 sm:-mb-5 sm:flex-row sm:flex-wrap sm:justify-end sm:px-6">
          <Button
            type="button"
            variant="secondary"
            className="w-full sm:w-auto"
            onClick={onClose}
            disabled={mutation.isPending}
          >
            Tutup
          </Button>
          {rejecting ? (
            <>
              <Button
                type="button"
                variant="secondary"
                className="w-full sm:w-auto"
                onClick={() => setRejecting(false)}
                disabled={mutation.isPending}
              >
                Kembali
              </Button>
              <Button
                type="button"
                variant="danger"
                className="w-full sm:w-auto"
                loading={mutation.isPending}
                onClick={() => void handleVerify(false)}
              >
                <XCircle className="h-3.5 w-3.5" />
                Kirim penolakan
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="danger"
                className="w-full sm:w-auto"
                onClick={() => setRejecting(true)}
                disabled={mutation.isPending}
              >
                <XCircle className="h-3.5 w-3.5" />
                Bukti tidak valid
              </Button>
              <Button
                type="button"
                className="w-full sm:w-auto"
                loading={mutation.isPending}
                onClick={() => void handleVerify(true)}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Pembayaran diterima
              </Button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
