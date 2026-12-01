import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { companyName } from "@/lib/feed/format";

export type RowItem = { ticker: string; showInFeed: boolean };

export function WatchlistRow({
  item,
  error,
  onToggle,
  onRemove,
  removeRef,
}: {
  item: RowItem;
  error?: string;
  onToggle: () => void;
  onRemove: () => void;
  removeRef: (node: HTMLButtonElement | null) => void;
}) {
  const { ticker, showInFeed } = item;
  const name = companyName(ticker);
  return (
    <li className="flex flex-col gap-2 rounded-[14px] border bg-card px-4 py-3 text-card-foreground md:px-5">
      <div className="flex min-h-[3.25rem] items-center gap-3 md:min-h-[3.5rem]">
        <span
          aria-hidden="true"
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold",
            showInFeed ? "text-link" : "text-muted-foreground",
          )}
        >
          {ticker.charAt(0)}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span
            className={cn(
              "truncate text-sm font-bold",
              !showInFeed && "text-muted-foreground",
            )}
          >
            {ticker}
          </span>
          <span
            className={cn(
              "truncate text-[0.6875rem] text-muted-foreground",
              !name && "italic",
            )}
          >
            {name ?? "Name unavailable"}
          </span>
        </div>
        <span
          aria-hidden="true"
          className="hidden text-xs font-semibold text-muted-foreground md:inline"
        >
          In feed
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={showInFeed}
          aria-label={`In feed, ${ticker}`}
          onClick={onToggle}
          className={cn(
            "relative h-5 w-[2.125rem] shrink-0 rounded-full border transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            // A bigger target than the track.
            "before:absolute before:-inset-2.5 before:content-['']",
            showInFeed
              ? "border-transparent bg-link"
              : "border-input bg-muted dark:bg-input/60",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "absolute top-1/2 left-0.5 size-4 -translate-y-1/2 rounded-full bg-white shadow-sm transition-transform",
              showInFeed
                ? "translate-x-3.5"
                : "translate-x-0 dark:bg-muted-foreground",
            )}
          />
        </button>
        <Button
          ref={removeRef}
          variant="outline"
          aria-label={`Remove ${ticker}`}
          onClick={onRemove}
          className="h-8 rounded-[9px] px-3 text-xs font-semibold md:w-[5.625rem]"
        >
          Remove
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </li>
  );
}
