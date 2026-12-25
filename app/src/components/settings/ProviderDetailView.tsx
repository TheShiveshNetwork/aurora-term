import type { ProviderName } from "@aurora/types";
import { RefreshCw, Trash } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useProviderModels } from "../../hooks/useProviderModels";
import { ai } from "../../lib/ipc";
import { syncProviderModelDefaults } from "../../lib/modelDefaults";
import { notifyError } from "../../lib/notify";
import { getProvider } from "../../lib/providers";
import { Button } from "../ui/Button";
import { Combobox } from "../ui/Combobox";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { Input, SecretInput } from "../ui/Input";
import { ProviderIcon } from "./ProviderIcon";
import { SelectedBadge, useSettings } from "./SettingsShared";

const LABEL_CLASS = "text-xs font-medium text-[#E8EAF0]/50 tracking-wider";

interface ProviderDetailViewProps {
  name: ProviderName;
  onClose: () => void;
}

export function ProviderDetailView({ name, onClose }: ProviderDetailViewProps) {
  const { draft, updateDraft, setActiveProvider } = useSettings();
  const { displayName, requiresApiKey, editableBaseUrl, defaultBaseUrl } = getProvider(name);
  const settings = draft.config.ai[name];
  const isSelected = draft.config.ai.active_provider === name;
  // One model is used for everything. New installations have none chosen yet.
  const model = settings.selected_model || settings.balanced_model || settings.fast_model || settings.powerful_model;

  const [hasKey, setHasKey] = useState(false);
  const [newKey, setNewKey] = useState("");
  const [isKeyMissing, setIsKeyMissing] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [isEditingUrl, setIsEditingUrl] = useState(false);
  const isUsable = !requiresApiKey || hasKey;
  const { models, isLoading, error, load } = useProviderModels(name, isUsable);

  const refreshKeyStatus = useCallback(async () => {
    const status = await ai.getProviderStatus();
    setHasKey(status[name]);
  }, [name]);

  useEffect(() => {
    refreshKeyStatus().catch(notifyError);
  }, [refreshKeyStatus]);

  const saveKey = async () => {
    try {
      await ai.saveApiKey(name, newKey);
      setNewKey("");
      if (hasKey) void load();
      await refreshKeyStatus();
      void syncProviderModelDefaults();
    } catch (reason) {
      notifyError(reason);
    }
  };

  const removeKey = async () => {
    setIsRemoving(false);
    try {
      await ai.deleteApiKey(name);
      await refreshKeyStatus();
    } catch (reason) {
      notifyError(reason);
    }
  };

  const select = () => {
    if (!isUsable) {
      setIsKeyMissing(true);
      return;
    }
    void setActiveProvider(name);
    onClose();
  };

  return (
    <>
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.04]">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-white/[0.02] border border-white/[0.04]">
            <ProviderIcon name={name} size={18} />
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-[#E8EAF0]">{displayName}</span>
              {isSelected && <SelectedBadge />}
            </div>
            <span className={`text-xs ${isUsable ? "text-green-400/60" : "text-red-400/60"}`}>
              {!requiresApiKey ? "Available" : hasKey ? "API key configured" : "No API key"}
            </span>
          </div>
        </div>
        {!isSelected && <Button onClick={select}>Set as default</Button>}
      </div>

      <div className="p-4 space-y-4">
        {requiresApiKey ? (
          <div>
            <div className={`${LABEL_CLASS} mb-1.5`}>API Key</div>
            <div className="flex items-center gap-2">
              <div className={`flex-1 rounded-[8px] ${isKeyMissing ? "ring-1 ring-error" : ""}`}>
                <SecretInput
                  value={newKey}
                  onChange={(value) => {
                    setNewKey(value);
                    setIsKeyMissing(false);
                  }}
                  placeholder={hasKey ? "Saved. Enter a new key to replace it" : `Enter ${displayName} API key`}
                />
              </div>
              <Button onClick={saveKey} disabled={!newKey}>
                Save key
              </Button>
              {hasKey && (
                <Button variant="secondary" title="Remove API key" onClick={() => setIsRemoving(true)}>
                  <Trash size={14} />
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="text-[12px] text-[#E8EAF0]/40 px-3 py-2 rounded-lg bg-white/[0.02] border border-white/[0.04]">
            {displayName} runs locally, so it needs no API key.
          </div>
        )}

        {editableBaseUrl && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className={LABEL_CLASS}>Base URL</span>
              <Button variant="ghost" size="sm" onClick={() => setIsEditingUrl(!isEditingUrl)}>
                {isEditingUrl ? "Done" : "Edit"}
              </Button>
            </div>
            {isEditingUrl ? (
              <Input
                value={settings.base_url ?? ""}
                onChange={(url) =>
                  updateDraft(({ config }) => {
                    config.ai[name].base_url = url || null;
                  })
                }
                placeholder={defaultBaseUrl ?? ""}
              />
            ) : (
              <div className="px-3 py-1.5 text-[12px] font-mono rounded-lg bg-white/[0.02] border border-white/[0.04]">
                {settings.base_url || defaultBaseUrl}
              </div>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className={LABEL_CLASS}>Model</span>
            {isUsable && (
              <Button variant="ghost" size="sm" onClick={load} disabled={isLoading}>
                <RefreshCw size={10} className={isLoading ? "animate-spin" : ""} />
                {isLoading ? "Loading" : "Refresh"}
              </Button>
            )}
          </div>
          {isUsable ? (
            <>
              {error ? (
                <p className="text-xs text-red-400/60" title={error}>
                  Could not fetch the models. Enter the ID of a model below.
                </p>
              ) : (
                <p className="text-xs text-[#E8EAF0]/40">
                  {isLoading ? "Fetching available models..." : `${models.length} models available`}
                </p>
              )}
              {!isLoading && models.length > 0 && model && !models.some(({ id }) => id === model) && (
                <p className="text-xs text-amber-400/80">
                  <span className="font-medium">{model}</span> isn't in {displayName}'s available models. Pick a current
                  model below.
                </p>
              )}
              <Combobox
                value={model}
                options={models.map(({ id, display_name }) => ({ id, label: display_name }))}
                placeholder="Model ID"
                onChange={(id) =>
                  updateDraft(({ config }) => {
                    config.ai[name].selected_model = id;
                  })
                }
              />
              <p className="text-[10px] text-[#E8EAF0]/30">
                This single model is used for all AI features in both the agent view and terminal view.
              </p>
            </>
          ) : (
            <p className="text-xs text-[#E8EAF0]/50">Add an API key above to load the available models.</p>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={isRemoving}
        title="Remove API Key"
        description={`Are you sure you want to remove the ${displayName} API key?`}
        confirmLabel="Remove"
        variant="danger"
        onConfirm={removeKey}
        onCancel={() => setIsRemoving(false)}
      />
    </>
  );
}
