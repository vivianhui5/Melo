'use client';

import { useState } from 'react';

interface TokenTestResult {
  scope: string;
  status?: number;
  success: boolean;
  error?: string | null;
  data?: unknown;
}

export default function SpotifyTokenTester() {
  const [results, setResults] = useState<Record<string, TokenTestResult> | null>(null);
  const [loading, setLoading] = useState(false);

  const testToken = async () => {
    setLoading(true);
    const token = 'BQB3miyQuvf8hWIjRr027Or2vlOjjxCqgJgQPbXGjEesr2OzXhYefI9BQNQgy6-NY8WbE512YcohK8H7OSRMPZ6M2O8hEaHHfQGDV_LLajivEdNoAy-ad7XLiWOB7iCium2MHB7SkEfGJMgvHRhxM2X4OBdOX4Ox--4npOWjU3CD3QHw3uDe0Ru9zug9g8FSYFT2vZnQnqB7i4l7xZ1YizGVv8-JB6Ks1FJQbEMaGSoZWlPMfhFdeZYTcUbHFp-2nRd2';

    try {
      const tests = {
        profile: { url: 'https://api.spotify.com/v1/me', scope: 'user-read-private' },
        player: { url: 'https://api.spotify.com/v1/me/player', scope: 'user-read-playback-state' },
        devices: { url: 'https://api.spotify.com/v1/me/player/devices', scope: 'user-read-playback-state' },
        // This endpoint requires streaming scope for Web Playback SDK
        play: { url: 'https://api.spotify.com/v1/me/player/play', scope: 'user-modify-playback-state + streaming' }
      };

      const results: Record<string, TokenTestResult> = {};

      for (const [key, test] of Object.entries(tests)) {
        try {
          const response = await fetch(test.url, {
            headers: {
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json'
            }
          });

          results[key] = {
            scope: test.scope,
            status: response.status,
            success: response.ok,
            error: response.ok ? null : `${response.status} ${response.statusText}`
          };

          if (response.ok && key === 'profile') {
            const data = await response.json();
            results[key].data = data;
          }
        } catch {
          results[key] = {
            scope: test.scope,
            success: false,
            error: 'Network error'
          };
        }
      }

      setResults(results);
    } catch (error) {
      console.error('Token test failed:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 bg-white rounded-lg shadow-lg">
      <h3 className="text-lg font-semibold mb-4">Spotify Token Scope Tester</h3>
      
      <button
        onClick={testToken}
        disabled={loading}
        className="bg-green-500 text-white px-4 py-2 rounded hover:bg-green-600 disabled:opacity-50"
      >
        {loading ? 'Testing...' : 'Test Token Scopes'}
      </button>

      {results && (
        <div className="mt-6 space-y-4">
          <h4 className="font-semibold">Test Results:</h4>
          {Object.entries(results).map(([endpoint, result]: [string, TokenTestResult]) => (
            <div key={endpoint} className="border p-3 rounded">
              <div className="flex items-center justify-between">
                <span className="font-medium">{endpoint.toUpperCase()}</span>
                <span className={`px-2 py-1 rounded text-sm ${
                  result.success ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                }`}>
                  {result.success ? '✅ Success' : '❌ Failed'}
                </span>
              </div>
              <div className="text-sm text-gray-600 mt-1">
                Required scope: {result.scope}
              </div>
              {result.error && (
                <div className="text-sm text-red-600 mt-1">
                  Error: {result.error}
                </div>
              )}
              {result.status && (
                <div className="text-sm text-gray-500 mt-1">
                  HTTP Status: {result.status}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
} 