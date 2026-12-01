'use client';

import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useThemeStore } from '@/lib/stores/theme.store';

interface LoadMoreProps {
  /** Items currently shown. */
  shown: number;
  /** Total on the server. */
  total: number;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}

/** "Showing X of Y" plus a "Load more" button while more pages remain. */
export default function LoadMore({ shown, total, hasMore, loadingMore, onLoadMore }: LoadMoreProps) {
  const primary = useThemeStore((s) => s.primary);
  if (shown === 0) return null;

  return (
    <div className="flex flex-col items-center gap-2 mt-6">
      <p className="text-xs text-muted-foreground" aria-live="polite">
        Showing {shown} of {total}
      </p>
      {hasMore && (
        <Button
          type="button"
          variant="outline"
          onClick={onLoadMore}
          disabled={loadingMore}
          aria-busy={loadingMore}
          style={{ borderColor: primary, color: primary }}
        >
          {loadingMore && <Loader2 className="animate-spin" />}
          {loadingMore ? 'Loading…' : 'Load more'}
        </Button>
      )}
    </div>
  );
}
