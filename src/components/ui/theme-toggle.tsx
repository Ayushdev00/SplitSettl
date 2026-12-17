"use client";

import * as React from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";

const emptySubscribe = () => () => {};

/**
 * Accessible dark/light theme toggle using next-themes with useSyncExternalStore to prevent hydration mismatch.
 */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const isDark = mounted ? resolvedTheme === "dark" : true;

  return (
    <Button
      variant="outline"
      size="icon"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      title={isDark ? "Switch to light theme" : "Switch to dark theme"}
      className="h-9 w-9 rounded-lg border-border bg-surface hover:bg-surface-elevated"
    >
      {mounted ? (
        isDark ? (
          <Sun className="h-4 w-4 text-muted-foreground transition-colors hover:text-foreground" />
        ) : (
          <Moon className="h-4 w-4 text-muted-foreground transition-colors hover:text-foreground" />
        )
      ) : (
        <span className="h-4 w-4" aria-hidden="true" />
      )}
    </Button>
  );
}
