import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/context";

export interface ApiResource<T> {
  /** Último dato traído; `initial` hasta la primera carga. */
  data: T;
  /** Si ya terminó la primera carga bien (para no mostrar "vacío" antes de tiempo). */
  loaded: boolean;
  /** Error de la última carga (se limpia en la próxima que salga bien). */
  error: string | null;
  /** Vuelve a pedir el dato (ej. después de crear o borrar algo). */
  reload: () => Promise<void>;
  /** Para actualizaciones optimistas o por socket sin volver a pedir. */
  setData: Dispatch<SetStateAction<T>>;
}

/**
 * Patrón de carga compartido por las páginas: pide el dato con el token de la
 * sesión, lo vuelve a pedir cuando cambia el token y, si se pasa
 * `intervalMs`, cada tanto mientras la página está abierta. Si una recarga
 * falla se conservan los datos anteriores.
 *
 * El `loader` puede ser una función nueva en cada render: se usa siempre la
 * última sin volver a disparar la carga.
 */
export function useApi<T>(
  loader: (token: string) => Promise<T>,
  initial: T,
  options: { intervalMs?: number } = {},
): ApiResource<T> {
  const { token } = useAuth();
  const [data, setData] = useState<T>(initial);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loaderRef = useRef(loader);
  useEffect(() => {
    loaderRef.current = loader;
  });

  // Descarta respuestas viejas si se pidió otra carga mientras tanto.
  const requestId = useRef(0);

  const reload = useCallback(async () => {
    if (!token) return;
    const id = ++requestId.current;
    try {
      const result = await loaderRef.current(token);
      if (id !== requestId.current) return;
      setData(result);
      setLoaded(true);
      setError(null);
    } catch (err) {
      if (id !== requestId.current) return;
      setError(err instanceof ApiError ? err.message : "No se pudieron cargar los datos");
    }
  }, [token]);

  const { intervalMs } = options;
  useEffect(() => {
    reload();
    if (!intervalMs) return;
    const interval = window.setInterval(() => {
      reload();
    }, intervalMs);
    return () => window.clearInterval(interval);
  }, [reload, intervalMs]);

  return { data, loaded, error, reload, setData };
}
