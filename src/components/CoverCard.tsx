'use client';

import { useState, useEffect } from 'react';
import { HeartIcon, UserCircleIcon, PlayIcon, PauseIcon, EllipsisVerticalIcon, PencilIcon, TrashIcon } from '@heroicons/react/24/solid';
import { HeartIcon as HeartOutlineIcon } from '@heroicons/react/24/outline';
import { Dialog, Transition } from '@headlessui/react';
import { Fragment } from 'react';
import { useRouter } from 'next/navigation';
import { doc, updateDoc, getDoc, arrayUnion, arrayRemove } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Cover } from '@/types';
import { useGlobalSpotifyPlayer } from '@/contexts/SpotifyPlayerContext';

interface CoverCardProps {
  cover: Cover;
  currentUsername: string;
  userSpotifyToken?: string;
  onDelete?: (coverId: string) => void;
  onUpdate?: (coverId: string, newDescription: string) => void;
}

interface CoverAuthorInfo {
  username: string;
  spotifyImage?: string;
}

export default function CoverCard({ cover, currentUsername, userSpotifyToken, onDelete, onUpdate }: CoverCardProps) {
  const router = useRouter();
  const [isLiked, setIsLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(cover.likes || 0);
  const [authorInfo, setAuthorInfo] = useState<CoverAuthorInfo>({ username: cover.username });
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [editDescription, setEditDescription] = useState(cover.description || '');
  const [isUpdating, setIsUpdating] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showActions, setShowActions] = useState(false);

  // Use the global player
  const {
    playTrack, 
    pauseTrack, 
    isReady, 
    connectionError,
    isPlaying,
    currentState,
    position,
    currentClip
  } = useGlobalSpotifyPlayer();

  // Check if this cover belongs to the current user
  const isOwnCover = cover.username === currentUsername;

  useEffect(() => {
    const fetchAuthorInfo = async () => {
      try {
        const response = await fetch(`/api/users/${cover.username}`);
        if (response.ok) {
          const userData = await response.json();
          setAuthorInfo({
            username: userData.username,
            spotifyImage: userData.spotifyImage
          });
        }
      } catch (error) {
        console.error('Error fetching author info:', error);
      }
    };

    fetchAuthorInfo();
  }, [cover.username]);

  useEffect(() => {
    const fetchCoverData = async () => {
      try {
        const coverDoc = await getDoc(doc(db, 'covers', cover.id));
        if (coverDoc.exists()) {
          const data = coverDoc.data();
          
          if (data.likes === undefined || data.likedBy === undefined) {
            await updateDoc(doc(db, 'covers', cover.id), {
              likes: 0,
              likedBy: []
            });
            setLikeCount(0);
            setIsLiked(false);
          } else {
            const likedByUsers = data.likedBy || [];
            setLikeCount(data.likes || 0);
            setIsLiked(likedByUsers.includes(currentUsername));
          }
        }
      } catch (error) {
        console.error('Error fetching cover data:', error);
        setLikeCount(0);
        setIsLiked(false);
      }
    };

    if (currentUsername) {
      fetchCoverData();
    }
  }, [cover.id, currentUsername]);

  // Simplified and more reliable synchronization logic
  const shouldShowPause = () => {
    // Must have playing state and current track
    if (!isPlaying || !currentState?.track_window?.current_track) {
      return false;
    }

    // Check if this is the right track
    const currentTrackId = currentState.track_window.current_track.id;
    const isRightTrack = currentTrackId === cover.trackId;
    
    if (!isRightTrack) {
      return false;
    }

    // If there's a current clip playing, it must match this cover's clip
    if (currentClip && cover.audioClip) {
      return (
        currentClip.startTime === cover.audioClip.startTime &&
        currentClip.endTime === cover.audioClip.endTime
      );
      }

    // If no clips involved, just check track match
    return !currentClip && !cover.audioClip;
  };

  const handleLike = async () => {
    if (!currentUsername) return;

    try {
      const coverRef = doc(db, 'covers', cover.id);
      
      if (isLiked) {
        await updateDoc(coverRef, {
          likedBy: arrayRemove(currentUsername),
          likes: Math.max(0, likeCount - 1)
        });
        setIsLiked(false);
        setLikeCount(prev => Math.max(0, prev - 1));
      } else {
        await updateDoc(coverRef, {
          likedBy: arrayUnion(currentUsername),
          likes: likeCount + 1
        });
        setIsLiked(true);
        setLikeCount(prev => prev + 1);
      }
    } catch (error) {
      console.error('Error toggling like:', error);
    }
  };

  const togglePlayback = async () => {
    if (!cover.audioClip || !userSpotifyToken) return;

    try {
      // If this specific cover clip is playing, pause it
      if (shouldShowPause()) {
      await pauseTrack();
    } else {
        // Otherwise, start playing this cover's clip
        const startTimeMs = cover.audioClip.startTime * 1000;
        await playTrack(
          `spotify:track:${cover.trackId}`, 
          startTimeMs,
          cover.audioClip
        );
      }
    } catch (error) {
      console.error('Playback error:', error);
    }
  };

  const getPlaybackProgress = () => {
    if (!shouldShowPause() || !cover.audioClip) return 0;
    
    const currentSeconds = position / 1000;
    const clipProgress = (currentSeconds - cover.audioClip.startTime) / cover.audioClip.duration;
    return Math.max(0, Math.min(100, clipProgress * 100));
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const handleEdit = async () => {
    if (!isOwnCover) return;
    
    setIsUpdating(true);
    try {
      const response = await fetch(`/api/covers?id=${cover.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          username: currentUsername,
          description: editDescription
        })
      });

      if (!response.ok) {
        throw new Error('Failed to update cover');
      }

      onUpdate?.(cover.id, editDescription);
      setIsEditModalOpen(false);
    } catch (error) {
      console.error('Error updating cover:', error);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDelete = async () => {
    if (!isOwnCover) return;
    
    setIsDeleting(true);
    try {
      const response = await fetch(`/api/covers?id=${cover.id}&username=${currentUsername}`, {
        method: 'DELETE'
      });

      if (!response.ok) {
        throw new Error('Failed to delete cover');
      }

      onDelete?.(cover.id);
      setIsDeleteModalOpen(false);
    } catch (error) {
      console.error('Error deleting cover:', error);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="p-4 bg-black/20 rounded-lg">
      {/* Author info at the top - only show if NOT your own cover */}
      {!isOwnCover && (
        <div className="flex items-center justify-between mb-4">
        <button
          onClick={() => router.push(`/profile/${authorInfo.username}`)}
          className="flex items-center space-x-3 hover:opacity-80 transition-opacity"
        >
          {authorInfo.spotifyImage ? (
            <img
              src={authorInfo.spotifyImage}
              alt={authorInfo.username}
              className="w-10 h-10 rounded-full object-cover"
            />
          ) : (
            <UserCircleIcon className="w-10 h-10 text-zinc-500" />
          )}
          <div className="text-left">
            <p className="text-sm font-medium text-white">{authorInfo.username}</p>
            <p className="text-xs text-zinc-500">
              {new Date(cover.createdAt).toLocaleDateString()}
            </p>
          </div>
        </button>
      </div>
      )}

      {/* Actions menu for own covers */}
      {isOwnCover && (
        <div className="flex justify-between items-center mb-4">
          <div className="text-xs text-zinc-500">
            {new Date(cover.createdAt).toLocaleDateString()}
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
      )}

      {/* Cover image with play button overlay */}
      <div className="relative mb-4">
        <img
          src={cover.imageUrl}
          alt={`Cover for ${cover.trackName}`}
          className="w-full object-cover rounded-lg cursor-pointer"
          onClick={cover.audioClip && userSpotifyToken ? togglePlayback : undefined}
        />
        
        {/* Play button overlay */}
        {cover.audioClip && userSpotifyToken && (
          <div className="absolute inset-0 flex items-center justify-center">
            <button
              onClick={togglePlayback}
              disabled={!isReady}
              className="p-4 bg-black/70 hover:bg-black/80 rounded-full transition-colors backdrop-blur-sm disabled:opacity-50"
              aria-label={shouldShowPause() ? 'Pause' : 'Play'}
            >
              {shouldShowPause() ? (
                <PauseIcon className="w-8 h-8 text-white" />
              ) : (
                <PlayIcon className="w-8 h-8 text-white" />
              )}
            </button>
          </div>
        )}
        
        {/* Progress bar for playing clips */}
        {shouldShowPause() && cover.audioClip && (
          <div className="absolute bottom-2 left-2 right-2">
            <div className="h-1 bg-black/30 rounded-full overflow-hidden">
              <div
                className="h-full bg-green-500 transition-all duration-300 ease-out"
                style={{ width: `${getPlaybackProgress()}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Song info */}
      <div className="mb-3">
        <div className="flex items-center justify-between mb-1">
          <h3 className="text-white font-medium text-sm truncate flex-1">{cover.trackName}</h3>
          <button
            onClick={() => window.open(`https://open.spotify.com/track/${cover.trackId}`, '_blank')}
            className="ml-2 text-zinc-400 hover:text-green-500 transition-colors flex-shrink-0"
            aria-label="Open in Spotify"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.84-.179-.84-.66 0-.36.24-.66.54-.78 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.242 1.021zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.42 1.56-.299.421-1.02.599-1.559.3z"/>
            </svg>
          </button>
        </div>
        <p className="text-zinc-400 text-xs truncate">{cover.artistName}</p>
      </div>

      {/* Description */}
      {cover.description && (
        <p className="text-zinc-300 text-sm mb-3 line-clamp-3">{cover.description}</p>
      )}

      {/* Actions */}
      <div className="flex items-center justify-between">
          <button
            onClick={handleLike}
          disabled={!currentUsername}
          className="flex items-center space-x-2 text-zinc-400 hover:text-white transition-colors disabled:opacity-50"
          >
            {isLiked ? (
              <HeartIcon className="w-5 h-5 text-red-500" />
            ) : (
              <HeartOutlineIcon className="w-5 h-5" />
            )}
          <span className="text-sm">{likeCount}</span>
          </button>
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
                      Edit Cover
                    </Dialog.Title>
                    
                    <div className="mb-4">
                      <label className="block text-sm text-zinc-400 mb-2">Description</label>
                      <textarea
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                        rows={3}
                        className="w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/20 resize-none"
                        placeholder="Add a description..."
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
                      Delete Cover
                    </Dialog.Title>
                    
                    <p className="text-zinc-400 mb-6">
                      Are you sure you want to delete this cover? This action cannot be undone.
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
    </div>
  );
} 