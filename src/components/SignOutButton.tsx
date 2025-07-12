'use client';

import { ArrowRightOnRectangleIcon } from '@heroicons/react/24/outline';
import { useRouter } from 'next/navigation';
import { useAuthContext } from './AuthProvider';

export default function SignOutButton() {
  const router = useRouter();
  const { logout } = useAuthContext();

  const handleSignOut = async () => {
    await logout();
    router.push('/login');
  };

  return (
    <button
      onClick={handleSignOut}
      className="p-2 text-zinc-400 hover:text-white transition-colors rounded-full hover:bg-white/5"
      title="Sign out"
    >
      <ArrowRightOnRectangleIcon className="w-6 h-6" />
    </button>
  );
} 