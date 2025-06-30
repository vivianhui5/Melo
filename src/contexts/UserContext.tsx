'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';

interface User {
  username: string;
  phoneNumber?: string;
  createdAt: string;
  spotifyId?: string;
  spotifyDisplayName?: string;
  spotifyImage?: string;
  spotifyConnectedAt?: string;
  spotifyAccessToken?: string;
  spotifyRefreshToken?: string;
}

interface SpotifyStatus {
  isConnected: boolean;
  hasValidToken: boolean;
  hasStreamingAccess: boolean;
  needsReconnect: boolean;
  error?: string;
}

interface UserContextType {
  user: User | null;
  spotifyStatus: SpotifyStatus;
  isLoading: boolean;
  refreshUser: () => Promise<void>;
  logout: () => void;
  updateSpotifyStatus: (status: Partial<SpotifyStatus>) => void;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [spotifyStatus, setSpotifyStatus] = useState<SpotifyStatus>({
    isConnected: false,
    hasValidToken: false,
    hasStreamingAccess: false,
    needsReconnect: false
  });
  const [isLoading, setIsLoading] = useState(true);

  // Check Spotify connection status
  const checkSpotifyStatus = async (accessToken: string): Promise<SpotifyStatus> => {
    try {
      console.log('🔍 Checking Spotify status...');
      
      // Test if token is valid
      const profileResponse = await fetch('https://api.spotify.com/v1/me', {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });

      if (!profileResponse.ok) {
        return {
          isConnected: true,
          hasValidToken: false,
          hasStreamingAccess: false,
          needsReconnect: true,
          error: 'Token expired or invalid'
        };
      }

      // Test if streaming scope is available
      const devicesResponse = await fetch('https://api.spotify.com/v1/me/player/devices', {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });

      const hasStreamingAccess = devicesResponse.status !== 403;
      
      console.log('✅ Spotify status check complete:', {
        hasValidToken: true,
        hasStreamingAccess,
        deviceResponseStatus: devicesResponse.status
      });

      return {
        isConnected: true,
        hasValidToken: true,
        hasStreamingAccess,
        needsReconnect: !hasStreamingAccess,
        error: !hasStreamingAccess ? 'Missing streaming permissions - please reconnect' : undefined
      };

    } catch (error) {
      console.error('Spotify status check failed:', error);
      return {
        isConnected: true,
        hasValidToken: false,
        hasStreamingAccess: false,
        needsReconnect: true,
        error: 'Connection test failed'
      };
    }
  };

  // Refresh user data from server
  const refreshUser = async () => {
    const userStr = localStorage.getItem('user');
    if (!userStr) {
      setIsLoading(false);
      return;
    }

    const userData = JSON.parse(userStr);
    
    try {
      console.log('🔄 Refreshing user data with tokens...');
      
      // ALWAYS include tokens to get complete data
      const response = await fetch(`/api/users/${userData.username}?includeTokens=true`);
      
      if (response.ok) {
        const latestUserData = await response.json();
        
        console.log('✅ User data refreshed:', {
          username: latestUserData.username,
          hasSpotifyToken: !!latestUserData.spotifyAccessToken,
          spotifyId: latestUserData.spotifyId
        });
        
        setUser(latestUserData);
        localStorage.setItem('user', JSON.stringify(latestUserData));
        
        // Check Spotify status if token exists
        if (latestUserData.spotifyAccessToken) {
          const status = await checkSpotifyStatus(latestUserData.spotifyAccessToken);
          setSpotifyStatus(status);
        } else {
          setSpotifyStatus({
            isConnected: false,
            hasValidToken: false,
            hasStreamingAccess: false,
            needsReconnect: false
          });
        }
      } else {
        console.error('Failed to refresh user data:', response.status);
      }
    } catch (error) {
      console.error('Error refreshing user data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // Initialize user on mount
  useEffect(() => {
    refreshUser();
  }, []);

  // Handle URL params for Spotify auth success/error
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const spotifySuccess = urlParams.get('spotify_success');
    const spotifyError = urlParams.get('spotify_error');

    if (spotifySuccess) {
      console.log('✅ Spotify connection successful, refreshing user data...');
      refreshUser();
      // Clean up URL
      window.history.replaceState({}, '', window.location.pathname);
    } else if (spotifyError) {
      console.error('❌ Spotify connection failed:', spotifyError);
      setSpotifyStatus(prev => ({
        ...prev,
        error: 'Failed to connect Spotify'
      }));
    }
  }, []);

  const logout = () => {
    setUser(null);
    setSpotifyStatus({
      isConnected: false,
      hasValidToken: false,
      hasStreamingAccess: false,
      needsReconnect: false
    });
    localStorage.removeItem('user');
  };

  const updateSpotifyStatus = (status: Partial<SpotifyStatus>) => {
    setSpotifyStatus(prev => ({ ...prev, ...status }));
  };

  const value: UserContextType = {
    user,
    spotifyStatus,
    isLoading,
    refreshUser,
    logout,
    updateSpotifyStatus
  };

  return (
    <UserContext.Provider value={value}>
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  const context = useContext(UserContext);
  if (context === undefined) {
    throw new Error('useUser must be used within a UserProvider');
  }
  return context;
} 