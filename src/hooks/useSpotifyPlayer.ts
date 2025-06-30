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
  context: any;
  disallows: any;
  paused: boolean;
  position: number;
  repeat_mode: number;
  shuffle: boolean;
  track_window: {
    current_track: {
      id: string;
      uri: string;
      name: string;
      duration_ms: number;
      artists: { name: string }[];
      album: {
        name: string;
        images: { url: string }[];
      };
    };
    previous_tracks: any[];
    next_tracks: any[];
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
  onPlayerStateChange?: (state: SpotifyPlaybackState) => void;
}

// Global state to prevent multiple SDK loads
let sdkLoading = false;
let sdkLoadPromise: Promise<void> | null = null;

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
  const [lastProvidedToken, setLastProvidedToken] = useState<string>('');
  
  // Clip monitoring state
  const [currentClip, setCurrentClip] = useState<AudioClip | null>(null);
  const clipCheckInterval = useRef<NodeJS.Timeout | null>(null);

  // Improved clip monitoring effect
  useEffect(() => {
    if (!currentClip || !isPlaying) {
      if (clipCheckInterval.current) {
        clearInterval(clipCheckInterval.current);
        clipCheckInterval.current = null;
      }
      return;
    }

    console.log('🎯 Starting clip monitoring:', {
      clip: currentClip,
      startTime: currentClip.startTime,
      endTime: currentClip.endTime,
      duration: currentClip.duration
    });

    // Check every 50ms for more responsive stopping
    clipCheckInterval.current = setInterval(() => {
      const currentSeconds = position / 1000;
      
      // More detailed logging for debugging
      if (currentSeconds % 1 < 0.1) { // Log roughly every second
        console.log('🕐 Clip progress:', {
          currentSeconds: currentSeconds.toFixed(2),
          endTime: currentClip.endTime,
          remaining: (currentClip.endTime - currentSeconds).toFixed(2)
        });
      }
      
      if (currentSeconds >= currentClip.endTime) {
        console.log('🛑 Clip ended, auto-stopping playback at', currentSeconds.toFixed(2), 'seconds');
        
        // Use player.pause() directly to avoid callback dependency issues
        if (player) {
          player.pause().then(() => {
            console.log('✅ Clip auto-paused successfully');
          }).catch((error) => {
            console.error('❌ Error auto-pausing clip:', error);
          });
        }
        
        setCurrentClip(null);
        
        if (clipCheckInterval.current) {
          clearInterval(clipCheckInterval.current);
          clipCheckInterval.current = null;
        }
      }
    }, 50); // Check every 50ms for better precision

    return () => {
      if (clipCheckInterval.current) {
        clearInterval(clipCheckInterval.current);
        clipCheckInterval.current = null;
      }
    };
  }, [currentClip, isPlaying, position, player]);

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
        console.log('No access token provided');
        setConnectionError('No access token');
      }
      return;
    }

    // Validate token format
    if (typeof accessToken !== 'string' || accessToken.length < 50) {
      console.error('Invalid access token format:', accessToken?.substring(0, 10) + '...');
      setConnectionError('Invalid access token format');
      return;
    }

    console.log('Initializing Spotify player...');
    setIsInitializing(true);

    const initializePlayer = async () => {
      try {
        // First, test the token by making a simple API call
        console.log('Testing access token...');
        const testResponse = await fetch('https://api.spotify.com/v1/me', {
          headers: {
            'Authorization': `Bearer ${accessToken}`
          }
        });

        if (!testResponse.ok) {
          const errorText = await testResponse.text();
          console.error('Token validation failed:', testResponse.status, errorText);
          setConnectionError(`Token invalid: ${testResponse.status}`);
          setIsInitializing(false);
          return;
        }

        const userProfile = await testResponse.json();
        console.log('Token valid. User profile:', {
          id: userProfile.id,
          product: userProfile.product
        });

        // Check if user has premium
        if (userProfile.product !== 'premium') {
          setConnectionError('Spotify Premium required for playback');
          setIsInitializing(false);
          return;
        }

        await loadSpotifySDK();
        console.log('Spotify SDK loaded successfully');

        console.log('Creating Spotify player instance...');
      const spotifyPlayer = new window.Spotify.Player({
        name: 'Melo Player',
          getOAuthToken: async (cb) => {
            console.log('Spotify requesting token...');
            
            try {
              // Always get the latest token from localStorage
              const userStr = localStorage.getItem('user');
              if (!userStr) {
                console.error('❌ No user data found');
                cb('');
                return;
              }

              const userData = JSON.parse(userStr);
              let currentToken = userData.spotifyAccessToken;
              
              if (!currentToken || !userData.spotifyRefreshToken) {
                console.error('❌ No Spotify tokens available');
                cb('');
                return;
              }

              // If this is the same token we provided before, force a refresh
              if (currentToken === lastProvidedToken) {
                console.log('🔄 Same token requested again, forcing refresh...');
                
                const refreshResponse = await fetch('/api/spotify/refresh-token', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ 
                    username: userData.username, 
                    refreshToken: userData.spotifyRefreshToken 
                  })
                });

                if (refreshResponse.ok) {
                  const refreshData = await refreshResponse.json();
                  console.log('✅ Token force-refreshed to prevent duplicate');
                  
                  // Update localStorage immediately
                  const updatedUser = {
                    ...userData,
                    spotifyAccessToken: refreshData.access_token,
                    ...(refreshData.refresh_token && { spotifyRefreshToken: refreshData.refresh_token })
                  };
                  localStorage.setItem('user', JSON.stringify(updatedUser));
                  window.dispatchEvent(new CustomEvent('userUpdated'));
                  
                  currentToken = refreshData.access_token;
                }
              }

              // Test if the token works for Web Playback SDK
              const testResponse = await fetch('https://api.spotify.com/v1/melody/v1/check_scope?scope=web-playback', {
                headers: { 'Authorization': `Bearer ${currentToken}` }
              });

              if (!testResponse.ok && testResponse.status === 401) {
                console.log('🔄 Token invalid for Web Playback, refreshing...');
                
                const refreshResponse = await fetch('/api/spotify/refresh-token', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ 
                    username: userData.username, 
                    refreshToken: userData.spotifyRefreshToken 
                  })
                });

                if (refreshResponse.ok) {
                  const refreshData = await refreshResponse.json();
                  console.log('✅ Token refreshed for Web Playback');
                  
                  const updatedUser = {
                    ...userData,
                    spotifyAccessToken: refreshData.access_token,
                    ...(refreshData.refresh_token && { spotifyRefreshToken: refreshData.refresh_token })
                  };
                  localStorage.setItem('user', JSON.stringify(updatedUser));
                  window.dispatchEvent(new CustomEvent('userUpdated'));
                  
                  currentToken = refreshData.access_token;
                }
              }

              console.log('🎵 Providing token to Spotify SDK');
              setLastProvidedToken(currentToken);
              cb(currentToken);
              
            } catch (error) {
              console.error('Error in getOAuthToken callback:', error);
              cb('');
            }
        },
        volume: 0.5
      });

      // Error handling
      spotifyPlayer.addListener('initialization_error', ({ message }) => {
        console.error('Spotify Player initialization error:', message);
          setConnectionError(`Initialization error: ${message}`);
          setIsInitializing(false);
      });

      spotifyPlayer.addListener('authentication_error', ({ message }) => {
        console.error('Spotify Player authentication error:', message);
          setConnectionError(`Authentication failed - try reconnecting Spotify`);
          setIsInitializing(false);
      });

      spotifyPlayer.addListener('account_error', ({ message }) => {
        console.error('Spotify Player account error:', message);
          setConnectionError(`Account error: ${message}`);
          setIsInitializing(false);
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
          console.log('✅ Spotify Player ready with device ID:', device_id);
        setDeviceId(device_id);
        setIsReady(true);
          setConnectionError(null);
          setIsInitializing(false);
        onPlayerReady?.(device_id);
      });

      // Not Ready
      spotifyPlayer.addListener('not_ready', ({ device_id }) => {
          console.log('❌ Spotify Player not ready with device ID:', device_id);
        setIsReady(false);
          setIsInitializing(false);
      });

      // Connect to the player
        console.log('Connecting to Spotify player...');
        const connected = await spotifyPlayer.connect();
        console.log('Connection result:', connected);
        
        if (!connected) {
          setConnectionError('Failed to connect to Spotify');
          setIsInitializing(false);
          return;
        }

      setPlayer(spotifyPlayer);

      } catch (error) {
        console.error('Failed to initialize Spotify player:', error);
        setConnectionError(error instanceof Error ? error.message : 'Unknown error');
        setIsInitializing(false);
      }
    };

    initializePlayer();

    return () => {
      if (player) {
        console.log('Disconnecting Spotify player...');
        player.disconnect();
        setPlayer(null);
        setDeviceId(null);
        setIsReady(false);
        setIsInitializing(false);
      }
    };
  }, [accessToken, loadSpotifySDK, onPlayerReady, onPlayerStateChange, isInitializing, player]);

  const playTrack = useCallback(async (trackUri: string, startPosition?: number, clip?: AudioClip) => {
    if (!accessToken || !deviceId) {
      console.log('playTrack failed: missing accessToken or deviceId', { 
        accessToken: !!accessToken, 
        deviceId,
        isReady 
      });
      return;
    }

    console.log('🎵 Attempting to play track:', { 
      trackUri, 
      startPosition, 
      clip: clip ? {
        startTime: clip.startTime,
        endTime: clip.endTime,
        duration: clip.duration
      } : null,
      deviceId 
    });

    try {
      // If something is currently playing, pause it first
      if (isPlaying && player) {
        console.log('⏸️ Pausing current track before starting new one...');
        await player.pause();
        // Clear the current clip monitoring
        setCurrentClip(null);
        // Brief delay to ensure pause takes effect
        await new Promise(resolve => setTimeout(resolve, 150));
      }

      // Set the new clip for monitoring BEFORE starting playback
      if (clip) {
        console.log('🎯 Setting clip for monitoring:', {
          startTime: clip.startTime,
          endTime: clip.endTime,
          duration: clip.duration
        });
        setCurrentClip(clip);
      } else {
        setCurrentClip(null);
      }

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
        
        if (response.status === 404) {
          setConnectionError('Device not found - try refreshing the page');
        } else if (response.status === 403) {
          setConnectionError('Premium account required');
        } else {
          setConnectionError(`Playback failed: ${response.status}`);
        }
        
        throw new Error(`Failed to start playback: ${response.status} ${errorText}`);
      }
      
      console.log('✅ Track playback started successfully');
      setConnectionError(null);
    } catch (error) {
      console.error('Error playing track:', error);
      setCurrentClip(null);
    }
  }, [accessToken, deviceId, isReady, isPlaying, player]);

  const pauseTrack = useCallback(async () => {
    if (!player) {
      console.log('pauseTrack failed: no player');
      return;
    }
    try {
      console.log('⏸️ Pausing track...');
      await player.pause();
      setCurrentClip(null); // Clear clip monitoring when manually pausing
    } catch (error) {
      console.error('Error pausing track:', error);
    }
  }, [player]);

  const resumeTrack = useCallback(async () => {
    if (!player) return;
    try {
      console.log('▶️ Resuming track...');
      await player.resume();
    } catch (error) {
      console.error('Error resuming track:', error);
    }
  }, [player]);

  const seekToPosition = useCallback(async (positionMs: number) => {
    if (!player) return;
    try {
      console.log('⏭️ Seeking to position:', positionMs);
      await player.seek(positionMs);
    } catch (error) {
      console.error('Error seeking to position:', error);
    }
  }, [player]);

  const togglePlayback = useCallback(async () => {
    if (!player) return;
    try {
      console.log('🔄 Toggling playback...');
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