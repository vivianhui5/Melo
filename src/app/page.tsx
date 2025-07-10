'use client';

import { useEffect, useState, useRef } from 'react';
import { PlayIcon } from '@heroicons/react/24/solid';
import { MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { useDebounce } from 'use-debounce';
import Link from 'next/link';
import SongModal from '@/components/SongModal';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import ReviewCard from '@/components/ReviewCard';
import { Review, Cover } from '@/types';

interface User {
  username: string;
  phoneNumber: string;
  createdAt: string;
  spotifyId?: string;
  spotifyAccessToken?: string;
}

interface SpotifyTrack {
  id: string;
  name: string;
  artists: { name: string }[];
  album: {
    name: string;
    images: { url: string }[];
    release_date: string;
  };
}

interface PersonalizedTrack {
  id: string;
  trackName: string;
  artistName: string;
  albumName: string;
  albumImage: string;
  releaseDate: string;
  previewUrl: string | null;
  popularity?: number;
}

interface Track {
  id: string;
  title: string;
  artist: string;
  duration?: string;
  image: string;
  album: string;
  year: string;
  genres?: string[];
  review?: {
    rating: number;
    text: string;
    reviewedBy: string;
    reviewedAt: string;
  };
}

// Cache interface for Spotify data
interface SpotifyCacheItem {
  data: PersonalizedTrack[];
  timestamp: number;
  username: string;
}

// Helper function to check if cache is still valid (24 hours)
const isCacheValid = (cacheItem: SpotifyCacheItem): boolean => {
  const CACHE_DURATION = 24 * 60 * 60 * 1000; // 24 hours in milliseconds
  const now = Date.now();
  return (now - cacheItem.timestamp) < CACHE_DURATION;
};

// Helper function to get cache key for new releases
const getNewReleasesCacheKey = (username: string): string => {
  return `spotify_new_releases_${username}`;
};

// Helper function to get cache key for top tracks
const getTopTracksCacheKey = (username: string): string => {
  return `spotify_top_tracks_${username}`;
};

// Helper function to get cached data
const getCachedData = (cacheKey: string): PersonalizedTrack[] | null => {
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      const cacheItem: SpotifyCacheItem = JSON.parse(cached);
      if (isCacheValid(cacheItem)) {
        console.log(`📦 Using cached data for ${cacheKey} (${Math.round((Date.now() - cacheItem.timestamp) / (1000 * 60 * 60))} hours old)`);
        return cacheItem.data;
      } else {
        console.log(`⏰ Cache expired for ${cacheKey}, will fetch fresh data`);
        localStorage.removeItem(cacheKey);
      }
    }
  } catch (error) {
    console.error('Error reading cache:', error);
    localStorage.removeItem(cacheKey);
  }
  return null;
};

