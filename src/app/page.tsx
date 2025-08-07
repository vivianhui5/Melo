'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import { PlayIcon, PauseIcon } from '@heroicons/react/24/solid';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import SongModal from '@/components/SongModal';
import WriteReviewModal from '@/components/WriteReviewModal';
import { useAllCovers } from '@/hooks/useAllCovers';
import { useGlobalSpotifyPlayer } from '@/contexts/SpotifyPlayerContext';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import ReviewCard from '@/components/ReviewCard';
import { Review, Cover } from '@/types';
import { useAuthContext } from '@/components/AuthProvider';

interface SpotifyPlayerState {
  paused: boolean;
  position: number;
  track_window: {
    current_track: {
      id: string;
      name: string;
      artists: { name: string }[];
      album: {
        name: string;
        images: { url: string }[];
      };
    };
  };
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
  uri?: string;
  preview_url?: string;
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
  uri?: string;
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

// Remove Spotify Player interfaces since we're using the global context

// Remove global window interface since it's in the hook

// Cache interface for Spotify data
interface SpotifyCacheItem {
  data: PersonalizedTrack[];
  timestamp: number;
  uid: string;
}

// Helper function to check if cache is still valid (24 hours)
const isCacheValid = (cacheItem: SpotifyCacheItem): boolean => {
  const CACHE_DURATION = 24 * 60 * 60 * 1000; // 24 hours in milliseconds
  const now = Date.now();
  return (now - cacheItem.timestamp) < CACHE_DURATION;
};

// Helper function to get cache key for new releases
const getNewReleasesCacheKey = (uid: string): string => {
  return `spotify_new_releases_${uid}`;
};

// Helper function to get cache key for top tracks
const getTopTracksCacheKey = (uid: string): string => {
  return `spotify_top_tracks_${uid}`;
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
const setCachedData = (cacheKey: string, data: PersonalizedTrack[], uid: string): void => {
  try {
    const cacheItem: SpotifyCacheItem = {
      data,
      timestamp: Date.now(),
      uid
    };
    localStorage.setItem(cacheKey, JSON.stringify(cacheItem));
    console.log(`💾 Cached ${data.length} items for ${cacheKey}`);
  } catch (error) {
    console.error('Error setting cache:', error);
  }
};

export default function Home() {
  const { user } = useAuthContext();
  const [activeTab, setActiveTab] = useState<'for you' | 'friends'>('for you');
  const [isWriteReviewOpen, setIsWriteReviewOpen] = useState(false);
  const [selectedTrack, setSelectedTrack] = useState<Track | null>(null);
  const [trackReviews, setTrackReviews] = useState<Review[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [friendReviewsData, setFriendReviewsData] = useState<Review[]>([]);
  const [isLoadingFriends, setIsLoadingFriends] = useState(false);
  const [newMusicTracks, setNewMusicTracks] = useState<PersonalizedTrack[]>([]);
  const [onRepeatTracks, setOnRepeatTracks] = useState<PersonalizedTrack[]>([]);
  const [isLoadingSpotify, setIsLoadingSpotify] = useState(false);
  const [spotifyError, setSpotifyError] = useState<string | null>(null);
  // Remove manual covers state - now handled by useAllCovers hook
  
  // Use the cached covers hook
  const { covers } = useAllCovers();
  
  // Get the latest 6 covers for display
  const displayCovers = useMemo(() => {
    return covers
      .sort((a: Cover, b: Cover) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 6);
  }, [covers]);

  // Use global Spotify player context
  const { 
    deviceId, 
    isPlaying: globalIsPlaying, 
    currentState,
    playTrack,
    pauseTrack,
    resumeTrack,
    stopAllPlayback,
    syncPlayerState 
  } = useGlobalSpotifyPlayer();

  const fetchFriendReviews = useCallback(async () => {
    if (!user || activeTab !== 'friends') return;
    
    setIsLoadingFriends(true);
    try {
      console.log('👥 Fetching friend reviews for user:', user.username, 'UID:', user.uid);
      
      // First, get user's friends using UID (preferred method)
      const friendsRef = collection(db, 'friends');
      const friendsQuery = query(
        friendsRef,
        where('status', '==', 'accepted'),
        where('participantIds', 'array-contains', user.uid)
      );

      const friendsSnapshot = await getDocs(friendsQuery);
      console.log('👥 Found', friendsSnapshot.docs.length, 'friendships');
      
      const friendUsernames = friendsSnapshot.docs.map(doc => {
        const data = doc.data();
        // Find the other participant's username
        const otherUsername = data.participants?.find((p: string) => p !== user.username);
        console.log('👥 Friend found:', otherUsername);
        return otherUsername;
      }).filter(Boolean);

      console.log('👥 Total friend usernames:', friendUsernames);

      if (friendUsernames.length === 0) {
        console.log('👥 No friends found, showing empty state');
        setFriendReviewsData([]);
        setIsLoadingFriends(false);
        return;
      }

      // Fetch reviews from friends
      console.log('👥 Fetching reviews for friends:', friendUsernames);
      const response = await fetch('/api/reviews/friends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ friendUsernames })
      });

      if (response.ok) {
        const reviews = await response.json();
        console.log('👥 Received', reviews.length, 'friend reviews');
        
        const getTime = (createdAt: string | { seconds: number } | undefined): number => {
          if (!createdAt) return 0;
          if (typeof createdAt === 'string') {
            return new Date(createdAt).getTime();
          }
          if (typeof createdAt === 'object' && 'seconds' in createdAt) {
            return createdAt.seconds * 1000;
          }
          return 0;
        };

        // Sort by creation time (newest first)
        const sortedReviews = reviews.sort((a: Review, b: Review) => {
          const timeA = getTime(a.createdAt);
          const timeB = getTime(b.createdAt);
          return timeB - timeA;
        });

        setFriendReviewsData(sortedReviews);
      } else {
        console.error('👥 Failed to fetch friend reviews:', await response.text());
      }
    } catch (error) {
      console.error('👥 Error fetching friend reviews:', error);
    } finally {
      setIsLoadingFriends(false);
    }
  }, [user, activeTab]);

  // Remove the old Spotify SDK initialization
  useEffect(() => {
    if (!user?.spotifyAccessToken) return;
    // This useEffect is no longer needed as player is managed globally
    // The global player context handles initialization and event listeners
  }, [user?.spotifyAccessToken]);

  // Play/pause track function
  const handlePlayPause = async (track: SpotifyTrack | PersonalizedTrack, trackUri?: string) => {
    if (!user?.spotifyAccessToken || !deviceId) {
      console.log('❌ Play/Pause failed: No Spotify token or device available', {
        hasToken: !!user?.spotifyAccessToken,
        deviceId,
        isReady: !!deviceId
      });
      return;
    }

    const uri = trackUri || ('uri' in track ? track.uri : `spotify:track:${track.id}`);
    const isCurrentTrack = (currentState as SpotifyPlayerState)?.track_window?.current_track?.id === track.id;

    console.log('🎵 handlePlayPause called:', {
      trackId: track.id,
      trackName: 'trackName' in track ? track.trackName : track.name,
      uri,
      isCurrentTrack,
      globalIsPlaying,
      currentState: currentState ? {
        paused: (currentState as SpotifyPlayerState).paused,
        position: (currentState as SpotifyPlayerState).position,
        currentTrackId: (currentState as SpotifyPlayerState).track_window?.current_track?.id
      } : null
    });

    try {
      if (isCurrentTrack && globalIsPlaying) {
        // Pause current track
        console.log('⏸️ Attempting to pause current track...');
        await pauseTrack();
        console.log('✅ Pause command completed');
      } else if (isCurrentTrack && !globalIsPlaying) {
        // Resume current track
        console.log('▶️ Attempting to resume current track...');
        await resumeTrack();
        console.log('✅ Resume command completed');
      } else {
        // Play new track - ensure uri is defined
        if (uri) {
          console.log('🎵 Attempting to play new track:', uri);
          await playTrack(uri);
          console.log('✅ Play command completed');
        } else {
          console.error('❌ No URI available for track');
        }
      }
    } catch (error) {
      console.error('❌ Error controlling playback:', error);
    }
  };

  // Get play button icon for track
  const getPlayButtonIcon = (trackId: string) => {
    const isCurrentTrack = (currentState as SpotifyPlayerState)?.track_window?.current_track?.id === trackId;
    const isTrackPlaying = isCurrentTrack && globalIsPlaying;
    
    return isTrackPlaying ? PauseIcon : PlayIcon;
  };

  // Get play button state for track
  const getPlayButtonState = (trackId: string) => {
    const isCurrentTrack = (currentState as SpotifyPlayerState)?.track_window?.current_track?.id === trackId;
    return {
      isCurrentTrack,
      isPlaying: isCurrentTrack && globalIsPlaying,
      canPlay: !!user?.spotifyAccessToken && !!deviceId
    };
  };

  // Add cleanup and sync effects for page transitions
  useEffect(() => {
    // Sync player state when component mounts
    syncPlayerState();
  }, [syncPlayerState]);

  // Add navigation cleanup - only stop playback when actually changing routes
  useEffect(() => {
    // Listen for navigation events by intercepting Link clicks and form submissions
    const handleLinkClick = (event: Event) => {
      const target = event.target as HTMLElement;
      const link = target.closest('a');
      
      if (link && link.href && !link.href.includes('#') && !link.target) {
        const newPath = new URL(link.href).pathname;
        const currentPath = window.location.pathname;
        
        if (currentPath !== newPath && currentPath === '/') {
          console.log('🔗 Link click detected, navigating away from home, stopping playback...');
          stopAllPlayback();
        }
      }
    };

    document.addEventListener('click', handleLinkClick);

    return () => {
      document.removeEventListener('click', handleLinkClick);
    };
  }, [stopAllPlayback]);

  useEffect(() => {
    // Remove localStorage user initialization since we're using Firebase Auth
    
    // Remove client-side Spotify token fetching - this should be handled server-side
    // Client-side code cannot access SPOTIFY_CLIENT_SECRET for security reasons
  }, []);

  // Remove the refreshUserData function since we're using Firebase Auth

  // Fetch personalized Spotify recommendations with caching
  useEffect(() => {
    const fetchSpotifyRecommendations = async () => {
      if (!user || activeTab !== 'for you') return;

      console.log('🎵 Starting Spotify recommendations fetch for user:', user.username);
      
      // If user doesn't have Spotify connected, fetch generic new releases
      if (!user.spotifyId) {
        console.log('🎵 User not connected to Spotify, fetching generic new releases...');
        setIsLoadingSpotify(true);
        setSpotifyError(null);
        
        try {
          const response = await fetch('/api/spotify/generic-new-releases', {
            headers: {
              'Authorization': `Bearer ${user.uid}`
            }
          });
          if (response.ok) {
            const data = await response.json();
            setNewMusicTracks(data.tracks || []);
            setOnRepeatTracks([]); // Clear on repeat tracks for non-connected users
          } else {
            console.error('Failed to fetch generic new releases');
            setSpotifyError('Unable to load music recommendations');
          }
        } catch (error) {
          console.error('Error fetching generic new releases:', error);
          setSpotifyError('Unable to load music recommendations');
        } finally {
          setIsLoadingSpotify(false);
        }
        return;
      }
      
      // Check cache first for both new releases and top tracks
      const newReleasesCacheKey = getNewReleasesCacheKey(user.uid);
      const topTracksCacheKey = getTopTracksCacheKey(user.uid);
      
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
          const newMusicResponse = await fetch(`/api/spotify/new-releases?uid=${user.uid}`);
          console.log('📱 New releases response status:', newMusicResponse.status);
          
          if (newMusicResponse.ok) {
            const newMusicData = await newMusicResponse.json();
            console.log('📱 New releases data:', newMusicData);
            const tracks = newMusicData.tracks || [];
            setNewMusicTracks(tracks);
            // Cache the data for 24 hours
            setCachedData(newReleasesCacheKey, tracks, user.uid);
          } else {
            const errorData = await newMusicResponse.json();
            console.log('📱 New releases error (not critical):', errorData);
            // Don't show error for new releases - just skip it
          }
        } else {
          console.log('📦 Using cached new releases data');
          setNewMusicTracks(cachedNewReleases);
        }

        // Fetch top tracks if not cached
        if (!cachedTopTracks) {
          console.log('📱 Fetching top tracks from API...');
          const topTracksResponse = await fetch(`/api/spotify/top-tracks?uid=${user.uid}`);
          console.log('📱 Top tracks response status:', topTracksResponse.status);
          
          if (topTracksResponse.ok) {
            const topTracksData = await topTracksResponse.json();
            console.log('📱 Top tracks data:', topTracksData);
            const tracks = topTracksData.tracks || [];
            setOnRepeatTracks(tracks);
            // Cache the data for 24 hours
            setCachedData(topTracksCacheKey, tracks, user.uid);
          } else {
            const errorData = await topTracksResponse.json();
            console.log('📱 Top tracks error (not critical):', errorData);
            // For first-time users or connection issues, show helpful message
            if (topTracksResponse.status === 400 || errorData.error?.includes('not connected')) {
              setSpotifyError('Connect Spotify to see your personalized recommendations');
            } else if (topTracksResponse.status === 401) {
              setSpotifyError('Please reconnect your Spotify account');
            } else {
              // Don't show scary error messages for other issues
              console.log('📱 Top tracks temporarily unavailable, will retry later');
            }
          }
        } else {
          console.log('📦 Using cached top tracks data');
          setOnRepeatTracks(cachedTopTracks);
        }
      } catch (error) {
        console.error('❌ Error fetching Spotify recommendations:', error);
        // Show user-friendly message instead of technical error
        setSpotifyError('Having trouble loading your music - try refreshing');
      } finally {
        setIsLoadingSpotify(false);
      }
    };

    fetchSpotifyRecommendations();
  }, [user, activeTab]);

