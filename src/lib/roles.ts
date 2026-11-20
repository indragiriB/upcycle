import type { AppRole, OrganizationType } from '@/types/database';

export const ROLE_LABELS: Record<AppRole, string> = {
  warga: 'Warga',
  bsu: 'Petugas BSU',
  bsi: 'Petugas BSI',
  industri: 'Industri',
};

export const ROLE_DESCRIPTIONS: Record<AppRole, string> = {
  warga: 'Setor sampah, pantau pembayaran, dan jual hasil kreatifmu.',
  bsu: 'Kelola setoran warga, penimbangan, pembayaran, kas BSU, dan master jenis sampah.',
  bsi: 'Kelola data masuk, stok gabungan, pesanan, verifikasi organisasi, dan pengguna.',
  industri: 'Beli stok BSI, atur pengambilan, dan pasarkan produk daur ulang.',
};

export const ROLE_SHORT_LABELS: Record<AppRole, string> = {
  warga: 'Warga',
  bsu: 'BSU',
  bsi: 'BSI',
  industri: 'Industri',
};

export const ORG_TYPE_LABELS: Record<OrganizationType, string> = {
  bsu: 'Bank Sampah Unit',
  bsi: 'Bank Sampah Induk',
  industri: 'Industri Daur Ulang',
};

export const ORG_TYPE_SHORT_LABELS: Record<OrganizationType, string> = {
  bsu: 'BSU',
  bsi: 'BSI',
  industri: 'Industri',
};
