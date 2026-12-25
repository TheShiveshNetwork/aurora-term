import { Github, User } from "lucide-react";
import { useAccount } from "../../hooks/useAccount";
import { signInOAuth, signOut } from "../../lib/cloud";
import { Button } from "../ui/Button";
import { ErrorText, FieldRow, SectionTitle } from "./SettingsShared";

export default function AccountsSettingsView() {
  const { account, isSignedIn, isBusy, error, run } = useAccount();

  return (
    <div id="setting-account" className="space-y-5">
      <SectionTitle>Account</SectionTitle>

      {isSignedIn ? (
        <>
          <div className="flex items-center gap-3 px-1 py-1">
            <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 bg-[rgba(90,200,150,0.14)] text-[#5AC896]">
              <User size={16} />
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold truncate text-[#E8EAF0]">
                {account?.username ?? account?.email ?? "Signed in"}
              </div>
              <div className="text-[11px] truncate text-[rgba(232,234,240,0.35)]">{account?.email}</div>
            </div>
          </div>
          <FieldRow label="Sign out" description="Sign out of your Aurora account on this device">
            <Button variant="secondary" size="sm" disabled={isBusy} onClick={() => run(signOut)}>
              Sign out
            </Button>
          </FieldRow>
        </>
      ) : (
        <div className="space-y-2">
          <p className="text-[11px] text-[rgba(232,234,240,0.35)]">
            Sign in with GitHub to sync your Aurora settings across devices.
          </p>
          <Button variant="secondary" size="md" className="w-full" disabled={isBusy} onClick={() => run(signInOAuth)}>
            <Github size={13} /> Continue with GitHub
          </Button>
        </div>
      )}
      <ErrorText text={error} />
    </div>
  );
}
