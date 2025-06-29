'use client';

import { useState, useEffect } from 'react';
import { MagnifyingGlassIcon, PhotoIcon } from '@heroicons/react/24/outline';
import { Cover } from '@/types';
import CoverCard from '@/components/CoverCard';

interface User {
  username: string;
  spotifyAccessToken?: string;
}

export default function Browse() {
  const [user, setUser] = useState<User | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [covers, setCovers] = useState<Cover[]>([]);
  const [loading, setLoading] = useState(true);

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

  const filteredCovers = covers.filter(cover =>
    cover.trackName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    cover.artistName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    cover.username.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-300 pt-24 pb-16">
      <div className="max-w-7xl mx-auto px-4">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center space-x-3 mb-6">
            <PhotoIcon className="w-8 h-8 text-white" />
            <h1 className="text-3xl font-light text-white tracking-wide">discover covers</h1>
          </div>
          <p className="text-zinc-500 font-light">
            find your new favorite song through photos
          </p>
        </div>

        {/* Search Bar */}
        <div className="mb-12">
          <div className="relative max-w-2xl mx-auto">
            <MagnifyingGlassIcon className="absolute left-4 top-1/2 transform -translate-y-1/2 w-5 h-5 text-zinc-500" />
            <input
              type="text"
              placeholder="search covers, songs, artists, or users..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-12 pr-4 py-4 bg-black/20 border border-white/10 rounded-lg text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/20 transition-all duration-300"
            />
          </div>
        </div>

        {/* Pinterest-style Masonry Grid */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="text-zinc-500">loading covers...</div>
          </div>
        ) : filteredCovers.length > 0 ? (
          <div className="columns-1 sm:columns-2 md:columns-3 lg:columns-4 xl:columns-5 gap-6 space-y-6">
            {filteredCovers.map((cover) => (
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
        )}
      </div>
    </div>
  );
} 