// Helper function to set cached data
const setCachedData = (cacheKey: string, data: PersonalizedTrack[], username: string): void => {
  try {
    const cacheItem: SpotifyCacheItem = {
      data,
      timestamp: Date.now(),
      username
    };
    localStorage.setItem(cacheKey, JSON.stringify(cacheItem));
    console.log(`💾 Cached ${data.length} items for ${cacheKey}`);
  } catch (error) {
    console.error('Error setting cache:', error);
  }
};

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [activeTab, setActiveTab] = useState<'for you' | 'friends'>('for you');
  const [isSearching, setIsSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery] = useDebounce(searchQuery, 500);
  const [searchResults, setSearchResults] = useState<SpotifyTrack[]>([]);
  const [selectedTrack, setSelectedTrack] = useState<Track | null>(null);
  const [trackReviews, setTrackReviews] = useState<Review[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [accessToken, setAccessToken] = useState('');
  const searchRef = useRef<HTMLDivElement>(null);
  const [friendReviewsData, setFriendReviewsData] = useState<Review[]>([]);
  const [isLoadingFriends, setIsLoadingFriends] = useState(false);
  const [newMusicTracks, setNewMusicTracks] = useState<PersonalizedTrack[]>([]);
  const [onRepeatTracks, setOnRepeatTracks] = useState<PersonalizedTrack[]>([]);
  const [isLoadingSpotify, setIsLoadingSpotify] = useState(false);
  const [spotifyError, setSpotifyError] = useState<string | null>(null);
  const [covers, setCovers] = useState<Cover[]>([]);

  useEffect(() => {
    const initializeUser = async () => {
      const userStr = localStorage.getItem('user');
      if (userStr) {
        const userData = JSON.parse(userStr);
        setUser(userData);
        
        // Refresh user data to get latest Spotify token
        await refreshUserData(userData.username);
      }
    };

    initializeUser();

    // Get Spotify access token
    const getSpotifyToken = async () => {
      const clientId = '5ef635a25d934d2893aabe08fe2216f4';
      const clientSecret = 'REDACTED';
      
      try {
        const response = await fetch('https://accounts.spotify.com/api/token', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': 'Basic ' + btoa(clientId + ':' + clientSecret)
          },
          body: 'grant_type=client_credentials'
        });
        
        const data = await response.json();
        setAccessToken(data.access_token);
      } catch (error) {
        console.error('Error getting Spotify token:', error);
      }
    };

    getSpotifyToken();
  }, []);

  // Refresh user data to get latest Spotify token
  const refreshUserData = async (username: string) => {
    try {
      console.log('Refreshing user data for:', username);
      const response = await fetch(`/api/users/${username}?includeTokens=true`);
      if (response.ok) {
        const latestUserData = await response.json();
        console.log('Updated user data:', {
          username: latestUserData.username,
          hasSpotifyToken: !!latestUserData.spotifyAccessToken,
          spotifyId: latestUserData.spotifyId
        });
        setUser(latestUserData);
        localStorage.setItem('user', JSON.stringify(latestUserData));
      } else {
        console.error('Failed to refresh user data:', response.status);
      }
    } catch (error) {
      console.error('Error refreshing user data:', error);
    }
  };

  // Fetch personalized Spotify recommendations with caching
  useEffect(() => {
    const fetchSpotifyRecommendations = async () => {
      if (!user || activeTab !== 'for you' || !user.spotifyId) return;

      console.log('🎵 Starting Spotify recommendations fetch for user:', user.username);
      
      // Check cache first for both new releases and top tracks
      const newReleasesCacheKey = getNewReleasesCacheKey(user.username);
      const topTracksCacheKey = getTopTracksCacheKey(user.username);
      
      const cachedNewReleases = getCachedData(newReleasesCacheKey);
      const cachedTopTracks = getCachedData(topTracksCacheKey);
      
      // If we have cached data for both, use it and skip API calls
      if (cachedNewReleases && cachedTopTracks) {
        console.log('📦 Using cached data for both new releases and top tracks');
        setNewMusicTracks(cachedNewReleases);
        setOnRepeatTracks(cachedTopTracks);
        return;
      }

      setIsLoadingSpotify(true);
      setSpotifyError(null);

      try {
        // Fetch new music recommendations if not cached
        if (!cachedNewReleases) {
          console.log('📱 Fetching new releases from API...');
          const newMusicResponse = await fetch(`/api/spotify/new-releases?username=${user.username}`);
          console.log('📱 New releases response status:', newMusicResponse.status);
          
          if (newMusicResponse.ok) {
            const newMusicData = await newMusicResponse.json();
            console.log('📱 New releases data:', newMusicData);
            const tracks = newMusicData.tracks || [];
            setNewMusicTracks(tracks);
            // Cache the data for 24 hours
            setCachedData(newReleasesCacheKey, tracks, user.username);
          } else {
            const errorData = await newMusicResponse.json();
            console.error('❌ New releases error:', errorData);
          }
        } else {
          console.log('📦 Using cached new releases data');
          setNewMusicTracks(cachedNewReleases);
        }

        // Fetch top tracks if not cached
        if (!cachedTopTracks) {
          console.log('📱 Fetching top tracks from API...');
          const topTracksResponse = await fetch(`/api/spotify/top-tracks?username=${user.username}`);
          console.log('📱 Top tracks response status:', topTracksResponse.status);
          
          if (topTracksResponse.ok) {
            const topTracksData = await topTracksResponse.json();
            console.log('📱 Top tracks data:', topTracksData);
            const tracks = topTracksData.tracks || [];
            setOnRepeatTracks(tracks);
            // Cache the data for 24 hours
            setCachedData(topTracksCacheKey, tracks, user.username);
          } else {
            const errorData = await topTracksResponse.json();
            console.error('❌ Top tracks error:', errorData);
          }
        } else {
          console.log('📦 Using cached top tracks data');
          setOnRepeatTracks(cachedTopTracks);
        }
      } catch (error) {
        console.error('❌ Error fetching Spotify recommendations:', error);
        setSpotifyError('Failed to load personalized recommendations');
      } finally {
        setIsLoadingSpotify(false);
      }
    };

    fetchSpotifyRecommendations();
  }, [user, activeTab]);

  useEffect(() => {
    const fetchFriendReviews = async () => {
      if (!user || activeTab !== 'friends') return;

      setIsLoadingFriends(true);
      try {
        // First get all friends
        const friendsRef = collection(db, 'friends');
        const friendsQuery = query(
          friendsRef,
          where('status', '==', 'accepted'),
          where('participants', 'array-contains', user.username)
        );
        const friendsSnapshot = await getDocs(friendsQuery);
        
        // Get all friend usernames
        const friendUsernames = friendsSnapshot.docs.map(doc => {
          const data = doc.data();
          return data.participants.find((p: string) => p !== user.username);
        });

        if (friendUsernames.length === 0) {
          setFriendReviewsData([]);
          setIsLoadingFriends(false);
          return;
        }

        // Then get all reviews from friends (without orderBy to avoid composite index)
        const reviewsRef = collection(db, 'reviews');
        const reviewsQuery = query(
          reviewsRef,
          where('username', 'in', friendUsernames)
        );
        const reviewsSnapshot = await getDocs(reviewsQuery);

        const reviews = reviewsSnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Review[];

        // Sort by createdAt in JavaScript instead of Firestore
        const sortedReviews = reviews.sort((a, b) => {
          // Handle both string and Firestore Timestamp formats
          const getTime = (createdAt: string | { seconds: number } | undefined): number => {
            if (typeof createdAt === 'string') {
              return new Date(createdAt).getTime();
            }
            if (createdAt && typeof createdAt === 'object' && 'seconds' in createdAt) {
              return createdAt.seconds * 1000;
            }
            return 0;
          };
          
          const aTime = getTime(a.createdAt);
          const bTime = getTime(b.createdAt);
          return bTime - aTime; // desc order
        });

        setFriendReviewsData(sortedReviews);
      } catch (error) {
        console.error('Error fetching friend reviews:', error);
      } finally {
        setIsLoadingFriends(false);
      }
    };

    fetchFriendReviews();
  }, [user, activeTab]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setIsSearching(false);
        setSearchQuery('');
        setSearchResults([]);
      }
    };

    if (isSearching) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isSearching]);

  // Search tracks when query changes
  useEffect(() => {
    const searchTracks = async () => {
      if (!debouncedQuery || !accessToken) return;

      try {
        const response = await fetch(
          `https://api.spotify.com/v1/search?q=${encodeURIComponent(debouncedQuery)}&type=track&limit=5`,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`
            }
          }
        );
        
        const data = await response.json();
        setSearchResults(data.tracks.items);
      } catch (error) {
        console.error('Error searching tracks:', error);
      }
    };

    searchTracks();
  }, [debouncedQuery, accessToken]);

  const handleTrackClick = async (track: SpotifyTrack | PersonalizedTrack) => {
    // Convert to Track format for the modal
    const convertedTrack: Track = {
      id: track.id,
      title: 'trackName' in track ? track.trackName : track.name,
      artist: 'artistName' in track ? track.artistName : track.artists[0].name,
      album: 'albumName' in track ? track.albumName : track.album.name,
      image: 'albumImage' in track ? track.albumImage : track.album.images[0]?.url || '',
      year: 'releaseDate' in track ? track.releaseDate.split('-')[0] : track.album.release_date.split('-')[0]
    };
    
    setSelectedTrack(convertedTrack);
    
    try {
      const response = await fetch('/api/reviews?trackId=' + track.id);
      if (response.ok) {
        const reviews = await response.json();
        setTrackReviews(reviews);
      }
    } catch (error) {
      console.error('Error fetching reviews:', error);
      setTrackReviews([]);
    }
    
    setIsModalOpen(true);
  };

  const handlePersonalizedTrackClick = (track: PersonalizedTrack) => {
    handleTrackClick(track);
  };

  // Example recommended tracks to review (fallback)
  const recommendedTracks: Track[] = [
    { 
      id: '1', 
      title: 'Midnight City', 
      artist: 'M83', 
      album: 'Hurry Up, We\'re Dreaming',
      year: '2011',
      duration: '4:03', 
      image: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=800&auto=format&fit=crop', 
      genres: ['Electronic', 'Dream Pop', 'Synthpop']
    },
    { 
      id: '2', 
      title: 'Self Control', 
      artist: 'Frank Ocean', 
      album: 'Blonde',
      year: '2016',
      duration: '4:09', 
      image: 'https://images.unsplash.com/photo-1511379938547-c1f69419868d?w=800&auto=format&fit=crop', 
      genres: ['R&B', 'Alternative R&B']
    },
    { 
      id: '3', 
      title: 'Motion Sickness', 
      artist: 'Phoebe Bridgers', 
      album: 'Stranger in the Alps',
      year: '2017',
      duration: '3:54', 
      image: 'https://images.unsplash.com/photo-1514320291840-2e0a9bf2a9ae?w=800&auto=format&fit=crop', 
      genres: ['Indie Rock', 'Alternative']
    },
    { 
      id: '4', 
      title: 'Cruel Summer', 
      artist: 'Taylor Swift', 
      album: 'Lover',
      year: '2019',
      duration: '2:58', 
      image: 'https://images.unsplash.com/photo-1483412033650-1015ddeb83d1?w=800&auto=format&fit=crop', 
      genres: ['Pop', 'Synth-pop']
    },
  ];

  // Fetch covers for the "for you" tab
  useEffect(() => {
    const fetchCovers = async () => {
      if (activeTab !== 'for you') return;

      try {
        const response = await fetch('/api/covers');
        if (response.ok) {
          const coversData = await response.json();
          // Sort by creation date (newest first) and limit to 6
          const sortedCovers = coversData
            .sort((a: Cover, b: Cover) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            .slice(0, 6);
          setCovers(sortedCovers);
        }
      } catch (error) {
        console.error('Error fetching covers:', error);
      }
    };

    fetchCovers();
  }, [activeTab]);

  if (!user) {
    return (
      <div className="min-h-screen bg-zinc-900 text-zinc-300 pt-24 pb-16">
        <div className="max-w-3xl mx-auto px-4">
          <p className="text-center">Please log in to view reviews</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-300 selection:bg-white/20 selection:text-white">
      {/* Main Content */}
      <div className="max-w-6xl mx-auto px-4 py-16">
        {user && (
          <div className="mb-8">
            <div className="max-w-6xl mx-auto">
              <div className="flex items-center justify-between mb-6">
                <button
                  onClick={() => setIsSearching(true)}
                  className="flex-1 group p-6 bg-black/20 hover:bg-black/30 rounded-lg transition-all duration-300 text-left"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-lg font-light mb-2 tracking-wide">search</h3>
                      <p className="text-sm text-zinc-500">what others think</p>
                    </div>
                    <div className="flex items-center space-x-2 text-zinc-500">
                      <span className="text-sm">⌘</span>
                      <span className="text-sm">K</span>
                    </div>
                  </div>
                </button>
              </div>
            </div>
          </div>
        )}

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
                  placeholder="search songs, artists, albums..."
                  className="flex-1 bg-transparent border-none text-white placeholder:text-zinc-500 focus:outline-none text-lg"
                  autoFocus
                />
                {searchQuery && (
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      setSearchResults([]);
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
                    setSearchResults([]);
                  }}
                  className="text-zinc-500 hover:text-white transition-colors ml-2"
                  aria-label="Close search"
                >
                  <span className="text-sm">ESC</span>
                </button>
              </div>

              {/* Spotify track search results */}
              {searchResults.length > 0 && (
                <div className="border-t border-white/10">
                  <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-h-96 overflow-y-auto">
                    {searchResults.map((track) => (
                      <button
                        key={track.id}
                        onClick={() => {
                          handleTrackClick(track);
                          setIsSearching(false);
                          setSearchQuery('');
                          setSearchResults([]);
                        }}
                        className="flex items-center space-x-4 p-4 rounded-lg bg-black/20 hover:bg-black/30 hover:scale-105 transition-all duration-300 text-left"
                      >
                        <img
                          src={track.album.images[0]?.url}
                          alt={track.album.name}
                          className="w-16 h-16 object-cover rounded-lg"
                        />
                        <div className="min-w-0 flex-1">
                          <h3 className="font-light text-white truncate">{track.name}</h3>
                          <p className="text-sm text-zinc-400 truncate">{track.artists[0].name}</p>
                          <p className="text-xs text-zinc-600 truncate">{track.album.name}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {searchQuery && searchResults.length === 0 && (
                <div className="border-t border-white/10 p-8 text-center text-zinc-500">
                  No tracks found
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="mb-8 flex space-x-6">
          <button
            onClick={() => setActiveTab('for you')}
            className={`text-lg font-light tracking-wide transition-all duration-300 ${
              activeTab === 'for you' 
                ? 'text-white' 
                : 'text-zinc-500 hover:text-white'
            }`}
          >
            for you
          </button>
          <button
            onClick={() => setActiveTab('friends')}
            className={`text-lg font-light tracking-wide transition-all duration-300 ${
              activeTab === 'friends' 
                ? 'text-white' 
                : 'text-zinc-500 hover:text-white'
            }`}
          >
            friends
          </button>
        </div>

        
        {activeTab === 'for you' && (
          <>
            {!user.spotifyId ? (
              <div className="text-center py-12">
                <h2 className="text-lg font-light mb-4 text-zinc-300">Connect Spotify for Personalized Recommendations</h2>
                <p className="text-zinc-500 mb-6">Link your Spotify account to get music tailored just for you</p>
                <Link
                  href="/profile"
                  className="inline-block px-6 py-3 bg-green-500/20 hover:bg-green-500/30 border border-green-500/30 rounded-lg text-green-400 transition-colors"
                >
                  Connect Spotify
                </Link>
              </div>
            ) : isLoadingSpotify ? (
              <div className="text-center py-12">
                <p className="text-zinc-500">Loading your personalized recommendations...</p>
              </div>
            ) : spotifyError ? (
              <div className="text-center py-12">
                <p className="text-red-400 mb-2">{spotifyError}</p>
                <p className="text-zinc-600 text-sm">Showing general recommendations instead</p>
                <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-8">
                  {recommendedTracks.map((track) => (
                    <div
                      key={track.id}
                      className="group relative bg-black/20 rounded-lg overflow-hidden transition-all duration-500 hover:bg-black/30 cursor-pointer"
                      onClick={() => handleTrackClick({
                        id: track.id,
                        name: track.title,
                        artists: [{ name: track.artist }],
                        album: {
                          name: track.album,
                          images: [{ url: track.image }],
                          release_date: track.year
                        }
                      })}
                    >
                      <div className="flex items-start space-x-4 p-4">
                        <div className="relative w-24 h-24 flex-shrink-0">
                          <img
                            src={track.image}
                            alt={track.title}
                            className="w-full h-full object-cover rounded filter grayscale group-hover:grayscale-0 transition-all duration-500"
                          />
                          <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                            <PlayIcon className="w-8 h-8 text-white" />
                          </div>
                        </div>
                        <div className="flex-grow min-w-0">
                          <h3 className="text-base font-light mb-1 truncate">{track.title}</h3>
                          <p className="text-sm text-zinc-500 mb-1">{track.artist}</p>
                          <p className="text-xs text-zinc-600 mb-2">{track.album} · {track.year}</p>
                          <div className="flex flex-wrap gap-2">
                            {track.genres?.map((genre, index) => (
                              <span 
                                key={index}
                                className="text-xs px-2 py-1 bg-white/5 rounded-full text-zinc-400"
                              >
                                {genre}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-12">
                {/* New Music Section - Always show, like "on repeat" */}
                <div>
                  <h2 className="text-sm font-light mb-6 tracking-wide text-zinc-500">
                    new releases
                  </h2>
                  {newMusicTracks.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {newMusicTracks.slice(0, 6).map((track) => (
                        <button
                          key={track.id}
                          onClick={() => handlePersonalizedTrackClick(track)}
                          className="group relative bg-black/20 rounded-lg overflow-hidden transition-all duration-300 hover:bg-black/30 hover:scale-105 text-left"
                        >
                          <div className="flex items-start space-x-4 p-4">
                            <div className="relative w-20 h-20 flex-shrink-0">
                              <img
                                src={track.albumImage}
                                alt={track.albumName}
                                className="w-full h-full object-cover rounded transition-all duration-300"
                              />
                            </div>
                            <div className="flex-grow min-w-0">
                              <h3 className="text-sm font-light mb-1 truncate">{track.trackName}</h3>
                              <p className="text-xs text-zinc-500 mb-1">{track.artistName}</p>
                              <p className="text-xs text-zinc-600">{track.albumName}</p>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : !isLoadingSpotify ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="p-6 bg-black/10 rounded-lg border border-white/5">
                        <p className="text-zinc-600 text-sm">Unable to load new releases at the moment.</p>
                        <p className="text-zinc-700 text-xs mt-1">Try refreshing the page or check back later.</p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {[...Array(6)].map((_, i) => (
                        <div key={i} className="bg-black/10 rounded-lg p-4 animate-pulse">
                          <div className="flex items-start space-x-4">
                            <div className="w-20 h-20 bg-zinc-700 rounded flex-shrink-0"></div>
                            <div className="flex-grow space-y-2">
                              <div className="h-4 bg-zinc-700 rounded w-3/4"></div>
                              <div className="h-3 bg-zinc-700 rounded w-1/2"></div>
                              <div className="h-3 bg-zinc-700 rounded w-2/3"></div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* On Repeat Section */}
                {onRepeatTracks.length > 0 && (
                  <div>
                    <h2 className="text-sm font-light mb-6 tracking-wide text-zinc-500">
                      on repeat
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {onRepeatTracks.slice(0, 8).map((track) => (
                        <button
                          key={track.id}
                          onClick={() => handlePersonalizedTrackClick(track)}
                          className="group relative bg-black/20 rounded-lg overflow-hidden transition-all duration-300 hover:bg-black/30 hover:scale-105 text-left"
                        >
                          <div className="flex items-start space-x-4 p-4">
                            <div className="relative w-24 h-24 flex-shrink-0">
                              <img
                                src={track.albumImage}
                                alt={track.albumName}
                                className="w-full h-full object-cover rounded transition-all duration-300"
                              />
                            </div>
                            <div className="flex-grow min-w-0">
                              <h3 className="text-base font-light mb-1 truncate">{track.trackName}</h3>
                              <p className="text-sm text-zinc-500 mb-1">{track.artistName}</p>
                              <p className="text-xs text-zinc-600">{track.albumName} · {track.releaseDate.split('-')[0]}</p>
                              {track.popularity && (
                                <div className="mt-2">
                                  <span className="text-xs px-2 py-1 bg-white/5 rounded-full text-zinc-400">
                                    {track.popularity}% popularity
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

               
                {/* Fallback if no Spotify data */}
                {newMusicTracks.length === 0 && onRepeatTracks.length === 0 && covers.length === 0 && !isLoadingSpotify && (
                  <div>
                    <h2 className="text-sm font-light mb-8 tracking-wide text-zinc-500">
                      songs we think you{"'"}ll want to review
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      {recommendedTracks.map((track) => (
                        <div
                          key={track.id}
                          className="group relative bg-black/20 rounded-lg overflow-hidden transition-all duration-300 hover:bg-black/30 hover:scale-105 cursor-pointer"
                          onClick={() => handleTrackClick({
                            id: track.id,
                            name: track.title,
                            artists: [{ name: track.artist }],
                            album: {
                              name: track.album,
                              images: [{ url: track.image }],
                              release_date: track.year
                            }
                          })}
                        >
                          <div className="flex items-start space-x-4 p-4">
                            <div className="relative w-24 h-24 flex-shrink-0">
                              <img
                                src={track.image}
                                alt={track.title}
                                className="w-full h-full object-cover rounded transition-all duration-300"
                              />
                            </div>
                            <div className="flex-grow min-w-0">
                              <h3 className="text-base font-light mb-1 truncate">{track.title}</h3>
                              <p className="text-sm text-zinc-500 mb-1">{track.artist}</p>
                              <p className="text-xs text-zinc-600 mb-2">{track.album} · {track.year}</p>
                              <div className="flex flex-wrap gap-2">
                                {track.genres?.map((genre, index) => (
                                  <span 
                                    key={index}
                                    className="text-xs px-2 py-1 bg-white/5 rounded-full text-zinc-400"
                                  >
                                    {genre}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {activeTab === 'friends' && (
          <div>
            <h2 className="text-sm font-light mb-8 tracking-wide text-zinc-500">
              reviews from your friends
            </h2>
            {isLoadingFriends ? (
              <p className="text-center text-zinc-500">loading friend reviews...</p>
            ) : friendReviewsData.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-zinc-500 mb-2">no friend reviews yet</p>
                <p className="text-zinc-600 text-sm">add friends to see their reviews here</p>
              </div>
            ) : (
              <div className="space-y-4">
                {friendReviewsData.map((review) => (
                  <ReviewCard
                    key={review.id}
                    review={review}
                    currentUsername={user.username}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <SongModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setSelectedTrack(null);
          setTrackReviews([]);
        }}
        track={selectedTrack}
        reviews={trackReviews}
      />

      <style jsx global>{`
        .bg-noise {
          background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 400 400' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E");
        }
      `}</style>
    </div>
  );
}
