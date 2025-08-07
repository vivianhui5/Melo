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

import { useAuthContext } from '@/components/AuthProvider';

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
  uid?: string; // Added for new logic
}

interface Friend {
  username: string;
  status: string;
  uid?: string; // Added for new logic
}

interface FriendshipStatus {
  isFriend: boolean;
  isPending: boolean;
  sentByMe: boolean;
  friendshipId?: string;
}

type ViewMode = 'covers' | 'reviews';

export default function UserProfile({ params }: { params: Promise<{ username: string }> }) {
  const router = useRouter();
  const resolvedParams = use(params);
  const { user: currentUser } = useAuthContext();
  const [user, setUser] = useState<User | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('covers');
  const [friendshipStatus, setFriendshipStatus] = useState<FriendshipStatus>({
    isFriend: false,
    isPending: false,
    sentByMe: false
  });
  const [sendingRequest, setSendingRequest] = useState(false);
  const [friendRequestMessage, setFriendRequestMessage] = useState<string | null>(null);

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
    const fetchData = async () => {
      if (!resolvedParams?.username) {
        setIsLoading(false);
        return;
      }
      
      setIsLoading(true);
      setError('');

      try {
        if (viewMode === 'reviews') {
          // Fetch user's reviews by username (will be converted to UID in API)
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
        // Get user data by username
        const usersRef = collection(db, 'users');
        const userQuery = query(usersRef, where('username', '==', resolvedParams.username));
        const userSnapshot = await getDocs(userQuery);
        
        if (userSnapshot.empty) {
          setError('User not found');
          setIsLoading(false);
          return;
        }
        
        const userData = userSnapshot.docs[0].data() as User;

        setUser(userData);

        // Get user's friends using UID
        if (userData.uid) {
          const friendsRef = collection(db, 'friends');
          const friendsQuery = query(
            friendsRef,
            where('status', '==', 'accepted'),
            where('participantIds', 'array-contains', userData.uid)
          );

          const friendsSnapshot = await getDocs(friendsQuery);
          const friendsList = friendsSnapshot.docs.map(doc => {
            const data = doc.data();
            const otherUid = data.participantIds.find((id: string) => id !== userData.uid);
            const otherUsername = data.participants.find((p: string) => p !== resolvedParams.username);
            return {
              uid: otherUid,
              username: otherUsername,
              status: data.status
            };
          });

          setFriends(friendsList);
        }

      } catch (error) {
        console.error('Error fetching user data:', error);
        setError('Failed to load user data');
      } finally {
        setIsLoading(false);
      }
    };

    fetchUserData();
  }, [resolvedParams?.username]);

  // Check friendship status when current user or viewed user changes
  useEffect(() => {
    const checkFriendshipStatus = async () => {
      if (!currentUser || !user || currentUser.username === user.username) {
        return; // Don't check friendship status for own profile
      }

      try {
        const friendsRef = collection(db, 'friends');
        const friendshipQuery = query(
          friendsRef,
          where('participantIds', 'array-contains', currentUser.uid)
        );
        
        const friendshipSnapshot = await getDocs(friendshipQuery);
        const existingFriendship = friendshipSnapshot.docs.find(doc => {
          const data = doc.data();
          return data.participantIds.includes(user.uid);
        });

        if (existingFriendship) {
          const data = existingFriendship.data();
          setFriendshipStatus({
            isFriend: data.status === 'accepted',
            isPending: data.status === 'pending',
            sentByMe: data.requestedBy === currentUser.uid,
            friendshipId: existingFriendship.id
          });
        } else {
          setFriendshipStatus({
            isFriend: false,
            isPending: false,
            sentByMe: false
          });
        }
      } catch (error) {
        console.error('Error checking friendship status:', error);
      }
    };

    checkFriendshipStatus();
  }, [currentUser, user]);

  const sendFriendRequest = async () => {
    if (!currentUser || !user || sendingRequest) return;

    setSendingRequest(true);
    setFriendRequestMessage(null);

    try {
      const response = await fetch('/api/friends', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          senderUid: currentUser.uid,
          senderUsername: currentUser.username,
          recipientUsername: user.username
        }),
      });

      const data = await response.json();

      if (response.ok) {
        setFriendRequestMessage(`Friend request sent to ${user.username}!`);
        setFriendshipStatus({
          isFriend: false,
          isPending: true,
          sentByMe: true,
          friendshipId: data.id
        });
        
        // Clear message after 3 seconds
        setTimeout(() => {
          setFriendRequestMessage(null);
        }, 3000);
      } else {
        setFriendRequestMessage(data.error || 'Failed to send friend request');
      }
    } catch (error) {
      console.error('Error sending friend request:', error);
      setFriendRequestMessage('Network error - please try again');
    } finally {
      setSendingRequest(false);
    }
  };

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
          <div className="flex items-center space-x-3">
            {/* Friend Request Button - only show if viewing someone else's profile and logged in */}
            {currentUser && currentUser.username !== user.username && (
              <div className="flex flex-col items-end">
                {friendRequestMessage && (
                  <div className="mb-2 text-xs text-center text-zinc-400">
                    {friendRequestMessage}
                  </div>
                )}
                {friendshipStatus.isFriend ? (
                  <span className="px-4 py-2 bg-green-500/20 text-green-400 rounded-lg text-sm">
                    friends
                  </span>
                ) : friendshipStatus.isPending ? (
                  <span className="px-4 py-2 bg-yellow-500/20 text-yellow-400 rounded-lg text-sm">
                    {friendshipStatus.sentByMe ? 'request sent' : 'request received'}
                  </span>
                ) : (
                  <button
                    onClick={sendFriendRequest}
                    disabled={sendingRequest}
                    className={`px-4 py-2 rounded-lg text-sm transition-colors ${
                      sendingRequest
                        ? 'bg-zinc-600 text-zinc-400 cursor-not-allowed'
                        : 'bg-blue-500/20 hover:bg-blue-500/30 text-blue-400'
                    }`}
                  >
                    {sendingRequest ? 'sending...' : 'add friend'}
                  </button>
                )}
              </div>
            )}
            <button
              onClick={() => router.back()}
              className="px-4 py-2 bg-white/5 hover:bg-white/10 rounded-lg text-white text-sm transition-colors"
            >
              back
            </button>
          </div>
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
                      showAuthor={true}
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