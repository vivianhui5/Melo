'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { SpotifyPlayerProvider } from '@/contexts/SpotifyPlayerContext';
import { useAuthContext } from './AuthProvider';

interface User {
  uid: string;
  username: string;
  spotifyAccessToken?: string;
  spotifyRefreshToken?: string;
  spotifyId?: string;
  tokenRefreshedAt?: string;
}

interface SpotifyProviderWrapperProps {
  children: React.ReactNode;
}

export default function SpotifyProviderWrapper({ children }: SpotifyProviderWrapperProps) {
  const { user: authUser, updateUser } = useAuthContext();
  const [isRefreshingToken, setIsRefreshingToken] = useState(false);
  const refreshIntervalRef = useRef<NodeJS.Timeout | null>(null);

  const refreshSpotifyToken = useCallback(async (uid: string, refreshToken: string, force = false) => {
    // Prevent multiple simultaneous refreshes unless forced
    if (isRefreshingToken && !force) {
      console.log('🔄 Token refresh already in progress, skipping...');
      return null;
    }

    // Don't refresh if we just refreshed recently (unless forced)
    if (!force && (authUser as User)?.tokenRefreshedAt) {
      const lastRefresh = new Date((authUser as User).tokenRefreshedAt!).getTime();
      const now = Date.now();
      const timeSinceRefresh = now - lastRefresh;
      const minRefreshInterval = 5 * 60 * 1000; // 5 minutes

      if (timeSinceRefresh < minRefreshInterval) {
        console.log('🕐 Token refreshed recently, skipping...');
        return (authUser as User).spotifyAccessToken;
      }
    }

    setIsRefreshingToken(true);
    
    try {
      console.log('🔄 Refreshing Spotify token for UID:', uid, force ? '(forced)' : '(auto)');
      
      const response = await fetch('/api/spotify/refresh-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid, refreshToken })
      });

      if (response.ok) {
        const data = await response.json();
        
        // Update user data with new token
        const updatedData = {
          spotifyAccessToken: data.access_token,
          tokenRefreshedAt: new Date().toISOString(),
          ...(data.refresh_token && { spotifyRefreshToken: data.refresh_token }),
        };
        
        await updateUser(updatedData);
        
        console.log('✅ Spotify token refreshed successfully');
        return data.access_token;
      } else {
        const errorText = await response.text();
        console.error('❌ Failed to refresh Spotify token:', response.status, errorText);
        
        // If refresh token is invalid, clear Spotify data
        if (response.status === 400) {
          console.error('🔑 Refresh token expired - user needs to reconnect Spotify');
          await updateUser({
            spotifyAccessToken: undefined,
            spotifyRefreshToken: undefined,
            spotifyId: undefined
          });
        }
        
        return null;
      }
    } catch (error) {
      console.error('❌ Error refreshing Spotify token:', error);
      return null;
    } finally {
      setIsRefreshingToken(false);
    }
  }, [authUser, isRefreshingToken, updateUser]);

  // Ensure we have a valid token
  const ensureValidToken = useCallback(async (user: User): Promise<string | null> => {
    if (!user.spotifyAccessToken || !user.spotifyRefreshToken) {
      return null;
    }

    // Try to refresh the token
    return await refreshSpotifyToken(user.uid, user.spotifyRefreshToken);
  }, [refreshSpotifyToken]);

  // Setup automatic token refresh
  const setupTokenRefresh = useCallback((user: User) => {
    if (!user.spotifyRefreshToken) return;

    // Clear any existing interval
    if (refreshIntervalRef.current) {
      clearInterval(refreshIntervalRef.current);
    }

    // Set up refresh every 45 minutes (tokens expire in 1 hour)
    refreshIntervalRef.current = setInterval(async () => {
      console.log('⏰ Automatic token refresh triggered');
      await refreshSpotifyToken(user.uid, user.spotifyRefreshToken!);
    }, 45 * 60 * 1000);

    console.log('⏰ Token auto-refresh scheduled for user:', user.username);
  }, [refreshSpotifyToken]);

  // Initialize and manage Spotify tokens
  useEffect(() => {
    const initializeSpotify = async () => {
      if (!authUser) return;

      // If user has Spotify connected, validate token
      if (authUser.spotifyId && authUser.spotifyRefreshToken) {
        console.log('🎵 User has Spotify connected, validating token...');
        const validToken = await ensureValidToken(authUser);
        
        if (validToken) {
          // Setup auto-refresh for this user
          setupTokenRefresh(authUser);
        } else {
          console.warn('⚠️ Could not get valid Spotify token');
        }
      }
    };

    initializeSpotify();

    return () => {
      // Cleanup
      if (refreshIntervalRef.current) {
        clearInterval(refreshIntervalRef.current);
      }
    };
  }, [authUser, ensureValidToken, setupTokenRefresh]);

  return (
    <SpotifyPlayerProvider accessToken={authUser?.spotifyAccessToken || null}>
      {children}
    </SpotifyPlayerProvider>
  );
} 