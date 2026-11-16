import { supabase } from '@/lib/supabase';
import { compressImage } from '@/lib/images';
import { validatePaymentProof } from '@/lib/payment-proof';

const BUCKET = 'order-payment-proofs';

export function formatBankAccount(value: string | null | undefined) {
  const digits = (value ?? '').replace(/\D/g, '');
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function validateOrderPaymentProof(file: File) {
  return validatePaymentProof(file);
}

export async function uploadOrderPaymentProof(orderId: string, file: File) {
  const validation = validateOrderPaymentProof(file);
  if (validation) throw new Error(validation);

  const { file: compressed } = await compressImage(file, {
    maxWidth: 1600,
    maxHeight: 1600,
    quality: 0.82,
    maxBytes: 1.2 * 1024 * 1024,
  });

  const path = `${orderId}/bukti-${Date.now()}.jpg`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, compressed, {
      cacheControl: '3600',
      contentType: compressed.type,
      upsert: false,
    });

  if (error) {
    throw new Error(
      error.message.toLowerCase().includes('bucket not found')
        ? 'Bucket bukti transfer pesanan belum tersedia. Terapkan migrasi terbaru terlebih dahulu.'
        : 'Bukti transfer gagal diunggah. Periksa koneksi lalu coba lagi.',
    );
  }

  return path;
}

export async function getOrderPaymentProofSignedUrl(path: string) {
  if (/^https?:\/\//.test(path)) return path;

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, 60 * 60);

  if (error) {
    throw new Error(
      'Bukti transfer tidak bisa dibuka. Pastikan bucket dan policy storage sudah diterapkan.',
    );
  }

  return data.signedUrl;
}
