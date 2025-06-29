'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function AuthCheck() {
  const router = useRouter();
  const pathname = usePathname();
  const publicPaths = ['/login', '/signup'];

  useEffect(() => {
    const user = localStorage.getItem('user');
    if (!user && !publicPaths.includes(pathname)) {
      router.push('/login');
    }
  }, [pathname, router]);

  return null;
} 