import { useSyncExternalStore } from "react";
import { getChatwootAccountId, subscribeChatwootAccountId } from "@/lib/chatwootRuntimeConfig";

// Reactive read of the same account id getChatwootAccountId() exposes
// synchronously — use this in hooks/components that must wait for it to be
// resolved (e.g. disable a query until it's non-null) instead of reading
// getChatwootAccountId() once at render/queryFn time.
export const useChatwootAccountId = (): number | null =>
    useSyncExternalStore(subscribeChatwootAccountId, getChatwootAccountId, getChatwootAccountId);
