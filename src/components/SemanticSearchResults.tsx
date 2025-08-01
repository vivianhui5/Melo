'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAuthContext } from '@/components/AuthProvider';
import { Cover } from '@/types';
import CoverCard from './CoverCard';

interface SemanticSearchResultsProps {
  query: string;
}

interface SearchResult {
  id: string;
  trackName: string;
  artistName: string;
  imageUrl: string;
  caption: string;
  similarity: number;
  matchedText: string;
  likes?: number;
  likesScore?: number;
  weightedScore?: number;
}

export default function SemanticSearchResults({ query }: SemanticSearchResultsProps) {
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [debugMode, setDebugMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [totalSearched, setTotalSearched] = useState(0);
  const { user } = useAuthContext();

  const performSearch = useCallback(async (searchQuery: string) => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }

    setIsLoading(true);
    setError(null);
    
    try {
      console.log('🔍 Performing semantic search for:', searchQuery);
      
      // SECURITY: Include authentication header for embeddings API
      const headers: Record<string, string> = {};
      if (user?.uid) {
        headers['Authorization'] = `Bearer ${user.uid}`;
      }

      const response = await fetch(`/api/embeddings?query=${encodeURIComponent(searchQuery)}&limit=12`, {
        headers
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        if (response.status === 401) {
          throw new Error('Authentication required. Please log in to search.');
        }
        throw new Error(data.error || 'Search failed');
      }
      
      console.log('🔍 Semantic search results:', data);
      
      setSearchResults(data.results || []);
      setTotalSearched(data.totalSearched || 0);
      
    } catch (error) {
      console.error('Error performing semantic search:', error);
      setError(error instanceof Error ? error.message : 'Search failed');
      setSearchResults([]);
    } finally {
      setIsLoading(false);
    }
  }, [user?.uid]);

  useEffect(() => {
    performSearch(query);
  }, [query, performSearch]);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <p className="text-zinc-500 text-sm">Searching with AI embeddings...</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="bg-black/10 rounded-lg p-4 animate-pulse">
              <div className="aspect-square bg-zinc-700 rounded-lg mb-3"></div>
              <div className="h-4 bg-zinc-700 rounded w-3/4 mb-2"></div>
              <div className="h-3 bg-zinc-700 rounded w-1/2"></div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <p className="text-red-400">Search error: {error}</p>
          <button
            onClick={() => setDebugMode(!debugMode)}
            className="text-xs text-zinc-600 hover:text-zinc-400 transition-colors"
          >
            {debugMode ? 'Hide Debug' : 'Show Debug'}
          </button>
        </div>
        
        {debugMode && (
          <div className="bg-zinc-950 rounded-lg p-4 text-xs">
            <h4 className="text-zinc-400 mb-2">Debug Info:</h4>
            <p className="text-zinc-500 mb-2">Query: &quot;{query}&quot;</p>
            <p className="text-zinc-500 mb-2">Error: {error}</p>
            <p className="text-zinc-500">Try ensuring embeddings are generated first by running: POST /api/embeddings</p>
          </div>
        )}
      </div>
    );
  }

  if (searchResults.length === 0) {
    return (
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <p className="text-zinc-500">No semantic matches found for &quot;{query}&quot;</p>
          <button
            onClick={() => setDebugMode(!debugMode)}
            className="text-xs text-zinc-600 hover:text-zinc-400 transition-colors"
          >
            {debugMode ? 'Hide Debug' : 'Show Debug'}
          </button>
        </div>
        
        {debugMode && (
          <div className="bg-zinc-950 rounded-lg p-4 text-xs">
            <h4 className="text-zinc-400 mb-2">Debug Info:</h4>
            <p className="text-zinc-500 mb-2">Query: &quot;{query}&quot;</p>
            <p className="text-zinc-500 mb-2">Covers searched: {totalSearched}</p>
            <p className="text-zinc-500 mb-2">Using Google Cloud text-embedding-004 model</p>
            <p className="text-zinc-500">Try terms like: &quot;beach sunset&quot;, &quot;dark moody&quot;, &quot;bright colorful&quot;, &quot;guitar music&quot;, &quot;jazz vibes&quot;</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <div>
          <p className="text-zinc-400 text-sm">{searchResults.length} semantic matches found</p>
          {totalSearched > 0 && (
            <p className="text-zinc-600 text-xs">Searched {totalSearched} covers with embeddings</p>
          )}
        </div>
        <button
          onClick={() => setDebugMode(!debugMode)}
          className="text-xs text-zinc-600 hover:text-zinc-400 transition-colors"
        >
          {debugMode ? 'Hide Debug' : 'Show Debug'}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {searchResults.map((result) => {
          // Convert search result to Cover format for CoverCard
          const cover: Cover = {
            id: result.id,
            trackName: result.trackName,
            artistName: result.artistName,
            imageUrl: result.imageUrl,
            username: '', // Will be populated by CoverCard if needed
            trackId: '', // Not needed for search results  
            createdAt: '', // Not needed for search results
            googleVisionCaption: {
              caption: result.caption,
              labels: [],
              objects: [],
              texts: [],
              landmarks: [],
              faces: [],
              emotions: [],
              colors: [],
              atmosphere: [],
              confidence: 0,
              captionedAt: ''
            }
          };

          return (
            <div key={result.id} className="relative">
              <CoverCard
                cover={cover}
                currentUsername=""
                userSpotifyToken=""
                showAuthor={true}
              />
              
              {/* Weighted score indicator */}
              <div className="absolute top-2 right-2 bg-emerald-600/90 text-white text-xs px-2 py-1 rounded-full font-medium">
                {result.weightedScore ? Math.round(result.weightedScore * 100) : Math.round(result.similarity * 100)}%
              </div>

              {/* Debug info overlay */}
              {debugMode && (
                <div className="absolute inset-0 bg-black/85 text-white text-xs p-3 overflow-y-auto opacity-0 hover:opacity-100 transition-opacity duration-300 rounded-lg">
                  <div className="space-y-2">
                    {result.weightedScore && (
                      <div>
                        <span className="text-emerald-400 font-semibold">Weighted Score:</span> 
                        <span className="ml-1">{(result.weightedScore * 100).toFixed(1)}%</span>
                      </div>
                    )}
                    <div>
                      <span className="text-blue-400 font-semibold">Similarity:</span> 
                      <span className="ml-1">{(result.similarity * 100).toFixed(1)}%</span>
                    </div>
                    {result.likes !== undefined && (
                      <div>
                        <span className="text-pink-400 font-semibold">Likes:</span> 
                        <span className="ml-1">{result.likes}</span>
                        {result.likesScore && (
                          <span className="ml-2 text-zinc-400">({(result.likesScore * 100).toFixed(1)}%)</span>
                        )}
                      </div>
                    )}
                    <div>
                      <span className="text-purple-400 font-semibold">Caption:</span> 
                      <span className="ml-1 block mt-1 text-zinc-300">{result.caption}</span>
                    </div>
                    <div>
                      <span className="text-orange-400 font-semibold">Matched Text:</span> 
                      <span className="ml-1 block mt-1 text-zinc-300">{result.matchedText}</span>
                    </div>
                    <div className="pt-2 border-t border-zinc-700">
                      <span className="text-yellow-400 font-semibold">Track:</span> 
                      <span className="ml-1">{result.trackName}</span>
                    </div>
                    <div>
                      <span className="text-yellow-400 font-semibold">Artist:</span> 
                      <span className="ml-1">{result.artistName}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {debugMode && (
        <div className="bg-zinc-950 rounded-lg p-4 text-xs">
          <h4 className="text-zinc-400 mb-2">Semantic Search Debug:</h4>
          <p className="text-zinc-500 mb-2">Query: &quot;{query}&quot;</p>
          <p className="text-zinc-500 mb-2">Model: Google Cloud text-embedding-004</p>
          <p className="text-zinc-500 mb-2">Search method: Cosine similarity on 768-dimensional embeddings</p>
          <p className="text-zinc-500 mb-2">Results: {searchResults.length} covers above similarity threshold</p>
          <p className="text-zinc-500">Similarity scores: {searchResults.map(r => (r.similarity * 100).toFixed(1)).join(', ')}%</p>
        </div>
      )}
    </div>
  );
} 