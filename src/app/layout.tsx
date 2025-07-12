'use client';

import { Inter } from 'next/font/google';
import './globals.css';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import Navigation from "@/components/Navigation";
import SpotifyProviderWrapper from "@/components/SpotifyProviderWrapper";
import { AuthProvider } from "@/components/AuthProvider";
import AuthCheck from "@/components/AuthCheck";

const inter = Inter({ subsets: ['latin'] });

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5 * 60 * 1000, // 5 minutes
        gcTime: 10 * 60 * 1000, // 10 minutes (previously cacheTime)
      },
    },
  }));

  return (
    <html lang="en">
      <body className={inter.className}>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <AuthCheck />
            <SpotifyProviderWrapper>
              <Navigation />
              {children}
            </SpotifyProviderWrapper>
          </AuthProvider>
        </QueryClientProvider>
      </body>
    </html>
  );
}
