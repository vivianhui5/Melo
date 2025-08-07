'use client';

import { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { UserCircleIcon, MagnifyingGlassIcon, MusicalNoteIcon, PhotoIcon, EllipsisVerticalIcon, PencilIcon, TrashIcon, PlusIcon, PlayIcon, PauseIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { StarIcon } from '@heroicons/react/24/solid';
import { Dialog, Transition } from '@headlessui/react';
import { Fragment } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useDebounce } from 'use-debounce';
import NotificationBell from '@/components/NotificationBell';
import SignOutButton from '@/components/SignOutButton';
import CoverCard from '@/components/CoverCard';
import { collection, query, where, getDocs, addDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useCovers } from '@/hooks/useCovers';
import { useGlobalSpotifyPlayer } from '@/contexts/SpotifyPlayerContext';
import { useAuthContext } from '@/components/AuthProvider';

declare global {
  interface Window {
    playbackTimeout?: NodeJS.Timeout;
  }
}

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
  uid?: string;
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

interface SpotifyTrack {
  id: string;
  name: string;
  artists: { name: string }[];
  album: {
    name: string;
    images: { url: string }[];
    release_date: string;
  };
  uri: string;
  duration_ms: number;
  preview_url?: string;
}

interface CropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface AudioClip {
  startTime: number;
  endTime: number;
  duration: number;
  trackUri: string;
}

type ViewMode = 'covers' | 'reviews';

interface ReviewItemProps {
  review: Review;
  onDelete: (reviewId: string) => void;
  onUpdate: (reviewId: string, newRating: number, newComment: string) => void;
  renderStars: (rating: number) => React.ReactElement[];
}

function ReviewItemWithActions({ review, onDelete, onUpdate, renderStars }: ReviewItemProps) {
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
        aria-label={`Rate ${index + 1} stars`}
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
                aria-label="Show review actions"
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

function Profile() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const processedParams = useRef<Set<string>>(new Set());
  
  // Use Firebase Auth instead of localStorage
  const { user: authUser, refreshUser } = useAuthContext();
  const [user, setUser] = useState<User | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>('covers');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSpotifyModalOpen, setIsSpotifyModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [spotifyStatus, setSpotifyStatus] = useState<'idle' | 'connecting' | 'disconnecting'>('idle');
  const [spotifyMessage, setSpotifyMessage] = useState<string | null>(null);
  const [isRefreshingUser, setIsRefreshingUser] = useState(false);
  const [sendingRequestTo, setSendingRequestTo] = useState<string | null>(null);
  const [friendRequestMessage, setFriendRequestMessage] = useState<string | null>(null);

  // Use the cached covers hook
  const {
    covers,
    isLoading: isLoadingCovers,
    error: coversError,
    createCover,
    deleteCover,
    updateCover,
    isCreating: isSubmittingCover
  } = useCovers({ 
    username: authUser?.username || '', 
    uid: authUser?.uid,
    enabled: !!authUser?.uid && viewMode === 'covers' 
  });

  // Cover creation state
  const [isCreateCoverOpen, setIsCreateCoverOpen] = useState(false);
  const [createStep, setCreateStep] = useState<'search' | 'audio' | 'image'>('search');
  const [trackSearchQuery, setTrackSearchQuery] = useState('');
  const [debouncedTrackQuery] = useDebounce(trackSearchQuery, 500);
  const [trackSearchResults, setTrackSearchResults] = useState<SpotifyTrack[]>([]);
  const [selectedTrack, setSelectedTrack] = useState<SpotifyTrack | null>(null);
  // const [accessToken, setAccessToken] = useState(''); // Removed - using server-side API instead
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [coverDescription, setCoverDescription] = useState('');
  const [imageNaturalSize, setImageNaturalSize] = useState({ width: 0, height: 0 });
  const [imageDisplaySize, setImageDisplaySize] = useState({ width: 0, height: 0 });
  const [cropArea, setCropArea] = useState<CropArea>({ x: 0, y: 0, width: 0, height: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [dragHandle, setDragHandle] = useState<string>('');
  const [dragStart, setDragStart] = useState({ x: 0, y: 0, cropX: 0, cropY: 0, cropWidth: 0, cropHeight: 0 });
  const [audioClip, setAudioClip] = useState<AudioClip>({ startTime: 0, endTime: 15, duration: 15, trackUri: '' });

  // Use global Spotify player - COPIED FROM COVERCARD
  const {
    playTrack, 
    pauseTrack, 
    isReady, 
    isFullyReady, // Add this for complete readiness check
    isPlaying,
    currentState,
    position,
    currentClip,
    connectionError
  } = useGlobalSpotifyPlayer();

  // Add initialization state tracking - COPIED FROM COVERCARD
  const [playerInitialized, setPlayerInitialized] = useState(false);
  const [retryAttempts, setRetryAttempts] = useState(0);
  const maxRetryAttempts = 3;

  // Track when player becomes ready - COPIED FROM COVERCARD
  useEffect(() => {
    if (isFullyReady && !connectionError) {
      console.log('🎵 Profile: Spotify player is fully ready');
      setPlayerInitialized(true);
      setRetryAttempts(0);
    } else if (connectionError) {
      console.log('❌ Profile: Connection error detected:', connectionError);
      setPlayerInitialized(false);
    }
  }, [isFullyReady, connectionError]);

  // Auto-retry initialization if player isn't ready after a delay - COPIED FROM COVERCARD
  useEffect(() => {
    if (!isFullyReady && !connectionError && retryAttempts < maxRetryAttempts) {
      const retryDelay = (retryAttempts + 1) * 2000; // 2s, 4s, 6s delays
      console.log(`🔄 Profile: Player not fully ready, scheduling retry ${retryAttempts + 1}/${maxRetryAttempts} in ${retryDelay}ms`);
      
      const retryTimer = setTimeout(() => {
        console.log(`🔄 Profile: Retry attempt ${retryAttempts + 1}`);
        setRetryAttempts(prev => prev + 1);
      }, retryDelay);

      return () => clearTimeout(retryTimer);
    }
  }, [isFullyReady, connectionError, retryAttempts, maxRetryAttempts]);

  // Add navigation cleanup - only stop playback when actually changing routes
  useEffect(() => {
    const handleLinkClick = (event: Event) => {
      const target = event.target as HTMLElement;
      const link = target.closest('a');
      
      if (link && link.href && !link.href.includes('#') && !link.target) {
        const newPath = new URL(link.href).pathname;
        const currentPath = window.location.pathname;
        
        if (currentPath !== newPath && currentPath === '/profile') {
          console.log('🔗 Link click detected, navigating away from profile, stopping playback...');
          pauseTrack();
        }
      }
    };

    const handleBeforeUnload = () => {
      console.log('🔄 Page unloading, stopping playback...');
      pauseTrack();
    };

    document.addEventListener('click', handleLinkClick);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      document.removeEventListener('click', handleLinkClick);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [pauseTrack]);

  useEffect(() => {
    if (authUser) {
      setUser(authUser);
      console.log('🔑 Profile page user loaded:', {
        username: authUser.username,
        isSpotifyConnected: authUser.isSpotifyConnected,
        hasSpotifyToken: !!authUser.spotifyAccessToken
      });
      // Only fetch fresh data if we don't have Spotify info or it's stale
      if (!authUser.spotifyAccessToken && !authUser.isSpotifyConnected) {
        fetchUserData(authUser.uid);
      }
    }
  }, [authUser?.uid]); // Only depend on UID to prevent infinite loops

  // Define callback functions first
  const fetchUserData = useCallback(async (userId: string) => {
    if (isRefreshingUser) return; // Prevent multiple simultaneous requests
    
    setIsRefreshingUser(true);
    try {
      const response = await fetch(`/api/users/${userId}?includeTokens=true`, {
        headers: {
          'Authorization': `Bearer ${userId}`
        }
      });
      if (response.ok) {
        const userData = await response.json();
        console.log('Fetched user data with tokens:', {
          username: userData.username,
          hasSpotifyToken: !!userData.spotifyAccessToken
          // SECURITY: Removed spotifyId logging to prevent sensitive data exposure
        });
        setUser(userData);
        // Only refresh auth context if we got new Spotify data
        if (userData.spotifyAccessToken && !authUser?.spotifyAccessToken) {
          refreshUser();
        }
      }
    } catch (error) {
      console.error('Error fetching user data:', error);
    } finally {
      setIsRefreshingUser(false);
    }
  }, [isRefreshingUser, authUser?.spotifyAccessToken, refreshUser]);

  const fetchFriends = useCallback(async () => {
    if (!user || !authUser) return;

    try {
      console.log('Fetching friends for user:', user.username);
      const friendsRef = collection(db, 'friends');
      const friendsQuery = query(
        friendsRef,
        where('status', '==', 'accepted'),
        where('participantIds', 'array-contains', authUser.uid)
      );

      const snapshot = await getDocs(friendsQuery);
      const friendsList = snapshot.docs.map(doc => {
        const data = doc.data();
        // Find the other participant's UID
        const otherUid = data.participantIds.find((id: string) => id !== authUser.uid);
        return {
          uid: otherUid,
          username: data.participants?.find((p: string) => p !== user.username) || 'Unknown',
          status: data.status
        };
      });

      console.log('Found friends:', friendsList);
      setFriends(friendsList);
    } catch (error) {
      console.error('Error fetching friends:', error);
    }
  }, [user, authUser]);

  // Listen for user updates from other parts of the app
  useEffect(() => {
    const handleUserUpdate = () => {
      if (authUser) {
        refreshUser();
      }
    };

    window.addEventListener('userUpdated', handleUserUpdate);
    return () => window.removeEventListener('userUpdated', handleUserUpdate);
  }, [refreshUser]); // Remove authUser dependency to prevent loops

  useEffect(() => {
    const spotifySuccess = searchParams.get('spotify_success');
    const spotifyError = searchParams.get('spotify_error');
    
    // Create a unique key for this set of parameters
    const paramKey = `${spotifySuccess || ''}-${spotifyError || ''}`;
    
    if (spotifySuccess && !processedParams.current.has(paramKey)) {
      processedParams.current.add(paramKey);
      setSpotifyMessage('Spotify account connected successfully!');
      setTimeout(() => setSpotifyMessage(null), 5000);
      // Refresh user data only if we have a user and haven't already processed this success
      if (authUser?.uid) {
        fetchUserData(authUser.uid);
        // Clear the URL parameters to prevent re-processing
        const url = new URL(window.location.href);
        url.searchParams.delete('spotify_success');
        window.history.replaceState({}, '', url.toString());
      }
    } else if (spotifyError && !processedParams.current.has(paramKey)) {
      processedParams.current.add(paramKey);
      setSpotifyMessage('Failed to connect Spotify account. Please try again.');
      setTimeout(() => setSpotifyMessage(null), 5000);
      // Clear the URL parameters
      const url = new URL(window.location.href);
      url.searchParams.delete('spotify_error');
      window.history.replaceState({}, '', url.toString());
    }
  }, [searchParams, authUser?.uid, fetchUserData]); // Use searchParams instead of individual gets

  useEffect(() => {
    if (user?.username && authUser?.uid) {
      fetchFriends();
    }
  }, [user?.username, authUser?.uid, fetchFriends]); // Add fetchFriends to dependencies

  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      setError(null);
      
      if (!authUser?.uid) {
        setIsLoading(false);
        return;
      }

      try {
        if (viewMode === 'reviews') {
          // Fetch user's reviews by UID
          const reviewsResponse = await fetch('/api/reviews?uid=' + authUser.uid);
          if (!reviewsResponse.ok) {
            const errorData = await reviewsResponse.json();
            throw new Error(errorData.details || 'Failed to fetch reviews');
          }
          const reviewsData = await reviewsResponse.json();
          setReviews(reviewsData);
        }
        // Covers are now handled by useCovers hook - no need to fetch here
      } catch (error) {
        console.error('Error fetching data:', error);
        setError(error instanceof Error ? error.message : 'Failed to load data');
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [authUser?.uid, viewMode]);

  const handleSearch = async (query: string) => {
    setSearchQuery(query);
    if (!query) {
      setSearchResults([]);
      return;
    }

    setIsSearching(true);
    try {
      console.log('🔍 Searching for users with query:', query);
      const response = await fetch(`/api/friends?search=${query}`);
      console.log('🔍 Search response status:', response.status);
      
      if (response.ok) {
        const data = await response.json();
        console.log('🔍 Raw search results:', data);
        
        const filteredResults = data.filter((u: User) => u.uid !== authUser?.uid);
        console.log('🔍 Filtered search results:', filteredResults);
        
        setSearchResults(filteredResults);
      } else {
        const errorData = await response.json();
        console.error('🔍 Search error response:', errorData);
      }
    } catch (error) {
      console.error('🔍 Error searching users:', error);
    } finally {
      setIsSearching(false);
    }
  };

  const sendFriendRequest = async (recipientUsername: string) => {
    if (!authUser) return;

    // Prevent multiple requests to the same user
    if (sendingRequestTo === recipientUsername) return;

    setSendingRequestTo(recipientUsername);
    setFriendRequestMessage(null);

    try {
      console.log('Sending friend request to:', recipientUsername);
      
      // First, get recipient's UID by querying users collection
      const usersRef = collection(db, 'users');
      const recipientQuery = query(usersRef, where('username', '==', recipientUsername));
      const recipientSnapshot = await getDocs(recipientQuery);
      
      if (recipientSnapshot.empty) {
        setFriendRequestMessage(`User ${recipientUsername} not found`);
        return;
      }
      
      const recipientUid = recipientSnapshot.docs[0].id;

      // Check if friendship already exists
      const friendsRef = collection(db, 'friends');
      const existingQuery = query(
        friendsRef,
        where('participantIds', 'array-contains', authUser.uid)
      );
      
      const existingSnapshot = await getDocs(existingQuery);
      const existingFriendship = existingSnapshot.docs.find(doc => {
        const data = doc.data();
        return data.participantIds.includes(recipientUid);
      });

      if (existingFriendship) {
        setFriendRequestMessage(`You're already friends with ${recipientUsername} or have a pending request`);
        return;
      }

      // Create friend request
      const friendshipData = {
        participantIds: [authUser.uid, recipientUid],
        participants: [authUser.username, recipientUsername],
        status: 'pending',
        requestedBy: authUser.uid,
        createdAt: new Date()
      };

      const docRef = await addDoc(friendsRef, friendshipData);

      // Create notification for recipient
      await addDoc(collection(db, 'notifications'), {
        type: 'friend_request',
        recipientId: recipientUid,
        recipient: recipientUsername,
        senderId: authUser.uid,
        sender: authUser.username,
        friendshipId: docRef.id,
        message: `${authUser.username} sent you a friend request`,
        status: 'unread',
        createdAt: new Date()
      });

      // Show success message
      setFriendRequestMessage(`Friend request sent to ${recipientUsername}!`);
      // Close modal after a delay
      setTimeout(() => {
        setIsSearchOpen(false);
        setSearchQuery('');
        setSearchResults([]);
        setFriendRequestMessage(null);
      }, 2000);

    } catch (error) {
      console.error('Error sending friend request:', error);
      if (error instanceof Error && error.message.includes('Missing or insufficient permissions')) {
        setFriendRequestMessage('Authentication error - please try refreshing the page');
      } else {
        setFriendRequestMessage('Network error - please try again');
      }
    } finally {
      setSendingRequestTo(null);
    }
  };

  const handleSpotifyConnect = () => {
    if (!authUser || spotifyStatus === 'connecting') return; // Prevent multiple connections
    setSpotifyStatus('connecting');
    window.location.href = `/api/spotify/auth?username=${authUser.username}&uid=${authUser.uid}`;
  };

  const handleSpotifyDisconnect = async () => {
    if (!authUser || spotifyStatus === 'disconnecting') return; // Prevent multiple disconnections
    
    setSpotifyStatus('disconnecting');
    try {
      const response = await fetch('/api/spotify/disconnect', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ uid: authUser.uid })
      });

      if (response.ok) {
        setSpotifyMessage('Spotify account disconnected successfully!');
        setTimeout(() => setSpotifyMessage(null), 5000);
        // Refresh user data
        await fetchUserData(authUser.uid);
      } else {
        throw new Error('Failed to disconnect');
      }
    } catch (error) {
      console.error('Error disconnecting Spotify:', error);
      setSpotifyMessage('Failed to disconnect Spotify account. Please try again.');
      setTimeout(() => setSpotifyMessage(null), 5000);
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

  const handleCoverDelete = async (coverId: string) => {
    if (!authUser) return;
    try {
      await deleteCover({ coverId, uid: authUser.uid });
    } catch (error) {
      console.error('Error deleting cover:', error);
    }
  };

  const handleCoverUpdate = async (coverId: string, newDescription: string) => {
    if (!authUser) return;
    try {
      await updateCover({ coverId, description: newDescription, uid: authUser.uid });
    } catch (error) {
      console.error('Error updating cover:', error);
    }
  };

  const handleReviewDelete = async (reviewId: string) => {
    if (!authUser) return;
    
    try {
      const response = await fetch(`/api/reviews?id=${reviewId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${authUser.uid}`
        }
      });

      if (response.ok) {
        setReviews(prev => prev.filter(review => review.id !== reviewId));
      }
    } catch (error) {
      console.error('Error deleting review:', error);
    }
  };

  const handleReviewUpdate = async (reviewId: string, newRating: number, newComment: string) => {
    if (!authUser) return;
    
    try {
      const response = await fetch(`/api/reviews?id=${reviewId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authUser.uid}`
        },
        body: JSON.stringify({ 
          uid: authUser.uid,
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

  // PLAYBACK FUNCTIONS - Moved earlier to avoid hoisting issues
  
  const getTotalDuration = () => {
    return selectedTrack?.preview_url ? 30 : (selectedTrack?.duration_ms ? selectedTrack.duration_ms / 1000 : 180);
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // COPIED EXACT LOGIC FROM COVERCARD - shouldShowPause function
  const shouldShowPause = () => {
    // Must have playing state and current track
    if (!isPlaying || !currentState || typeof currentState !== 'object' || !('track_window' in currentState)) {
      return false;
    }

    const trackWindow = currentState.track_window as { current_track?: { id: string } };
    if (!trackWindow?.current_track) {
      return false;
    }

    // Check if this is the right track
    const currentTrackId = trackWindow.current_track.id;
    const isRightTrack = currentTrackId === selectedTrack?.id;
    
    if (!isRightTrack) {
      return false;
    }

    // If there's a current clip playing, it must match this profile page's clip
    if (currentClip && audioClip) {
      const clipsMatch = (
        currentClip.startTime === audioClip.startTime &&
        currentClip.endTime === audioClip.endTime
      );
      
      // Debug logging for clip matching
      console.log('🎯 Profile clip matching check:', {
        trackId: selectedTrack?.id,
        currentClip: currentClip,
        audioClip: audioClip,
        clipsMatch
      });
      
      return clipsMatch;
    }

    // If no clips involved, just check track match
    return !currentClip && !audioClip;
  };

  // COPIED EXACT LOGIC FROM COVERCARD - getPlaybackProgress function
  const getPlaybackProgress = () => {
    if (!shouldShowPause() || !audioClip) return 0;
    
    const currentSeconds = position / 1000;
    const clipProgress = (currentSeconds - audioClip.startTime) / audioClip.duration;
    const progressPercent = Math.max(0, Math.min(100, clipProgress * 100));
    
    // Debug logging (remove in production)
    if (currentSeconds > 0) {
      console.log('🎯 Profile progress calculation:', {
        trackId: selectedTrack?.id,
        currentSeconds: currentSeconds.toFixed(2),
        startTime: audioClip.startTime,
        duration: audioClip.duration,
        clipProgress: clipProgress.toFixed(3),
        progressPercent: progressPercent.toFixed(1) + '%'
      });
    }
    
    return progressPercent;
  };

  // COPIED EXACT LOGIC FROM COVERCARD - Enhanced playback logic
  const togglePlayback = async () => {
    if (!audioClip || !user?.spotifyAccessToken) {
      console.log('❌ Profile: Missing requirements:', {
        hasAudioClip: !!audioClip,
        hasToken: !!user?.spotifyAccessToken
      });
      return;
    }

    // Check if player is fully ready
    if (!isFullyReady) {
      console.log('⚠️ Profile: Player not fully ready, current state:', {
        isReady,
        isFullyReady,
        connectionError,
        retryAttempts,
        playerInitialized
      });
      
      // If we haven't exceeded retry attempts, try again
      if (retryAttempts < maxRetryAttempts) {
        setRetryAttempts(prev => prev + 1);
      }
      return;
    }

    try {
      // If this specific track clip is playing, pause it
      if (shouldShowPause()) {
        console.log('⏸️ Profile: Pausing current clip');
        await pauseTrack();
      } else {
        // Otherwise, start playing this track's clip
        console.log('▶️ Profile: Starting playback for track:', selectedTrack?.id);
        const startTimeMs = audioClip.startTime * 1000;
        await playTrack(
          `spotify:track:${selectedTrack?.id}`, 
          startTimeMs,
          {
            ...audioClip,
            trackUri: `spotify:track:${selectedTrack?.id}`
          }
        );
      }
    } catch (error) {
      console.error('❌ Profile: Playback error:', error);
      // Reset retry attempts on error to allow retrying
      setRetryAttempts(0);
    }
  };

  // COPIED EXACT LOGIC FROM COVERCARD - Enhanced button state logic
  const getPlayButtonState = () => {
    if (!audioClip || !user?.spotifyAccessToken) {
      return { disabled: true, icon: 'disabled', title: 'Audio clip not available' };
    }
    
    if (!isFullyReady) {
      if (connectionError) {
        // Show specific error messages, but make them less scary
        if (connectionError.includes('reconnect') || connectionError.includes('authentication')) {
          return { disabled: true, icon: 'error', title: 'Please reconnect Spotify' };
        } else if (connectionError.includes('Premium')) {
          return { disabled: true, icon: 'error', title: 'Spotify Premium required' };
        } else if (connectionError.includes('not ready') || connectionError.includes('initializing')) {
          return { disabled: true, icon: 'loading', title: 'Player starting up...' };
        } else {
          return { disabled: true, icon: 'loading', title: 'Connecting to Spotify...' };
        }
      }
      if (retryAttempts >= maxRetryAttempts) {
        return { disabled: true, icon: 'error', title: 'Connection failed - try refreshing' };
      }
      return { disabled: true, icon: 'loading', title: 'Starting Spotify player...' };
    }
    
    if (shouldShowPause()) {
      return { disabled: false, icon: 'pause', title: 'Pause' };
    }
    
    return { disabled: false, icon: 'play', title: 'Play' };
  };

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      if (!file.type.startsWith('image/')) {
        alert('Please select an image file');
        return;
      }
      
      if (file.size > 10 * 1024 * 1024) {
        alert('File size must be less than 10MB');
        return;
      }

      setSelectedFile(file);
      
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
      
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
      
      if (imageRef.current) {
        imageRef.current.src = '';
        imageRef.current.onload = null;
      }
      
      const img = new Image();
      img.onload = () => {
        setImageNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
        
        const maxWidth = 320;
        const maxHeight = 400;
        const aspectRatio = img.naturalWidth / img.naturalHeight;
        
        let displayWidth, displayHeight;
        if (aspectRatio > maxWidth / maxHeight) {
          displayWidth = maxWidth;
          displayHeight = maxWidth / aspectRatio;
        } else {
          displayHeight = maxHeight;
          displayWidth = maxHeight * aspectRatio;
        }
        
        setImageDisplaySize({ width: displayWidth, height: displayHeight });
        
        const cropSize = Math.min(displayWidth, displayHeight) * 0.8;
        const cropX = (displayWidth - cropSize) / 2;
        const cropY = (displayHeight - cropSize) / 2;
        
        setCropArea({
          x: cropX,
          y: cropY,
          width: cropSize,
          height: cropSize
        });

        img.onload = null;
        img.src = '';
      };
      img.src = url;
    }
  };

  const handleCropMouseDown = (e: React.MouseEvent, handle: string) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (handle === 'move') {
      setIsDragging(true);
    } else {
      setIsResizing(true);
      setDragHandle(handle);
    }
    
    setDragStart({
      x: e.clientX,
      y: e.clientY,
      cropX: cropArea.x,
      cropY: cropArea.y,
      cropWidth: cropArea.width,
      cropHeight: cropArea.height
    });
  };

  const handleCropMouseMove = (e: React.MouseEvent) => {
    if (!isDragging && !isResizing) return;
    
    e.preventDefault();
    e.stopPropagation();
    
    const deltaX = e.clientX - dragStart.x;
    const deltaY = e.clientY - dragStart.y;
    
    if (isDragging) {
      const newX = Math.max(0, Math.min(imageDisplaySize.width - cropArea.width, dragStart.cropX + deltaX));
      const newY = Math.max(0, Math.min(imageDisplaySize.height - cropArea.height, dragStart.cropY + deltaY));
      
      setCropArea(prev => ({
        ...prev,
        x: newX,
        y: newY
      }));
    } else if (isResizing) {
      const newCrop = { ...cropArea };
      
      switch (dragHandle) {
        case 'nw':
          newCrop.x = Math.max(0, dragStart.cropX + deltaX);
          newCrop.y = Math.max(0, dragStart.cropY + deltaY);
          newCrop.width = dragStart.cropWidth - deltaX;
          newCrop.height = dragStart.cropHeight - deltaY;
          break;
        case 'ne':
          newCrop.y = Math.max(0, dragStart.cropY + deltaY);
          newCrop.width = dragStart.cropWidth + deltaX;
          newCrop.height = dragStart.cropHeight - deltaY;
          break;
        case 'sw':
          newCrop.x = Math.max(0, dragStart.cropX + deltaX);
          newCrop.width = dragStart.cropWidth - deltaX;
          newCrop.height = dragStart.cropHeight + deltaY;
          break;
        case 'se':
          newCrop.width = dragStart.cropWidth + deltaX;
          newCrop.height = dragStart.cropHeight + deltaY;
          break;
      }
      
      newCrop.width = Math.max(50, Math.min(imageDisplaySize.width - newCrop.x, newCrop.width));
      newCrop.height = Math.max(50, Math.min(imageDisplaySize.height - newCrop.y, newCrop.height));
      
      setCropArea(newCrop);
    }
  };

  const handleCropMouseUp = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    
    setIsDragging(false);
    setIsResizing(false);
    setDragHandle('');
  };

  const resetCrop = () => {
    const cropSize = Math.min(imageDisplaySize.width, imageDisplaySize.height) * 0.8;
    const cropX = (imageDisplaySize.width - cropSize) / 2;
    const cropY = (imageDisplaySize.height - cropSize) / 2;
    
    setCropArea({
      x: cropX,
      y: cropY,
      width: cropSize,
      height: cropSize
    });
  };

  const getEditedImageBlob = (): Promise<Blob | null> => {
    return new Promise((resolve) => {
      const canvas = canvasRef.current;
      const img = imageRef.current;
      
      if (!canvas || !img) {
        resolve(null);
        return;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }

      const scaleX = imageNaturalSize.width / imageDisplaySize.width;
      const scaleY = imageNaturalSize.height / imageDisplaySize.height;
      
      const sourceX = cropArea.x * scaleX;
      const sourceY = cropArea.y * scaleY;
      const sourceWidth = cropArea.width * scaleX;
      const sourceHeight = cropArea.height * scaleY;

      canvas.width = sourceWidth;
      canvas.height = sourceHeight;

      ctx.drawImage(
        img,
        sourceX, sourceY, sourceWidth, sourceHeight,
        0, 0, sourceWidth, sourceHeight
      );

      canvas.toBlob((blob) => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.width = 0;
        canvas.height = 0;
        resolve(blob);
      }, 'image/jpeg', 0.9);
    });
  };

  const handleSubmitCover = async () => {
    if (!selectedTrack || !selectedFile || !authUser) return;

    try {
      // Stop any playing music immediately when starting submission
      if (shouldShowPause()) {
        console.log('🛑 Stopping playback before cover submission');
        await pauseTrack();
      }

      const editedBlob = await getEditedImageBlob();
      const fileToUpload = editedBlob || selectedFile;

      const formData = new FormData();
      formData.append('file', fileToUpload);
      formData.append('uid', authUser.uid);
      formData.append('username', authUser.username);
      formData.append('trackId', selectedTrack.id);
      formData.append('trackName', selectedTrack.name);
      formData.append('artistName', selectedTrack.artists[0].name);
      formData.append('albumName', selectedTrack.album.name);
      formData.append('albumImage', selectedTrack.album.images[0]?.url || '');
      formData.append('releaseDate', selectedTrack.album.release_date);
      formData.append('description', coverDescription);
      formData.append('createdAt', new Date().toISOString());
      formData.append('audioClipStart', audioClip.startTime.toString());
      formData.append('audioClipEnd', audioClip.endTime.toString());
      formData.append('audioClipDuration', audioClip.duration.toString());
      formData.append('trackUri', selectedTrack.uri);

      await createCover(formData);

      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }

      resetCoverForm();
      setIsCreateCoverOpen(false);
      console.log('✅ Cover posted successfully, modal closed');
    } catch (error) {
      console.error('Error submitting cover:', error);
      alert('Failed to submit cover. Please try again.');
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
      // Clean up any pending playback timeout
      if (window.playbackTimeout) {
        clearTimeout(window.playbackTimeout);
        window.playbackTimeout = undefined;
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const resetCoverForm = () => {
    // Stop any playing music
    if (shouldShowPause()) {
      console.log('🛑 Stopping playback on cover form reset');
      pauseTrack();
    }

    // Clean up any pending playback timeout
    if (window.playbackTimeout) {
      clearTimeout(window.playbackTimeout);
      window.playbackTimeout = undefined;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setCreateStep('search');
    setSelectedTrack(null);
    setTrackSearchQuery('');
    setSelectedFile(null);
    setPreviewUrl(null);
    setCoverDescription('');
    setImageNaturalSize({ width: 0, height: 0 });
    setImageDisplaySize({ width: 0, height: 0 });
    setCropArea({ x: 0, y: 0, width: 0, height: 0 });
    setAudioClip({ startTime: 0, endTime: 15, duration: 15, trackUri: '' });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Stop playback when cover modal closes
  useEffect(() => {
    if (!isCreateCoverOpen && shouldShowPause()) {
      console.log('🛑 Modal closed, stopping playback');
      pauseTrack();
    }
    
    // Clean up any pending playback timeout when modal closes
    if (!isCreateCoverOpen && window.playbackTimeout) {
      clearTimeout(window.playbackTimeout);
      window.playbackTimeout = undefined;
    }
  }, [isCreateCoverOpen, shouldShowPause, pauseTrack]);

  // Get Spotify access token for search
  useEffect(() => {
    // Remove client-side Spotify token fetching - this should be handled server-side
    // Client-side code cannot access SPOTIFY_CLIENT_SECRET for security reasons
    // Use your API endpoints instead for Spotify search functionality
  }, []);

  // Search tracks when query changes
  useEffect(() => {
    const searchTracks = async () => {
      if (!debouncedTrackQuery || !authUser) {
        setTrackSearchResults([]);
        return;
      }
      
      try {
        const response = await fetch(`/api/spotify/search?q=${encodeURIComponent(debouncedTrackQuery)}`, {
          headers: {
            'Authorization': `Bearer ${authUser.uid}`
          }
        });
        if (!response.ok) {
          throw new Error('Failed to search tracks');
        }
        
        const data = await response.json();
        setTrackSearchResults(data.tracks?.items || []);
      } catch (error) {
        console.error('Error searching tracks:', error);
        setTrackSearchResults([]);
      }
    };

    searchTracks();
  }, [debouncedTrackQuery, authUser]);

  // Initialize audio clip when track is selected
  useEffect(() => {
    if (selectedTrack) {
      const durationSeconds = selectedTrack.duration_ms / 1000;
      const clipDuration = Math.min(15, durationSeconds);
      setAudioClip({ startTime: 0, endTime: clipDuration, duration: clipDuration, trackUri: selectedTrack.uri });
    }
  }, [selectedTrack]);

  // Add global mouse event listeners for better drag handling
  useEffect(() => {
    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (!isDragging && !isResizing) return;
      
      e.preventDefault();
      e.stopPropagation();
      
      const deltaX = e.clientX - dragStart.x;
      const deltaY = e.clientY - dragStart.y;
      
      if (isDragging) {
        const newX = Math.max(0, Math.min(imageDisplaySize.width - cropArea.width, dragStart.cropX + deltaX));
        const newY = Math.max(0, Math.min(imageDisplaySize.height - cropArea.height, dragStart.cropY + deltaY));
        
        setCropArea(prev => ({
          ...prev,
          x: newX,
          y: newY
        }));
      } else if (isResizing) {
        const newCrop = { ...cropArea };
        
        switch (dragHandle) {
          case 'nw':
            newCrop.x = Math.max(0, dragStart.cropX + deltaX);
            newCrop.y = Math.max(0, dragStart.cropY + deltaY);
            newCrop.width = dragStart.cropWidth - deltaX;
            newCrop.height = dragStart.cropHeight - deltaY;
            break;
          case 'ne':
            newCrop.y = Math.max(0, dragStart.cropY + deltaY);
            newCrop.width = dragStart.cropWidth + deltaX;
            newCrop.height = dragStart.cropHeight - deltaY;
            break;
          case 'sw':
            newCrop.x = Math.max(0, dragStart.cropX + deltaX);
            newCrop.width = dragStart.cropWidth - deltaX;
            newCrop.height = dragStart.cropHeight + deltaY;
            break;
          case 'se':
            newCrop.width = dragStart.cropWidth + deltaX;
            newCrop.height = dragStart.cropHeight + deltaY;
            break;
        }
        
        newCrop.width = Math.max(50, Math.min(imageDisplaySize.width - newCrop.x, newCrop.width));
        newCrop.height = Math.max(50, Math.min(imageDisplaySize.height - newCrop.y, newCrop.height));
        
        setCropArea(newCrop);
      }
    };

    const handleGlobalMouseUp = (e: MouseEvent) => {
      if (isDragging || isResizing) {
        e.preventDefault();
        e.stopPropagation();
        
        setIsDragging(false);
        setIsResizing(false);
        setDragHandle('');
      }
    };

    if (isDragging || isResizing) {
      document.addEventListener('mousemove', handleGlobalMouseMove);
      document.addEventListener('mouseup', handleGlobalMouseUp);
    }

    return () => {
      document.removeEventListener('mousemove', handleGlobalMouseMove);
      document.removeEventListener('mouseup', handleGlobalMouseUp);
    };
  }, [isDragging, isResizing, dragStart, cropArea, imageDisplaySize, dragHandle]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, []);

  // Show loading state while user data is being fetched or refreshed
  if (!user || isRefreshingUser) {
    return (
      <div className="min-h-screen bg-zinc-900 text-zinc-300 selection:bg-white/20 selection:text-white">
        <div className="max-w-6xl mx-auto px-4 py-16">
          <div className="text-center">
            <div className="text-zinc-500">loading profile...</div>
          </div>
        </div>
      </div>
    );
  }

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
          
          {viewMode === 'covers' && (
            <button
              onClick={() => setIsCreateCoverOpen(true)}
              className="flex items-center space-x-2 px-4 py-2 bg-white/5 hover:bg-white/10 rounded-lg text-white text-sm transition-all duration-200 hover:scale-105"
            >
              <PlusIcon className="w-4 h-4" />
              <span>create cover</span>
            </button>
          )}
          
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
                <button
                  onClick={() => setIsCreateCoverOpen(true)}
                  className="mt-4 px-6 py-2 bg-white/5 hover:bg-white/10 rounded-lg text-white text-sm transition-colors"
                >
                  create your first cover
                </button>
              </div>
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

      {/* Create Cover Modal */}
      <Transition appear show={isCreateCoverOpen} as={Fragment}>
        <Dialog as="div" className="relative z-50" onClose={() => {
          resetCoverForm();
          setIsCreateCoverOpen(false);
        }}>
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
                    <Dialog.Title className="text-lg font-light text-white mb-6 flex items-center space-x-3">
                      <PhotoIcon className="w-6 h-6" />
                      <span>Create Cover</span>
                    </Dialog.Title>

                    {/* Step 1: Search for Track */}
                    {createStep === 'search' && (
                      <div className="space-y-4">
                        <div className="relative">
                          <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-zinc-600" />
                          <input
                            type="text"
                            value={trackSearchQuery}
                            onChange={(e) => setTrackSearchQuery(e.target.value)}
                            placeholder="search for a song..."
                            className="w-full pl-10 pr-4 py-3 bg-black/20 border border-zinc-800 rounded-xl text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-700"
                            autoFocus
                          />
                        </div>

                        {trackSearchResults.length > 0 && (
                          <div className="space-y-2 max-h-64 overflow-y-auto">
                            {trackSearchResults.map((track) => (
                              <button
                                key={track.id}
                                onClick={() => {
                                  setSelectedTrack(track);
                                  setCreateStep('audio');
                                }}
                                className="w-full flex items-center space-x-3 p-3 hover:bg-black/20 rounded-xl transition-colors text-left"
                              >
                                <img
                                  src={track.album.images[0]?.url}
                                  alt=""
                                  className="w-10 h-10 object-cover rounded-lg"
                                />
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-medium truncate text-white">{track.name}</p>
                                  <p className="text-xs text-zinc-500 truncate">{track.artists[0].name}</p>
                                </div>
                              </button>
                            ))}
                          </div>
                        )}

                        {trackSearchQuery && trackSearchResults.length === 0 && debouncedTrackQuery && (
                          <div className="text-center py-4">
                            <p className="text-zinc-500 text-sm">no songs found</p>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Step 2: Select Audio Clip */}
                    {createStep === 'audio' && selectedTrack && (
                      <div className="space-y-6">
                        {/* Song info */}
                        <div className="flex items-center space-x-3">
                          <img
                            src={selectedTrack.album.images[0]?.url}
                            alt=""
                            className="w-12 h-12 object-cover rounded-lg"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="font-medium truncate text-white">{selectedTrack.name}</p>
                            <p className="text-sm text-zinc-500 truncate">{selectedTrack.artists[0].name}</p>
                          </div>
                        </div>

                        {!user?.spotifyAccessToken ? (
                          <div className="space-y-4">
                            {/* Show message about Spotify for playback */}
                            <div className="text-center py-4 space-y-3">
                              <MusicalNoteIcon className="w-8 h-8 text-zinc-600 mx-auto" />
                              <div>
                                <p className="text-sm text-zinc-400 mb-2">
                                  Connect Spotify to hear playback
                                </p>
                                <button
                                  onClick={() => {
                                    setIsCreateCoverOpen(false);
                                    setIsSpotifyModalOpen(true);
                                  }}
                                  className="px-3 py-1 bg-green-500/20 hover:bg-green-500/30 border border-green-500/30 rounded-lg text-green-400 text-xs transition-colors"
                                >
                                  Connect Spotify
                                </button>
                              </div>
                            </div>

                            {/* Still show timeline interface for clip selection */}
                            <div className="space-y-4">
                              {/* Disabled play button */}
                              <div className="flex justify-center">
                                <div className="relative">
                                  <button
                                    disabled={true}
                                    className="p-4 rounded-full transition-all duration-200 backdrop-blur-sm bg-zinc-600 text-zinc-400 cursor-not-allowed"
                                    title="Connect Spotify to hear playback"
                                  >
                                    <PlayIcon className="w-8 h-8" />
                                  </button>
                                </div>
                              </div>

                              {/* Time display */}
                              <div className="text-center">
                                <div className="text-lg font-mono text-green-400 mb-1">
                                  {formatTime(audioClip.startTime)} - {formatTime(audioClip.endTime)}
                                </div>
                                <div className="text-xs text-zinc-500">15 second clip</div>
                              </div>

                              {/* Timeline slider - still functional */}
                              <div className="space-y-2">
                                <input
                                  type="range"
                                  min="0"
                                  max={Math.max(0, getTotalDuration() - 15)}
                                  step="0.1"
                                  value={audioClip.startTime}
                                  onChange={(e) => {
                                    const startTime = parseFloat(e.target.value);
                                    const endTime = Math.min(getTotalDuration(), startTime + 15);
                                    setAudioClip({ startTime, endTime, duration: 15, trackUri: selectedTrack?.uri || '' });
                                  }}
                                  className="w-full"
                                  aria-label="Select audio clip start time"
                                />
                                <div className="flex justify-between text-xs text-zinc-500">
                                  <span>0:00</span>
                                  <span>{formatTime(getTotalDuration())}</span>
                                </div>
                              </div>

                              <div className="flex space-x-3">
                                <button
                                  onClick={() => setCreateStep('search')}
                                  className="flex-1 px-4 py-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-white text-sm transition-colors"
                                >
                                  back
                                </button>
                                <button
                                  onClick={() => setCreateStep('image')}
                                  className="flex-1 px-4 py-2 bg-white text-black rounded-lg text-sm font-medium hover:bg-zinc-200 transition-colors"
                                >
                                  next
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-4">
                            {/* COPIED EXACT PLAY BUTTON DESIGN FROM COVERCARD */}
                            <div className="flex justify-center">
                              <div className="relative">
                                <button
                                  onClick={togglePlayback}
                                  disabled={getPlayButtonState().disabled}
                                  className={`p-4 rounded-full transition-all duration-200 backdrop-blur-sm ${
                                    getPlayButtonState().disabled
                                      ? 'bg-zinc-600 text-zinc-400 cursor-not-allowed' 
                                      : 'bg-black/70 hover:bg-black/80 text-white hover:scale-105'
                                  }`}
                                  aria-label={getPlayButtonState().title}
                                  title={getPlayButtonState().title}
                                >
                                  {getPlayButtonState().icon === 'loading' ? (
                                    <div className="w-8 h-8 border-2 border-zinc-400 border-t-white rounded-full animate-spin" />
                                  ) : getPlayButtonState().icon === 'error' ? (
                                    <XMarkIcon className="w-8 h-8" />
                                  ) : getPlayButtonState().icon === 'pause' ? (
                                    <PauseIcon className="w-8 h-8" />
                                  ) : (
                                    <PlayIcon className="w-8 h-8" />
                                  )}
                                </button>
                              </div>
                            </div>

                            {/* COPIED EXACT STATUS DISPLAY FROM COVERCARD */}
                            {audioClip && user?.spotifyAccessToken && (
                              <div className="space-y-2">
                                {!isFullyReady && (
                                  <div className="bg-black/80 rounded px-2 py-1 text-xs text-center backdrop-blur-sm">
                                    {connectionError ? (
                                      connectionError.includes('reconnect') || connectionError.includes('authentication') ? (
                                        <span className="text-yellow-400">Please reconnect Spotify</span>
                                      ) : connectionError.includes('Premium') ? (
                                        <span className="text-red-400">Spotify Premium required</span>
                                      ) : connectionError.includes('not ready') || connectionError.includes('initializing') ? (
                                        <span className="text-blue-400">Player starting up...</span>
                                      ) : (
                                        <span className="text-blue-400">Connecting to Spotify...</span>
                                      )
                                    ) : retryAttempts >= maxRetryAttempts ? (
                                      <span className="text-red-400">Connection failed - refresh page</span>
                                    ) : (
                                      <span className="text-blue-400">Starting Spotify player...</span>
                                    )}
                                  </div>
                                )}
                                
                                {/* COPIED EXACT PROGRESS BAR FROM COVERCARD */}
                                {shouldShowPause() && audioClip && (
                                  <div className="h-1 bg-black/30 rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-green-500 transition-all duration-300 ease-out"
                                      style={{ width: `${getPlaybackProgress()}%` }}
                                    />
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Time display */}
                            <div className="text-center">
                              <div className="text-lg font-mono text-green-400 mb-1">
                                {formatTime(audioClip.startTime)} - {formatTime(audioClip.endTime)}
                              </div>
                              <div className="text-xs text-zinc-500">15 second clip</div>
                            </div>

                            {/* Timeline slider */}
                            <div className="space-y-2">
                              <input
                                type="range"
                                min="0"
                                max={Math.max(0, getTotalDuration() - 15)}
                                step="0.1"
                                value={audioClip.startTime}
                                onChange={(e) => {
                                  const startTime = parseFloat(e.target.value);
                                  const endTime = Math.min(getTotalDuration(), startTime + 15);
                                  setAudioClip({ startTime, endTime, duration: 15, trackUri: selectedTrack?.uri || '' });
                                }}
                                onInput={(e) => {
                                  // Real-time playback during drag
                                  const currentStartTime = parseFloat((e.target as HTMLInputElement).value);
                                  const currentEndTime = Math.min(getTotalDuration(), currentStartTime + 15);
                                  const currentClip = {
                                    startTime: currentStartTime,
                                    endTime: currentEndTime,
                                    duration: 15,
                                    trackUri: selectedTrack?.uri || ''
                                  };
                                  
                                  if (user?.spotifyAccessToken && selectedTrack && !selectedTrack.preview_url) {
                                    // Clear any pending timeout
                                    clearTimeout(window.playbackTimeout);
                                    
                                    // Stop current playback immediately and start from new position
                                    window.playbackTimeout = setTimeout(async () => {
                                      try {
                                        // First pause any current playback
                                        if (shouldShowPause()) {
                                          await pauseTrack();
                                          // Small delay to ensure pause is processed
                                          await new Promise(resolve => setTimeout(resolve, 50));
                                        }
                                        
                                        // Then start from the new position
                                        await playTrack(`spotify:track:${selectedTrack.id}`, currentStartTime * 1000, currentClip);
                                      } catch (error) {
                                        console.error('Error during timeline scrub:', error);
                                      }
                                    }, 150); // Slightly longer delay to ensure smooth scrubbing
                                  }
                                }}
                                onMouseUp={(e) => {
                                  // Final playback position when drag ends
                                  const currentStartTime = parseFloat((e.target as HTMLInputElement).value);
                                  const currentEndTime = Math.min(getTotalDuration(), currentStartTime + 15);
                                  const currentClip = {
                                    startTime: currentStartTime,
                                    endTime: currentEndTime,
                                    duration: 15,
                                    trackUri: selectedTrack?.uri || ''
                                  };
                                  
                                  if (user?.spotifyAccessToken && selectedTrack && !selectedTrack.preview_url) {
                                    // Clear any pending timeout from onInput
                                    clearTimeout(window.playbackTimeout);
                                    
                                    // Immediately set final position
                                    (async () => {
                                      try {
                                        // Stop current playback if playing
                                        if (shouldShowPause()) {
                                          await pauseTrack();
                                          // Brief delay to ensure pause is processed
                                          await new Promise(resolve => setTimeout(resolve, 50));
                                        }
                                        
                                        // Start from the final position
                                        await playTrack(`spotify:track:${selectedTrack.id}`, currentStartTime * 1000, currentClip);
                                      } catch (error) {
                                        console.error('Error setting final timeline position:', error);
                                      }
                                    })();
                                  }
                                }}
                                className="w-full"
                                aria-label="Select audio clip start time"
                              />
                              <div className="flex justify-between text-xs text-zinc-500">
                                <span>0:00</span>
                                <span>{formatTime(getTotalDuration())}</span>
                              </div>
                            </div>

                            <div className="flex space-x-3">
                              <button
                                onClick={() => setCreateStep('search')}
                                className="flex-1 px-4 py-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-white text-sm transition-colors"
                              >
                                back
                              </button>
                              <button
                                onClick={() => setCreateStep('image')}
                                className="flex-1 px-4 py-2 bg-white text-black rounded-lg text-sm font-medium hover:bg-zinc-200 transition-colors"
                              >
                                next
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Step 3: Upload and Crop Image */}
                    {createStep === 'image' && selectedTrack && (
                      <div className="space-y-4">
                        {/* Song info */}
                        <div className="flex items-center space-x-3">
                          <img
                            src={selectedTrack.album.images[0]?.url}
                            alt=""
                            className="w-10 h-10 object-cover rounded-lg"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="font-medium truncate text-white text-sm">{selectedTrack.name}</p>
                            <p className="text-xs text-zinc-500 truncate">{selectedTrack.artists[0].name}</p>
                          </div>
                        </div>

                        {!previewUrl ? (
                          <div className="space-y-6">
                            {/* Simple album cover preview */}
                            <div className="flex items-center justify-center mb-6">
                              <div className="w-32 h-32 bg-black/20 rounded-lg flex items-center justify-center border border-zinc-700">
                                <img
                                  src={selectedTrack.album.images[0]?.url}
                                  alt=""
                                  className="w-full h-full object-cover rounded-lg opacity-50"
                                />
                                <div className="absolute">
                                  <PhotoIcon className="w-8 h-8 text-zinc-500" />
                                </div>
                              </div>
                            </div>

                            {/* Simple upload area */}
                            <div 
                              onClick={() => fileInputRef.current?.click()}
                              onDragOver={(e) => {
                                e.preventDefault();
                                e.currentTarget.classList.add('border-zinc-400');
                              }}
                              onDragLeave={(e) => {
                                e.currentTarget.classList.remove('border-zinc-400');
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                e.currentTarget.classList.remove('border-zinc-400');
                                const files = e.dataTransfer.files;
                                if (files.length > 0) {
                                  const file = files[0];
                                  if (file.type.startsWith('image/')) {
                                    if (file.size > 10 * 1024 * 1024) {
                                      alert('File size must be less than 10MB');
                                      return;
                                    }

                                    setSelectedFile(file);
                                    
                                    if (previewUrl) {
                                      URL.revokeObjectURL(previewUrl);
                                    }
                                    
                                    const url = URL.createObjectURL(file);
                                    setPreviewUrl(url);
                                    
                                    if (imageRef.current) {
                                      imageRef.current.src = '';
                                      imageRef.current.onload = null;
                                    }
                                    
                                    const img = new Image();
                                    img.onload = () => {
                                      setImageNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
                                      
                                      const maxWidth = 320;
                                      const maxHeight = 400;
                                      const aspectRatio = img.naturalWidth / img.naturalHeight;
                                      
                                      let displayWidth, displayHeight;
                                      if (aspectRatio > maxWidth / maxHeight) {
                                        displayWidth = maxWidth;
                                        displayHeight = maxWidth / aspectRatio;
                                      } else {
                                        displayHeight = maxHeight;
                                        displayWidth = maxHeight * aspectRatio;
                                      }
                                      
                                      setImageDisplaySize({ width: displayWidth, height: displayHeight });
                                      
                                      const cropSize = Math.min(displayWidth, displayHeight) * 0.8;
                                      const cropX = (displayWidth - cropSize) / 2;
                                      const cropY = (displayHeight - cropSize) / 2;
                                      
                                      setCropArea({
                                        x: cropX,
                                        y: cropY,
                                        width: cropSize,
                                        height: cropSize
                                      });

                                      img.onload = null;
                                      img.src = '';
                                    };
                                    img.src = url;
                                  }
                                }
                              }}
                              className="w-full bg-black/20 border-2 border-dashed border-zinc-600 rounded-lg p-12 cursor-pointer hover:border-zinc-400 transition-colors"
                            >
                              <div className="text-center">
                                <PhotoIcon className="w-12 h-12 text-zinc-500 mx-auto mb-4" />
                                <p className="text-zinc-400 text-sm">choose image</p>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-4">
                            {/* Simple image preview */}
                            <div className="bg-black/20 rounded-lg p-4">
                              <div 
                                ref={containerRef}
                                className="relative mx-auto bg-black/40 rounded-lg overflow-hidden"
                                style={{
                                  width: imageDisplaySize.width,
                                  height: imageDisplaySize.height
                                }}
                                onMouseMove={handleCropMouseMove}
                                onMouseUp={handleCropMouseUp}
                                onMouseLeave={handleCropMouseUp}
                              >
                                <img
                                  ref={imageRef}
                                  src={previewUrl}
                                  alt=""
                                  className="w-full h-full object-contain pointer-events-none"
                                  draggable={false}
                                />
                                
                                {/* Crop overlay */}
                                <div className="absolute inset-0">
                                  <div 
                                    className="absolute inset-0 bg-black/60"
                                    style={{
                                      clipPath: `polygon(0 0, 0 100%, ${cropArea.x}px 100%, ${cropArea.x}px ${cropArea.y}px, ${cropArea.x + cropArea.width}px ${cropArea.y}px, ${cropArea.x + cropArea.width}px ${cropArea.y + cropArea.height}px, ${cropArea.x}px ${cropArea.y + cropArea.height}px, ${cropArea.x}px 100%, 100% 100%, 100% 0)`
                                    }}
                                  />
                                  
                                  <div
                                    className="absolute border-2 border-white cursor-move"
                                    style={{
                                      left: cropArea.x,
                                      top: cropArea.y,
                                      width: cropArea.width,
                                      height: cropArea.height
                                    }}
                                    onMouseDown={(e) => handleCropMouseDown(e, 'move')}
                                  >
                                    <div 
                                      className="absolute w-3 h-3 bg-white border border-black -top-1 -left-1 cursor-nw-resize"
                                      onMouseDown={(e) => handleCropMouseDown(e, 'nw')}
                                    />
                                    <div 
                                      className="absolute w-3 h-3 bg-white border border-black -top-1 -right-1 cursor-ne-resize"
                                      onMouseDown={(e) => handleCropMouseDown(e, 'ne')}
                                    />
                                    <div 
                                      className="absolute w-3 h-3 bg-white border border-black -bottom-1 -left-1 cursor-sw-resize"
                                      onMouseDown={(e) => handleCropMouseDown(e, 'sw')}
                                    />
                                    <div 
                                      className="absolute w-3 h-3 bg-white border border-black -bottom-1 -right-1 cursor-se-resize"
                                      onMouseDown={(e) => handleCropMouseDown(e, 'se')}
                                    />
                                  </div>
                                </div>
                                
                                <canvas ref={canvasRef} className="hidden" />
                              </div>
                            </div>
                            
                            {/* Simple controls */}
                            <div className="flex justify-end space-x-2">
                              <button
                                onClick={resetCrop}
                                className="px-3 py-1 bg-zinc-800 hover:bg-zinc-700 rounded text-sm text-zinc-300 transition-colors"
                              >
                                reset
                              </button>
                              <button
                                onClick={() => fileInputRef.current?.click()}
                                className="px-3 py-1 bg-zinc-800 hover:bg-zinc-700 rounded text-sm text-zinc-300 transition-colors"
                              >
                                change
                              </button>
                            </div>
                          </div>
                        )}
                        
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleFileSelect}
                          className="hidden"
                          aria-label="Upload cover image"
                        />

                        {/* Simple description */}
                        <div>
                          <textarea
                            value={coverDescription}
                            onChange={(e) => setCoverDescription(e.target.value)}
                            placeholder="description (optional)"
                            className="w-full h-16 bg-black/20 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-zinc-500 resize-none"
                            maxLength={280}
                          />
                        </div>

                        {/* Simple buttons */}
                        <div className="flex space-x-3">
                          <button
                            onClick={() => setCreateStep('audio')}
                            className="flex-1 px-4 py-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-white text-sm transition-colors"
                          >
                            back
                          </button>
                          <button
                            onClick={handleSubmitCover}
                            disabled={!selectedFile || isSubmittingCover}
                            className="flex-1 px-4 py-2 bg-white text-black rounded-lg text-sm font-medium hover:bg-zinc-200 transition-colors disabled:opacity-50"
                          >
                            {isSubmittingCover ? 'posting...' : 'post'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>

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
                      {friendRequestMessage && (
                        <div className={`text-center py-2 px-3 rounded-lg text-sm ${
                          friendRequestMessage.includes('sent') 
                            ? 'bg-green-900/20 text-green-400 border border-green-500/20' 
                            : 'bg-red-900/20 text-red-400 border border-red-500/20'
                        }`}>
                          {friendRequestMessage}
                        </div>
                      )}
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
                              disabled={sendingRequestTo === result.username}
                              className={`px-3 py-1 rounded-lg text-sm transition-colors ${
                                sendingRequestTo === result.username
                                  ? 'bg-zinc-600 text-zinc-400 cursor-not-allowed'
                                  : 'bg-white/5 hover:bg-white/10 text-white'
                              }`}
                            >
                              {sendingRequestTo === result.username ? 'sending...' : 'add friend'}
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

// Loading component for Suspense fallback
function ProfileLoading() {
  return (
    <div className="min-h-screen bg-zinc-900 pt-24 pb-16">
      <div className="max-w-4xl mx-auto px-4">
        <div className="animate-pulse">
          <div className="h-8 bg-zinc-700 rounded w-1/3 mb-6"></div>
          <div className="space-y-4">
            <div className="h-4 bg-zinc-700 rounded w-1/2"></div>
            <div className="h-4 bg-zinc-700 rounded w-1/4"></div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Wrapper component with Suspense boundary
export default function ProfilePage() {
  return (
    <Suspense fallback={<ProfileLoading />}>
      <Profile />
    </Suspense>
  );
} 