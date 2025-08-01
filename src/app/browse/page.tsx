'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { MagnifyingGlassIcon, PhotoIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { useDebounce } from 'use-debounce';
import { Cover } from '@/types';
import { useAllCovers } from '@/hooks/useAllCovers';
import { useGlobalSpotifyPlayer } from '@/contexts/SpotifyPlayerContext';
import CoverCard from '@/components/CoverCard';
import { useAuthContext } from '@/components/AuthProvider';

interface SearchResult {
  id: string;
  trackName: string;
  artistName: string;
  imageUrl: string;
  caption: string;
  similarity: number;
  matchedText: string;
}

// Custom hook for masonry layout with left-to-right ordering
function useMasonryLayout(items: Cover[], columnWidth: number = 280, gap: number = 24) {
  const [columns, setColumns] = useState<Cover[][]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  // Memoize items to prevent unnecessary re-calculations
  const memoizedItems = useMemo(() => items, [items.length, items.map(item => item.id).join(',')]);

  useEffect(() => {
    if (!containerRef.current || memoizedItems.length === 0) {
      setColumns([]);
      return;
    }

    const containerWidth = containerRef.current.clientWidth;
    const columnCount = Math.floor((containerWidth + gap) / (columnWidth + gap));
    
    if (columnCount <= 0) {
      setColumns([]);
      return;
    }

    // Initialize columns
    const newColumns: Cover[][] = Array.from({ length: columnCount }, () => []);
    
    // Distribute items left-to-right across columns
    memoizedItems.forEach((item, index) => {
      const columnIndex = index % columnCount;
      newColumns[columnIndex].push(item);
    });

    setColumns(newColumns);
  }, [memoizedItems, columnWidth, gap]);

  return { columns, containerRef };
}

