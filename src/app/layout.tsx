import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import { FeedbackNotificationsProvider } from "@/components/FeedbackNotifications";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "IMA RH",
  description: "IMA Plomberie — Portail RH",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#F5F5F7] text-zinc-900">
        <ConvexClientProvider>
          <FeedbackNotificationsProvider>
            {children}
          </FeedbackNotificationsProvider>
        </ConvexClientProvider>
      </body>
    </html>
  );
}
