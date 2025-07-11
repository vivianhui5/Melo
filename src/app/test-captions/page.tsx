'use client';

import { useState, useEffect } from 'react';
import { PhotoIcon, EyeIcon, SparklesIcon, MagnifyingGlassIcon, CpuChipIcon } from '@heroicons/react/24/outline';
import { CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/solid';

interface CoverWithCaption {
  id: string;
  trackName: string;
  artistName: string;
  username: string;
  imageUrl: string;
  hasCaptions: boolean;
  caption: string | null;
  confidence: number | null;
  labels: string[];
  objects: string[];
  faces: string[];
  emotions: string[];
  colors: string[];
  atmosphere: string[];
  lastCaptionedAt: string | null;
  wasForceRecaptioned: boolean;
  hasEmbedding?: boolean;
  embeddingDimensions?: number;
  lastEmbeddedAt?: string | null;
}

interface CaptionStats {
  total: number;
  captioned: number;
  uncaptioned: number;
  embedded?: number;
  needsEmbedding?: number;
}

interface SimilarityResult {
  id: string;
  trackName: string;
  artistName: string;
  imageUrl: string;
  caption: string;
  similarity: number;
  matchedText: string;
}

export default function TestCaptions() {
  const [covers, setCovers] = useState<CoverWithCaption[]>([]);
  const [stats, setStats] = useState<CaptionStats>({ total: 0, captioned: 0, uncaptioned: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [isCaptioning, setIsCaptioning] = useState(false);
  const [isGeneratingEmbeddings, setIsGeneratingEmbeddings] = useState(false);
  const [selectedCover, setSelectedCover] = useState<CoverWithCaption | null>(null);
  const [filter, setFilter] = useState<'all' | 'captioned' | 'uncaptioned' | 'embedded' | 'needsEmbedding'>('all');
  
  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SimilarityResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showSearchResults, setShowSearchResults] = useState(false);

  useEffect(() => {
    fetchCovers();
  }, []);

  const fetchCovers = async () => {
    try {
      setIsLoading(true);
      const response = await fetch('/api/caption-covers');
      if (response.ok) {
        const data = await response.json();
        
        // Enhanced covers with embedding info
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const enhancedCovers = data.covers.map((cover: any) => ({
          ...cover,
          hasEmbedding: !!(cover.googleVisionCaption?.embedding && cover.googleVisionCaption.embedding.length > 0),
          embeddingDimensions: cover.googleVisionCaption?.embedding?.length || 0,
          lastEmbeddedAt: cover.googleVisionCaption?.embeddedAt || null
        }));
        
        setCovers(enhancedCovers);
        
        const embedded = enhancedCovers.filter((cover: CoverWithCaption) => cover.hasEmbedding).length;
        const needsEmbedding = enhancedCovers.filter((cover: CoverWithCaption) => cover.hasCaptions && !cover.hasEmbedding).length;
        
        setStats({
          total: data.total,
          captioned: data.captioned,
          uncaptioned: data.uncaptioned,
          embedded,
          needsEmbedding
        });
      } else {
        console.error('Failed to fetch covers');
      }
    } catch (error) {
      console.error('Error fetching covers:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const runCaptioning = async (forceMode = false) => {
    try {
      setIsCaptioning(true);
      const mode = forceMode ? 'force recaptioning' : 'captioning';
      console.log(`🎯 Starting Google Vision ${mode} process...`);
      
      const url = forceMode ? '/api/caption-covers?force=true' : '/api/caption-covers';
      const response = await fetch(url, {
        method: 'POST'
      });
      
      if (response.ok) {
        const result = await response.json();
        console.log(`✅ ${mode} complete:`, result);
        
        // Refresh the covers list
        await fetchCovers();
        
        const modeText = forceMode ? 'Force recaptioned' : 'Successfully captioned';
        alert(`✅ ${modeText} ${result.summary.processed} images!\n\nSummary:\n- Total: ${result.summary.total}\n- Processed: ${result.summary.processed}\n- Skipped: ${result.summary.skipped}\n- Errors: ${result.summary.errors}${forceMode ? '\n\n🔄 Force mode: Re-analyzed ALL images' : ''}`);
      } else {
        const error = await response.json();
        console.error(`❌ ${mode} failed:`, error);
        alert(`❌ Failed to run ${mode} process. Check console for details.`);
      }
    } catch (error) {
      console.error(`❌ Error running ${forceMode ? 'force ' : ''}captioning:`, error);
      alert(`❌ Error running ${forceMode ? 'force ' : ''}captioning process`);
    } finally {
      setIsCaptioning(false);
    }
  };

  const generateEmbeddings = async (forceMode = false) => {
    try {
      setIsGeneratingEmbeddings(true);
      const mode = forceMode ? 'force embedding regeneration' : 'embedding generation';
      console.log(`🔤 Starting ${mode} process...`);
      
      const url = forceMode ? '/api/embeddings?force=true' : '/api/embeddings';
      const response = await fetch(url, {
        method: 'POST'
      });
      
      if (response.ok) {
        const result = await response.json();
        console.log(`✅ ${mode} complete:`, result);
        
        // Refresh the covers list
        await fetchCovers();
        
        const modeText = forceMode ? 'Force regenerated' : 'Successfully generated';
        alert(`✅ ${modeText} embeddings for ${result.summary.processed} covers!\n\nSummary:\n- Total: ${result.summary.total}\n- Processed: ${result.summary.processed}\n- Skipped: ${result.summary.skipped}\n- Errors: ${result.summary.errors}${forceMode ? '\n\n🔄 Force mode: Re-embedded ALL covers' : ''}`);
      } else {
        const error = await response.json();
        console.error(`❌ ${mode} failed:`, error);
        alert(`❌ Failed to run ${mode} process. Check console for details.`);
      }
    } catch (error) {
      console.error(`❌ Error running ${forceMode ? 'force ' : ''}embedding generation:`, error);
      alert(`❌ Error running ${forceMode ? 'force ' : ''}embedding generation process`);
    } finally {
      setIsGeneratingEmbeddings(false);
    }
  };

  const searchSimilarCovers = async () => {
    if (!searchQuery.trim()) return;
    
    try {
      setIsSearching(true);
      console.log(`🔍 Searching for: "${searchQuery}"`);
      
      const response = await fetch(`/api/embeddings?query=${encodeURIComponent(searchQuery)}&limit=10`);
      
      if (response.ok) {
        const result = await response.json();
        console.log('✅ Search complete:', result);
        
        setSearchResults(result.results);
        setShowSearchResults(true);
        
        if (result.results.length === 0) {
          alert(`No similar covers found for "${searchQuery}". Try different search terms.`);
        }
      } else {
        const error = await response.json();
        console.error('❌ Search failed:', error);
        alert(`❌ Search failed: ${error.error || 'Unknown error'}`);
      }
    } catch (error) {
      console.error('❌ Error searching:', error);
      alert('❌ Error performing search');
    } finally {
      setIsSearching(false);
    }
  };

  const filteredCovers = covers.filter(cover => {
    if (filter === 'captioned') return cover.hasCaptions;
    if (filter === 'uncaptioned') return !cover.hasCaptions;
    if (filter === 'embedded') return cover.hasEmbedding;
    if (filter === 'needsEmbedding') return cover.hasCaptions && !cover.hasEmbedding;
    return true;
  });

  const getConfidenceColor = (confidence: number | null) => {
    if (!confidence) return 'text-gray-500';
    if (confidence >= 80) return 'text-green-500';
    if (confidence >= 60) return 'text-yellow-500';
    return 'text-red-500';
  };

  const getConfidenceText = (confidence: number | null) => {
    if (!confidence) return 'No data';
    if (confidence >= 80) return 'High confidence';
    if (confidence >= 60) return 'Medium confidence';
    return 'Low confidence';
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-black text-white p-8">
        <div className="max-w-6xl mx-auto">
          <div className="text-center py-20">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
            <p className="text-zinc-400">Loading covers...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-white">
      {/* Header */}
      <div className="bg-zinc-900 border-b border-zinc-800">
        <div className="max-w-6xl mx-auto p-8">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-3xl font-bold mb-2">Google Vision & Embeddings Testing</h1>
              <p className="text-zinc-400">Test enhanced Google Vision API with semantic search using embeddings</p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => runCaptioning(false)}
                disabled={isCaptioning}
                className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 disabled:opacity-50 text-white px-4 py-2 rounded-lg font-medium flex items-center gap-2 transition-colors text-sm"
              >
                <SparklesIcon className="w-4 h-4" />
                {isCaptioning ? 'Captioning...' : 'Caption'}
              </button>
              <button
                onClick={() => runCaptioning(true)}
                disabled={isCaptioning}
                className="bg-orange-600 hover:bg-orange-700 disabled:bg-orange-800 disabled:opacity-50 text-white px-4 py-2 rounded-lg font-medium flex items-center gap-2 transition-colors text-sm"
              >
                <SparklesIcon className="w-4 h-4" />
                {isCaptioning ? 'Force Captioning...' : 'Force Caption'}
              </button>
              <button
                onClick={() => generateEmbeddings(false)}
                disabled={isGeneratingEmbeddings}
                className="bg-purple-600 hover:bg-purple-700 disabled:bg-purple-800 disabled:opacity-50 text-white px-4 py-2 rounded-lg font-medium flex items-center gap-2 transition-colors text-sm"
              >
                <CpuChipIcon className="w-4 h-4" />
                {isGeneratingEmbeddings ? 'Embedding...' : 'Generate Embeddings'}
              </button>
              <button
                onClick={() => generateEmbeddings(true)}
                disabled={isGeneratingEmbeddings}
                className="bg-pink-600 hover:bg-pink-700 disabled:bg-pink-800 disabled:opacity-50 text-white px-4 py-2 rounded-lg font-medium flex items-center gap-2 transition-colors text-sm"
              >
                <CpuChipIcon className="w-4 h-4" />
                {isGeneratingEmbeddings ? 'Force Embedding...' : 'Force Embed'}
              </button>
            </div>
          </div>

          {/* Search Bar */}
          <div className="mb-6">
            <div className="bg-zinc-800 rounded-lg p-4 border border-zinc-700">
              <h3 className="text-lg font-semibold mb-3 flex items-center gap-2">
                <MagnifyingGlassIcon className="w-5 h-5 text-blue-400" />
                Semantic Search
              </h3>
              <div className="flex gap-3">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && searchSimilarCovers()}
                  placeholder="Search for covers by description (e.g., &quot;musical group portrait&quot;, &quot;dark moody atmosphere&quot;, &quot;vintage style&quot;)"
                  className="flex-1 bg-zinc-700 text-white px-4 py-2 rounded-lg border border-zinc-600 focus:border-blue-500 focus:outline-none"
                />
                <button
                  onClick={searchSimilarCovers}
                  disabled={isSearching || !searchQuery.trim()}
                  className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 disabled:opacity-50 text-white px-6 py-2 rounded-lg font-medium flex items-center gap-2 transition-colors"
                >
                  <MagnifyingGlassIcon className="w-4 h-4" />
                  {isSearching ? 'Searching...' : 'Search'}
                </button>
              </div>
              {showSearchResults && (
                <div className="mt-4">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-sm text-zinc-400">
                      Found {searchResults.length} similar covers for &quot;{searchQuery}&quot;
                    </p>
                    <button
                      onClick={() => setShowSearchResults(false)}
                      className="text-zinc-400 hover:text-white text-sm"
                    >
                      Hide Results
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {searchResults.map((result) => (
                      <div
                        key={result.id}
                        className="bg-zinc-700 rounded-lg p-3 border border-zinc-600"
                      >
                        <div className="flex gap-3">
                          <img
                            src={result.imageUrl}
                            alt={result.trackName}
                            className="w-16 h-16 object-cover rounded"
                          />
                          <div className="flex-1 min-w-0">
                            <h4 className="font-medium text-white truncate">{result.trackName}</h4>
                            <p className="text-sm text-zinc-400 truncate">{result.artistName}</p>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-xs bg-blue-600/20 text-blue-300 px-2 py-1 rounded">
                                {Math.round(result.similarity * 100)}% match
                              </span>
                            </div>
                          </div>
                        </div>
                        <p className="text-xs text-zinc-500 mt-2 line-clamp-2">{result.caption}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-6">
            <div className="bg-zinc-800 rounded-lg p-4">
              <div className="flex items-center gap-3">
                <PhotoIcon className="w-6 h-6 text-blue-500" />
                <div>
                  <p className="text-2xl font-bold">{stats.total}</p>
                  <p className="text-sm text-zinc-400">Total Covers</p>
                </div>
              </div>
            </div>
            <div className="bg-zinc-800 rounded-lg p-4">
              <div className="flex items-center gap-3">
                <CheckCircleIcon className="w-6 h-6 text-green-500" />
                <div>
                  <p className="text-2xl font-bold">{stats.captioned}</p>
                  <p className="text-sm text-zinc-400">Captioned</p>
                </div>
              </div>
            </div>
            <div className="bg-zinc-800 rounded-lg p-4">
              <div className="flex items-center gap-3">
                <XCircleIcon className="w-6 h-6 text-yellow-500" />
                <div>
                  <p className="text-2xl font-bold">{stats.uncaptioned}</p>
                  <p className="text-sm text-zinc-400">Need Captions</p>
                </div>
              </div>
            </div>
            <div className="bg-zinc-800 rounded-lg p-4">
              <div className="flex items-center gap-3">
                <CpuChipIcon className="w-6 h-6 text-purple-500" />
                <div>
                  <p className="text-2xl font-bold">{stats.embedded || 0}</p>
                  <p className="text-sm text-zinc-400">Embedded</p>
                </div>
              </div>
            </div>
            <div className="bg-zinc-800 rounded-lg p-4">
              <div className="flex items-center gap-3">
                <CpuChipIcon className="w-6 h-6 text-pink-500" />
                <div>
                  <p className="text-2xl font-bold">{stats.needsEmbedding || 0}</p>
                  <p className="text-sm text-zinc-400">Need Embeddings</p>
                </div>
              </div>
            </div>
          </div>

          {/* Filter */}
          <div className="flex gap-2 mb-6 overflow-x-auto">
            {[
              { key: 'all', label: 'All Covers', count: stats.total },
              { key: 'captioned', label: 'Captioned', count: stats.captioned },
              { key: 'uncaptioned', label: 'Need Captions', count: stats.uncaptioned },
              { key: 'embedded', label: 'Embedded', count: stats.embedded || 0 },
              { key: 'needsEmbedding', label: 'Need Embeddings', count: stats.needsEmbedding || 0 }
            ].map(({ key, label, count }) => (
              <button
                key={key}
                onClick={() => setFilter(key as typeof filter)}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  filter === key
                    ? 'bg-blue-600 text-white'
                    : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                }`}
              >
                {label} ({count})
              </button>
            ))}
          </div>

          {/* Info Banner */}
          <div className="bg-zinc-800 border border-zinc-700 rounded-lg p-4 mb-6">
            <div className="flex items-start gap-3">
              <CpuChipIcon className="w-5 h-5 text-purple-400 mt-0.5 flex-shrink-0" />
              <div className="text-sm">
                <p className="text-zinc-300 mb-1">
                  <strong>New: Semantic Search!</strong> Generate embeddings to enable similarity search.
                </p>
                <p className="text-zinc-400">
                  • <strong>Generate Embeddings:</strong> Creates vector embeddings for semantic search
                  • <strong>Semantic Search:</strong> Find covers by describing their content or vibe
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Covers Grid */}
      <div className="max-w-6xl mx-auto p-8">
        {filteredCovers.length === 0 ? (
          <div className="text-center py-20">
            <PhotoIcon className="w-16 h-16 text-zinc-600 mx-auto mb-4" />
            <p className="text-zinc-400 text-lg">No covers found for the selected filter</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredCovers.map((cover) => (
              <div
                key={cover.id}
                className="bg-zinc-900 rounded-lg overflow-hidden border border-zinc-800 hover:border-zinc-700 transition-colors"
              >
                {/* Image */}
                <div className="relative aspect-square">
                  <img
                    src={cover.imageUrl}
                    alt={`${cover.trackName} cover`}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-3 right-3 flex gap-2">
                    {cover.wasForceRecaptioned && (
                      <div className="bg-orange-500 text-white text-xs px-2 py-1 rounded-full font-medium">
                        🔄 Forced
                      </div>
                    )}
                    {cover.hasEmbedding && (
                      <div className="bg-purple-500 text-white text-xs px-2 py-1 rounded-full font-medium">
                        🔤 Embedded
                      </div>
                    )}
                    {cover.hasCaptions ? (
                      <CheckCircleIcon className="w-6 h-6 text-green-500 bg-black/50 rounded-full" />
                    ) : (
                      <XCircleIcon className="w-6 h-6 text-yellow-500 bg-black/50 rounded-full" />
                    )}
                  </div>
                  <button
                    onClick={() => setSelectedCover(cover)}
                    title="View details"
                    className="absolute bottom-3 right-3 bg-black/50 hover:bg-black/70 text-white p-2 rounded-full transition-colors"
                  >
                    <EyeIcon className="w-5 h-5" />
                  </button>
                </div>

                {/* Content */}
                <div className="p-4">
                  <h3 className="font-semibold text-white mb-1 truncate">{cover.trackName}</h3>
                  <p className="text-sm text-zinc-400 mb-3 truncate">{cover.artistName}</p>

                  {cover.hasCaptions ? (
                    <div className="space-y-3">
                      <div>
                        <p className="text-xs text-zinc-500 mb-1">Enhanced Caption:</p>
                        <p className="text-sm text-zinc-300 line-clamp-3">{cover.caption}</p>
                      </div>
                      
                      <div className="flex items-center justify-between">
                        <div className={`text-xs ${getConfidenceColor(cover.confidence)}`}>
                          {getConfidenceText(cover.confidence)} ({cover.confidence}%)
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="text-xs text-zinc-500">
                            {cover.labels.length + cover.objects.length + cover.faces.length + cover.emotions.length + cover.colors.length + cover.atmosphere.length} insights
                          </div>
                          {cover.hasEmbedding && (
                            <div className="text-xs text-purple-400">
                              {cover.embeddingDimensions}D
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-4">
                      <p className="text-sm text-zinc-500">No caption available</p>
                      <p className="text-xs text-zinc-600 mt-1">Run captioning to analyze this image</p>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Detail Modal */}
      {selectedCover && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
          <div className="bg-zinc-900 rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-2xl font-bold">{selectedCover.trackName}</h2>
                  <p className="text-zinc-400">{selectedCover.artistName} • by {selectedCover.username}</p>
                  <div className="flex gap-2 mt-2">
                    {selectedCover.wasForceRecaptioned && (
                      <span className="bg-orange-600/20 text-orange-300 px-2 py-1 rounded-full text-xs">
                        🔄 Force Recaptioned
                      </span>
                    )}
                    {selectedCover.hasEmbedding && (
                      <span className="bg-purple-600/20 text-purple-300 px-2 py-1 rounded-full text-xs">
                        🔤 Embedded ({selectedCover.embeddingDimensions}D)
                      </span>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => setSelectedCover(null)}
                  className="text-zinc-400 hover:text-white text-2xl"
                >
                  ×
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Image */}
                <div>
                  <img
                    src={selectedCover.imageUrl}
                    alt={`${selectedCover.trackName} cover`}
                    className="w-full aspect-square object-cover rounded-lg"
                  />
                </div>

                {/* Details */}
                <div className="space-y-6">
                  {selectedCover.hasCaptions ? (
                    <>
                      <div>
                        <h3 className="text-lg font-semibold mb-2">Enhanced Google Vision Caption</h3>
                        <p className="text-zinc-300 mb-2">{selectedCover.caption}</p>
                        <div className={`text-sm ${getConfidenceColor(selectedCover.confidence)}`}>
                          {getConfidenceText(selectedCover.confidence)} ({selectedCover.confidence}%)
                        </div>
                        {selectedCover.lastCaptionedAt && (
                          <p className="text-xs text-zinc-500 mt-2">
                            Last analyzed: {new Date(selectedCover.lastCaptionedAt).toLocaleString()}
                          </p>
                        )}
                        {selectedCover.lastEmbeddedAt && (
                          <p className="text-xs text-zinc-500">
                            Last embedded: {new Date(selectedCover.lastEmbeddedAt).toLocaleString()}
                          </p>
                        )}
                      </div>

                      {selectedCover.labels.length > 0 && (
                        <div>
                          <h3 className="text-lg font-semibold mb-2">Labels</h3>
                          <div className="flex flex-wrap gap-2">
                            {selectedCover.labels.map((label, index) => (
                              <span
                                key={index}
                                className="bg-blue-600/20 text-blue-300 px-3 py-1 rounded-full text-sm"
                              >
                                {label}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {selectedCover.objects.length > 0 && (
                        <div>
                          <h3 className="text-lg font-semibold mb-2">Objects</h3>
                          <div className="flex flex-wrap gap-2">
                            {selectedCover.objects.map((object, index) => (
                              <span
                                key={index}
                                className="bg-green-600/20 text-green-300 px-3 py-1 rounded-full text-sm"
                              >
                                {object}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {selectedCover.faces.length > 0 && (
                        <div>
                          <h3 className="text-lg font-semibold mb-2">Faces & People</h3>
                          <div className="flex flex-wrap gap-2">
                            {selectedCover.faces.map((face, index) => (
                              <span
                                key={index}
                                className="bg-purple-600/20 text-purple-300 px-3 py-1 rounded-full text-sm"
                              >
                                {face}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {selectedCover.emotions.length > 0 && (
                        <div>
                          <h3 className="text-lg font-semibold mb-2">Emotions & Mood</h3>
                          <div className="flex flex-wrap gap-2">
                            {selectedCover.emotions.map((emotion, index) => (
                              <span
                                key={index}
                                className="bg-pink-600/20 text-pink-300 px-3 py-1 rounded-full text-sm"
                              >
                                {emotion}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {selectedCover.colors.length > 0 && (
                        <div>
                          <h3 className="text-lg font-semibold mb-2">Color Palette</h3>
                          <div className="flex flex-wrap gap-2">
                            {selectedCover.colors.map((color, index) => (
                              <span
                                key={index}
                                className="bg-orange-600/20 text-orange-300 px-3 py-1 rounded-full text-sm"
                              >
                                {color}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {selectedCover.atmosphere.length > 0 && (
                        <div>
                          <h3 className="text-lg font-semibold mb-2">Atmosphere & Vibes</h3>
                          <div className="flex flex-wrap gap-2">
                            {selectedCover.atmosphere.map((vibe, index) => (
                              <span
                                key={index}
                                className="bg-yellow-600/20 text-yellow-300 px-3 py-1 rounded-full text-sm"
                              >
                                {vibe}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="text-center py-8">
                      <XCircleIcon className="w-16 h-16 text-yellow-500 mx-auto mb-4" />
                      <h3 className="text-lg font-semibold mb-2">No Caption Available</h3>
                      <p className="text-zinc-400 mb-4">
                        This cover hasn&apos;t been analyzed with Google Vision yet.
                      </p>
                      <div className="flex gap-2 justify-center">
                        <button
                          onClick={() => {
                            setSelectedCover(null);
                            runCaptioning(false);
                          }}
                          disabled={isCaptioning}
                          className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 text-white px-4 py-2 rounded-lg"
                        >
                          Run Captioning
                        </button>
                        <button
                          onClick={() => {
                            setSelectedCover(null);
                            runCaptioning(true);
                          }}
                          disabled={isCaptioning}
                          className="bg-orange-600 hover:bg-orange-700 disabled:bg-orange-800 text-white px-4 py-2 rounded-lg"
                        >
                          Force Recaption
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
} 