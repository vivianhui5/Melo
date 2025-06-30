'use client';

import React, { createContext, useContext, ReactNode } from 'react';
import { useSpotifyPlayer } from '@/hooks/useSpotifyPlayer';
import { AudioClip } from '@/types';

interface SpotifyPlayerContextType {
  player: any;
  deviceId: string | null;
  isReady: boolean;
  currentState: any;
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
}

const SpotifyPlayerContext = createContext<SpotifyPlayerContextType | null>(null);

interface SpotifyPlayerProviderProps {
  children: ReactNode;
  accessToken: string | null;
}

export function SpotifyPlayerProvider({ children, accessToken }: SpotifyPlayerProviderProps) {
  const spotifyPlayer = useSpotifyPlayer({
    accessToken,
    onPlayerReady: (deviceId) => {
      console.log('Global Spotify player ready:', deviceId);
    },
    onPlayerStateChange: (state) => {
      // Handle global state changes if needed
    }
  });

  return (
    <SpotifyPlayerContext.Provider value={spotifyPlayer}>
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