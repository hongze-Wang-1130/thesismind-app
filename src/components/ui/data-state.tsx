import { LoadError } from "@/components/ui/load-error";
import { cn } from "@/lib/utils";
import { BUSY } from "@/lib/busyCopy";

/** 门户的“加载中 / 读失败 / 空 / 有数据”四态（2026-10-13；管理端有自己的一套 admin/shared.tsx 的 ListSkeleton / ErrorState / EmptyState）。
 *
 *  加载中：骨架按真实版面画（几行、多大，参照后台客户列表 admin/AdminUsersPage.tsx 的 ListSkeleton），外面一层 role=status +
 *  aria-busy，读屏只念一句“正在加载”——不念一屏灰块，也不每次刷新都念。
 *  读失败说读失败、给重试（components/ui/load-error.tsx），不能说成“还没有”；空要写清是哪一种“没有”。 */

export function LoadingRegion({
  label = BUSY.loading,
  className,
  children,
}: {
  /** 读屏念的那一句（默认“正在加载…”） */
  label?: string;
  className?: string;
  /** 骨架 */
  children?: React.ReactNode;
}) {
  return (
    <div role="status" aria-busy="true" data-slot="loading-region" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** 一块列表的骨架：一行一个圆头像 / 图标 + 两行字 + 右边一个小块（我的论文、流水、记录这类列表的通用版面） */
export function ListSkeletonRows({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70", className)} aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-3 px-4 py-3.5">
          <span className="skeleton size-9 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <span className="skeleton block h-3.5 w-2/5 rounded-md" />
            <span className="skeleton block h-3 w-3/5 max-w-full rounded-md" />
          </div>
          <span className="skeleton hidden h-7 w-16 rounded-full sm:block" />
        </div>
      ))}
    </div>
  );
}

export function DataState({
  loading,
  error,
  onRetry,
  retrying,
  empty,
  isEmpty = false,
  skeleton,
  loadingLabel,
  className,
  children,
}: {
  loading: boolean;
  error?: unknown;
  onRetry?: () => void;
  retrying?: boolean;
  /** 空的时候显示什么（写清是哪一种“没有”） */
  empty?: React.ReactNode;
  isEmpty?: boolean;
  /** 加载中的骨架；不给就用通用的列表骨架 */
  skeleton?: React.ReactNode;
  loadingLabel?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  if (loading) {
    return (
      <LoadingRegion label={loadingLabel} className={className}>
        {skeleton ?? <ListSkeletonRows />}
      </LoadingRegion>
    );
  }
  if (error && onRetry) return <LoadError error={error} onRetry={onRetry} retrying={retrying} compact className={className} />;
  if (isEmpty && empty) return <div className={className}>{empty}</div>;
  return <>{children}</>;
}
