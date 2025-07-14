'use client';

import { useState, useEffect } from 'react';
import type { Cover as CoverType } from '@/types';
import { imageAnalysisService } from '@/lib/imageAnalysis';
import CoverCard from './CoverCard';

interface ImageSearchResultsProps {
  query: string;
  covers: CoverType[];
}

interface CoverWithImageAnalysis extends CoverType {
  imageAnalysis?: {
    features: string[];
    objects: string[];
    scenes: string[];
    colors: string[];
    brightness: number;
    contrast: number;
    analyzedAt: string;
  };
  [key: string]: unknown;
}

interface CoverWithSimilarityScore extends CoverWithImageAnalysis {
  similarityScore: number;
}

export default function ImageSearchResults({ query, covers }: ImageSearchResultsProps) {
  const [searchResults, setSearchResults] = useState<CoverWithSimilarityScore[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [debugMode, setDebugMode] = useState(false);

  useEffect(() => {
    const performSearch = async () => {
      if (!query.trim()) {
        setSearchResults([]);
        return;
      }

      setIsLoading(true);
      try {
        console.log('🔍 Searching for:', query);
        const results = await imageAnalysisService.searchSimilarImages(query, covers as CoverWithImageAnalysis[]);
        // Map results to ensure all required Cover fields are present
        const mappedResults = results.slice(0, 12).map(result => {
          const original = covers.find(c => c.id === result.id);
          return {
            ...original,
            ...result,
          } as CoverWithSimilarityScore;
        });
        setSearchResults(mappedResults);
        console.log('🔍 Search results:', results.map(r => ({ 
          id: r.id, 
          score: r.similarityScore,
          imageAnalysis: r.imageAnalysis 
        })));
      } catch (error) {
        console.error('Error performing image search:', error);
        setSearchResults([]);
      } finally {
        setIsLoading(false);
      }
    };

    performSearch();
  }, [query, covers]);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <p className="text-zinc-500 text-sm">Analyzing images...</p>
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

  if (searchResults.length === 0) {
    return (
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <p className="text-zinc-500">No visual matches found for &quot;{query}&quot;</p>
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
            <p className="text-zinc-500 mb-2">Total covers: {covers.length}</p>
            <p className="text-zinc-500 mb-2">Covers with analysis: {covers.filter(c => c.imageAnalysis).length}</p>
            <p className="text-zinc-500">Try terms like: &quot;beach&quot;, &quot;dark&quot;, &quot;colorful&quot;, &quot;bright&quot;, &quot;blue&quot;, &quot;green&quot;</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <p className="text-zinc-400 text-sm">{searchResults.length} matches found</p>
        <button
          onClick={() => setDebugMode(!debugMode)}
          className="text-xs text-zinc-600 hover:text-zinc-400 transition-colors"
        >
          {debugMode ? 'Hide Debug' : 'Show Debug'}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {searchResults.map((cover) => (
          <div key={cover.id} className="relative">
            <CoverCard
              cover={cover}
              currentUsername=""
              userSpotifyToken=""
              showAuthor={true}
            />
            
            {/* Score indicator */}
            {cover.similarityScore && cover.similarityScore > 0 && (
              <div className="absolute top-2 right-2 bg-black/70 text-white text-xs px-2 py-1 rounded">
                {cover.similarityScore} pts
              </div>
            )}

            {/* Debug info overlay */}
            {debugMode && cover.imageAnalysis && (
              <div className="absolute inset-0 bg-black/80 text-white text-xs p-2 overflow-y-auto opacity-0 hover:opacity-100 transition-opacity duration-300">
                <div className="space-y-2">
                  <div>
                    <span className="text-green-400">Colors:</span> 
                    <span className="ml-1">{cover.imageAnalysis.colors?.join(', ') || 'none'}</span>
                  </div>
                  <div>
                    <span className="text-blue-400">Scenes:</span> 
                    <span className="ml-1">{cover.imageAnalysis.scenes?.join(', ') || 'none'}</span>
                  </div>
                  <div>
                    <span className="text-yellow-400">Features:</span> 
                    <span className="ml-1">{cover.imageAnalysis.features?.join(', ') || 'none'}</span>
                  </div>
                  <div>
                    <span className="text-purple-400">Objects:</span> 
                    <span className="ml-1">{cover.imageAnalysis.objects?.join(', ') || 'none'}</span>
                  </div>
                  <div>
                    <span className="text-gray-400">Brightness:</span> 
                    <span className="ml-1">{Math.round(cover.imageAnalysis.brightness || 0)}</span>
                  </div>
                  <div>
                    <span className="text-gray-400">Contrast:</span> 
                    <span className="ml-1">{Math.round(cover.imageAnalysis.contrast || 0)}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {debugMode && (
        <div className="bg-zinc-950 rounded-lg p-4 text-xs">
          <h4 className="text-zinc-400 mb-2">Search Debug:</h4>
          <p className="text-zinc-500 mb-2">Query: &quot;{query}&quot;</p>
          <p className="text-zinc-500 mb-2">Extracted features: {JSON.stringify(extractQueryFeatures(query.toLowerCase()))}</p>
          <p className="text-zinc-500">Scoring: Colors +2, Scenes +3, Features +5, Objects +3, Partial matches +1</p>
        </div>
      )}
    </div>
  );
}

// Helper function to show what features are extracted from query
function extractQueryFeatures(query: string): string[] {
  const features: string[] = [];
  
  // Color terms
  const colors = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'black', 'white', 'gray', 'brown', 'cyan'];
  colors.forEach(color => {
    if (query.includes(color)) features.push(color);
  });
  
  // Scene/environment terms
  const scenes = [
    'beach', 'ocean', 'sea', 'water', 'lake', 'river',
    'mountain', 'hill', 'forest', 'tree', 'nature', 'park',
    'city', 'urban', 'building', 'street', 'road',
    'sky', 'cloud', 'sun', 'moon', 'star', 'night', 'day',
    'indoor', 'outdoor', 'room', 'house', 'home',
    'bright', 'dark', 'light', 'shadow', 'sunset', 'sunrise'
  ];
  scenes.forEach(scene => {
    if (query.includes(scene)) features.push(scene);
  });
  
  // Style and mood terms
  const styles = [
    'vintage', 'retro', 'modern', 'classic', 'minimalist', 'minimal',
    'abstract', 'realistic', 'artistic', 'creative', 'dramatic',
    'simple', 'complex', 'detailed', 'clean', 'busy',
    'soft', 'hard', 'gentle', 'bold', 'subtle',
    'warm', 'cool', 'vibrant', 'muted', 'colorful', 'monochrome',
    'high-contrast', 'moody', 'energetic', 'calm', 'peaceful'
  ];
  styles.forEach(style => {
    if (query.includes(style)) features.push(style);
  });
  
  return features;
} 