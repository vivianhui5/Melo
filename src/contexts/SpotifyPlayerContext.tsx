'use client';

import React, { createContext, useContext, ReactNode } from 'react';
import { useSpotifyPlayer } from '@/hooks/useSpotifyPlayer';
import { AudioClip } from '@/types';

interface SpotifyPlayerContextType {
  player: unknown;
  deviceId: string | null;
  isReady: boolean;
  isFullyReady: boolean; // Add this for complete readiness check
  currentState: unknown;
  isPlaying: boolean;
  position: number;
  duration: number;
  connectionError: string | null;
  playTrack: (trackUri: string, startPosition?: number, clip?: AudioClip) => Promise<void>;
  pauseTrack: () => Promise<void>;
  resumeTrack: () => Promise<void>;
  seekToPosition: (positionMs: number) => Promise<void>;
  togglePlayback: () => Promise<void>;
  currentClip: AudioClip | null;
  // Add cleanup function for page transitions
  stopAllPlayback: () => Promise<void>;
  // Add state sync function
  syncPlayerState: () => Promise<void>;
}

const SpotifyPlayerContext = createContext<SpotifyPlayerContextType | null>(null);

interface SpotifyPlayerProviderProps {
  children: ReactNode;
  accessToken: string | null;
}

export function SpotifyPlayerProvider({ children, accessToken }: SpotifyPlayerProviderProps) {
  const spotifyPlayer = useSpotifyPlayer({
    accessToken,
    onPlayerReady: () => {
      // No global action needed when the player becomes ready
    },
    onPlayerStateChange: (state) => {
      // Handle global state changes if needed
    }
  });

  // Function to stop all playback and clear clips
  const stopAllPlayback = async () => {
    try {
      if (spotifyPlayer.isPlaying && spotifyPlayer.player) {
        await spotifyPlayer.pauseTrack();
      }
      // Clear any current clip monitoring
      // The clip clearing is handled in the pauseTrack function
    } catch (error) {
      console.error('Error stopping playback:', error);
    }
  };

  // Function to sync player state (useful when switching between pages)
  const syncPlayerState = async () => {
    if (!spotifyPlayer.player) return;
    
    try {
      await spotifyPlayer.player.getCurrentState();
    } catch (error) {
      console.error('Error syncing player state:', error);
    }
  };

  // Enhanced context value with cleanup functions
  const contextValue = {
    ...spotifyPlayer,
    stopAllPlayback,
    syncPlayerState
  };

  return (
    <SpotifyPlayerContext.Provider value={contextValue}>
      {children}
    </SpotifyPlayerContext.Provider>
  );
}

export function useGlobalSpotifyPlayer() {
  const context = useContext(SpotifyPlayerContext);
  if (!context) {
    throw new Error('useGlobalSpotifyPlayer must be used within SpotifyPlayerProvider');
  }
  return context;
} 