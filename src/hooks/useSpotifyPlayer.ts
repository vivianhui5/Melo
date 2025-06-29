import { useState, useEffect, useCallback } from 'react';

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady: () => void;
    Spotify: {
      Player: new (options: {
        name: string;
        getOAuthToken: (cb: (token: string) => void) => void;
        volume: number;
      }) => SpotifyPlayer;
    };
  }
}

interface SpotifyPlayer {
  addListener: (event: string, callback: (data: any) => void) => void;
  removeListener: (event: string, callback?: (data: any) => void) => void;
  connect: () => Promise<boolean>;
  disconnect: () => void;
  getCurrentState: () => Promise<SpotifyPlaybackState | null>;
  setName: (name: string) => Promise<void>;
  getVolume: () => Promise<number>;
  setVolume: (volume: number) => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  togglePlay: () => Promise<void>;
  seek: (position: number) => Promise<void>;
  previousTrack: () => Promise<void>;
  nextTrack: () => Promise<void>;
}

interface SpotifyPlaybackState {
  context: {
    uri: string;
    metadata: any;
  };
  disallows: {
    pausing: boolean;
    peeking_next: boolean;
    peeking_prev: boolean;
    resuming: boolean;
    seeking: boolean;
    skipping_next: boolean;
    skipping_prev: boolean;
  };
  paused: boolean;
  position: number;
  repeat_mode: number;
  shuffle: boolean;
  track_window: {
    current_track: SpotifyTrack;
    next_tracks: SpotifyTrack[];
    previous_tracks: SpotifyTrack[];
  };
}

interface SpotifyTrack {
  id: string;
  uri: string;
  name: string;
  duration_ms: number;
  artists: Array<{ name: string; uri: string }>;
  album: {
    name: string;
    uri: string;
    images: Array<{ url: string; height: number; width: number }>;
  };
}

interface UseSpotifyPlayerOptions {
  accessToken: string | null;
  onPlayerReady?: (deviceId: string) => void;
  onPlayerStateChange?: (state: SpotifyPlaybackState | null) => void;
}

export function useSpotifyPlayer({ accessToken, onPlayerReady, onPlayerStateChange }: UseSpotifyPlayerOptions) {
  const [player, setPlayer] = useState<SpotifyPlayer | null>(null);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [currentState, setCurrentState] = useState<SpotifyPlaybackState | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);

  // Load Spotify Web Playback SDK
  useEffect(() => {
    if (!accessToken) return;

    const script = document.createElement('script');
    script.src = 'https://sdk.scdn.co/spotify-player.js';
    script.async = true;
    document.body.appendChild(script);

    window.onSpotifyWebPlaybackSDKReady = () => {
      const spotifyPlayer = new window.Spotify.Player({
        name: 'Melo Player',
        getOAuthToken: (cb) => {
          cb(accessToken);
        },
        volume: 0.5
      });

      // Error handling
      spotifyPlayer.addListener('initialization_error', ({ message }) => {
        console.error('Spotify Player initialization error:', message);
      });

      spotifyPlayer.addListener('authentication_error', ({ message }) => {
        console.error('Spotify Player authentication error:', message);
      });

      spotifyPlayer.addListener('account_error', ({ message }) => {
        console.error('Spotify Player account error:', message);
      });

      spotifyPlayer.addListener('playback_error', ({ message }) => {
        console.error('Spotify Player playback error:', message);
      });

      // Playback status updates
      spotifyPlayer.addListener('player_state_changed', (state) => {
        if (!state) return;

        setCurrentState(state);
        setIsPlaying(!state.paused);
        setPosition(state.position);
        setDuration(state.track_window.current_track.duration_ms);
        
        onPlayerStateChange?.(state);
      });

      // Ready
      spotifyPlayer.addListener('ready', ({ device_id }) => {
        console.log('Spotify Player ready with device ID:', device_id);
        setDeviceId(device_id);
        setIsReady(true);
        onPlayerReady?.(device_id);
      });

      // Not Ready
      spotifyPlayer.addListener('not_ready', ({ device_id }) => {
        console.log('Spotify Player not ready with device ID:', device_id);
        setIsReady(false);
      });

      // Connect to the player
      spotifyPlayer.connect();
      setPlayer(spotifyPlayer);
    };

    return () => {
      if (player) {
        player.disconnect();
      }
    };
  }, [accessToken, onPlayerReady, onPlayerStateChange]);

  const playTrack = useCallback(async (trackUri: string, startPosition?: number) => {
    if (!accessToken || !deviceId) {
      console.log('playTrack failed: missing accessToken or deviceId', { accessToken: !!accessToken, deviceId });
      return;
    }

    console.log('Attempting to play track:', { trackUri, startPosition, deviceId });

    try {
      const response = await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${deviceId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify({
          uris: [trackUri],
          position_ms: startPosition || 0
        })
      });

      console.log('Play track response:', response.status, response.statusText);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('Play track error response:', errorText);
        throw new Error(`Failed to start playback: ${response.status} ${errorText}`);
      }
      
      console.log('Track playback started successfully');
    } catch (error) {
      console.error('Error playing track:', error);
    }
  }, [accessToken, deviceId]);

  const pauseTrack = useCallback(async () => {
    if (!player) return;
    try {
      await player.pause();
    } catch (error) {
      console.error('Error pausing track:', error);
    }
  }, [player]);

  const resumeTrack = useCallback(async () => {
    if (!player) return;
    try {
      await player.resume();
    } catch (error) {
      console.error('Error resuming track:', error);
    }
  }, [player]);

  const seekToPosition = useCallback(async (positionMs: number) => {
    if (!player) return;
    try {
      await player.seek(positionMs);
    } catch (error) {
      console.error('Error seeking to position:', error);
    }
  }, [player]);

  const togglePlayback = useCallback(async () => {
    if (!player) return;
    try {
      await player.togglePlay();
    } catch (error) {
      console.error('Error toggling playback:', error);
    }
  }, [player]);

  return {
    player,
    deviceId,
    isReady,
    currentState,
    isPlaying,
    position,
    duration,
    playTrack,
    pauseTrack,
    resumeTrack,
    seekToPosition,
    togglePlayback
  };
} 