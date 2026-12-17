"use client";

import * as React from "react";
import type { GroupExpense } from "@/lib/group-ledger";

interface ExpenseDrawerState {
  open: boolean;
  groupId?: string;
  editingExpense?: GroupExpense | null;
}

interface ExpenseDrawerContextValue {
  state: ExpenseDrawerState;
  openAddExpense: (groupId?: string) => void;
  openEditExpense: (groupId: string, expense: GroupExpense) => void;
  closeDrawer: () => void;
}

const ExpenseDrawerContext =
  React.createContext<ExpenseDrawerContextValue | null>(null);

/**
 * Provides global trigger functions to open the Add/Edit Expense slide-out sheet from any page.
 */
export function ExpenseDrawerProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [state, setState] = React.useState<ExpenseDrawerState>({
    open: false,
    groupId: undefined,
    editingExpense: null,
  });

  const openAddExpense = React.useCallback((groupId?: string) => {
    setState({ open: true, groupId, editingExpense: null });
  }, []);

  const openEditExpense = React.useCallback(
    (groupId: string, expense: GroupExpense) => {
      setState({ open: true, groupId, editingExpense: expense });
    },
    []
  );

  const closeDrawer = React.useCallback(() => {
    setState((prev) => ({ ...prev, open: false, editingExpense: null }));
  }, []);

  return (
    <ExpenseDrawerContext.Provider
      value={{ state, openAddExpense, openEditExpense, closeDrawer }}
    >
      {children}
    </ExpenseDrawerContext.Provider>
  );
}

export function useExpenseDrawer() {
  const ctx = React.useContext(ExpenseDrawerContext);
  if (!ctx) {
    throw new Error("useExpenseDrawer must be used inside ExpenseDrawerProvider");
  }
  return ctx;
}
