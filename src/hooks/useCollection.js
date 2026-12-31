import { useCallback, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";

export default function useCollection(entity, { query = {}, sort = "-created_date", limit = 200 } = {}) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0);
  const key = JSON.stringify(query);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    base44.entities[entity]
      .filter(query, { sort, limit })
      .then((page) => {
        if (!alive) return;
        setItems(Array.isArray(page) ? page : page?.items ?? []);
        setError(null);
      })
      .catch((err) => {
        if (alive) setError(err);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity, key, sort, limit, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { items, loading, error, reload };
}
