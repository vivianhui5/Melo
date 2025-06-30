'use client';

import { useState, useEffect } from 'react';
import { UserCircleIcon, MagnifyingGlassIcon, MusicalNoteIcon, PhotoIcon, EllipsisVerticalIcon, PencilIcon, TrashIcon } from '@heroicons/react/24/outline';
import { StarIcon } from '@heroicons/react/24/solid';
import { Dialog, Transition } from '@headlessui/react';
import { Fragment } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import NotificationBell from '@/components/NotificationBell';
import SignOutButton from '@/components/SignOutButton';
import CoverCard from '@/components/CoverCard';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { updateUserData } from '@/utils/userUtils';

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
  phoneNumber?: string;
  createdAt: string;
  spotifyId?: string;
  spotifyDisplayName?: string;
  spotifyImage?: string;
  spotifyConnectedAt?: string;
  isSpotifyConnected?: boolean;
  spotifyAccessToken?: string;
}

interface Friend {
  username: string;
  status: string;
}

type ViewMode = 'covers' | 'reviews';

interface ReviewItemProps {
  review: Review;
  currentUsername: string;
  onDelete: (reviewId: string) => void;
  onUpdate: (reviewId: string, newRating: number, newComment: string) => void;
  renderStars: (rating: number) => JSX.Element[];
}

function ReviewItemWithActions({ review, currentUsername, onDelete, onUpdate, renderStars }: ReviewItemProps) {
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [editRating, setEditRating] = useState(review.rating);
  const [editComment, setEditComment] = useState(review.comment);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showActions, setShowActions] = useState(false);

  const handleEdit = async () => {
    setIsUpdating(true);
    try {
      await onUpdate(review.id, editRating, editComment);
      setIsEditModalOpen(false);
    } catch (error) {
      console.error('Error updating review:', error);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await onDelete(review.id);
      setIsDeleteModalOpen(false);
    } catch (error) {
      console.error('Error deleting review:', error);
    } finally {
      setIsDeleting(false);
    }
  };

  const renderEditableStars = (rating: number, onChange: (rating: number) => void) => {
    return [...Array(5)].map((_, index) => (
      <button
        key={index}
        onClick={() => onChange(index + 1)}
        className={`w-6 h-6 ${
          index < rating ? 'text-white' : 'text-zinc-600'
        } hover:text-white transition-colors`}
      >
        <StarIcon className="w-full h-full" />
      </button>
    ));
  };

  return (
    <>
      <div className="flex items-start space-x-4 p-4 bg-black/20 rounded-lg">
        <img
          src={review.albumImage}
          alt={review.albumName}
          className="w-16 h-16 object-cover rounded"
        />
        <div className="flex-1 min-w-0">
          <div className="flex justify-between items-start mb-2">
            <div>
              <h3 className="font-light text-white">{review.trackName}</h3>
              <p className="text-sm text-zinc-400">{review.artistName}</p>
              <p className="text-xs text-zinc-600">{review.albumName}</p>
            </div>
            <div className="relative">
              <button
                onClick={() => setShowActions(!showActions)}
                className="p-1 text-zinc-400 hover:text-white transition-colors"
              >
                <EllipsisVerticalIcon className="w-5 h-5" />
              </button>
              
              {showActions && (
                <div className="absolute right-0 top-full mt-1 bg-zinc-800 rounded-lg border border-zinc-700 shadow-lg z-10 min-w-[120px]">
                  <button
                    onClick={() => {
                      setIsEditModalOpen(true);
                      setShowActions(false);
                    }}
                    className="flex items-center space-x-2 w-full px-3 py-2 text-sm text-white hover:bg-zinc-700 transition-colors"
                  >
                    <PencilIcon className="w-4 h-4" />
                    <span>Edit</span>
                  </button>
                  <button
                    onClick={() => {
                      setIsDeleteModalOpen(true);
                      setShowActions(false);
                    }}
                    className="flex items-center space-x-2 w-full px-3 py-2 text-sm text-red-400 hover:bg-zinc-700 transition-colors"
                  >
                    <TrashIcon className="w-4 h-4" />
                    <span>Delete</span>
                  </button>
                </div>
              )}
            </div>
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

      {/* Edit Modal */}
      <Transition appear show={isEditModalOpen} as={Fragment}>
        <Dialog as="div" className="relative z-50" onClose={() => setIsEditModalOpen(false)}>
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
                      Edit Review
                    </Dialog.Title>
                    
                    <div className="mb-4">
                      <label className="block text-sm text-zinc-400 mb-2">Rating</label>
                      <div className="flex space-x-1">
                        {renderEditableStars(editRating, setEditRating)}
                      </div>
                    </div>

                    <div className="mb-4">
                      <label className="block text-sm text-zinc-400 mb-2">Comment</label>
                      <textarea
                        value={editComment}
                        onChange={(e) => setEditComment(e.target.value)}
                        rows={3}
                        className="w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/20 resize-none"
                        placeholder="Share your thoughts..."
                      />
                    </div>

                    <div className="flex space-x-3">
                      <button
                        onClick={() => setIsEditModalOpen(false)}
                        className="flex-1 px-4 py-2 border border-zinc-600 text-zinc-300 rounded-lg hover:bg-zinc-800 transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleEdit}
                        disabled={isUpdating}
                        className="flex-1 px-4 py-2 bg-white text-black rounded-lg hover:bg-zinc-200 transition-colors disabled:opacity-50"
                      >
                        {isUpdating ? 'Saving...' : 'Save'}
                      </button>
                    </div>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>

      {/* Delete Modal */}
      <Transition appear show={isDeleteModalOpen} as={Fragment}>
        <Dialog as="div" className="relative z-50" onClose={() => setIsDeleteModalOpen(false)}>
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
                      Delete Review
                    </Dialog.Title>
                    
                    <p className="text-zinc-400 mb-6">
                      Are you sure you want to delete this review? This action cannot be undone.
                    </p>

                    <div className="flex space-x-3">
                      <button
                        onClick={() => setIsDeleteModalOpen(false)}
                        className="flex-1 px-4 py-2 border border-zinc-600 text-zinc-300 rounded-lg hover:bg-zinc-800 transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleDelete}
                        disabled={isDeleting}
                        className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50"
                      >
                        {isDeleting ? 'Deleting...' : 'Delete'}
                      </button>
                    </div>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>
    </>
  );
}

