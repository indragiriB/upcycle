import { normalizeWhatsApp, toNumber } from '@/lib/utils';
import type {
  DepositRecord,
  DepositStatus,
  PaymentMethod,
} from '@/types/database';

export const ACTIVE_DEPOSIT_STATUSES: DepositStatus[] = [
  'diajukan',
  'dijadwalkan',
  'dicek_dibayar',
  'dikonfirmasi',
  'dikirim_ke_bsi',
];

export const COMPLETED_DEPOSIT_STATUSES: DepositStatus[] = [
  'dipublikasikan',
  'dibeli_industri',
  'diambil_bsi',
  'diambil_industri',
];

export const WAITING_DEPOSIT_STATUSES: DepositStatus[] = [
  'diajukan',
  'dijadwalkan',
];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  tunai: 'Tunai',
  transfer: 'Transfer bank',
};

export function paymentMethodLabel(method: PaymentMethod | null | undefined) {
  return method ? PAYMENT_METHOD_LABELS[method] : '—';
}

export function depositWeight(deposit: DepositRecord) {
  const itemWeight = (deposit.deposit_items ?? []).reduce(
    (total, item) => total + toNumber(item.berat_final_kg),
    0,
  );
  return itemWeight > 0 ? itemWeight : toNumber(deposit.estimasi_berat_kg);
}

export function isValidWhatsApp(value: string) {
  const normalized = normalizeWhatsApp(value);
  return /^628[1-9][0-9]{6,10}$/.test(normalized);
}

export function normalizedWhatsApp(value: string) {
  return normalizeWhatsApp(value);
}

export type BsuDepositAction = 'schedule' | 'weigh' | 'send' | null;

export function bsuDepositAction(
  deposit: Pick<DepositRecord, 'metode' | 'status'>,
): BsuDepositAction {
  if (deposit.metode === 'jemput' && deposit.status === 'diajukan') {
    return 'schedule';
  }
  if (
    (deposit.metode === 'antar' && deposit.status === 'diajukan') ||
    (deposit.metode === 'jemput' && deposit.status === 'dijadwalkan')
  ) {
    return 'weigh';
  }
  if (deposit.status === 'dikonfirmasi') {
    return 'send';
  }
  return null;
}


