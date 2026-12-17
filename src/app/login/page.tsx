"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
} from "lucide-react";
import {
  loginLocalAccount,
  requestPasswordResetOtp,
  resetPasswordWithOtp,
  signInWithNeonGoogle,
  useLocalAuth,
} from "@/lib/local-auth-store";
import { SplitSmartLogo } from "@/components/brand/splitsmart-logo";
import { MemberAvatar } from "@/components/ui/avatar";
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

type AuthView = "signin" | "forgot-request" | "forgot-confirm";

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = getSafeRedirect(
    searchParams.get("redirect") || searchParams.get("redirectTo")
  );
  const { accounts, cloudAuthEnabled } = useLocalAuth();
  const { showToast } = useToast();

  const [view, setView] = React.useState<AuthView>("signin");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [otp, setOtp] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [message, setMessage] = React.useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setLoading(true);

    const res = await loginLocalAccount({ email, password });
    setLoading(false);
    if (!res.ok) {
      setMessage({ type: "error", text: res.error });
      return;
    }
    showToast(`Welcome back, ${res.session.fullName}`);
    router.push(redirectTo);
  };

  const handleRequestResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setLoading(true);
    const res = await requestPasswordResetOtp(email);
    setLoading(false);
    if (!res.ok) {
      setMessage({ type: "error", text: res.error });
      return;
    }
    setOtp("");
    setNewPassword("");
    setConfirmPassword("");
    setView("forgot-confirm");
    setMessage({
      type: "success",
      text: `We sent a 6-digit verification code to ${email.trim().toLowerCase()}. Check your inbox (or spam folder).`,
    });
  };

  const handleResendResetOtp = async () => {
    setMessage(null);
    setLoading(true);
    const res = await requestPasswordResetOtp(email);
    setLoading(false);
    if (!res.ok) {
      setMessage({ type: "error", text: res.error });
      return;
    }
    setMessage({
      type: "success",
      text: `Sent a fresh 6-digit code to ${email.trim().toLowerCase()}.`,
    });
  };

  const handleConfirmPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (newPassword !== confirmPassword) {
      setMessage({
        type: "error",
        text: "Passwords do not match. Please enter the same new password twice.",
      });
      return;
    }

    setLoading(true);
    const res = await resetPasswordWithOtp({
      email,
      otp,
      newPassword,
    });
    setLoading(false);
    if (!res.ok) {
      setMessage({ type: "error", text: res.error });
      return;
    }

    setPassword("");
    setOtp("");
    setNewPassword("");
    setConfirmPassword("");
    setView("signin");
    showToast("Password updated! Sign in with your new password.");
    setMessage({
      type: "success",
      text: "Your password has been reset. Sign in with your new password below.",
    });
  };

  const handleGoogleSignIn = async () => {
    setMessage(null);
    try {
      await signInWithNeonGoogle(redirectTo);
    } catch (error) {
      setMessage({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Could not start Google sign-in.",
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
              {view === "signin" ? (
                <>
                  <Lock className="h-4 w-4 text-accent" />
                  Sign in to your account
                </>
              ) : (
                <>
                  <KeyRound className="h-4 w-4 text-accent" />
                  Reset your password
                </>
              )}
            </CardTitle>
            <Badge variant={cloudAuthEnabled ? "accent" : "default"}>
              {cloudAuthEnabled ? "Cloud Sync" : "Local Account"}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-4 pt-5">
          {view === "signin" && (
            <>
              {!cloudAuthEnabled && accounts.length > 0 && (
                <div className="space-y-2 rounded-xl border border-border bg-background p-3">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Accounts on this device (click to fill email):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {accounts.map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => {
                          setEmail(acc.email);
                          setMessage(null);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-accent/50 cursor-pointer"
                      >
                        <MemberAvatar name={acc.fullName} size="xs" />
                        <span>{acc.fullName}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={handleSignIn} className="space-y-4">
                <div>
                  <label
                    htmlFor="login-email"
                    className="mb-1.5 block text-xs font-medium text-muted-foreground"
                  >
                    Email
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm text-foreground focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="login-password"
                      className="text-xs font-medium text-muted-foreground"
                    >
                      Password
                    </label>
                    {cloudAuthEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          setMessage(null);
                          setView("forgot-request");
                        }}
                        className="text-xs font-medium text-accent hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <input
                    id="login-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm text-foreground focus:border-accent focus:outline-none"
                  />
                </div>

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
                  {loading ? "Signing in..." : "Sign in"}
                </Button>

                {cloudAuthEnabled && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleGoogleSignIn}
                    className="w-full"
                  >
                    Continue with Google
                  </Button>
                )}

                <div className="flex flex-col gap-2 pt-1 text-center text-xs text-muted-foreground">
                  <p>
                    New to splitsettl.?{" "}
                    <Link
                      href={
                        redirectTo !== "/dashboard"
                          ? `/signup?redirect=${encodeURIComponent(redirectTo)}`
                          : "/signup"
                      }
                      className="font-medium text-accent hover:underline"
                    >
                      Create an account
                    </Link>
                  </p>
                </div>
              </form>
            </>
          )}

          {view === "forgot-request" && (
            <form onSubmit={handleRequestResetOtp} className="space-y-4">
              <p className="text-xs leading-relaxed text-muted-foreground">
                Enter your account email and we&apos;ll send a 6-digit
                verification code so you can set a new password.
              </p>

              <div>
                <label
                  htmlFor="reset-email"
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                >
                  Account Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    id="reset-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="h-10 w-full rounded-[10px] border border-border bg-background pl-9 pr-3 text-sm text-foreground focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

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
                {loading ? "Sending code..." : "Send 6-digit reset code"}
              </Button>

              <button
                type="button"
                onClick={() => {
                  setMessage(null);
                  setView("signin");
                }}
                className="flex w-full items-center justify-center gap-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to sign in
              </button>
            </form>
          )}

          {view === "forgot-confirm" && (
            <form onSubmit={handleConfirmPasswordReset} className="space-y-4">
              <div>
                <label
                  htmlFor="reset-otp"
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                >
                  6-digit verification code
                </label>
                <input
                  id="reset-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="123456"
                  className="h-10 w-full rounded-[10px] border border-border bg-background px-3 font-mono text-sm tracking-widest text-foreground focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="reset-new-password"
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                >
                  New password (min 6 characters)
                </label>
                <input
                  id="reset-new-password"
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm text-foreground focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="reset-confirm-password"
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                >
                  Confirm new password
                </label>
                <input
                  id="reset-confirm-password"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm text-foreground focus:border-accent focus:outline-none"
                />
              </div>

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
                {loading ? "Updating password..." : "Reset Password"}
              </Button>

              <div className="flex items-center justify-between pt-1 text-xs text-muted-foreground">
                <button
                  type="button"
                  onClick={() => {
                    setMessage(null);
                    setView("signin");
                  }}
                  className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to sign in
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleResendResetOtp}
                  className="font-medium text-accent hover:underline cursor-pointer disabled:opacity-50"
                >
                  Resend code
                </button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
        {cloudAuthEnabled
          ? "Secured with Neon Auth & Lakebase Postgres. Your groups and settlements sync across every signed-in device."
          : "Local accounts isolate each person's groups, balances, and history on this browser."}
      </p>
    </div>
  );
}

/**
 * Login & Email OTP password recovery page powered by Neon Auth (Cloud Sync).
 */
export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-12">
      <React.Suspense
        fallback={
          <div className="text-xs text-muted-foreground">Loading sign in...</div>
        }
      >
        <LoginFormInner />
      </React.Suspense>
    </div>
  );
}
