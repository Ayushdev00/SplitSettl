import { AppShell } from "@/components/app/app-shell";
import { AddExpenseDrawer } from "@/components/workspace/add-expense-drawer";
import { ExpenseDrawerProvider } from "@/components/workspace/expense-drawer-context";

export default function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ExpenseDrawerProvider>
      <AppShell>{children}</AppShell>
      <AddExpenseDrawer />
    </ExpenseDrawerProvider>
  );
}
