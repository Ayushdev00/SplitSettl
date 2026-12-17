"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Users,
} from "lucide-react";
import { refreshCloudWorkspace } from "@/lib/cloud-sync";
import { useLocalAuth } from "@/lib/local-auth-store";
import { SplitSmartLogo } from "@/components/brand/splitsmart-logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";

interface InvitePreview {
  groupId: string;
  name: string;
  category: string;
  participantCount: number;
  alreadyJoined: boolean;
}

function JoinGroupInner() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const { showToast } = useToast();
  const { isSignedIn, cloudAuthEnabled, authMode } = useLocalAuth();

  const code = String(params?.code ?? "").trim().toUpperCase();
  const [preview, setPreview] = React.useState<InvitePreview | null>(null);
  const [loading, setLoading] = React.useState(Boolean(code));
  const [joining, setJoining] = React.useState(false);
  const [error, setError] = React.useState<string | null>(
    code ? null : "Missing invite code."
  );

  React.useEffect(() => {
    if (!code) {
      return;
    }
    let active = true;
    async function loadPreview() {
      try {
        const res = await fetch(
          `/api/groups/join?code=${encodeURIComponent(code)}`,
          { cache: "no-store" }
        );
        const data = (await res.json()) as InvitePreview & { error?: string };
        if (!active) return;
        if (!res.ok) {
          setError(data.error ?? "Invite link is invalid or expired.");
        } else {
          setPreview(data);
        }
      } catch {
        if (active) {
          setError("Could not verify this invite link right now.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadPreview();
    return () => {
      active = false;
    };
  }, [code]);

  const handleJoinGroup = async () => {
    setJoining(true);
    setError(null);
    try {
      const res = await fetch("/api/groups/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        groupId?: string;
        groupName?: string;
        error?: string;
      };
      if (!res.ok || !data.groupId) {
        setError(data.error ?? "Failed to join shared group.");
        setJoining(false);
        return;
      }
      await refreshCloudWorkspace();
      showToast(`Joined "${data.groupName ?? "shared group"}"`);
      router.push(`/groups?group=${encodeURIComponent(data.groupId)}`);
    } catch {
      setError("Network error while joining group.");
      setJoining(false);
    }
  };

  const redirectTarget = `/join/${encodeURIComponent(code)}`;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <Link href="/">
            <SplitSmartLogo showTagline />
          </Link>
        </div>

        <Card>
          <CardHeader className="border-b border-border pb-4">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Users className="h-4 w-4 text-accent" />
                Group Invite
              </CardTitle>
              <Badge variant="accent">{code || "INVITE"}</Badge>
            </div>
          </CardHeader>

          <CardContent className="space-y-4 pt-5">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-accent" />
                <span>Looking up shared group...</span>
              </div>
            ) : error ? (
              <div className="space-y-4">
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-border bg-surface-elevated px-3 py-3 text-xs text-negative"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
                <Link href="/groups" className="block">
                  <Button variant="outline" className="w-full">
                    Go to Groups
                  </Button>
                </Link>
              </div>
            ) : preview ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-border bg-background p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Shared Expense Ledger
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-foreground">
                    {preview.name}
                  </h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {preview.participantCount} members · Category:{" "}
                    <span className="capitalize text-foreground">
                      {preview.category}
                    </span>
                  </p>
                </div>

                {authMode === "cloud" && isSignedIn ? (
                  preview.alreadyJoined ? (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2 rounded-xl border border-accent/30 bg-accent-muted px-3 py-2 text-xs text-accent">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>You are already a member of this group.</span>
                      </div>
                      <Link
                        href={`/groups?group=${encodeURIComponent(preview.groupId)}`}
                        className="block"
                      >
                        <Button className="w-full" size="lg">
                          Open Shared Group <ArrowRight className="h-4 w-4" />
                        </Button>
                      </Link>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="lg"
                      onClick={handleJoinGroup}
                      disabled={joining}
                      className="w-full"
                    >
                      {joining ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Joining Group...
                        </>
                      ) : (
                        <>
                          Join &amp; Sync Group <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </Button>
                  )
                ) : cloudAuthEnabled ? (
                  <div className="space-y-2.5">
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Sign in or create a free cloud account so expenses you log
                      sync live with your friends across every phone.
                    </p>
                    <Link
                      href={`/signup?redirect=${encodeURIComponent(redirectTarget)}`}
                      className="block"
                    >
                      <Button className="w-full" size="lg">
                        Create Account to Join
                      </Button>
                    </Link>
                    <Link
                      href={`/login?redirect=${encodeURIComponent(redirectTarget)}`}
                      className="block"
                    >
                      <Button variant="outline" className="w-full">
                        Sign in to Existing Account
                      </Button>
                    </Link>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Cloud sync is not active on this server.
                  </p>
                )}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function JoinGroupPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background text-xs text-muted-foreground">
          Loading group invite...
        </div>
      }
    >
      <JoinGroupInner />
    </React.Suspense>
  );
}
