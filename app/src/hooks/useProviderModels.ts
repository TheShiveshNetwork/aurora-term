import type { ModelInfo, ProviderName } from "@aurora/types";
import { useCallback, useEffect, useState } from "react";
import { errorMessage } from "../lib/errors";
import { ai } from "../lib/ipc";

/** The models that a provider offers now, once the app can ask for them. */
export function useProviderModels(name: ProviderName, isUsable: boolean) {
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      setModels(await ai.fetchModels(name));
    } catch (reason) {
      setModels([]);
      setError(errorMessage(reason));
    }
    setIsLoading(false);
  }, [name]);

  useEffect(() => {
    if (isUsable) void load();
    else setModels([]);
  }, [isUsable, load]);

  return { models, isLoading, error, load };
}
