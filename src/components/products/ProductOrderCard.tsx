import { useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  Clock3,
  CreditCard,
  FileImage,
  Landmark,
  MapPin,
  MessageCircle,
  Package,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  PRODUCT_ORDER_STATUS_LABELS,
  PRODUCT_ORDER_STATUS_TONES,
  statusLabel,
  statusTone,
} from '@/lib/status';
import { paymentMethodLabel } from '@/lib/deposits';
import { getOrderPaymentProofSignedUrl } from '@/lib/order-payment';
import { PRODUCT_CONDITION_LABELS } from '@/lib/products';
import {
  formatCurrency,
  formatDateTime,
  whatsappUrl,
} from '@/lib/utils';
import type { ProductOrderRecord } from '@/types/database';

function ProofLink({ path }: { path: string }) {
  const [opening, setOpening] = useState(false);
  const [failed, setFailed] = useState(false);

  const open = async () => {
    setOpening(true);
    setFailed(false);
    try {
      const url = await getOrderPaymentProofSignedUrl(path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      setFailed(true);
    } finally {
      setOpening(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void open()}
      disabled={opening}
      className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[11px] font-semibold text-brand-700 ring-1 ring-black/[0.06] transition-colors hover:text-brand-800 disabled:opacity-60"
    >
      <FileImage className="h-3 w-3" />
      {opening
        ? 'Membuka…'
        : failed
          ? 'Bukti tidak bisa dibuka'
          : 'Lihat bukti transfer'}
    </button>
  );
}

function PaymentHint({
  order,
  isBuyer,
}: {
  order: ProductOrderRecord;
  isBuyer: boolean;
}) {
  const isTunai = order.metode_bayar === 'tunai';

  if (order.status === 'menunggu_verifikasi') {
    return (
      <div className="flex items-start gap-2 rounded-2xl bg-amber-50 px-3.5 py-2.5 text-[11px] leading-5 text-amber-800">
        <Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          {isBuyer
            ? 'Bukti transfer sudah dikirim. Penjual sedang mencocokkan mutasi.'
            : 'Bukti transfer sudah diunggah warga. Verifikasi melalui tombol di bawah.'}
        </span>
      </div>
    );
  }

  if (order.status === 'menunggu_pembayaran') {
    if (isTunai) {
      return (
        <div className="flex items-start gap-2 rounded-2xl bg-brand-50 px-3.5 py-2.5 text-[11px] leading-5 text-brand-900">
          <Banknote className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {isBuyer
              ? 'Bayar tunai saat barang diterima. Penjual boleh mengirim lebih dulu.'
              : 'Warga memilih bayar tunai. Anda boleh mengirim sekarang; pembayaran dicatat saat warga mengonfirmasi terima.'}
          </span>
        </div>
      );
    }

    return (
      <div className="space-y-2 rounded-2xl bg-amber-50 px-3.5 py-2.5 text-[11px] leading-5 text-amber-800">
        <p className="flex items-start gap-2">
          <Landmark className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {isBuyer
              ? 'Transfer ke rekening penjual, lalu unggah bukti. Status berubah setelah penjual memverifikasi.'
              : 'Menunggu warga mentransfer dan mengunggah bukti pembayaran.'}
          </span>
        </p>
        {order.pembayaran_ditolak_at && order.alasan_bayar_ditolak && (
          <p className="rounded-xl bg-white/70 px-2.5 py-1.5">
            <span className="font-bold">Bukti sebelumnya ditolak:</span>{' '}
            {order.alasan_bayar_ditolak}
          </p>
        )}
      </div>
    );
  }

  if (order.status === 'dikirim' && isTunai) {
    return (
      <div className="flex items-start gap-2 rounded-2xl bg-brand-50 px-3.5 py-2.5 text-[11px] leading-5 text-brand-900">
        <Banknote className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          {isBuyer
            ? 'Barang sedang dikirim. Siapkan pembayaran tunai, lalu konfirmasi setelah diterima.'
            : 'Barang sedang dikirim. Pembayaran tunai dicatat saat warga mengonfirmasi penerimaan.'}
        </span>
      </div>
    );
  }

  return null;
}

export function ProductOrderCard({
  order,
  viewer,
  onPay,
  onCancel,
  onShip,
  onComplete,
  onVerify,
  pending = false,
}: {
  order: ProductOrderRecord;
  viewer: 'warga' | 'penjual';
  onPay?: (order: ProductOrderRecord) => void;
  onCancel?: (order: ProductOrderRecord) => void;
  onShip?: (order: ProductOrderRecord) => void;
  onComplete?: (order: ProductOrderRecord) => void;
  onVerify?: (order: ProductOrderRecord) => void;
  pending?: boolean;
}) {
  const items = order.product_order_items ?? [];
  const isBuyer = viewer === 'warga';
  const isTunai = order.metode_bayar === 'tunai';
  const counterpart = isBuyer
    ? order.penjual_org?.nama ?? order.penjual?.nama ?? 'Penjual'
    : order.pembeli?.nama ?? 'Warga';

  const canPay =
    isBuyer &&
    order.status === 'menunggu_pembayaran' &&
    order.metode_bayar === 'transfer';
  const canCancelBuyer =
    isBuyer && order.status === 'menunggu_pembayaran';
  const canComplete = isBuyer && order.status === 'dikirim';
  const canVerify = !isBuyer && order.status === 'menunggu_verifikasi';
  const canShip =
    !isBuyer &&
    (order.status === 'dibayar' ||
      (order.status === 'menunggu_pembayaran' && isTunai));
  const canCancelSeller =
    !isBuyer &&
    (order.status === 'menunggu_pembayaran' || order.status === 'dibayar');

  const buyerWhatsApp = whatsappUrl(
    order.nomor_wa,
    `Halo, saya dari ${order.penjual_org?.nama ?? order.penjual?.nama ?? 'penjual'} terkait pesanan ${order.nomor}.`,
  );
  const sellerWhatsApp = order.penjual_org?.telepon
    ? whatsappUrl(
        order.penjual_org.telepon,
        `Halo, saya warga terkait pesanan ${order.nomor}.`,
      )
    : null;

  return (
    <article className="rounded-[22px] border border-black/[0.05] bg-white p-3.5 shadow-[0_1px_2px_rgba(17,21,17,0.02)] sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-bold text-ink sm:text-sm">
            {order.nomor}
          </p>
          <p className="mt-0.5 text-[11px] leading-4 text-muted">
            {isBuyer ? 'Penjual' : 'Warga'}: {counterpart} ·{' '}
            {formatDateTime(order.created_at)}
          </p>
        </div>
        <Badge
          tone={statusTone(order.status, PRODUCT_ORDER_STATUS_TONES)}
          className="px-2.5 py-1 text-[10px]"
        >
          {statusLabel(order.status, PRODUCT_ORDER_STATUS_LABELS)}
        </Badge>
      </div>

      <div className="mt-3 space-y-1.5">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-center gap-2.5 rounded-2xl bg-[#f8faf7] px-3 py-2"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white">
              {item.products?.foto_urls?.[0] ? (
                <img
                  src={item.products.foto_urls[0]}
                  alt={item.nama_produk}
                  className="h-full w-full object-cover"
                />
              ) : (
                <Package className="h-4 w-4 text-muted" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-bold text-ink">
                {item.nama_produk}
              </p>
              <p className="mt-0.5 text-[9px] text-muted">
                {PRODUCT_CONDITION_LABELS[item.kondisi_produk]} ·{' '}
                {item.jumlah} × {formatCurrency(item.harga_satuan)}
              </p>
            </div>
            <p className="shrink-0 whitespace-nowrap text-[11px] font-extrabold text-ink">
              {formatCurrency(item.subtotal)}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-3 grid gap-2 rounded-2xl border border-black/[0.04] px-3.5 py-3 text-[10px] leading-4 text-muted sm:grid-cols-2">
        <p className="flex items-start gap-1.5">
          <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
          <span>
            <span className="font-semibold text-ink">Kirim ke:</span>{' '}
            {order.alamat}
          </span>
        </p>
        <div className="space-y-1">
          <p className="flex items-center gap-1.5">
            <MessageCircle className="h-3 w-3" />
            <span className="font-semibold text-ink">WhatsApp:</span>{' '}
            {order.nomor_wa}
          </p>
          {!isBuyer && buyerWhatsApp && (
            <a
              href={buyerWhatsApp}
              target="_blank"
              rel="noreferrer"
              className="inline-flex font-semibold text-brand-700 hover:text-brand-800"
            >
              Hubungi warga
            </a>
          )}
          {isBuyer && sellerWhatsApp && (
            <a
              href={sellerWhatsApp}
              target="_blank"
              rel="noreferrer"
              className="inline-flex font-semibold text-brand-700 hover:text-brand-800"
            >
              Hubungi penjual
            </a>
          )}
        </div>
        {order.catatan && (
          <p className="sm:col-span-2">
            <span className="font-semibold text-ink">Catatan:</span>{' '}
            {order.catatan}
          </p>
        )}
      </div>

      <div className="mt-3 space-y-2">
        <PaymentHint order={order} isBuyer={isBuyer} />
        {order.bukti_bayar_url && (
          <ProofLink path={order.bukti_bayar_url} />
        )}
      </div>

      <div className="mt-3 flex flex-col gap-3 border-t border-black/[0.04] pt-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-muted">
            Total
          </p>
          <p className="text-base font-extrabold text-brand-900">
            {formatCurrency(order.total)}
          </p>
          {order.metode_bayar && (
            <p className="mt-0.5 text-[10px] text-muted">
              {paymentMethodLabel(order.metode_bayar)}
              {order.dibayar_at
                ? ` · ${formatDateTime(order.dibayar_at)}`
                : ''}
            </p>
          )}
        </div>

        <div className="grid gap-2 sm:flex sm:flex-wrap">
          {canCancelBuyer && (
            <Button
              size="sm"
              variant="danger"
              className="w-full sm:w-auto"
              onClick={() => onCancel?.(order)}
            >
              <XCircle className="h-3.5 w-3.5" />
              Batalkan
            </Button>
          )}
          {canPay && (
            <Button
              size="sm"
              className="w-full sm:w-auto"
              onClick={() => onPay?.(order)}
            >
              <CreditCard className="h-3.5 w-3.5" />
              Bayar &amp; unggah bukti
            </Button>
          )}
          {canComplete && (
            <Button
              size="sm"
              className="w-full sm:w-auto"
              loading={pending}
              onClick={() => onComplete?.(order)}
            >
              {isTunai ? (
                <Banknote className="h-3.5 w-3.5" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {isTunai ? 'Terima & bayar tunai' : 'Pesanan diterima'}
            </Button>
          )}
          {canVerify && (
            <Button
              size="sm"
              className="w-full sm:w-auto"
              loading={pending}
              onClick={() => onVerify?.(order)}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Verifikasi pembayaran
            </Button>
          )}
          {canCancelSeller && (
            <Button
              size="sm"
              variant="danger"
              className="w-full sm:w-auto"
              onClick={() => onCancel?.(order)}
            >
              <XCircle className="h-3.5 w-3.5" />
              Batalkan
            </Button>
          )}
          {canShip && (
            <Button
              size="sm"
              className="w-full sm:w-auto"
              loading={pending}
              onClick={() => onShip?.(order)}
            >
              <Truck className="h-3.5 w-3.5" />
              Kirim pesanan
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
