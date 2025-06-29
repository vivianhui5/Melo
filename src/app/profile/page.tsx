'use client';

import { useState, useEffect } from 'react';
import { UserCircleIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { StarIcon, MusicalNoteIcon } from '@heroicons/react/24/solid';
import { Dialog, Transition } from '@headlessui/react';
import { Fragment } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import NotificationBell from '@/components/NotificationBell';
import SignOutButton from '@/components/SignOutButton';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';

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
  phoneNumber?: string;
  createdAt: string;
  spotifyId?: string;
  spotifyDisplayName?: string;
  spotifyImage?: string;
  spotifyConnectedAt?: string;
  isSpotifyConnected?: boolean;
}

interface Friend {
  username: string;
  status: string;
}

export default function Profile() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [user, setUser] = useState<User | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [spotifyStatus, setSpotifyStatus] = useState<'idle' | 'connecting' | 'disconnecting'>('idle');
  const [spotifyMessage, setSpotifyMessage] = useState('');

  useEffect(() => {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      const userData = JSON.parse(userStr);
      setUser(userData);
      // Fetch updated user data including Spotify info
      fetchUserData(userData.username);
    }
  }, []);

  // Handle Spotify OAuth callback messages
  useEffect(() => {
    const spotifySuccess = searchParams.get('spotify_success');
    const spotifyError = searchParams.get('spotify_error');
    
    if (spotifySuccess) {
      setSpotifyMessage('Spotify account connected successfully!');
      setTimeout(() => setSpotifyMessage(''), 5000);
      // Refresh user data
      if (user) {
        fetchUserData(user.username);
      }
    } else if (spotifyError) {
      setSpotifyMessage('Failed to connect Spotify account. Please try again.');
      setTimeout(() => setSpotifyMessage(''), 5000);
    }
  }, [searchParams, user]);

  const fetchUserData = async (username: string) => {
    try {
      const response = await fetch(`/api/users/${username}`);
      if (response.ok) {
        const userData = await response.json();
        setUser(userData);
        // Update localStorage with fresh data
        localStorage.setItem('user', JSON.stringify(userData));
      }
    } catch (error) {
      console.error('Error fetching user data:', error);
    }
  };

  const fetchFriends = async () => {
    if (!user) return;

    try {
      console.log('Fetching friends for user:', user.username);
      const friendsRef = collection(db, 'friends');
      const friendsQuery = query(
        friendsRef,
        where('status', '==', 'accepted'),
        where('participants', 'array-contains', user.username)
      );

      const snapshot = await getDocs(friendsQuery);
      const friendsList = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          username: data.participants.find((p: string) => p !== user.username),
          status: data.status
        };
      });

      console.log('Found friends:', friendsList);
      setFriends(friendsList);
    } catch (error) {
      console.error('Error fetching friends:', error);
    }
  };

  useEffect(() => {
    fetchFriends();
  }, [user]);

  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      setError('');
      
      // Get user data
      if (!user) {
        setIsLoading(false);
        return;
      }

      try {
        // Fetch user's reviews
        const reviewsResponse = await fetch('/api/reviews?username=' + user.username);
        if (!reviewsResponse.ok) {
          const errorData = await reviewsResponse.json();
          throw new Error(errorData.details || 'Failed to fetch reviews');
        }
        const reviewsData = await reviewsResponse.json();
        setReviews(reviewsData);
      } catch (error) {
        console.error('Error fetching data:', error);
        setError(error instanceof Error ? error.message : 'Failed to load data');
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [user]);

  const handleSearch = async (query: string) => {
    setSearchQuery(query);
    if (!query) {
      setSearchResults([]);
      return;
    }

    setIsSearching(true);
    try {
      const response = await fetch(`/api/friends?search=${query}`);
      if (response.ok) {
        const data = await response.json();
        setSearchResults(data.filter((u: User) => u.username !== user?.username));
      }
    } catch (error) {
      console.error('Error searching users:', error);
    } finally {
      setIsSearching(false);
    }
  };

  const sendFriendRequest = async (recipient: string) => {
    if (!user) return;

    try {
      const response = await fetch('/api/friends', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          sender: user.username,
          recipient
        })
      });

      if (response.ok) {
        // Close modal and show success message
        setIsSearchOpen(false);
        setSearchQuery('');
        setSearchResults([]);
      }
    } catch (error) {
      console.error('Error sending friend request:', error);
    }
  };

  const handleSpotifyConnect = () => {
    if (!user) return;
    setSpotifyStatus('connecting');
    window.location.href = `/api/spotify/auth?username=${user.username}`;
  };

  const handleSpotifyDisconnect = async () => {
    if (!user) return;
    
    setSpotifyStatus('disconnecting');
    try {
      const response = await fetch('/api/spotify/disconnect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ username: user.username })
      });

      if (response.ok) {
        setSpotifyMessage('Spotify account disconnected successfully!');
        setTimeout(() => setSpotifyMessage(''), 5000);
        // Refresh user data
        await fetchUserData(user.username);
      } else {
        throw new Error('Failed to disconnect');
      }
    } catch (error) {
      console.error('Error disconnecting Spotify:', error);
      setSpotifyMessage('Failed to disconnect Spotify account. Please try again.');
      setTimeout(() => setSpotifyMessage(''), 5000);
    } finally {
      setSpotifyStatus('idle');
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

  if (!user) return null;

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-300 pt-24 pb-16">
      <div className="max-w-3xl mx-auto px-4">
        {/* Status Messages */}
        {spotifyMessage && (
          <div className="mb-6 p-4 bg-green-900/20 border border-green-500/20 rounded-lg">
            <p className="text-green-400 text-sm">{spotifyMessage}</p>
          </div>
        )}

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
                <span>{reviews.length} reviews</span>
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
          <div className="flex items-center space-x-4">
            <NotificationBell onFriendsUpdate={fetchFriends} />
            <SignOutButton />
            <button
              onClick={() => setIsSearchOpen(true)}
              className="px-4 py-2 bg-white/5 hover:bg-white/10 rounded-lg text-white text-sm transition-colors"
            >
              find friends
            </button>
          </div>
        </div>

        {/* Spotify Section */}
        <div className="mb-12 p-6 bg-black/20 rounded-lg">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="w-12 h-12 bg-green-500 rounded-full flex items-center justify-center">
                <MusicalNoteIcon className="w-6 h-6 text-white" />
              </div>
              <div>
                <h3 className="text-lg font-light text-white">Spotify Account</h3>
                <p className="text-sm text-zinc-400">
                  {user.isSpotifyConnected 
                    ? `Connected as ${user.spotifyDisplayName || user.spotifyId}`
                    : 'Connect your Spotify to enhance your experience'
                  }
                </p>
                {user.isSpotifyConnected && (
                  <p className="text-xs text-zinc-600 mt-1">
                    💡 Reconnect to access new releases from artists you follow
                  </p>
                )}
              </div>
            </div>
            <div>
              {user.isSpotifyConnected ? (
                <div className="flex space-x-2">
                  <button
                    onClick={handleSpotifyConnect}
                    disabled={spotifyStatus === 'connecting'}
                    className="px-3 py-2 bg-green-500/20 hover:bg-green-500/30 border border-green-500/30 rounded-lg text-green-400 text-xs transition-colors disabled:opacity-50"
                  >
                    {spotifyStatus === 'connecting' ? 'Reconnecting...' : 'Reconnect'}
                  </button>
                  <button
                    onClick={handleSpotifyDisconnect}
                    disabled={spotifyStatus === 'disconnecting'}
                    className="px-3 py-2 bg-red-500/20 hover:bg-red-500/30 border border-red-500/30 rounded-lg text-red-400 text-xs transition-colors disabled:opacity-50"
                  >
                    {spotifyStatus === 'disconnecting' ? 'Disconnecting...' : 'Disconnect'}
                  </button>
                </div>
              ) : (
                <button
                  onClick={handleSpotifyConnect}
                  disabled={spotifyStatus === 'connecting'}
                  className="px-4 py-2 bg-green-500/20 hover:bg-green-500/30 border border-green-500/30 rounded-lg text-green-400 text-sm transition-colors disabled:opacity-50"
                >
                  {spotifyStatus === 'connecting' ? 'Connecting...' : 'Connect Spotify'}
                </button>
              )}
            </div>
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

        {/* Reviews Section */}
        <div className="space-y-6">
          <h2 className="text-2xl font-light text-white mb-6">your reviews</h2>
          
          {isLoading ? (
            <div className="text-zinc-500">loading reviews...</div>
          ) : error ? (
            <div className="text-red-400">{error}</div>
          ) : reviews.length === 0 ? (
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
          )}
        </div>
      </div>

      {/* Friend Search Modal */}
      <Transition appear show={isSearchOpen} as={Fragment}>
        <Dialog as="div" className="relative z-50" onClose={() => setIsSearchOpen(false)}>
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-300"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-200"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-center p-4">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel className="w-full max-w-md transform overflow-hidden rounded-xl bg-zinc-900 shadow-xl transition-all">
                  <div className="p-6">
                    <Dialog.Title className="text-lg font-light text-white mb-4">
                      find friends
                    </Dialog.Title>

                    <div className="relative mb-6">
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => handleSearch(e.target.value)}
                        placeholder="search by username..."
                        className="w-full bg-black/20 border border-white/10 rounded-lg px-4 py-3 pr-10 text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/20"
                      />
                      <MagnifyingGlassIcon className="w-5 h-5 text-zinc-600 absolute right-3 top-1/2 transform -translate-y-1/2" />
                    </div>

                    <div className="space-y-2">
                      {isSearching ? (
                        <p className="text-zinc-500 text-center py-4">searching...</p>
                      ) : searchResults.length === 0 ? (
                        searchQuery ? (
                          <p className="text-zinc-500 text-center py-4">no users found</p>
                        ) : (
                          <p className="text-zinc-500 text-center py-4">start typing to search for users</p>
                        )
                      ) : (
                        searchResults.map((result) => (
                          <div
                            key={result.username}
                            className="flex items-center justify-between p-4 bg-black/20 rounded-lg"
                          >
                            <div className="flex items-center space-x-3">
                              <div className="w-10 h-10 bg-black/20 rounded-full flex items-center justify-center">
                                <UserCircleIcon className="w-8 h-8 text-zinc-600" />
                              </div>
                              <span className="text-white font-light">{result.username}</span>
                            </div>
                            <button
                              onClick={() => sendFriendRequest(result.username)}
                              className="px-3 py-1 bg-white/5 hover:bg-white/10 rounded-lg text-white text-sm transition-colors"
                            >
                              add friend
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>
    </div>
  );
} 