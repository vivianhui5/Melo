'use client';

import { useState, useEffect } from 'react';
import { HeartIcon, UserCircleIcon, PlayIcon, PauseIcon } from '@heroicons/react/24/solid';
import { HeartIcon as HeartOutlineIcon } from '@heroicons/react/24/outline';
import { useRouter } from 'next/navigation';
import { doc, updateDoc, getDoc, arrayUnion, arrayRemove } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Cover } from '@/types';
import { useSpotifyPlayer } from '@/hooks/useSpotifyPlayer';

interface CoverCardProps {
  cover: Cover;
  currentUsername: string;
  userSpotifyToken?: string;
}

interface CoverAuthorInfo {
  username: string;
  spotifyImage?: string;
}

export default function CoverCard({ cover, currentUsername, userSpotifyToken }: CoverCardProps) {
  const router = useRouter();
  const [isLiked, setIsLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(cover.likes || 0);
  const [authorInfo, setAuthorInfo] = useState<CoverAuthorInfo>({ username: cover.username });
  const [isThisTrackPlaying, setIsThisTrackPlaying] = useState(false);

  // Spotify Player for this specific cover
  const {
    isReady: isPlayerReady,
    isPlaying,
    position,
    playTrack,
    pauseTrack,
    currentState
  } = useSpotifyPlayer({
    accessToken: userSpotifyToken || null,
    onPlayerStateChange: (state) => {
      // Check if the currently playing track matches this cover's track
      if (state?.track_window.current_track && cover.audioClip) {
        const currentTrackUri = state.track_window.current_track.uri;
        const coverTrackUri = cover.audioClip.trackUri;
        setIsThisTrackPlaying(currentTrackUri === coverTrackUri);
      } else {
        setIsThisTrackPlaying(false);
      }
    }
  });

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
          
          // Initialize likes and likedBy fields if they don't exist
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

  // Monitor playback and stop at clip end
  useEffect(() => {
    if (isThisTrackPlaying && isPlaying && position > 0 && cover.audioClip) {
      const currentSeconds = position / 1000;
      if (currentSeconds >= cover.audioClip.endTime) {
        pauseTrack();
      }
    }
  }, [isThisTrackPlaying, isPlaying, position, cover.audioClip, pauseTrack]);

  const handleLike = async () => {
    if (!currentUsername) return;

    try {
      const coverRef = doc(db, 'covers', cover.id);
      
      if (isLiked) {
        // Unlike
        await updateDoc(coverRef, {
          likedBy: arrayRemove(currentUsername),
          likes: Math.max(0, likeCount - 1)
        });
        setIsLiked(false);
        setLikeCount(prev => Math.max(0, prev - 1));
      } else {
        // Like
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

    if (isThisTrackPlaying && isPlaying) {
      await pauseTrack();
    } else {
      // Start from clip start time
      const startPositionMs = cover.audioClip.startTime * 1000;
      await playTrack(cover.audioClip.trackUri, startPositionMs);
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const getPlaybackProgress = () => {
    if (!isThisTrackPlaying || !cover.audioClip) return 0;
    const currentSeconds = position / 1000;
    const clipProgress = (currentSeconds - cover.audioClip.startTime) / cover.audioClip.duration;
    return Math.max(0, Math.min(100, clipProgress * 100));
  };

  return (
    <div className="p-4 bg-black/20 rounded-lg">
      {/* Author info at the top */}
      <div className="flex items-center space-x-3 mb-4">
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

      {/* Cover image with play button overlay */}
      <div className="relative mb-4">
        <img
          src={cover.imageUrl}
          alt={`Cover for ${cover.trackName}`}
          className="w-full aspect-square object-cover rounded-lg"
        />
        
        {/* Play button overlay */}
        {cover.audioClip && userSpotifyToken && (
          <div className="absolute inset-0 flex items-center justify-center">
            <button
              onClick={togglePlayback}
              disabled={!isPlayerReady}
              className="p-4 bg-black/70 hover:bg-black/80 rounded-full transition-colors backdrop-blur-sm disabled:opacity-50"
              aria-label={isThisTrackPlaying && isPlaying ? 'Pause' : 'Play'}
            >
              {isThisTrackPlaying && isPlaying ? (
                <PauseIcon className="w-8 h-8 text-white" />
              ) : (
                <PlayIcon className="w-8 h-8 text-white" />
              )}
            </button>
          </div>
        )}
        
        {/* Audio progress indicator */}
        {cover.audioClip && isThisTrackPlaying && isPlaying && (
          <div className="absolute bottom-2 left-2 right-2">
            <div className="h-1 bg-black/50 rounded-full overflow-hidden">
              <div
                className="h-full bg-white transition-all duration-100"
                style={{ width: `${getPlaybackProgress()}%` }}
              />
            </div>
          </div>
        )}

        {/* Spotify connection prompt */}
        {cover.audioClip && !userSpotifyToken && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/70 rounded-lg">
            <div className="text-center">
              <p className="text-white text-sm mb-2">Connect Spotify to play</p>
              <a
                href="/profile"
                className="inline-block px-3 py-1 bg-green-500/20 hover:bg-green-500/30 border border-green-500/30 rounded text-green-400 transition-colors text-xs"
              >
                Connect
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Song info and actions */}
      <div className="space-y-3">
        <div className="flex justify-between items-start">
          <div>
            <h3 className="font-light text-white">{cover.trackName}</h3>
            <p className="text-sm text-zinc-400">{cover.artistName}</p>
            <p className="text-xs text-zinc-600">{cover.albumName}</p>
            {cover.audioClip && (
              <p className="text-xs text-zinc-500 mt-1">
                {formatTime(cover.audioClip.startTime)} - {formatTime(cover.audioClip.endTime)}
              </p>
            )}
          </div>
          <button
            onClick={handleLike}
            className="flex items-center space-x-1 text-sm text-zinc-400 hover:text-white transition-colors"
          >
            {isLiked ? (
              <HeartIcon className="w-5 h-5 text-red-500" />
            ) : (
              <HeartOutlineIcon className="w-5 h-5" />
            )}
            <span>{likeCount}</span>
          </button>
        </div>
        
        {cover.description && (
          <p className="text-sm text-zinc-300">{cover.description}</p>
        )}
      </div>
    </div>
  );
} 