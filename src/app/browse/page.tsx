'use client';

import { useState, useEffect, useRef } from 'react';
import { MagnifyingGlassIcon, PhotoIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { useDebounce } from 'use-debounce';
import { Cover } from '@/types';
import CoverCard from '@/components/CoverCard';

interface User {
  username: string;
  spotifyAccessToken?: string;
  spotifyId?: string;
}

export default function Browse() {
  const [user, setUser] = useState<User | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery] = useDebounce(searchQuery, 500);
  const [covers, setCovers] = useState<Cover[]>([]);
  const [loading, setLoading] = useState(true);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      setUser(JSON.parse(userStr));
    }
  }, []);

  useEffect(() => {
    const fetchCovers = async () => {
      setLoading(true);
      try {
        const coversResponse = await fetch('/api/covers');
        if (coversResponse.ok) {
          const coversData = await coversResponse.json();
          setCovers(coversData);
        }
      } catch (error) {
        console.error('Error fetching covers:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchCovers();
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setIsSearching(false);
        setSearchQuery('');
      }
    };

    if (isSearching) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isSearching]);

  const filteredCovers = covers.filter(cover =>
    cover.trackName.toLowerCase().includes(debouncedQuery.toLowerCase()) ||
    cover.artistName.toLowerCase().includes(debouncedQuery.toLowerCase()) ||
    cover.username.toLowerCase().includes(debouncedQuery.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-300 selection:bg-white/20 selection:text-white">
      {/* Main Content - Fixed container to match home/profile */}
      <div className="max-w-6xl mx-auto px-4 py-16">
        {/* Header */}
        <div className="mb-12">
          <div className="flex items-center space-x-3 mb-6">
            <PhotoIcon className="w-8 h-8 text-white" />
            <h1 className="text-3xl font-light text-white tracking-wide">
              discover covers
            </h1>
          </div>
          <p className="text-zinc-500 font-light">
            find your new favorite song through photos
          </p>
        </div>

        {/* Search Button */}
        <div className="mb-12">
          <button
            onClick={() => setIsSearching(true)}
            className="w-full group p-6 bg-black/20 hover:bg-black/30 rounded-lg transition-all duration-300 text-left"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-light mb-2 tracking-wide">search</h3>
                <p className="text-sm text-zinc-500">find covers, songs, artists, or users</p>
              </div>
              <div className="flex items-center space-x-2 text-zinc-500">
                <span className="text-sm">⌘</span>
                <span className="text-sm">K</span>
              </div>
            </div>
          </button>
        </div>

        {/* Command Palette Style Search */}
        {isSearching && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-start justify-center">
            <div 
              ref={searchRef}
              className="w-full max-w-6xl mx-4 mt-16 bg-zinc-900/95 rounded-xl border border-white/10 shadow-2xl"
            >
              <div className="p-4 flex items-center space-x-4">
                <MagnifyingGlassIcon className="w-5 h-5 text-zinc-500 flex-shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="search covers, songs, artists, or users..."
                  className="flex-1 bg-transparent border-none text-white placeholder:text-zinc-500 focus:outline-none text-lg"
                  autoFocus
                />
                {searchQuery && (
                  <button
                    onClick={() => {
                      setSearchQuery('');
                    }}
                    className="text-zinc-500 hover:text-white transition-colors"
                    aria-label="Clear search"
                  >
                    <XMarkIcon className="w-5 h-5" />
                  </button>
                )}
                <button
                  onClick={() => {
                    setIsSearching(false);
                    setSearchQuery('');
                  }}
                  className="text-zinc-500 hover:text-white transition-colors ml-2"
                  aria-label="Close search"
                >
                  <span className="text-sm">ESC</span>
                </button>
              </div>

              {searchQuery && filteredCovers.length > 0 && (
                <div className="border-t border-white/10">
                  <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-h-96 overflow-y-auto">
                    {filteredCovers.slice(0, 12).map((cover) => (
                      <div key={cover.id} className="p-4 rounded-lg bg-black/20 hover:bg-black/30 transition-all duration-300">
                        <div className="flex items-center space-x-3">
                          <img
                            src={cover.imageUrl}
                            alt=""
                            className="w-12 h-12 object-cover rounded-lg"
                          />
                          <div className="min-w-0 flex-1">
                            <h3 className="font-light text-white truncate text-sm">{cover.trackName}</h3>
                            <p className="text-xs text-zinc-400 truncate">{cover.artistName}</p>
                            <p className="text-xs text-zinc-600 truncate">by @{cover.username}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {searchQuery && filteredCovers.length === 0 && (
                <div className="border-t border-white/10 p-8 text-center text-zinc-500">
                  No covers found
                </div>
              )}
            </div>
          </div>
        )}

        {/* Covers Grid */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="text-zinc-500">loading covers...</div>
          </div>
        ) : (
          (searchQuery ? filteredCovers : covers).length > 0 ? (
            <div 
              className="gap-6"
              style={{
                columnCount: 'auto',
                columnWidth: '280px',
                columnGap: '1.5rem'
              }}
            >
              {(searchQuery ? filteredCovers : covers).map((cover) => (
                <div key={cover.id} className="break-inside-avoid mb-6">
                  <CoverCard
                    cover={cover}
                    currentUsername={user?.username || ''}
                    userSpotifyToken={user?.spotifyAccessToken}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-20">
              <PhotoIcon className="w-16 h-16 text-zinc-600 mx-auto mb-4" />
              <p className="text-zinc-500 text-lg">no covers found</p>
              <p className="text-zinc-600 text-sm mt-2">
                {searchQuery ? 'try a different search term' : 'be the first to create a cover!'}
              </p>
            </div>
          )
        )}
      </div>
    </div>
  );
} 