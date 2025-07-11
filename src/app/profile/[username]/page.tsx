'use client';

import { useState, useEffect, use } from 'react';
import { UserCircleIcon, PhotoIcon, MusicalNoteIcon } from '@heroicons/react/24/outline';
import { StarIcon } from '@heroicons/react/24/solid';
import { useRouter } from 'next/navigation';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useCovers } from '@/hooks/useCovers';
import { useGlobalSpotifyPlayer } from '@/contexts/SpotifyPlayerContext';
import CoverCard from '@/components/CoverCard';

interface Review {
  id: string;
  trackName: string;
  artistName: string;
  albumName: string;
  albumImage: string;
  rating: number;
  comment: string;
  createdAt: string;
}

interface User {
  username: string;
  createdAt: string;
  spotifyDisplayName?: string;
  spotifyImage?: string;
  spotifyId?: string;
  isSpotifyConnected?: boolean;
  spotifyConnectedAt?: string;
  spotifyAccessToken?: string;
}

interface Friend {
  username: string;
  status: string;
}

type ViewMode = 'covers' | 'reviews';

export default function UserProfile({ params }: { params: Promise<{ username: string }> }) {
  const router = useRouter();
  const resolvedParams = use(params);
  const [user, setUser] = useState<User | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  // Remove the covers state - now handled by useCovers hook
  const [friends, setFriends] = useState<Friend[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('covers');

  // Load covers using the custom hook
  const {
    covers,
    isLoading: isLoadingCovers,
    error: coversError
  } = useCovers({ 
    username: resolvedParams?.username || '', 
    enabled: !!resolvedParams?.username && viewMode === 'covers' 
  });

  // Global Spotify player for sync and cleanup
  const { syncPlayerState, stopAllPlayback } = useGlobalSpotifyPlayer();

  // Sync player state when component mounts
  useEffect(() => {
    syncPlayerState();
  }, [syncPlayerState]);

  // Add navigation cleanup - stop playback when navigating away from this page
  useEffect(() => {
    const handleLinkClick = (event: Event) => {
      const target = event.target as HTMLElement;
      const link = target.closest('a');
      
      if (link && link.href && !link.href.includes('#') && !link.target) {
        const newPath = new URL(link.href).pathname;
        const currentPath = window.location.pathname;
        
        if (currentPath !== newPath && currentPath.includes('/profile/')) {
          console.log('🔗 Link click detected, navigating away from friend profile, stopping playback...');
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
    // Get current user from localStorage
    const userStr = localStorage.getItem('user');
    if (userStr) {
      setCurrentUser(JSON.parse(userStr));
    }
  }, []);

  useEffect(() => {
    const fetchData = async () => {
      if (!resolvedParams?.username) {
        setIsLoading(false);
        return;
      }
      
      setIsLoading(true);
      setError('');

      try {
        if (viewMode === 'reviews') {
          // Fetch user's reviews
          const reviewsResponse = await fetch('/api/reviews?username=' + resolvedParams.username);
          if (!reviewsResponse.ok) {
            const errorData = await reviewsResponse.json();
            throw new Error(errorData.details || 'Failed to fetch reviews');
          }
          const reviewsData = await reviewsResponse.json();
          setReviews(reviewsData);
        }
        // Covers are now handled by useCovers hook - no need to fetch here
      } catch (error) {
        setError(error instanceof Error ? error.message : 'Failed to load data');
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [resolvedParams?.username, viewMode]);

  useEffect(() => {
    const fetchUserData = async () => {
      if (!resolvedParams?.username) return;
      
      setIsLoading(true);
      setError('');

      try {
        // Get user data
        const usersRef = collection(db, 'users');
        const userQuery = query(usersRef, where('username', '==', resolvedParams.username));
        const userSnapshot = await getDocs(userQuery);

        if (userSnapshot.empty) {
          setError('User not found');
          setIsLoading(false);
          return;
        }

        const userData = userSnapshot.docs[0].data();
        setUser({
          username: userData.username,
          createdAt: userData.createdAt,
          spotifyDisplayName: userData.spotifyDisplayName,
          spotifyImage: userData.spotifyImage,
          spotifyId: userData.spotifyId,
          isSpotifyConnected: userData.isSpotifyConnected,
          spotifyConnectedAt: userData.spotifyConnectedAt
        });

        // Get user's friends
        const friendsRef = collection(db, 'friends');
        const friendsQuery = query(
          friendsRef,
          where('status', '==', 'accepted'),
          where('participants', 'array-contains', resolvedParams.username)
        );

        const friendsSnapshot = await getDocs(friendsQuery);
        const friendsList = friendsSnapshot.docs.map(doc => {
          const data = doc.data();
          return {
            username: data.participants.find((p: string) => p !== resolvedParams.username),
            status: data.status
          };
        });

        setFriends(friendsList);

      } catch (error) {
        console.error('Error fetching user data:', error);
        setError('Failed to load user data');
      } finally {
        setIsLoading(false);
      }
    };

    fetchUserData();
  }, [resolvedParams?.username]);

  const renderStars = (rating: number) => {
    return [...Array(5)].map((_, index) => (
      <StarIcon
        key={index}
        className={`w-4 h-4 ${
          index < rating ? 'text-white' : 'text-zinc-600'
        }`}
      />
    ));
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-zinc-900 text-zinc-300 selection:bg-white/20 selection:text-white">
        <div className="max-w-6xl mx-auto px-4 py-16">
          <p className="text-center">loading...</p>
        </div>
      </div>
    );
  }

  if (error || !user) {
    return (
      <div className="min-h-screen bg-zinc-900 text-zinc-300 selection:bg-white/20 selection:text-white">
        <div className="max-w-6xl mx-auto px-4 py-16">
          <p className="text-center text-red-400">{error || 'User not found'}</p>
          <button
            onClick={() => router.back()}
            className="mt-4 px-4 py-2 bg-white/5 hover:bg-white/10 rounded-lg text-white text-sm transition-colors mx-auto block"
          >
            go back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-300 selection:bg-white/20 selection:text-white">
      <div className="max-w-6xl mx-auto px-4 py-16">
        <div className="flex items-center justify-between mb-12">
          <div className="flex items-center space-x-6">
            <div className="w-24 h-24 bg-black/20 rounded-full flex items-center justify-center overflow-hidden">
              {user.spotifyImage ? (
                <img 
                  src={user.spotifyImage} 
                  alt="Profile" 
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserCircleIcon className="w-20 h-20 text-zinc-600" />
              )}
            </div>
            <div>
              <h1 className="text-3xl font-light text-white mb-2">
                {user.spotifyDisplayName || user.username}
              </h1>
              {user.spotifyDisplayName && user.spotifyDisplayName !== user.username && (
                <p className="text-sm text-zinc-500 mb-1">@{user.username}</p>
              )}
              <div className="flex space-x-6 text-sm text-zinc-400">
                <span>{viewMode === 'reviews' ? reviews.length : covers.length} {viewMode}</span>
                <span>joined {new Date(user.createdAt).toLocaleDateString()}</span>
              </div>
              {user.isSpotifyConnected && user.spotifyConnectedAt && (
                <div className="flex items-center space-x-2 mt-2">
                  <MusicalNoteIcon className="w-4 h-4 text-green-400" />
                  <span className="text-xs text-green-400">
                    Spotify connected {new Date(user.spotifyConnectedAt).toLocaleDateString()}
                  </span>
                </div>
              )}
            </div>
          </div>
          <button
            onClick={() => router.back()}
            className="px-4 py-2 bg-white/5 hover:bg-white/10 rounded-lg text-white text-sm transition-colors"
          >
            back
          </button>
        </div>

        {/* Friends Section */}
        <div className="mb-12">
          <h2 className="text-2xl font-light text-white mb-6">friends ({friends.length})</h2>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {friends.map((friend) => (
              <button
                key={friend.username}
                onClick={() => router.push(`/profile/${friend.username}`)}
                className="text-left w-full p-4 bg-black/20 rounded-lg hover:bg-black/30 transition-colors"
              >
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 bg-black/20 rounded-full flex items-center justify-center">
                    <UserCircleIcon className="w-8 h-8 text-zinc-600" />
                  </div>
                  <div>
                    <h3 className="font-light text-white">{friend.username}</h3>
                    <p className="text-xs text-zinc-500">
                      friends since {new Date(user?.createdAt || '').toLocaleDateString()}
                    </p>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Toggle between Covers and Reviews - Fixed order and styling */}
        <div className="mb-8 flex items-center justify-between">
          <div className="flex space-x-6">
            <button
              onClick={() => setViewMode('covers')}
              className={`text-lg font-light tracking-wide transition-all duration-300 flex items-center space-x-2 ${
                viewMode === 'covers'
                  ? 'text-white' 
                  : 'text-zinc-500 hover:text-white'
              }`}
            >
              <PhotoIcon className="w-4 h-4" />
              <span>covers</span>
            </button>
            <button
              onClick={() => setViewMode('reviews')}
              className={`text-lg font-light tracking-wide transition-all duration-300 flex items-center space-x-2 ${
                viewMode === 'reviews'
                  ? 'text-white' 
                  : 'text-zinc-500 hover:text-white'
              }`}
            >
              <StarIcon className="w-4 h-4" />
              <span>reviews</span>
            </button>
          </div>
        </div>

        {/* Content Section */}
        <div className="space-y-6">
          {(viewMode === 'covers' ? isLoadingCovers : isLoading) ? (
            <div className="text-zinc-500">loading {viewMode}...</div>
          ) : (viewMode === 'covers' ? coversError : error) ? (
            <div className="text-red-400">{viewMode === 'covers' ? coversError?.message : error}</div>
          ) : viewMode === 'covers' ? (
            // Covers Grid (Pinterest-style like browse page) - NOW FIRST
            covers.length === 0 ? (
              <div className="text-center py-12">
                <PhotoIcon className="w-16 h-16 text-zinc-700 mx-auto mb-4" />
                <p className="text-zinc-500">no covers yet</p>
              </div>
            ) : (
              <div className="columns-1 sm:columns-2 md:columns-3 gap-6 space-y-6">
                {covers.map((cover) => (
                  <div key={cover.id} className="break-inside-avoid mb-6">
                    <CoverCard
                      cover={cover}
                      currentUsername={currentUser?.username || ''}
                      userSpotifyToken={currentUser?.spotifyAccessToken}
                      // No onDelete/onUpdate props - friend can't edit
                    />
                  </div>
                ))}
              </div>
            )
          ) : (
            // Reviews Grid - NOW SECOND with Pinterest-style layout
            reviews.length === 0 ? (
              <p className="text-zinc-500">no reviews yet</p>
            ) : (
              <div className="columns-1 sm:columns-2 gap-6 space-y-6">
                {reviews.map((review) => (
                  <div key={review.id} className="break-inside-avoid mb-6">
                    <div className="flex items-start space-x-4 p-4 bg-black/20 rounded-lg">
                      <img
                        src={review.albumImage}
                        alt={review.albumName}
                        className="w-16 h-16 object-cover rounded"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="mb-2">
                          <h3 className="font-light text-white">{review.trackName}</h3>
                          <p className="text-sm text-zinc-400">{review.artistName}</p>
                          <p className="text-xs text-zinc-600">{review.albumName}</p>
                        </div>
                        <div className="flex items-center space-x-1 mb-2">
                          {renderStars(review.rating)}
                        </div>
                        <p className="text-sm text-zinc-300">{review.comment}</p>
                        <p className="text-xs text-zinc-600 mt-2">
                          {new Date(review.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
} 