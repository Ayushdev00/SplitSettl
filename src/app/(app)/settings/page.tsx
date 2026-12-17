"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Cloud,
  Database,
  History,
  LogOut,
  RefreshCw,
  ShieldCheck,
  User,
} from "lucide-react";
import { useCloudSyncStatus } from "@/lib/cloud-sync";
import { logoutLocalAccount, useLocalAuth } from "@/lib/local-auth-store";
import { useLocalProfile } from "@/lib/local-profile-store";
import { MemberAvatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { useToast } from "@/components/ui/toast";

function ProfileFormInner({
  initialName,
  initialUpi,
  onSave,
}: {
  initialName: string;
  initialUpi: string;
  onSave: (name: string, upi: string) => void;
}) {
  const [displayName, setDisplayName] = React.useState(initialName);
  const [upiId, setUpiId] = React.useState(initialUpi);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(displayName, upiId);
      }}
      className="space-y-4"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="profile-name"
            className="mb-1.5 block text-xs font-medium text-muted-foreground"
          >
            Display Name (matches your member name in groups)
          </label>
          <input
            id="profile-name"
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={32}
            placeholder="e.g. Aarav"
            className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm focus:border-accent focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="profile-upi"
            className="mb-1.5 block text-xs font-medium text-muted-foreground"
          >
            Default UPI ID (optional, for Settlement QR)
          </label>
          <input
            id="profile-upi"
            type="text"
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
            placeholder="e.g. aarav@okaxis"
            className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm focus:border-accent focus:outline-none"
          />
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="submit" size="sm">
          Save Profile
        </Button>
      </div>
    </form>
  );
}

/**
 * Profile, active account switcher/sign-out, appearance, and Neon Cloud Sync settings page.
 */
export default function SettingsPage() {
  const router = useRouter();
  const { profile, updateProfile } = useLocalProfile();
  const { session, isSignedIn, authMode, cloudAuthEnabled } = useLocalAuth();
  const { syncState, lastSyncedAt, errorMessage, refreshNow } =
    useCloudSyncStatus();
  const { showToast } = useToast();
  const [refreshing, setRefreshing] = React.useState(false);

  const handleSaveProfile = (name: string, upi: string) => {
    updateProfile({
      displayName: name.trim() || "Aarav",
      upiId: upi.trim(),
    });
    showToast("Saved profile preferences");
  };

  const handleSignOut = async () => {
    await logoutLocalAccount();
    showToast("Signed out");
    router.push("/signup");
  };

  const handleManualSync = async () => {
    setRefreshing(true);
    await refreshNow();
    setRefreshing(false);
    showToast("Synced with Neon Postgres");
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Profile &amp; Settings
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your active account, personal balance identity, appearance, and
          cloud sync.
        </p>
      </div>

      {/* Active Account Card */}
      <Card>
        <CardHeader className="border-b border-border pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <User className="h-4 w-4 text-accent" />
              Active Account
            </CardTitle>
            <Badge variant={isSignedIn ? "accent" : "default"}>
              {authMode === "cloud"
                ? "Neon Cloud Account"
                : isSignedIn
                  ? "Local Account"
                  : "Signed Out"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-4">
          <div className="flex items-center gap-3">
            <MemberAvatar
              name={session?.fullName || profile.displayName || "User"}
              size="md"
            />
            <div>
              <p className="text-sm font-semibold text-foreground">
                {session?.fullName || profile.displayName}
              </p>
              <p className="text-xs text-muted-foreground">
                {isSignedIn
                  ? session?.email
                  : "Using shared guest workspace in this browser"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {isSignedIn ? (
              <>
                <Link href="/login">
                  <Button variant="outline" size="sm">
                    Switch Account
                  </Button>
                </Link>
                <Button variant="danger" size="sm" onClick={handleSignOut}>
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </Button>
              </>
            ) : (
              <>
                <Link href="/login">
                  <Button variant="outline" size="sm">
                    Sign in
                  </Button>
                </Link>
                <Link href="/signup">
                  <Button size="sm">Create Account</Button>
                </Link>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Personal Identity */}
      <Card>
        <CardHeader className="border-b border-border pb-4">
          <CardTitle className="text-base">Personal Balance Identity</CardTitle>
        </CardHeader>
        <CardContent className="pt-5">
          <ProfileFormInner
            key={`${session?.accountId ?? "guest"}-${profile.displayName}-${profile.upiId}`}
            initialName={profile.displayName}
            initialUpi={profile.upiId}
            onSave={handleSaveProfile}
          />
        </CardContent>
      </Card>

      {/* Appearance */}
      <Card>
        <CardHeader className="border-b border-border pb-3">
          <CardTitle className="text-base">Appearance &amp; Theme</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-4">
          <div>
            <p className="text-sm font-medium text-foreground">
              Dark / Light Mode
            </p>
            <p className="text-xs text-muted-foreground">
              Switch between splitsettl.&apos;s dark fintech palette (#0C0E12)
              and warm light theme.
            </p>
          </div>
          <ThemeToggle />
        </CardContent>
      </Card>

      {/* Neon Cloud Sync & Backups */}
      <Card>
        <CardHeader className="border-b border-border pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <Cloud className="h-4 w-4 text-accent" />
              Neon Postgres Cloud Sync &amp; Auth
            </CardTitle>
            <Badge variant={cloudAuthEnabled ? "accent" : "default"}>
              {cloudAuthEnabled ? "Connected" : "Local Browser Mode"}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-4 pt-4 text-sm">
          {cloudAuthEnabled ? (
            authMode === "cloud" && session ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-foreground">
                    <ShieldCheck className="h-4 w-4 text-accent" />
                    <span>
                      Syncing live to Neon Lakebase Postgres as{" "}
                      <strong>{session.email}</strong>
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={refreshing || syncState === "syncing"}
                      onClick={handleManualSync}
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          refreshing ? "animate-spin" : ""
                        }`}
                      />
                      Sync Now
                    </Button>
                    <Button variant="outline" size="sm" onClick={handleSignOut}>
                      Sign out
                    </Button>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Status:{" "}
                  <span className="font-medium text-foreground capitalize">
                    {syncState}
                  </span>
                  {lastSyncedAt
                    ? ` · Last synced ${new Date(lastSyncedAt).toLocaleTimeString()}`
                    : ""}
                  {errorMessage ? ` · Error: ${errorMessage}` : ""}
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-muted-foreground">
                  Neon Cloud Auth &amp; Postgres are ready. Sign in or create an
                  account to sync groups across phones and invite friends.
                </span>
                <div className="flex gap-2">
                  <Link href="/login">
                    <Button size="sm">Sign in</Button>
                  </Link>
                  <Link href="/signup">
                    <Button variant="outline" size="sm">
                      Create account
                    </Button>
                  </Link>
                </div>
              </div>
            )
          ) : (
            <div className="space-y-3 text-xs leading-relaxed text-muted-foreground">
              <p>
                Running in local browser mode. To enable cross-device sync,
                ensure Neon environment variables are configured on the server.
              </p>
              <div className="rounded-xl border border-border bg-background p-3.5">
                <p className="flex items-center gap-1.5 font-semibold text-foreground">
                  <Database className="h-3.5 w-3.5 text-accent" />
                  neon/migrations/001_splitsmart_schema.sql
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <Link href="/activity">
              <Button variant="outline" size="sm">
                <History className="h-3.5 w-3.5 text-accent" />
                Export / Restore JSON Backup
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
