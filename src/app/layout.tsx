import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import Navigation from "@/components/Navigation";
import AuthCheck from "@/components/AuthCheck";
import SpotifyProviderWrapper from "@/components/SpotifyProviderWrapper";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Melo",
  description: "Share your music taste through visual covers",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <SpotifyProviderWrapper>
          <Navigation />
          {children}
        </SpotifyProviderWrapper>
      </body>
    </html>
  );
}
