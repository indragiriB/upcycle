import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  CloudOff,
  CloudUpload,
  History,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useWargaDeposits } from '@/hooks/useDeposits';
import { useOfflineDeposits } from '@/hooks/useOfflineDeposits';
import { removeOfflineDeposit } from '@/lib/offline-deposits';
import { useVerifiedBsuOrganizations } from '@/hooks/useOrganizations';
import { depositWeight } from '@/lib/deposits';
import { depositStage } from '@/lib/status';
import { formatWeight } from '@/lib/utils';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button, buttonStyles } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { DepositCard } from '@/components/deposits/DepositCard';
import { SetorTabs } from '@/components/deposits/SetorTabs';
import type { DepositStatus } from '@/types/database';

type DepositFilter = 'semua' | 'aktif' | 'selesai';

const FILTERS: Array<{ key: DepositFilter; label: string }> = [
  { key: 'semua', label: 'Semua' },
  { key: 'aktif', label: 'Belum selesai' },
  { key: 'selesai', label: 'Selesai' },
];

function matchesFilter(status: DepositStatus, filter: DepositFilter) {
  const stage = depositStage(status);
  if (filter === 'aktif') return stage !== 'selesai';
  if (filter === 'selesai') return stage === 'selesai';
  return true;
}

export function DepositHistoryPage() {
  const { profile } = useAuth();
  const location = useLocation();
  const [filter, setFilter] = useState<DepositFilter>('semua');
  const [queuedNotice, setQueuedNotice] = useState(
    Boolean((location.state as { queued?: boolean } | null)?.queued),
  );
  const [discardingId, setDiscardingId] = useState<string | null>(null);

  usePageTitle('Riwayat setoran');

  const depositsQuery = useWargaDeposits(profile?.id);
  const bsuQuery = useVerifiedBsuOrganizations();
  const offlineQueue = useOfflineDeposits(profile?.id);

  const rows = useMemo(
    () => depositsQuery.data?.pages.flat() ?? [],
    [depositsQuery.data],
  );
  const bsuById = useMemo(
    () => new Map((bsuQuery.data ?? []).map((org) => [org.id, org])),
    [bsuQuery.data],
  );

  const handleDiscard = async (id: string) => {
    setDiscardingId(id);
    try {
      await removeOfflineDeposit(id);
      await offlineQueue.refresh();
    } catch {
      // Bila gagal, item tetap tampil agar pengguna dapat mencoba lagi.
    } finally {
      setDiscardingId(null);
    }
  };

  const filtered = useMemo(
    () => rows.filter((row) => matchesFilter(row.status, filter)),
    [rows, filter],
  );

  const totalWeight = rows.reduce(
    (total, row) => total + depositWeight(row),
    0,
  );
  const activeCount = rows.filter(
    (row) => depositStage(row.status) !== 'selesai',
  ).length;

  if (!profile) return null;

  return (
    <div className="mx-auto max-w-xl space-y-4 pb-6">
      <PageHeader
        eyebrow="Setoran"
        title="Riwayat setoran"
        description="Lihat setoran yang masih diproses dan yang sudah selesai."
        backTo="/dashboard"
        backLabel="Kembali ke dashboard"
        actions={
          <Link
            to="/warga/setor"
            className={buttonStyles({ variant: 'primary', size: 'sm' })}
          >
            Setor sampah
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      />

      <SetorTabs />

      {queuedNotice && (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
          <p className="flex items-start gap-2">
            <CloudOff className="mt-0.5 h-4 w-4 shrink-0" />
            Setoran disimpan di HP ini karena koneksi terputus. Setoran dikirim
            otomatis saat internet kembali.
          </p>
          <button
            type="button"
            onClick={() => setQueuedNotice(false)}
            aria-label="Tutup pemberitahuan"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-amber-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {offlineQueue.count > 0 && (
        <Card className="border-amber-200 bg-amber-50/40 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-amber-700 shadow-sm">
                <CloudOff className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-ink">
                  Menunggu koneksi ({offlineQueue.count})
                </h2>
                <p className="mt-0.5 text-xs leading-5 text-muted">
                  Setoran berikut belum terkirim ke server.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void offlineQueue.flush()}
              loading={offlineQueue.isFlushing}
            >
              <CloudUpload className="h-3.5 w-3.5" />
              Kirim sekarang
            </Button>
          </div>

          <div className="mt-3 space-y-2">
            {offlineQueue.items.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white px-3.5 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">
                    {item.estimasiJenis}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {formatWeight(item.estimasiBeratKg)} ·{' '}
                    {item.metode === 'jemput' ? 'Dijemput BSU' : 'Antar sendiri'}{' '}
                    · {new Date(item.createdAt).toLocaleDateString('id-ID')}
                  </p>
                  {item.lastError && (
                    <p className="mt-1 text-xs leading-5 text-amber-800">
                      Percobaan {item.attempts}x: {item.lastError}
                    </p>
                  )}
                </div>
                <span className="flex shrink-0 items-center gap-1.5">
                  <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-semibold text-amber-800">
                    Belum terkirim
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleDiscard(item.id)}
                    disabled={discardingId === item.id}
                    aria-label={`Hapus setoran ${item.estimasiJenis} dari antrean`}
                    title="Hapus dari antrean"
                    className="flex h-7 w-7 items-center justify-center rounded-full text-amber-700 transition-colors hover:bg-amber-100 disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </span>
              </div>
            ))}
          </div>

          {offlineQueue.message && (
            <p className="mt-2 text-xs leading-5 text-amber-800">
              {offlineQueue.message}
            </p>
          )}
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setFilter(item.key)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
              filter === item.key
                ? 'bg-brand-600 text-white'
                : 'bg-[#f2f5f1] text-muted hover:bg-[#e9eee6] hover:text-ink'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {depositsQuery.isLoading && (
        <div className="space-y-2">
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="flex gap-3 rounded-[20px] border border-black/[0.04] bg-white p-3.5"
            >
              <Skeleton className="h-11 w-11 rounded-2xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-40" />
                <Skeleton className="h-2.5 w-60" />
                <Skeleton className="h-2.5 w-32" />
              </div>
            </div>
          ))}
        </div>
      )}

      {depositsQuery.isError && (
        <Card className="p-4">
          <EmptyState
            icon={History}
            title="Riwayat belum bisa dimuat"
            description="Periksa koneksi lalu coba lagi."
            action={
              <Button
                variant="secondary"
                size="md"
                onClick={() => void depositsQuery.refetch()}
              >
                <RefreshCw className="h-4 w-4" />
                Coba lagi
              </Button>
            }
          />
        </Card>
      )}

      {!depositsQuery.isLoading &&
        !depositsQuery.isError &&
        rows.length === 0 && (
          <Card className="p-4">
            <EmptyState
              icon={History}
              title="Belum ada setoran"
              description="Setor sampah pertamamu, nanti hasilnya muncul di sini."
              action={
                <Link
                  to="/warga/setor"
                  className={buttonStyles({ variant: 'primary', size: 'md' })}
                >
                  Setor sampah
                  <ArrowRight className="h-4 w-4" />
                </Link>
              }
            />
          </Card>
        )}

      {!depositsQuery.isLoading &&
        !depositsQuery.isError &&
        rows.length > 0 &&
        filtered.length === 0 && (
          <Card className="p-4">
            <EmptyState
              icon={History}
              title="Belum ada setoran di bagian ini"
              description="Coba pilih Semua untuk melihat seluruh setoran."
            />
          </Card>
        )}

      {filtered.length > 0 && (
        <div className="space-y-2">
          {filtered.map((deposit) => {
            const bsu = bsuById.get(deposit.bsu_id);
            return (
              <DepositCard
                key={deposit.id}
                deposit={deposit}
                href={`/warga/setoran/${deposit.id}`}
                contextLabel={bsu?.nama ?? null}
                simplifiedStatus
              />
            );
          })}
        </div>
      )}

      {depositsQuery.hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="secondary"
            size="md"
            onClick={() => void depositsQuery.fetchNextPage()}
            loading={depositsQuery.isFetchingNextPage}
          >
            <RefreshCw className="h-4 w-4" />
            Muat lebih banyak
          </Button>
        </div>
      )}

      {rows.length > 0 && (
        <p className="px-1 text-xs text-muted">
          {activeCount > 0
            ? `${activeCount} setoran masih diproses.`
            : 'Semua setoran sudah selesai.'}{' '}
          Total berat {formatWeight(totalWeight)}.
        </p>
      )}
    </div>
  );
}
