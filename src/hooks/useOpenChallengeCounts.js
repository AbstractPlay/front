import { useEffect, useMemo, useState } from "react";
import { callAuthApi } from "../lib/api";
import { parseAuthResponse } from "../lib/parseAuthResponse";

const DEBOUNCE_MS = 300;

function variantUidsKey(variantUids) {
  if (!variantUids?.length) {
    return "";
  }
  return [...variantUids].sort((a, b) => a.localeCompare(b)).join("|");
}

/**
 * @param {{
 *   metaGame?: string | null,
 *   numPlayers?: number,
 *   variants?: string[],
 *   enabled?: boolean,
 * }} options
 */
export function useOpenChallengeCounts({
  metaGame,
  numPlayers,
  variants,
  enabled = true,
}) {
  const [counts, setCounts] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const variantsKey = useMemo(() => variantUidsKey(variants), [variants]);

  useEffect(() => {
    if (!enabled || !metaGame || numPlayers === undefined || numPlayers < 2) {
      setCounts(null);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const timer = setTimeout(() => {
      (async () => {
        try {
          const res = await callAuthApi(
            "open_challenge_counts",
            {
              metaGame,
              numPlayers,
              variants: variants ?? [],
            },
            false
          );
          const parsed = await parseAuthResponse(res);
          if (!parsed.ok) {
            throw new Error(parsed.error);
          }
          if (!cancelled) {
            setCounts(parsed.data);
          }
        } catch (err) {
          if (!cancelled) {
            setError(err.message || String(err));
            setCounts(null);
          }
        } finally {
          if (!cancelled) {
            setLoading(false);
          }
        }
      })();
    }, DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [enabled, metaGame, numPlayers, variantsKey, variants]);

  return { counts, loading, error };
}