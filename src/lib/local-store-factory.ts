"use client";

import * as React from "react";

export interface LocalJsonStore<T> {
  read: () => T;
  write: (next: T) => void;
  update: (updater: (prev: T) => T) => void;
  reset: () => void;
  useStore: () => T;
  invalidate: () => void;
}

const registeredInvalidators = new Set<() => void>();

/**
 * Notifies all localStorage-backed stores to re-read from the current active user's scope.
 */
export function notifyAllLocalStores() {
  for (const invalidate of registeredInvalidators) {
    invalidate();
  }
}

/**
 * Creates a hydration-safe, cross-component synchronized localStorage store
 * powered by React.useSyncExternalStore with optional dynamic per-account keys.
 */
export function createLocalJsonStore<T>(
  storageKeyOrResolver: string | (() => string),
  fallbackValue: T,
  isValid: (value: unknown) => value is T
): LocalJsonStore<T> {
  let cachedKey: string | null = null;
  let cachedRaw: string | null = null;
  let cachedValue: T = fallbackValue;
  const listeners = new Set<() => void>();

  const resolveKey = () =>
    typeof storageKeyOrResolver === "function"
      ? storageKeyOrResolver()
      : storageKeyOrResolver;

  const emitChange = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const invalidate = () => {
    cachedKey = null;
    cachedRaw = null;
    cachedValue = fallbackValue;
    emitChange();
  };

  registeredInvalidators.add(invalidate);

  const read = (): T => {
    if (typeof window === "undefined") {
      return fallbackValue;
    }
    const key = resolveKey();
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) {
        cachedKey = key;
        cachedRaw = null;
        cachedValue = fallbackValue;
        return cachedValue;
      }
      if (key === cachedKey && raw === cachedRaw) {
        return cachedValue;
      }
      const parsed: unknown = JSON.parse(raw);
      if (isValid(parsed)) {
        cachedKey = key;
        cachedRaw = raw;
        cachedValue = parsed;
        return cachedValue;
      }
    } catch {
      // Return fallback cleanly when localStorage is unavailable or malformed
    }
    cachedKey = key;
    cachedRaw = null;
    cachedValue = fallbackValue;
    return fallbackValue;
  };

  const write = (next: T) => {
    const key = resolveKey();
    const serialized = JSON.stringify(next);
    cachedKey = key;
    cachedRaw = serialized;
    cachedValue = next;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(key, serialized);
      } catch {
        // Ignore storage quota errors in restricted browsing modes
      }
    }
    emitChange();
  };

  const update = (updater: (prev: T) => T) => {
    write(updater(read()));
  };

  const reset = () => {
    write(fallbackValue);
  };

  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener);
    const handleStorage = (e: StorageEvent) => {
      if (e.key === resolveKey()) {
        cachedRaw = null;
        listener();
      }
    };
    if (typeof window !== "undefined") {
      window.addEventListener("storage", handleStorage);
    }
    return () => {
      listeners.delete(listener);
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", handleStorage);
      }
    };
  };

  const getServerSnapshot = () => fallbackValue;

  const useStore = (): T =>
    React.useSyncExternalStore(subscribe, read, getServerSnapshot);

  return { read, write, update, reset, useStore, invalidate };
}
