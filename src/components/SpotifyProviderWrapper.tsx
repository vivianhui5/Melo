'use client';

import { useState, useEffect, ReactNode, useCallback, useRef } from 'react';
import { SpotifyPlayerProvider } from '@/contexts/SpotifyPlayerContext';

interface User {
  username: string;
  spotifyAccessToken?: string;
  spotifyRefreshToken?: string;
  spotifyId?: string;
  tokenRefreshedAt?: string;
}

interface SpotifyProviderWrapperProps {
  children: ReactNode;
}

export default function SpotifyProviderWrapper({ children }: SpotifyProviderWrapperProps) {
  const [user, setUser] = useState<User | null>(null);
  const [isRefreshingToken, setIsRefreshingToken] = useState(false);
  const refreshIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const lastRefreshTimeRef = useRef<number>(0);
  const isValidatingRef = useRef<boolean>(false);

  // More aggressive token refresh function
  const refreshSpotifyToken = useCallback(async (username: string, refreshToken: string, force = false) => {
    // Prevent multiple simultaneous refreshes unless forced
    if (isRefreshingToken && !force) {
      console.log('🔄 Token refresh already in progress, skipping...');
      return null;
    }
    
    // Rate limit: don't refresh more than once every 2 minutes unless forced
    const now = Date.now();
    if (!force && now - lastRefreshTimeRef.current < 2 * 60 * 1000) {
      console.log('🔄 Token refresh rate limited, skipping...');
      return null;
    }
    
    setIsRefreshingToken(true);
    lastRefreshTimeRef.current = now;
    
    try {
      console.log('🔄 Refreshing Spotify token for:', username, force ? '(forced)' : '(auto)');
      
      const response = await fetch('/api/spotify/refresh-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, refreshToken })
      });

      if (response.ok) {
        const data = await response.json();
        
        // Update user data with new token and timestamp
        const updatedUser = {
          username,
          spotifyAccessToken: data.access_token,
          tokenRefreshedAt: new Date().toISOString(),
          ...(data.refresh_token && { spotifyRefreshToken: data.refresh_token }),
          spotifyId: user?.spotifyId || 'connected' // Preserve spotifyId
        };
        
        localStorage.setItem('user', JSON.stringify(updatedUser));
        setUser(updatedUser);
        
        console.log('✅ Spotify token refreshed successfully');
        return data.access_token;
      } else {
        const errorText = await response.text();
        console.error('❌ Failed to refresh Spotify token:', response.status, errorText);
        
        // If refresh token is invalid, we need user to reconnect
        if (response.status === 400) {
          console.error('🔑 Refresh token expired - user needs to reconnect Spotify');
          // Clear invalid tokens
          const updatedUser = { ...user };
          delete updatedUser.spotifyAccessToken;
          delete updatedUser.spotifyRefreshToken;
          delete updatedUser.spotifyId;
          localStorage.setItem('user', JSON.stringify(updatedUser));
          setUser(updatedUser as User);
        }
        
        return null;
      }
    } catch (error) {
      console.error('❌ Error refreshing Spotify token:', error);
      return null;
    } finally {
      setIsRefreshingToken(false);
    }
  }, [user, isRefreshingToken]);

  // Smart token validation that considers token age
  const ensureValidToken = useCallback(async (userData: User, force = false) => {
    // Prevent recursive calls
    if (isValidatingRef.current && !force) {
      console.log('🔄 Token validation already in progress, skipping...');
      return userData.spotifyAccessToken;
    }
    
    if (!userData.spotifyAccessToken || !userData.spotifyRefreshToken) {
      console.log('⚠️ No Spotify tokens available');
      return null;
    }

    isValidatingRef.current = true;
    
    try {
      // Check token age - if older than 50 minutes, refresh proactively
      const tokenAge = userData.tokenRefreshedAt ? 
        (Date.now() - new Date(userData.tokenRefreshedAt).getTime()) / (1000 * 60) : 
        60; // If no timestamp, assume it needs refresh

      if (force || tokenAge > 50) {
        console.log(`🔄 Token is ${Math.round(tokenAge)} minutes old, refreshing proactively...`);
        return await refreshSpotifyToken(userData.username, userData.spotifyRefreshToken, force);
      }

      // Test if current token is valid for basic API calls
      const testResponse = await fetch('https://api.spotify.com/v1/me', {
        headers: { 'Authorization': `Bearer ${userData.spotifyAccessToken}` }
      });

      if (testResponse.ok) {
        console.log('✅ Spotify token is valid');
        return userData.spotifyAccessToken;
      } else if (testResponse.status === 401) {
        console.log('🔄 Spotify token invalid, refreshing...');
        return await refreshSpotifyToken(userData.username, userData.spotifyRefreshToken, true);
      }

      return userData.spotifyAccessToken;
    } catch (error) {
      console.error('❌ Error validating Spotify token:', error);
      // Don't try to refresh on network errors
      return userData.spotifyAccessToken;
    } finally {
      isValidatingRef.current = false;
    }
  }, [refreshSpotifyToken]);

  // Setup auto-refresh system
  const setupTokenRefresh = useCallback((userData: User) => {
    // Clear existing interval
    if (refreshIntervalRef.current) {
      clearInterval(refreshIntervalRef.current);
    }

    if (!userData.spotifyId || !userData.spotifyRefreshToken) {
      return;
    }

    // Refresh every 30 minutes to stay ahead of the 1-hour expiration
    refreshIntervalRef.current = setInterval(async () => {
      console.log('⏰ Auto-refresh timer triggered');
      const currentUser = JSON.parse(localStorage.getItem('user') || '{}');
      if (currentUser.spotifyId && currentUser.spotifyRefreshToken) {
        await refreshSpotifyToken(currentUser.username, currentUser.spotifyRefreshToken);
      }
    }, 30 * 60 * 1000); // 30 minutes

    console.log('⏰ Token auto-refresh scheduled every 30 minutes');
  }, [refreshSpotifyToken]);

  // Initialize user data only once
  useEffect(() => {
    const initializeUser = async () => {
      const userStr = localStorage.getItem('user');
      if (userStr) {
        const userData = JSON.parse(userStr);
        
        // If user has Spotify connected, validate token once
        if (userData.spotifyId && userData.spotifyRefreshToken) {
          console.log('🎵 User has Spotify connected, validating token...');
          const validToken = await ensureValidToken(userData);
          
          if (validToken) {
            const updatedUser = { ...userData, spotifyAccessToken: validToken };
            setUser(updatedUser);
            
            // Update localStorage if token was refreshed
            if (validToken !== userData.spotifyAccessToken) {
              localStorage.setItem('user', JSON.stringify(updatedUser));
            }
            
            // Setup auto-refresh for this user
            setupTokenRefresh(updatedUser);
          } else {
            console.warn('⚠️ Could not get valid Spotify token');
            setUser(userData);
          }
        } else {
          setUser(userData);
        }
      }
    };

    initializeUser();

    // Only setup minimal event listeners
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'user') {
        const userStr = e.newValue;
        if (userStr) {
          const userData = JSON.parse(userStr);
          setUser(userData);
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);

    return () => {
      // Cleanup
      if (refreshIntervalRef.current) {
        clearInterval(refreshIntervalRef.current);
      }
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []); // Empty dependency array to run only once

  return (
    <SpotifyPlayerProvider accessToken={user?.spotifyAccessToken || null}>
      {children}
    </SpotifyPlayerProvider>
  );
} 