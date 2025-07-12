'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuthContext } from './AuthProvider';

export default function AuthCheck() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, loading } = useAuthContext();
  const publicPaths = ['/login'];

  useEffect(() => {
    // Don't redirect while loading
    if (loading) return;

    // If user is not authenticated and not on a public path, redirect to login
    if (!user && !publicPaths.includes(pathname)) {
      router.push('/login');
    }
    
    // If user is authenticated and on login page, redirect to home
    if (user && pathname === '/login') {
      router.push('/');
    }
  }, [user, loading, pathname, router]);

  // Show loading state while checking authentication
  if (loading) {
    return (
      <div className="fixed inset-0 bg-zinc-900 flex items-center justify-center z-50">
        <div className="text-white">Loading...</div>
      </div>
    );
  }

  return null;
} 