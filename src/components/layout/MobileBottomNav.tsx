import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Ellipsis } from 'lucide-react';
import { NAVIGATION } from '@/config/navigation';
import { cn } from '@/lib/utils';
import type { AppRole } from '@/types/database';

export function MobileBottomNav({ role }: { role: AppRole }) {
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);

  const primaryItems = NAVIGATION[role].filter(
    (item) => !item.hidden && !item.bottomHidden,
  );
  const moreItems = NAVIGATION[role].filter(
    (item) => !item.hidden && item.bottomHidden,
  );
  const moreActive = moreItems.some(
    (item) =>
      location.pathname === item.to ||
      location.pathname.startsWith(`${item.to}/`),
  );
  const totalColumns = primaryItems.length + (moreItems.length > 0 ? 1 : 0);

  useEffect(() => {
    setMoreOpen(false);
  }, [location.pathname]);

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 px-3 lg:hidden"
      style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
    >
      <nav
        aria-label="Navigasi bawah"
        className="relative mx-auto max-w-lg rounded-[24px] border border-black/[0.06] bg-white/95 p-1.5 shadow-float backdrop-blur-xl"
      >
        {moreOpen && moreItems.length > 0 && (
          <div className="absolute inset-x-1.5 bottom-full mb-2 overflow-hidden rounded-[20px] border border-black/[0.06] bg-white p-1.5 shadow-float">
            {moreItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMoreOpen(false)}
                  className="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-[12px] font-semibold text-ink transition-colors hover:bg-[#f2f5f1]"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                    <Icon className="h-[17px] w-[17px]" strokeWidth={2.1} />
                  </span>
                  {item.label}
                </Link>
              );
            })}
          </div>
        )}

        <div
          className="grid gap-0.5"
          style={{
            gridTemplateColumns: `repeat(${totalColumns}, minmax(0, 1fr))`,
          }}
        >
          {primaryItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'group flex min-w-0 flex-col items-center gap-1 rounded-[18px] px-1 py-1.5 transition-colors',
                    isActive ? 'text-brand-800' : 'text-[#858d86]',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={cn(
                        'flex h-8 w-8 items-center justify-center rounded-full transition-all duration-200',
                        isActive
                          ? 'bg-brand-600 text-white shadow-[0_6px_16px_-6px_rgba(22,163,74,0.9)]'
                          : 'bg-transparent group-hover:bg-[#f2f5f1]',
                      )}
                    >
                      <Icon className="h-[18px] w-[18px]" strokeWidth={2.1} />
                    </span>
                    <span
                      className={cn(
                        'max-w-full truncate text-[10px] leading-none tracking-tight',
                        isActive ? 'font-bold' : 'font-medium',
                      )}
                    >
                      {item.shortLabel ?? item.label}
                    </span>
                  </>
                )}
              </NavLink>
            );
          })}

          {moreItems.length > 0 && (
            <button
              type="button"
              onClick={() => setMoreOpen((value) => !value)}
              aria-expanded={moreOpen}
              aria-label="Menu lainnya"
              className={cn(
                'group flex min-w-0 flex-col items-center gap-1 rounded-[18px] px-1 py-1.5 transition-colors',
                moreOpen || moreActive ? 'text-brand-800' : 'text-[#858d86]',
              )}
            >
              <span
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-full transition-all duration-200',
                  moreOpen || moreActive
                    ? 'bg-brand-600 text-white shadow-[0_6px_16px_-6px_rgba(22,163,74,0.9)]'
                    : 'bg-transparent group-hover:bg-[#f2f5f1]',
                )}
              >
                <Ellipsis className="h-[18px] w-[18px]" strokeWidth={2.1} />
              </span>
              <span
                className={cn(
                  'max-w-full truncate text-[10px] leading-none tracking-tight',
                  moreOpen || moreActive ? 'font-bold' : 'font-medium',
                )}
              >
                Lainnya
              </span>
            </button>
          )}
        </div>
      </nav>
    </div>
  );
}
