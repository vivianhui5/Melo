'use client';

import { useState } from 'react';

interface TokenInfo {
  scopes: string[];
  hasStreaming: boolean;
  isValid: boolean;
}

export default function SpotifyTokenDebug({ accessToken }: { accessToken: string | null }) {
  const [tokenInfo, setTokenInfo] = useState<TokenInfo | null>(null);
  const [loading, setLoading] = useState(false);

  const checkToken = async () => {
    if (!accessToken) return;
    
    setLoading(true);
    try {
      // Check what scopes the current token has
      const response = await fetch('https://api.spotify.com/v1/me', {
        headers: {
          'Authorization': `Bearer ${accessToken}`
        }
      });

      if (response.ok) {
        // Token is valid, but check if streaming works
        const streamingTest = await fetch('https://api.spotify.com/v1/me/player/devices', {
          headers: {
            'Authorization': `Bearer ${accessToken}`
          }
        });

        setTokenInfo({
          scopes: ['unknown'], // Spotify doesn't return scopes in API calls
          hasStreaming: streamingTest.status !== 403,
          isValid: true
        });
      } else {
        setTokenInfo({
          scopes: [],
          hasStreaming: false,
          isValid: false
        });
      }
    } catch (error) {
      console.error('Token check failed:', error);
    } finally {
      setLoading(false);
    }
  };

  if (!accessToken) {
    return (
      <div className="p-4 bg-red-900/20 border border-red-500/20 rounded-lg">
        <p className="text-red-400">❌ No Spotify token found</p>
        <p className="text-sm text-red-300 mt-1">You need to connect Spotify first</p>
      </div>
    );
  }

  return (
    <div className="p-4 bg-zinc-900/50 border border-zinc-700 rounded-lg">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-white font-medium">Spotify Token Status</h3>
        <button
          onClick={checkToken}
          disabled={loading}
          className="px-3 py-1 bg-blue-500/20 hover:bg-blue-500/30 border border-blue-500/30 rounded text-blue-400 text-sm transition-colors disabled:opacity-50"
        >
          {loading ? 'Checking...' : 'Check Token'}
        </button>
      </div>

      {tokenInfo && (
        <div className="space-y-2 text-sm">
          <div className="flex items-center space-x-2">
            <span className={tokenInfo.isValid ? 'text-green-400' : 'text-red-400'}>
              {tokenInfo.isValid ? '✅' : '❌'}
            </span>
            <span className="text-zinc-300">
              Token {tokenInfo.isValid ? 'Valid' : 'Invalid'}
            </span>
          </div>
          
          <div className="flex items-center space-x-2">
            <span className={tokenInfo.hasStreaming ? 'text-green-400' : 'text-red-400'}>
              {tokenInfo.hasStreaming ? '✅' : '❌'}
            </span>
            <span className="text-zinc-300">
              Streaming {tokenInfo.hasStreaming ? 'Enabled' : 'Missing'}
            </span>
          </div>

          {!tokenInfo.hasStreaming && (
            <div className="mt-3 p-3 bg-yellow-900/20 border border-yellow-500/20 rounded">
              <p className="text-yellow-400 text-sm">
                🔧 Your token is missing the streaming scope needed for audio playback
              </p>
              <p className="text-yellow-300 text-xs mt-1">
                Click &quot;Reconnect&quot; below to get a token with all required permissions
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
} 