  useEffect(() => {
    fetchFriendReviews();
  }, [fetchFriendReviews]);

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
      console.log('🎵 Fetching reviews for track:', track.id, convertedTrack.title);
      const response = await fetch('/api/reviews?trackId=' + track.id);
      if (response.ok) {
        const reviews = await response.json();
        console.log('🎵 Found', reviews.length, 'reviews for track:', convertedTrack.title);
        setTrackReviews(reviews);
      } else {
        console.error('🎵 Failed to fetch reviews:', response.status, await response.text());
        setTrackReviews([]);
      }
    } catch (error) {
      console.error('🎵 Error fetching reviews:', error);
      setTrackReviews([]);
    }
    
    setIsModalOpen(true);
  };

  const handlePersonalizedTrackClick = (track: PersonalizedTrack) => {
    handleTrackClick(track);
  };

  const handleReviewSubmitted = () => {
    // Refresh friend reviews if we're on the friends tab
    if (activeTab === 'friends') {
      fetchFriendReviews();
    }
  };

  const handleTrackSelectFromReviewModal = (track: Track, reviews: Review[]) => {
    // Set the selected track and reviews, then open the SongModal
    setSelectedTrack(track);
    setTrackReviews(reviews);
    setIsModalOpen(true);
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

  // Remove the manual covers fetch useEffect - now handled by useAllCovers hook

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
      <div className="max-w-6xl mx-auto px-4 pt-24 pb-16">
        {/* Header */}
       

        {user && (
          <div className="mb-12">
            <div className="max-w-6xl mx-auto">
              <div className="w-full group p-6 bg-black/30 hover:bg-black/40 border border-white/10 hover:border-white/20 rounded-xl transition-all duration-300">
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <div className="flex items-center space-x-4">
                      <MagnifyingGlassIcon className="h-6 w-6 text-zinc-400 group-hover:text-zinc-300 transition-colors" />
                      <button
                        onClick={() => setIsWriteReviewOpen(true)}
                        className="flex-1 bg-transparent border-none text-white text-xl font-light tracking-wide text-left focus:outline-none"
                      >
                        <span className="text-zinc-500">search for a song to review</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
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
            from friends
          </button>
        </div>

        
        {activeTab === 'for you' && (
          <>
            {!user.spotifyId ? (
              <div className="space-y-8">
                {/* Connect Spotify Banner */}
                <div className="text-center py-8 bg-gradient-to-r from-green-500/10 to-green-400/10 rounded-xl border border-green-500/20">
                  <h2 className="text-lg font-light mb-2 text-green-400">Connect Spotify for Personalized Music</h2>
                  <p className="text-zinc-500 mb-4 text-sm">Get recommendations tailored just for you</p>
                  <a
                    href={`/api/spotify/auth?uid=${user.uid}`}
                    className="inline-block px-6 py-3 bg-green-500 hover:bg-green-600 rounded-lg text-white font-medium transition-colors"
                  >
                    Connect Spotify
                  </a>
                </div>

                {/* Generic New Releases */}
                <div>
                  <h2 className="text-sm font-light mb-6 tracking-wide text-zinc-500">
                    new releases
                  </h2>
                  {isLoadingSpotify ? (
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
                  ) : spotifyError ? (
                    <div className="text-center py-8">
                      <p className="text-red-400 mb-2">{spotifyError}</p>
                      <p className="text-zinc-600 text-sm">Unable to load music recommendations</p>
                    </div>
                  ) : newMusicTracks.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {newMusicTracks.slice(0, 6).map((track) => (
                        <div
                          key={track.id}
                          className="group relative bg-black/20 rounded-lg overflow-hidden transition-all duration-300 hover:bg-black/30 hover:scale-105"
                        >
                          <div className="flex items-start space-x-4 p-4">
                            <div className="relative w-20 h-20 flex-shrink-0">
                              <img
                                src={track.albumImage}
                                alt={track.albumName}
                                className="w-full h-full object-cover rounded transition-all duration-300"
                              />
                              <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                <PlayIcon className="w-6 h-6 text-white" />
                              </div>
                            </div>
                            <button
                              onClick={() => handlePersonalizedTrackClick(track)}
                              className="flex-grow min-w-0 text-left"
                            >
                              <h3 className="text-sm font-light mb-1 truncate">{track.trackName}</h3>
                              <p className="text-xs text-zinc-500 mb-1">{track.artistName}</p>
                              <p className="text-xs text-zinc-600">{track.albumName}</p>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-8">
                      <p className="text-zinc-600 text-sm">Unable to load new releases at the moment.</p>
                      <p className="text-zinc-700 text-xs mt-1">Try refreshing the page or check back later.</p>
                    </div>
                  )}
                </div>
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
                      {newMusicTracks.slice(0, 6).map((track) => {
                        const PlayButtonIcon = getPlayButtonIcon(track.id);
                        const buttonState = getPlayButtonState(track.id);
                        
                        return (
                          <div
                          key={track.id}
                            className="group relative bg-black/20 rounded-lg overflow-hidden transition-all duration-300 hover:bg-black/30 hover:scale-105"
                        >
                          <div className="flex items-start space-x-4 p-4">
                            <div className="relative w-20 h-20 flex-shrink-0">
                              <img
                                src={track.albumImage}
                                alt={track.albumName}
                                className="w-full h-full object-cover rounded transition-all duration-300"
                              />
                                {/* Play/Pause Button Overlay */}
                                <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handlePlayPause(track);
                                    }}
                                    disabled={!buttonState.canPlay}
                                    className={`p-2 rounded-full transition-all duration-200 ${
                                      buttonState.canPlay 
                                        ? 'bg-white/90 hover:bg-white text-black hover:scale-110' 
                                        : 'bg-zinc-600 text-zinc-400 cursor-not-allowed'
                                    } ${buttonState.isCurrentTrack ? 'bg-green-500 text-white' : ''}`}
                                    aria-label={buttonState.isPlaying ? 'Pause' : 'Play'}
                                  >
                                    <PlayButtonIcon className="w-5 h-5" />
                                  </button>
                            </div>
                              </div>
                              <button
                                onClick={() => handlePersonalizedTrackClick(track)}
                                className="flex-grow min-w-0 text-left"
                              >
                              <h3 className="text-sm font-light mb-1 truncate">{track.trackName}</h3>
                              <p className="text-xs text-zinc-500 mb-1">{track.artistName}</p>
                              <p className="text-xs text-zinc-600">{track.albumName}</p>
                                {buttonState.isCurrentTrack && buttonState.isPlaying && (
                                  <div className="mt-1">
                                    <span className="text-xs px-2 py-1 bg-green-500/20 text-green-400 rounded-full">
                                      Now Playing
                                    </span>
                            </div>
                                )}
                        </button>
                            </div>
                          </div>
                        );
                      })}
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

                {/* On Repeat Section with Playback Controls */}
                {onRepeatTracks.length > 0 && (
                  <div>
                    <h2 className="text-sm font-light mb-6 tracking-wide text-zinc-500">
                      on repeat
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {onRepeatTracks.slice(0, 8).map((track) => {
                        const PlayButtonIcon = getPlayButtonIcon(track.id);
                        const buttonState = getPlayButtonState(track.id);
                        
                        return (
                          <div
                          key={track.id}
                            className="group relative bg-black/20 rounded-lg overflow-hidden transition-all duration-300 hover:bg-black/30 hover:scale-105"
                        >
                          <div className="flex items-start space-x-4 p-4">
                            <div className="relative w-24 h-24 flex-shrink-0">
                              <img
                                src={track.albumImage}
                                alt={track.albumName}
                                className="w-full h-full object-cover rounded transition-all duration-300"
                              />
                                {/* Play/Pause Button Overlay */}
                                <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handlePlayPause(track);
                                    }}
                                    disabled={!buttonState.canPlay}
                                    className={`p-3 rounded-full transition-all duration-200 ${
                                      buttonState.canPlay 
                                        ? 'bg-white/90 hover:bg-white text-black hover:scale-110' 
                                        : 'bg-zinc-600 text-zinc-400 cursor-not-allowed'
                                    } ${buttonState.isCurrentTrack ? 'bg-green-500 text-white' : ''}`}
                                    aria-label={buttonState.isPlaying ? 'Pause' : 'Play'}
                                  >
                                    <PlayButtonIcon className="w-6 h-6" />
                                  </button>
                            </div>
                              </div>
                              <button
                                onClick={() => handlePersonalizedTrackClick(track)}
                                className="flex-grow min-w-0 text-left"
                              >
                              <h3 className="text-base font-light mb-1 truncate">{track.trackName}</h3>
                              <p className="text-sm text-zinc-500 mb-1">{track.artistName}</p>
                              <p className="text-xs text-zinc-600">{track.albumName} · {track.releaseDate.split('-')[0]}</p>
                                <div className="mt-2 flex items-center gap-2">
                              {track.popularity && (
                                  <span className="text-xs px-2 py-1 bg-white/5 rounded-full text-zinc-400">
                                    {track.popularity}% popularity
                                  </span>
                                  )}
                                  {buttonState.isCurrentTrack && buttonState.isPlaying && (
                                    <span className="text-xs px-2 py-1 bg-green-500/20 text-green-400 rounded-full">
                                      Now Playing
                                    </span>
                                  )}
                          </div>
                        </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

               
                {/* Fallback if no Spotify data */}
                {newMusicTracks.length === 0 && onRepeatTracks.length === 0 && displayCovers.length === 0 && !isLoadingSpotify && (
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

      <WriteReviewModal
        isOpen={isWriteReviewOpen}
        onClose={() => setIsWriteReviewOpen(false)}
        preselectedTrack={null}
        onReviewSubmitted={handleReviewSubmitted}
        onTrackSelect={handleTrackSelectFromReviewModal}
      />

      <style jsx global>{`
        .bg-noise {
          background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 400 400' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E");
        }
      `}</style>
    </div>
  );
}
