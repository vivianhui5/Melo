'use client';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { HomeIcon, MagnifyingGlassIcon, PlusCircleIcon, BellIcon, UserCircleIcon } from '@heroicons/react/24/outline';

const Navigation = () => {
  const pathname = usePathname();

  const navItems = [
    { name: 'home', href: '/', icon: HomeIcon },
    { name: 'discover', href: '/browse', icon: MagnifyingGlassIcon },
    { name: 'create', href: '/create', icon: PlusCircleIcon },
    { name: 'you', href: '/profile', icon: UserCircleIcon },
  ];

  return (
    <nav className="fixed top-0 left-0 right-0 bg-zinc-900/50 backdrop-blur-sm border-b border-white/[0.02] z-50">
      <div className="max-w-6xl mx-auto px-4">
        <div className="flex justify-between items-center h-16">
          <Link href="/" className="flex items-center">
            <span className="text-xl font-light tracking-wide text-zinc-300">
              melo
            </span>
          </Link>

          <div className="hidden md:flex items-center space-x-1">
            {navItems.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={`flex items-center px-4 py-2 rounded-full text-sm font-light tracking-wide transition-all duration-300 ${
                    isActive
                      ? 'text-white bg-white/5'
                      : 'text-zinc-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <item.icon className={`w-4 h-4 ${isActive ? 'text-white' : ''}`} />
                  <span className="ml-2">{item.name}</span>
                </Link>
              );
            })}
          </div>

          {/* Mobile Navigation */}
          <div className="flex md:hidden fixed bottom-0 left-0 right-0 bg-zinc-900/50 backdrop-blur-sm border-t border-white/[0.02]">
            <div className="flex justify-around items-center w-full h-16">
              {navItems.map((item) => {
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    className={`flex flex-col items-center justify-center flex-1 min-w-0 text-xs font-light tracking-wide transition-all duration-300 ${
                      isActive
                        ? 'text-white'
                        : 'text-zinc-500 hover:text-white'
                    }`}
                  >
                    <item.icon className={`w-5 h-5 mb-1 ${isActive ? 'text-white' : ''}`} />
                    <span className="truncate">{item.name}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </nav>
  );
};

export default Navigation; 