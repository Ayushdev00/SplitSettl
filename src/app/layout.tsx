import type { Metadata } from "next";
import { Geist_Mono, Inter, Plus_Jakarta_Sans } from "next/font/google";
import { CloudWorkspaceBridge } from "@/components/providers/cloud-workspace-bridge";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { ToastProvider } from "@/components/ui/toast";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "splitsettl. — Split. Settle. Repeat.",
  description:
    "Modern, intelligent expense-sharing web application to split bills, simplify debts, scan receipts, and track shared budgets transparently.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${plusJakarta.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground selection:bg-accent/20 selection:text-foreground">
        <ThemeProvider>
          <ToastProvider>
            <CloudWorkspaceBridge>{children}</CloudWorkspaceBridge>
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
