import { useState, useEffect, useCallback, useRef } from 'react';
import { AudioClip } from '@/types';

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
    spotifySDKLoaded?: boolean;
  }
}

interface SpotifyPlayerEvent {
  message: string;
}

interface SpotifyDeviceEvent {
  device_id: string;
}

interface SpotifyPlayer {
  addListener(event: 'initialization_error' | 'authentication_error' | 'account_error' | 'playback_error', callback: (data: SpotifyPlayerEvent) => void): void;
  addListener(event: 'ready' | 'not_ready', callback: (data: SpotifyDeviceEvent) => void): void;
  addListener(event: 'player_state_changed', callback: (data: SpotifyPlaybackState) => void): void;
  removeListener: (event: string, callback?: (data: unknown) => void) => void;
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

interface SpotifyContext {
  uri: string;
  metadata: Record<string, unknown>;
}

interface SpotifyDisallows {
  pausing: boolean;
  peeking_next: boolean;
  peeking_prev: boolean;
  resuming: boolean;
  seeking: boolean;
  skipping_next: boolean;
  skipping_prev: boolean;
}

interface SpotifyTrackInfo {
  id: string;
  uri: string;
  name: string;
  duration_ms: number;
  artists: { name: string }[];
  album: {
    name: string;
    images: { url: string }[];
  };
}

interface SpotifyPlaybackState {
  context: SpotifyContext;
  disallows: SpotifyDisallows;
  paused: boolean;
  position: number;
  repeat_mode: number;
  shuffle: boolean;
  track_window: {
    current_track: SpotifyTrackInfo;
    previous_tracks: SpotifyTrackInfo[];
    next_tracks: SpotifyTrackInfo[];
  };
}

interface UseSpotifyPlayerOptions {
  accessToken: string | null;
  onPlayerReady?: (deviceId: string) => void;
  onPlayerStateChange?: (state: SpotifyPlaybackState) => void;
}

export function useSpotifyPlayer({ accessToken, onPlayerReady, onPlayerStateChange }: UseSpotifyPlayerOptions) {
  const [player, setPlayer] = useState<SpotifyPlayer | null>(null);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [currentState, setCurrentState] = useState<SpotifyPlaybackState | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(false);
  const [isFullyReady, setIsFullyReady] = useState(false); // New state for complete readiness
  
  // Clip monitoring state
  const [currentClip, setCurrentClip] = useState<AudioClip | null>(null);
  const clipCheckInterval = useRef<NodeJS.Timeout | null>(null);
  
  // Track when player becomes ready and wait for full initialization
  const readyTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Improved clip monitoring effect
  useEffect(() => {
    if (!currentClip || !isPlaying || !player) {
      if (clipCheckInterval.current) {
        clearInterval(clipCheckInterval.current);
        clipCheckInterval.current = null;
      }
      return;
    }

    // Check every 100ms for responsive stopping and progress updates
    clipCheckInterval.current = setInterval(async () => {
      try {
        // Get real-time position from player
        const state = await player.getCurrentState();
        if (!state || state.paused) {
          setCurrentClip(null);
          if (clipCheckInterval.current) {
            clearInterval(clipCheckInterval.current);
            clipCheckInterval.current = null;
          }
          return;
        }

        const currentSeconds = state.position / 1000;
        
        // Update position for progress bar
        setPosition(state.position);
        
        // Check if we've reached the end of the clip with some tolerance
        if (currentSeconds >= currentClip.endTime - 0.1) {
          
          // Pause immediately
          await player.pause();
          
          setCurrentClip(null);
          
          if (clipCheckInterval.current) {
            clearInterval(clipCheckInterval.current);
            clipCheckInterval.current = null;
          }
        }
      } catch (error) {
        console.error('Error in clip monitoring:', error);
        // Don't stop monitoring on single errors, just log them
      }
    }, 100); // Check every 100ms for better precision and progress updates

    return () => {
      if (clipCheckInterval.current) {
        clearInterval(clipCheckInterval.current);
        clipCheckInterval.current = null;
      }
    };
  }, [currentClip, isPlaying, player]);

  // Load Spotify SDK
  const loadSpotifySDK = useCallback(() => {
    return new Promise<void>((resolve, reject) => {
      if (window.Spotify && window.spotifySDKLoaded) {
        resolve();
        return;
      }

      if (document.querySelector('script[src*="spotify-player"]')) {
        const checkSpotify = () => {
          if (window.Spotify) {
            window.spotifySDKLoaded = true;
            resolve();
          } else {
            setTimeout(checkSpotify, 100);
          }
        };
        checkSpotify();
        return;
      }

    const script = document.createElement('script');
    script.src = 'https://sdk.scdn.co/spotify-player.js';
    script.async = true;

      script.onload = () => {
        const checkSpotify = () => {
          if (window.Spotify) {
            window.spotifySDKLoaded = true;
            resolve();
          } else {
            setTimeout(checkSpotify, 100);
          }
        };
        checkSpotify();
      };

      script.onerror = () => {
        reject(new Error('Failed to load Spotify SDK'));
      };

      document.head.appendChild(script);
    });
  }, []);

  // Initialize player
  useEffect(() => {
    if (!accessToken || isInitializing || player) {
      if (!accessToken) {
        // Don't set connection error immediately - user might be connecting for first time
        setConnectionError(null);
      }
      return;
    }

    // Validate token format
    if (typeof accessToken !== 'string' || accessToken.length < 50) {
      console.error('Invalid access token format:', accessToken?.substring(0, 10) + '...');
      setConnectionError('Invalid access token format');
      return;
    }

    setIsInitializing(true);
    setConnectionError(null); // Clear any previous errors

    const initializePlayer = async () => {
      try {
        // First, test the token by making a simple API call
        const testResponse = await fetch('https://api.spotify.com/v1/me', {
          headers: {
            'Authorization': `Bearer ${accessToken}`
          }
        });

        if (!testResponse.ok) {
          const errorText = await testResponse.text();
          console.error('Token validation failed:', testResponse.status, errorText);
          if (testResponse.status === 401) {
            setConnectionError('Please reconnect your Spotify account');
          } else {
            setConnectionError(`Token validation failed: ${testResponse.status}`);
          }
          setIsInitializing(false);
          return;
        }

        const userProfile = await testResponse.json();

        // Check if user has premium
        if (userProfile.product !== 'premium') {
          setConnectionError('Spotify Premium required for playback');
          setIsInitializing(false);
          return;
        }

        await loadSpotifySDK();

      const spotifyPlayer = new window.Spotify.Player({
        name: 'Melo Player',
          getOAuthToken: async (cb) => {
            
            try {
              // Get token from Firebase Auth context instead of localStorage
              if (!accessToken) {
                console.error('No access token available from context');
                cb('');
                return;
              }

              cb(accessToken);
            } catch (error) {
              console.error('Error providing token:', error);
              cb('');
            }
        },
        volume: 0.5
      });

      // Error handling
      spotifyPlayer.addListener('initialization_error', ({ message }: SpotifyPlayerEvent) => {
        console.error('Spotify Player initialization error:', message);
          setConnectionError(`Initialization error: ${message}`);
          setIsInitializing(false);
      });

      spotifyPlayer.addListener('authentication_error', ({ message }: SpotifyPlayerEvent) => {
        console.error('Spotify Player authentication error:', message);
          setConnectionError('Please reconnect your Spotify account');
          setIsInitializing(false);
      });

      spotifyPlayer.addListener('account_error', ({ message }: SpotifyPlayerEvent) => {
        console.error('Spotify Player account error:', message);
          setConnectionError(`Account error: ${message}`);
          setIsInitializing(false);
      });

      spotifyPlayer.addListener('playback_error', ({ message }: SpotifyPlayerEvent) => {
        // Handle the specific "no list was loaded" error more gracefully
        if (message.includes('no list was loaded') || message.includes('Cannot perform operation')) {
            // Don't show error message for common initialization issues
            return;
        } else {
          // Other playback errors - show them but don't retry automatically
            // Only set connection error for serious issues, not initialization problems
            if (!message.includes('initialization') && !message.includes('not ready')) {
          setConnectionError(`Playback error: ${message}`);
            }
        }
      });

      // Playback status updates
      spotifyPlayer.addListener('player_state_changed', (state: SpotifyPlaybackState) => {
        if (!state) return;
        setCurrentState(state);
        setIsPlaying(!state.paused);
        setPosition(state.position);
        setDuration(state.track_window.current_track.duration_ms);
        onPlayerStateChange?.(state);
      });

      // Ready
      spotifyPlayer.addListener('ready', ({ device_id }: SpotifyDeviceEvent) => {
        setDeviceId(device_id);
        setIsReady(true);
        setConnectionError(null);
        setIsInitializing(false);
        
        // Add a delay before marking as fully ready to prevent race conditions
        if (readyTimeoutRef.current) {
          clearTimeout(readyTimeoutRef.current);
        }
        
        readyTimeoutRef.current = setTimeout(() => {
          setIsFullyReady(true);
          onPlayerReady?.(device_id);
        }, 1000); // Wait 1 second after ready event
      });

      // Not Ready
      spotifyPlayer.addListener('not_ready', ({ device_id }: SpotifyDeviceEvent) => {
        setIsReady(false);
        setIsFullyReady(false);
        setIsInitializing(false);
        
        if (readyTimeoutRef.current) {
          clearTimeout(readyTimeoutRef.current);
          readyTimeoutRef.current = null;
        }
      });

      // Connect to the player
        const connected = await spotifyPlayer.connect();
        
        if (!connected) {
          setConnectionError('Failed to connect to Spotify');
          setIsInitializing(false);
          return;
        }

      setPlayer(spotifyPlayer);

      } catch (error) {
        console.error('Failed to initialize Spotify player:', error);
        setConnectionError(error instanceof Error ? error.message : 'Failed to initialize player');
        setIsInitializing(false);
      }
    };

    initializePlayer();

    return () => {
      if (player) {
        (player as SpotifyPlayer).disconnect();
        setPlayer(null);
        setDeviceId(null);
        setIsReady(false);
        setIsFullyReady(false);
        setIsInitializing(false);
      }
      
      // Clean up timeout
      if (readyTimeoutRef.current) {
        clearTimeout(readyTimeoutRef.current);
        readyTimeoutRef.current = null;
      }
    };
  }, [accessToken, loadSpotifySDK, onPlayerReady, onPlayerStateChange, isInitializing, player]);

  const playTrack = useCallback(async (trackUri: string, startPosition?: number, clip?: AudioClip) => {
    
    if (!player) {
      return;
    }

    if (!isReady || !deviceId) {
      return;
    }

    // Allow scrubbing to different positions on the same track
    if (isPlaying && currentClip?.trackUri === trackUri && clip && currentClip) {
      const isSamePosition = Math.abs((currentClip.startTime * 1000) - (startPosition || 0)) < 1000; // Within 1 second
      if (isSamePosition) {
        return;
      }
    }

    try {
      
      // Clear the current clip first to stop monitoring
        setCurrentClip(null);
      
      // Stop any current playback first
      await player.pause();
      
      // Small delay to ensure previous playback is stopped and clip monitoring is cleared
      await new Promise(resolve => setTimeout(resolve, 100));

      // Set the new clip after clearing the old one
      setCurrentClip(clip || null);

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

      if (!response.ok) {
        const errorText = await response.text();
        console.error('Play track error response:', errorText);
        
        if (response.status === 404) {
          setConnectionError('Device not found - try refreshing the page');
        } else if (response.status === 403) {
          setConnectionError('Premium account required');
        } else if (response.status === 502 || errorText.includes('no list was loaded')) {
          // Handle the "no list was loaded" error specifically - this is common during initialization
          
          // Don't show error message immediately, just retry silently
          setTimeout(async () => {
            
            try {
              // Retry the same operation
              const retryResponse = await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${deviceId}`, {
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
              
              if (retryResponse.ok) {
                setConnectionError(null);
              } else {
                // Only show error after retry fails
                setConnectionError('Player not ready - try again in a moment');
              }
            } catch (retryError) {
              console.error('Retry error:', retryError);
              setConnectionError('Player not ready - try again in a moment');
            }
          }, 2000);
          
          return;
        } else {
          // For other errors, show them but make them less scary
          if (response.status === 401) {
            setConnectionError('Please reconnect your Spotify account');
          } else {
            setConnectionError(`Playback failed (${response.status}) - try again`);
          }
        }
        
        throw new Error(`Failed to start playback: ${response.status} ${errorText}`);
      }
      
      setConnectionError(null);
    } catch (error) {
      console.error('Error playing track:', error);
      setCurrentClip(null);
    }
  }, [accessToken, deviceId, isReady, isFullyReady, isPlaying, player, currentClip]);

  const pauseTrack = useCallback(async () => {
    if (!player) {
      return;
    }

    if (!isReady) {
      return;
    }

    try {
      await player.pause();
      setCurrentClip(null); // Clear clip monitoring when manually pausing
    } catch (error) {
      console.error('SDK pause failed, trying Web API fallback:', error);
      
      // Fallback to Web API pause
      if (accessToken && deviceId) {
        try {
          const response = await fetch(`https://api.spotify.com/v1/me/player/pause?device_id=${deviceId}`, {
            method: 'PUT',
            headers: {
              'Authorization': `Bearer ${accessToken}`
            }
          });
          
          if (response.ok) {
            setCurrentClip(null);
          } else {
            console.error('Web API pause failed:', response.status, response.statusText);
          }
        } catch (webApiError) {
          console.error('Web API pause error:', webApiError);
        }
      } else {
        console.error('Cannot use Web API fallback: missing token or deviceId');
      }
    }
  }, [player, isReady, accessToken, deviceId]);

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

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (clipCheckInterval.current) {
        clearInterval(clipCheckInterval.current);
        clipCheckInterval.current = null;
      }
    };
  }, []);

  return {
    player,
    deviceId,
    isReady,
    isFullyReady, // Add this for components to check complete readiness
    currentState,
    isPlaying,
    position,
    duration,
    connectionError,
    playTrack,
    pauseTrack,
    resumeTrack,
    seekToPosition,
    togglePlayback,
    currentClip
  };
} 