export default function Profile() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [user, setUser] = useState<User | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [covers, setCovers] = useState<Cover[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSpotifyModalOpen, setIsSpotifyModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [spotifyStatus, setSpotifyStatus] = useState<'idle' | 'connecting' | 'disconnecting'>('idle');
  const [spotifyMessage, setSpotifyMessage] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('covers');

  useEffect(() => {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      const userData = JSON.parse(userStr);
      setUser(userData);
      // Fetch updated user data including Spotify info
      fetchUserData(userData.username);
    }
  }, []);

  useEffect(() => {
    const spotifySuccess = searchParams.get('spotify_success');
    const spotifyError = searchParams.get('spotify_error');
    
    if (spotifySuccess) {
      setSpotifyMessage('Spotify account connected successfully!');
      setTimeout(() => setSpotifyMessage(''), 5000);
      // Refresh user data only if we have a user and haven't already processed this success
      if (user?.username) {
        fetchUserData(user.username);
        // Clear the URL parameters to prevent re-processing
        const url = new URL(window.location.href);
        url.searchParams.delete('spotify_success');
        window.history.replaceState({}, '', url.toString());
      }
    } else if (spotifyError) {
      setSpotifyMessage('Failed to connect Spotify account. Please try again.');
      setTimeout(() => setSpotifyMessage(''), 5000);
      // Clear the URL parameters
      const url = new URL(window.location.href);
      url.searchParams.delete('spotify_error');
      window.history.replaceState({}, '', url.toString());
    }
  }, [searchParams.get('spotify_success'), searchParams.get('spotify_error')]);

  const fetchUserData = async (username: string) => {
    try {
      const response = await fetch(`/api/users/${username}?includeTokens=true`);
      if (response.ok) {
        const userData = await response.json();
        console.log('Fetched user data with tokens:', {
          username: userData.username,
          hasSpotifyToken: !!userData.spotifyAccessToken,
          spotifyId: userData.spotifyId
        });
        setUser(userData);
        // Update localStorage with fresh data including tokens
        updateUserData(userData);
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
  }, [user?.username]);

  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      setError('');
      
      if (!user?.username) {
        setIsLoading(false);
        return;
      }

      try {
        if (viewMode === 'reviews') {
          // Fetch user's reviews
          const reviewsResponse = await fetch('/api/reviews?username=' + user.username);
          if (!reviewsResponse.ok) {
            const errorData = await reviewsResponse.json();
            throw new Error(errorData.details || 'Failed to fetch reviews');
          }
          const reviewsData = await reviewsResponse.json();
          setReviews(reviewsData);
        } else {
          // Fetch user's covers
          const coversResponse = await fetch('/api/covers?username=' + user.username);
          if (!coversResponse.ok) {
            const errorData = await coversResponse.json();
            throw new Error(errorData.details || 'Failed to fetch covers');
          }
          const coversData = await coversResponse.json();
          setCovers(coversData);
        }
      } catch (error) {
        console.error('Error fetching data:', error);
        setError(error instanceof Error ? error.message : 'Failed to load data');
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [user?.username, viewMode]);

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

  const handleCoverDelete = (coverId: string) => {
    setCovers(prev => prev.filter(cover => cover.id !== coverId));
  };

  const handleCoverUpdate = (coverId: string, newDescription: string) => {
    setCovers(prev => prev.map(cover => 
      cover.id === coverId 
        ? { ...cover, description: newDescription }
        : cover
    ));
  };

  const handleReviewDelete = async (reviewId: string) => {
    try {
      const response = await fetch(`/api/reviews?id=${reviewId}&username=${user?.username}`, {
        method: 'DELETE'
      });

      if (response.ok) {
        setReviews(prev => prev.filter(review => review.id !== reviewId));
      }
    } catch (error) {
      console.error('Error deleting review:', error);
    }
  };

  const handleReviewUpdate = async (reviewId: string, newRating: number, newComment: string) => {
    try {
      const response = await fetch(`/api/reviews?id=${reviewId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          username: user?.username,
          rating: newRating,
          comment: newComment
        })
      });

      if (response.ok) {
        setReviews(prev => prev.map(review => 
          review.id === reviewId 
            ? { ...review, rating: newRating, comment: newComment }
            : review
        ));
      }
    } catch (error) {
      console.error('Error updating review:', error);
    }
  };

  if (!user) return null;

  console.log('DEBUG: user.isSpotifyConnected =', user.isSpotifyConnected, 'user object:', user);

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-300 selection:bg-white/20 selection:text-white">
      <div className="max-w-6xl mx-auto px-4 py-16">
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
          <div className="flex items-center space-x-4">
            <NotificationBell onFriendsUpdate={fetchFriends} />
            {/* Spotify Button */}
            <button
              onClick={() => setIsSpotifyModalOpen(true)}
              className={`p-2 rounded-full transition-colors ${
                user.isSpotifyConnected 
                  ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30' 
                  : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
              }`}
              title={user.isSpotifyConnected ? 'Spotify Connected' : 'Connect Spotify'}
            >
              <MusicalNoteIcon className="w-5 h-5" />
            </button>
            <SignOutButton />
            <button
              onClick={() => setIsSearchOpen(true)}
              className="px-4 py-2 bg-white/5 hover:bg-white/10 rounded-lg text-white text-sm transition-colors"
            >
              find friends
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
            // Covers Grid (Pinterest-style like browse page) - NOW FIRST
            covers.length === 0 ? (
              <p className="text-zinc-500">no covers yet</p>
            ) : (
              <div className="columns-1 sm:columns-2 md:columns-3 gap-6 space-y-6">
                {covers.map((cover) => (
                  <div key={cover.id} className="break-inside-avoid mb-6">
                    <CoverCard
                      cover={cover}
                      currentUsername={user?.username || ''}
                      userSpotifyToken={user?.spotifyAccessToken}
                      onDelete={handleCoverDelete}
                      onUpdate={handleCoverUpdate}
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
                    <ReviewItemWithActions
                      review={review}
                      currentUsername={user?.username || ''}
                      onDelete={handleReviewDelete}
                      onUpdate={handleReviewUpdate}
                      renderStars={renderStars}
                    />
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      </div>

      {/* Spotify Modal */}
      <Transition appear show={isSpotifyModalOpen} as={Fragment}>
        <Dialog as="div" className="relative z-50" onClose={() => setIsSpotifyModalOpen(false)}>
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
                    <Dialog.Title className="text-lg font-light text-white mb-4 flex items-center space-x-3">
                      <MusicalNoteIcon className="w-6 h-6 text-green-400" />
                      <span>Spotify Account</span>
                    </Dialog.Title>

                    <div className="space-y-4">
                      <p className="text-sm text-zinc-400">
                        {user.isSpotifyConnected 
                          ? `Connected as ${user.spotifyDisplayName || user.spotifyId}`
                          : 'Connect your Spotify to enhance your experience'
                        }
                      </p>
                      
                      {user.isSpotifyConnected && (
                        <p className="text-xs text-zinc-600">
                          💡 Reconnect to access new releases from artists you follow
                        </p>
                      )}

                      <div className="flex space-x-3">
                        {user.isSpotifyConnected ? (
                          <>
                            <button
                              onClick={() => {
                                handleSpotifyConnect();
                                setIsSpotifyModalOpen(false);
                              }}
                              disabled={spotifyStatus === 'connecting'}
                              className="flex-1 px-4 py-3 bg-green-500/20 hover:bg-green-500/30 border border-green-500/30 rounded-lg text-green-400 text-sm transition-colors disabled:opacity-50"
                            >
                              {spotifyStatus === 'connecting' ? 'Reconnecting...' : 'Reconnect'}
                            </button>
                            <button
                              onClick={() => {
                                handleSpotifyDisconnect();
                                setIsSpotifyModalOpen(false);
                              }}
                              disabled={spotifyStatus === 'disconnecting'}
                              className="flex-1 px-4 py-3 bg-red-500/20 hover:bg-red-500/30 border border-red-500/30 rounded-lg text-red-400 text-sm transition-colors disabled:opacity-50"
                            >
                              {spotifyStatus === 'disconnecting' ? 'Disconnecting...' : 'Disconnect'}
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => {
                              handleSpotifyConnect();
                              setIsSpotifyModalOpen(false);
                            }}
                            disabled={spotifyStatus === 'connecting'}
                            className="w-full px-4 py-3 bg-green-500/20 hover:bg-green-500/30 border border-green-500/30 rounded-lg text-green-400 text-sm transition-colors disabled:opacity-50"
                          >
                            {spotifyStatus === 'connecting' ? 'Connecting...' : 'Connect Spotify'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>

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