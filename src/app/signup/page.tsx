"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, UserPlus } from "lucide-react";
import {
  registerLocalAccount,
  signInWithNeonGoogle,
  useLocalAuth,
} from "@/lib/local-auth-store";
import { SplitSmartLogo } from "@/components/brand/splitsmart-logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";

function getSafeRedirect(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return "/dashboard";
  }
  return raw;
}

function SignupFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = getSafeRedirect(
    searchParams.get("redirect") || searchParams.get("redirectTo")
  );
  const { cloudAuthEnabled } = useLocalAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [seedSampleGroups, setSeedSampleGroups] = React.useState(true);
  const [loading, setLoading] = React.useState(false);
  const [message, setMessage] = React.useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setLoading(true);

    const res = await registerLocalAccount({
      fullName,
      email,
      password,
      seedSampleGroups,
    });
    setLoading(false);
    if (!res.ok) {
      setMessage({ type: "error", text: res.error });
      return;
    }
    showToast(`Account created for ${res.session.fullName}`);
    router.push(redirectTo);
  };

  const handleGoogleSignUp = async () => {
    setMessage(null);
    try {
      await signInWithNeonGoogle(redirectTo);
    } catch (error) {
      setMessage({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Could not start Google sign-up.",
      });
    }
  };

  return (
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
              <UserPlus className="h-4 w-4 text-accent" />
              Create your account
            </CardTitle>
            <Badge variant={cloudAuthEnabled ? "accent" : "default"}>
              {cloudAuthEnabled ? "Cloud Sync" : "Local Account"}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-4 pt-5">
          <form onSubmit={handleSignUp} className="space-y-4">
            <div>
              <label
                htmlFor="signup-name"
                className="mb-1.5 block text-xs font-medium text-muted-foreground"
              >
                Full Name
              </label>
              <input
                id="signup-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Priya Verma"
                className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm text-foreground focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="signup-email"
                className="mb-1.5 block text-xs font-medium text-muted-foreground"
              >
                Email
              </label>
              <input
                id="signup-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="priya@example.com"
                className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm text-foreground focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="signup-password"
                className="mb-1.5 block text-xs font-medium text-muted-foreground"
              >
                Password (min 6 characters)
              </label>
              <input
                id="signup-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm text-foreground focus:border-accent focus:outline-none"
              />
            </div>

            <label className="flex items-center gap-2.5 rounded-xl border border-border bg-background px-3 py-2.5 text-xs text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={seedSampleGroups}
                onChange={(e) => setSeedSampleGroups(e.target.checked)}
              />
              <span>Start with sample groups (or start clean)</span>
            </label>

            {message && (
              <div
                role={message.type === "error" ? "alert" : "status"}
                className="flex items-center gap-2 rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs"
              >
                {message.type === "error" ? (
                  <AlertCircle className="h-4 w-4 shrink-0 text-negative" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-accent" />
                )}
                <span>{message.text}</span>
              </div>
            )}

            <Button type="submit" disabled={loading} className="w-full" size="lg">
              {loading ? "Creating account..." : "Create Account"}
            </Button>

            {cloudAuthEnabled && (
              <Button
                type="button"
                variant="outline"
                onClick={handleGoogleSignUp}
                className="w-full"
              >
                Continue with Google
              </Button>
            )}

            <div className="flex flex-col gap-2 pt-1 text-center text-xs text-muted-foreground">
              <p>
                Already have an account?{" "}
                <Link
                  href={
                    redirectTo !== "/dashboard"
                      ? `/login?redirect=${encodeURIComponent(redirectTo)}`
                      : "/login"
                  }
                  className="font-medium text-accent hover:underline"
                >
                  Sign in
                </Link>
              </p>
            </div>
          </form>
        </CardContent>
      </Card>

      <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
        {cloudAuthEnabled
          ? "Secured with Neon Auth & Lakebase Postgres. Invite friends from any group to split live across phones."
          : "Your account gets its own isolated groups, budgets, and history in this browser."}
      </p>
    </div>
  );
}

/**
 * Registration page allowing each person to create their own splitsettl. account
 * via Neon Auth (Cloud Sync) when configured, or isolated local browser accounts otherwise.
 */
export default function SignupPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-12">
      <React.Suspense
        fallback={
          <div className="text-xs text-muted-foreground">Loading signup...</div>
        }
      >
        <SignupFormInner />
      </React.Suspense>
    </div>
  );
}
