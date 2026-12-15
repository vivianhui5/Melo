import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { clearSpotifyConnection, isRevokedRefreshToken } from '@/lib/spotifyConnection';

interface SpotifyTrack {
  id: string;
  name: string;
  artists: { name: string }[];
  album: {
    name: string;
    images: { url: string }[];
    release_date: string;
  };
  preview_url: string | null;
  popularity: number;
}

const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const SPOTIFY_CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;

// Helper function to refresh Spotify token
async function refreshSpotifyToken(refreshToken: string, uid: string): Promise<string | null> {
  try {
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': 'Basic ' + btoa(SPOTIFY_CLIENT_ID + ':' + SPOTIFY_CLIENT_SECRET)
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken
      })
    });

    if (!response.ok) {
      console.error('Token refresh failed:', response.status, response.statusText);
      if (await isRevokedRefreshToken(response)) {
        await clearSpotifyConnection(uid);
      }
      return null;
    }

    const tokenData = await response.json();
    
    // Update the user's access token in Firestore
    const userRef = doc(db, 'users', uid);
    await updateDoc(userRef, {
      spotifyAccessToken: tokenData.access_token,
      // Refresh token might be updated too
      ...(tokenData.refresh_token && { spotifyRefreshToken: tokenData.refresh_token })
    });

    return tokenData.access_token;
  } catch (error) {
    console.error('Error refreshing token:', error);
    return null;
  }
}

// Helper function to make authenticated Spotify API calls with automatic token refresh and rate limit handling
async function makeSpotifyRequest(url: string, accessToken: string, refreshToken: string, uid: string): Promise<Response | null> {
  
  const maxRetries = 3;
  let retryCount = 0;
  
  while (retryCount <= maxRetries) {
    const response = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${accessToken}`
      }
    });

    // Handle rate limiting (429)
    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After');
      const waitTime = retryAfter ? parseInt(retryAfter) * 1000 : Math.pow(2, retryCount) * 1000; // Exponential backoff

      if (retryCount < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, waitTime));
        retryCount++;
        continue;
      } else {
        console.error('Max retries reached for rate limiting');
        return null;
      }
    }

    // Handle token expiration (401)
    if (response.status === 401 && refreshToken && retryCount === 0) {
      const newAccessToken = await refreshSpotifyToken(refreshToken, uid);
      
      if (newAccessToken) {
        // Update the access token for the retry
        accessToken = newAccessToken;
        retryCount++; // Increment to avoid infinite token refresh loops
        continue;
      } else {
        console.error('Token refresh failed, cannot retry request');
        return null;
      }
    }

    // If request was successful, return it
    if (response.ok) {
      return response;
    }

    // For other errors, log and return null
    const errorText = await response.text();
    console.error(`Request failed with status ${response.status}:`, errorText);
    return null;
  }

  return null;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const uid = searchParams.get('uid');

  if (!uid) {
    return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
  }

  try {
    // Get user's Spotify access token using UID
    const userRef = doc(db, 'users', uid);
    const userDoc = await getDoc(userRef);

    if (!userDoc.exists()) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const userData = userDoc.data();
    const accessToken = userData.spotifyAccessToken;
    const refreshToken = userData.spotifyRefreshToken;

    if (!accessToken) {
      return NextResponse.json({ error: 'Spotify not connected' }, { status: 400 });
    }

    // Get user's top tracks (what they're playing on repeat)
    // Try different time ranges in case user doesn't have enough short-term data
    const timeRanges = ['short_term', 'medium_term', 'long_term'];
    let topTracksResponse = null;

    for (const timeRange of timeRanges) {
      
      // Add small delay between attempts to avoid rate limiting
      if (timeRange !== 'short_term') {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      
      topTracksResponse = await makeSpotifyRequest(
        `https://api.spotify.com/v1/me/top/tracks?limit=20&time_range=${timeRange}`,
        accessToken,
        refreshToken,
        uid
      );

      if (topTracksResponse) {
        break;
      }
    }

    if (!topTracksResponse) {
      console.error('Failed to fetch top tracks with all time ranges after token refresh attempts');

      return NextResponse.json({ error: 'Failed to fetch top tracks' }, { status: 500 });
    }

    const topTracks = await topTracksResponse.json();

    // Transform to our format
    const tracks = topTracks.items.map((track: SpotifyTrack) => ({
      id: track.id,
      trackName: track.name,
      artistName: track.artists[0].name,
      albumName: track.album.name,
      albumImage: track.album.images[0]?.url || '',
      releaseDate: track.album.release_date,
      previewUrl: track.preview_url,
      popularity: track.popularity
    }));

    return NextResponse.json({ tracks });
  } catch (error) {
    console.error('Error fetching top tracks:', error);
    return NextResponse.json({ error: 'Failed to fetch top tracks' }, { status: 500 });
  }
} 