'use client';

import { useState, useEffect } from 'react';
import { MusicalNoteIcon } from '@heroicons/react/24/solid';
import { CheckCircleIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';

interface User {
  username: string;
  spotifyId?: string;
  spotifyDisplayName?: string;
  spotifyAccessToken?: string;
  spotifyConnectedAt?: string;
}

interface SpotifyConnectionProps {
  user: User;
  onUserUpdate: (updatedUser: User) => void;
}

interface ConnectionStatus {
  isConnected: boolean;
  hasValidToken: boolean;
  hasStreamingAccess: boolean;
  needsReconnect: boolean;
  error?: string;
}

export default function SpotifyConnection({ user, onUserUpdate }: SpotifyConnectionProps) {
  const [status, setStatus] = useState<ConnectionStatus>({
    isConnected: false,
    hasValidToken: false,
    hasStreamingAccess: false,
    needsReconnect: false
  });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  // Check Spotify connection status
  const checkConnectionStatus = async () => {
    if (!user.spotifyAccessToken) {
      setStatus({
        isConnected: false,
        hasValidToken: false,
        hasStreamingAccess: false,
        needsReconnect: false
      });
      return;
    }

    try {
      // Test if token is valid
      const profileResponse = await fetch('https://api.spotify.com/v1/me', {
        headers: { 'Authorization': `Bearer ${user.spotifyAccessToken}` }
      });

      if (!profileResponse.ok) {
        setStatus({
          isConnected: true,
          hasValidToken: false,
          hasStreamingAccess: false,
          needsReconnect: true,
          error: 'Token expired'
        });
        return;
      }

      // Test if streaming scope is available
      const devicesResponse = await fetch('https://api.spotify.com/v1/me/player/devices', {
        headers: { 'Authorization': `Bearer ${user.spotifyAccessToken}` }
      });

      const hasStreamingAccess = devicesResponse.status !== 403;

      setStatus({
        isConnected: true,
        hasValidToken: true,
        hasStreamingAccess,
        needsReconnect: !hasStreamingAccess,
        error: !hasStreamingAccess ? 'Missing streaming permissions' : undefined
      });

    } catch (error) {
      setStatus({
        isConnected: true,
        hasValidToken: false,
        hasStreamingAccess: false,
        needsReconnect: true,
        error: 'Connection test failed'
      });
    }
  };

  // Connect/Reconnect to Spotify
  const handleConnect = () => {
    setLoading(true);
    window.location.href = `/api/spotify/auth?username=${user.username}`;
  };

  // Refresh user data after connection
  const refreshUserData = async () => {
    try {
      const response = await fetch(`/api/users/${user.username}?includeTokens=true`);
      if (response.ok) {
        const updatedUser = await response.json();
        onUserUpdate(updatedUser);
        await checkConnectionStatus();
      }
    } catch (error) {
      console.error('Failed to refresh user data:', error);
    }
  };

  // Check connection status on mount and when user changes
  useEffect(() => {
    checkConnectionStatus();
  }, [user.spotifyAccessToken]);

  // Handle success/error messages from URL params
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const spotifySuccess = urlParams.get('spotify_success');
    const spotifyError = urlParams.get('spotify_error');

    if (spotifySuccess) {
      setMessage('✅ Spotify connected successfully!');
      refreshUserData();
      // Clean up URL
      window.history.replaceState({}, '', window.location.pathname);
    } else if (spotifyError) {
      setMessage('❌ Failed to connect Spotify. Please try again.');
    }

    if (message) {
      setTimeout(() => setMessage(''), 5000);
    }
  }, []);

  const getStatusIcon = () => {
    if (!status.isConnected) {
      return <div className="w-3 h-3 bg-gray-500 rounded-full" />;
    }
    if (status.hasValidToken && status.hasStreamingAccess) {
      return <CheckCircleIcon className="w-5 h-5 text-green-400" />;
    }
    return <ExclamationTriangleIcon className="w-5 h-5 text-yellow-400" />;
  };

  const getStatusText = () => {
    if (!status.isConnected) {
      return 'Not connected';
    }
    if (status.hasValidToken && status.hasStreamingAccess) {
      return 'Connected & Ready for playback';
    }
    if (status.hasValidToken && !status.hasStreamingAccess) {
      return 'Connected but missing streaming permissions';
    }
    return 'Connection issues detected';
  };

  const getActionButton = () => {
    if (!status.isConnected) {
      return (
        <button
          onClick={handleConnect}
          disabled={loading}
          className="px-4 py-2 bg-green-500/20 hover:bg-green-500/30 border border-green-500/30 rounded-lg text-green-400 text-sm transition-colors disabled:opacity-50"
        >
          {loading ? 'Connecting...' : 'Connect Spotify'}
        </button>
      );
    }

    if (status.needsReconnect) {
      return (
        <button
          onClick={handleConnect}
          disabled={loading}
          className="px-4 py-2 bg-yellow-500/20 hover:bg-yellow-500/30 border border-yellow-500/30 rounded-lg text-yellow-400 text-sm transition-colors disabled:opacity-50"
        >
          {loading ? 'Reconnecting...' : 'Fix Connection'}
        </button>
      );
    }

    return (
      <div className="flex gap-2">
        <button
          onClick={checkConnectionStatus}
          className="px-3 py-2 bg-blue-500/20 hover:bg-blue-500/30 border border-blue-500/30 rounded-lg text-blue-400 text-sm transition-colors"
        >
          Test Connection
        </button>
        <button
          onClick={handleConnect}
          disabled={loading}
          className="px-3 py-2 bg-green-500/20 hover:bg-green-500/30 border border-green-500/30 rounded-lg text-green-400 text-sm transition-colors disabled:opacity-50"
        >
          Reconnect
        </button>
      </div>
    );
  };

  return (
    <div className="p-6 bg-black/20 rounded-lg">
      {/* Success/Error Messages */}
      {message && (
        <div className="mb-4 p-3 bg-zinc-800/50 border border-zinc-700 rounded text-sm text-zinc-300">
          {message}
        </div>
      )}

      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-4">
          <div className="w-12 h-12 bg-green-500 rounded-full flex items-center justify-center">
            <MusicalNoteIcon className="w-6 h-6 text-white" />
          </div>
          <div>
            <div className="flex items-center space-x-2 mb-1">
              <h3 className="text-lg font-light text-white">Spotify</h3>
              {getStatusIcon()}
            </div>
            <p className="text-sm text-zinc-400">{getStatusText()}</p>
            {status.isConnected && user.spotifyDisplayName && (
              <p className="text-xs text-zinc-500 mt-1">
                Connected as {user.spotifyDisplayName}
              </p>
            )}
            {status.error && (
              <p className="text-xs text-yellow-400 mt-1">
                ⚠️ {status.error}
              </p>
            )}
          </div>
        </div>
        
        <div>
          {getActionButton()}
        </div>
      </div>

      {/* Debug Info (only show if there are issues) */}
      {status.isConnected && (status.needsReconnect || !status.hasStreamingAccess) && (
        <div className="mt-4 p-3 bg-yellow-900/20 border border-yellow-500/20 rounded">
          <p className="text-yellow-400 text-sm font-medium mb-1">Connection Details:</p>
          <div className="text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-zinc-400">Token Valid:</span>
              <span className={status.hasValidToken ? 'text-green-400' : 'text-red-400'}>
                {status.hasValidToken ? 'Yes' : 'No'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Streaming Access:</span>
              <span className={status.hasStreamingAccess ? 'text-green-400' : 'text-red-400'}>
                {status.hasStreamingAccess ? 'Yes' : 'No'}
              </span>
            </div>
          </div>
          {!status.hasStreamingAccess && (
            <p className="text-yellow-300 text-xs mt-2">
              💡 Click "Fix Connection" to get streaming permissions for audio playback
            </p>
          )}
        </div>
      )}
    </div>
  );
} 