export default function BrowsePage() {
  const { user } = useAuthContext();
  // Remove manual covers state - now handled by useAllCovers hook
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery] = useDebounce(searchQuery, 500);
  const [isSearching, setIsSearching] = useState(false);

  // Use the cached covers hook
  const { covers, isLoading } = useAllCovers();

  // Global Spotify player for sync and cleanup
  const { syncPlayerState, stopAllPlayback } = useGlobalSpotifyPlayer();

  // Sync player state when component mounts
  useEffect(() => {
    syncPlayerState();
  }, [syncPlayerState]);

  // Add navigation cleanup - stop playback when navigating away from browse page
  useEffect(() => {
    const handleLinkClick = (event: Event) => {
      const target = event.target as HTMLElement;
      const link = target.closest('a');
      
      if (link && link.href && !link.href.includes('#') && !link.target) {
        const newPath = new URL(link.href).pathname;
        const currentPath = window.location.pathname;
        
        if (currentPath !== newPath && currentPath === '/browse') {
          console.log('🔗 Link click detected, navigating away from browse, stopping playback...');
          stopAllPlayback();
        }
      }
    };

    document.addEventListener('click', handleLinkClick);

    return () => {
      document.removeEventListener('click', handleLinkClick);
    };
  }, [stopAllPlayback]);

  // Perform semantic search when query changes
  useEffect(() => {
    const performSearch = async () => {
      if (!debouncedSearchQuery.trim()) {
        setSearchResults([]);
        setIsSearching(false);
        return;
      }

      setIsSearching(true);
      try {
        // SECURITY: Include authentication header for embeddings API
        const headers: Record<string, string> = {};
        if (user?.uid) {
          headers['Authorization'] = `Bearer ${user.uid}`;
        }

        const response = await fetch(`/api/embeddings?query=${encodeURIComponent(debouncedSearchQuery)}&limit=50`, {
          headers
        });
        
        if (response.ok) {
          const results = await response.json();
          setSearchResults(results.results || []);
        } else if (response.status === 401) {
          console.error('Authentication required for search. Please log in.');
          setSearchResults([]);
        }
      } catch (error) {
        console.error('Error performing search:', error);
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    };

    performSearch();
  }, [debouncedSearchQuery, user?.uid]);

  // Determine which covers to display and in what order - memoized to prevent re-renders
  const displayCovers = useMemo(() => {
    if (!searchQuery.trim()) return covers;
    return searchResults.map(result => covers.find(cover => cover.id === result.id)).filter(Boolean) as Cover[];
  }, [searchQuery, searchResults, covers]);

  // Use custom masonry layout
  const { columns, containerRef } = useMasonryLayout(displayCovers);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-zinc-900 text-white pt-24 pb-16">
        <div className="max-w-6xl mx-auto px-4">
          <div className="flex items-center justify-center">
            <div className="text-zinc-400">Loading covers...</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-900 text-white pt-24 pb-16">
      <div className="max-w-6xl mx-auto px-4">
        {/* Header */}
        <div className="mb-12">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h1 className="text-3xl font-light mb-2 tracking-wide">browse</h1>
              <p className="text-zinc-400">from the community</p>
            </div>
          </div>

          {/* Search Interface - Button Style */}
          <div className="max-w-6xl mx-auto">
            <div className="w-full group p-6 bg-black/30 hover:bg-black/40 border border-white/10 hover:border-white/20 rounded-xl transition-all duration-300">
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <div className="flex items-center space-x-4">
                    {isSearching ? (
                      <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-white"></div>
                    ) : (
                      <MagnifyingGlassIcon className="h-6 w-6 text-zinc-400 group-hover:text-zinc-300 transition-colors" />
                    )}
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="discover songs through pictures"
                      className="flex-1 bg-transparent border-none text-white text-xl font-light tracking-wide placeholder:text-zinc-500 focus:outline-none"
                      autoFocus
                    />
                    {searchQuery && (
                      <button
                        onClick={() => setSearchQuery('')}
                        className="p-2 hover:bg-white/10 rounded-full transition-colors"
                        aria-label="Clear search"
                      >
                        <XMarkIcon className="h-5 w-5 text-zinc-400 hover:text-zinc-300" />
                      </button>
                    )}
                  </div>
                 
                </div>
              </div>
            </div>
          </div>

          {/* Connect Spotify Banner for Playback */}
          {user && !user.spotifyId && (
            <div className="max-w-6xl mx-auto mt-8">
              <div className="text-center py-8 bg-gradient-to-r from-green-500/10 to-green-400/10 rounded-xl border border-green-500/20">
                <h2 className="text-lg font-light mb-2 text-green-400">Connect Spotify for Playback</h2>
                <p className="text-zinc-500 mb-1 text-sm">Listen to the music behind these covers</p>
                <p className="text-zinc-600 mb-4 text-xs">Spotify Premium required for full playback</p>
                <a
                  href={`/api/spotify/auth?uid=${user.uid}`}
                  className="inline-block px-6 py-3 bg-green-500 hover:bg-green-600 rounded-lg text-white font-medium transition-colors"
                >
                  Connect Spotify
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Covers Masonry Grid */}
        {displayCovers.length === 0 ? (
          <div className="text-center py-16">
            <PhotoIcon className="h-16 w-16 text-zinc-600 mx-auto mb-4" />
            <h3 className="text-xl text-zinc-400 mb-2">
              {searchQuery ? "No matching covers found" : "No covers available"}
            </h3>
            <p className="text-zinc-500">
              {searchQuery ? "Try adjusting your search terms" : "Be the first to upload a cover!"}
            </p>
          </div>
        ) : (
          <div ref={containerRef} className="flex gap-6">
            {columns.map((column, columnIndex) => (
              <div key={columnIndex} className="flex-1 space-y-6">
                {column.map((cover) => (
                  <CoverCard 
                    key={cover.id}
                    cover={cover} 
                    currentUsername={user?.username || ''}
                    userSpotifyToken={user?.spotifyAccessToken}
                    showAuthor={true}
                  />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
} 