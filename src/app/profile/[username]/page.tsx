'use client';

import { useState, useEffect } from 'react';
import { UserCircleIcon, PhotoIcon } from '@heroicons/react/24/outline';
import { StarIcon } from '@heroicons/react/24/solid';
import { useRouter } from 'next/navigation';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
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

interface Cover {
  id: string;
  username: string;
  trackName: string;
  artistName: string;
  albumImage: string;
  imageUrl: string;
  description?: string;
  createdAt: string;
  audioClip: {
    startTime: number;
    endTime: number;
    duration: number;
  };
  trackUri: string;
}

interface User {
  username: string;
  createdAt: string;
  spotifyDisplayName?: string;
  spotifyImage?: string;
  spotifyId?: string;
  isSpotifyConnected?: boolean;
  spotifyConnectedAt?: string;
}

interface Friend {
  username: string;
  status: string;
}

type ViewMode = 'covers' | 'reviews';

// Revert to the original working params approach
export default function UserProfile({ params }: { params: { username: string } }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [covers, setCovers] = useState<Cover[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('covers');

  useEffect(() => {
    // Get current user from localStorage
    const userStr = localStorage.getItem('user');
    if (userStr) {
      setCurrentUser(JSON.parse(userStr));
    }
  }, []);

  useEffect(() => {
    const fetchData = async () => {
      if (!params?.username) {
        setIsLoading(false);
        return;
      }
      
      setIsLoading(true);
      setError('');

      try {
        if (viewMode === 'reviews') {
          // Fetch user's reviews
          const reviewsResponse = await fetch('/api/reviews?username=' + params.username);
          if (!reviewsResponse.ok) {
            const errorData = await reviewsResponse.json();
            throw new Error(errorData.details || 'Failed to fetch reviews');
          }
          const reviewsData = await reviewsResponse.json();
          setReviews(reviewsData);
        } else {
          // Fetch user's covers
          const coversResponse = await fetch('/api/covers?username=' + params.username);
          if (!coversResponse.ok) {
            const errorData = await coversResponse.json();
            throw new Error(errorData.details || 'Failed to fetch covers');
          }
          const coversData = await coversResponse.json();
          setCovers(coversData);
        }
      } catch (error) {
        setError(error instanceof Error ? error.message : 'Failed to load data');
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [params?.username, viewMode]);

  useEffect(() => {
    const fetchUserData = async () => {
      if (!params?.username) return;
      
      setIsLoading(true);
      setError('');

      try {
        // Get user data - using the same approach as the original
        const usersRef = collection(db, 'users');
        const userQuery = query(usersRef, where('username', '==', params.username));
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
          where('participants', 'array-contains', params.username)
        );

        const friendsSnapshot = await getDocs(friendsQuery);
        const friendsList = friendsSnapshot.docs.map(doc => {
          const data = doc.data();
          return {
            username: data.participants.find((p: string) => p !== params.username),
            status: data.status
          };
        });

        setFriends(friendsList);

      } catch (error) {
        setError('Failed to load user data');
      } finally {
        setIsLoading(false);
      }
    };

    fetchUserData();
  }, [params?.username]);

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
      <div className="min-h-screen bg-zinc-900 text-zinc-300 pt-24 pb-16">
        <div className="max-w-3xl mx-auto px-4">
          <p className="text-center">loading...</p>
        </div>
      </div>
    );
  }

  if (error || !user) {
    return (
      <div className="min-h-screen bg-zinc-900 text-zinc-300 pt-24 pb-16">
        <div className="max-w-3xl mx-auto px-4">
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
    <div className="min-h-screen bg-zinc-900 text-zinc-300 pt-24 pb-16">
      <div className="max-w-3xl mx-auto px-4">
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
                  <div className="w-2 h-2 bg-green-400 rounded-full"></div>
                  <span className="text-xs text-green-400">
                    Spotify connected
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
                      mutual friend
                    </p>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Toggle between Covers and Reviews */}
        <div className="mb-8 flex space-x-6">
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

        {/* Content Section */}
        <div className="space-y-6">
          {isLoading ? (
            <div className="text-zinc-500">loading {viewMode}...</div>
          ) : error ? (
            <div className="text-red-400">{error}</div>
          ) : viewMode === 'covers' ? (
            // Covers Grid (Pinterest-style)
            covers.length === 0 ? (
              <p className="text-zinc-500">no covers yet</p>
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
            // Reviews Grid
            reviews.length === 0 ? (
              <p className="text-zinc-500">no reviews yet</p>
            ) : (
              <div className="space-y-4">
                {reviews.map((review) => (
                  <div
                    key={review.id}
                    className="flex items-start space-x-4 p-4 bg-black/20 rounded-lg"
                  >
                    <img
                      src={review.albumImage}
                      alt={review.albumName}
                      className="w-16 h-16 object-cover rounded"
                    />
                    <div className="flex-1 min-w-0">
                      <h3 className="font-light text-white">{review.trackName}</h3>
                      <p className="text-sm text-zinc-400">{review.artistName}</p>
                      <p className="text-xs text-zinc-600 mb-2">{review.albumName}</p>
                      <div className="flex items-center space-x-1 mb-2">
                        {renderStars(review.rating)}
                      </div>
                      <p className="text-sm text-zinc-300">{review.comment}</p>
                      <p className="text-xs text-zinc-600 mt-2">
                        {new Date(review.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      </div>

      {/* Background Gradient */}
      <div className="fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-zinc-900 via-zinc-900 to-black"></div>
    </div>
  );
} 