import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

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
async function refreshSpotifyToken(refreshToken: string, username: string): Promise<string | null> {
  try {
    console.log('Refreshing Spotify token for top tracks...');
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
      return null;
    }

    const tokenData = await response.json();
    
    // Update the user's access token in Firestore
    const userRef = doc(db, 'users', username);
    await updateDoc(userRef, {
      spotifyAccessToken: tokenData.access_token,
      // Refresh token might be updated too
      ...(tokenData.refresh_token && { spotifyRefreshToken: tokenData.refresh_token })
    });

    console.log('Token refreshed successfully for top tracks');
    return tokenData.access_token;
  } catch (error) {
    console.error('Error refreshing token:', error);
    return null;
  }
}

// Helper function to make authenticated Spotify API calls with automatic token refresh and rate limit handling
async function makeSpotifyRequest(url: string, accessToken: string, refreshToken: string, username: string): Promise<Response | null> {
  console.log(`Making Spotify request to: ${url}`);
  
  const maxRetries = 3;
  let retryCount = 0;
  
  while (retryCount <= maxRetries) {
    const response = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${accessToken}`
      }
    });

    console.log(`Response status: ${response.status} (attempt ${retryCount + 1})`);

    // Handle rate limiting (429)
    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After');
      const waitTime = retryAfter ? parseInt(retryAfter) * 1000 : Math.pow(2, retryCount) * 1000; // Exponential backoff
      
      console.log(`Rate limited. Waiting ${waitTime}ms before retry (attempt ${retryCount + 1}/${maxRetries + 1})`);
      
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
      console.log('Access token expired for top tracks, attempting refresh...');
      const newAccessToken = await refreshSpotifyToken(refreshToken, username);
      
      if (newAccessToken) {
        console.log('Token refresh successful, retrying request...');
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
  const username = searchParams.get('username');

  if (!username) {
    return NextResponse.json({ error: 'Username is required' }, { status: 400 });
  }

  try {
    // Get user's Spotify access token
    const userRef = doc(db, 'users', username);
    const userDoc = await getDoc(userRef);

    if (!userDoc.exists()) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const userData = userDoc.data();
    const accessToken = userData.spotifyAccessToken;
    const refreshToken = userData.spotifyRefreshToken;

    console.log(`Top tracks request for user: ${username}`);
    console.log(`Has access token: ${!!accessToken}`);
    console.log(`Has refresh token: ${!!refreshToken}`);
    console.log(`Access token length: ${accessToken?.length || 0}`);

    if (!accessToken) {
      return NextResponse.json({ error: 'Spotify not connected' }, { status: 400 });
    }

    // Get user's top tracks (what they're playing on repeat)
    // Try different time ranges in case user doesn't have enough short-term data
    const timeRanges = ['short_term', 'medium_term', 'long_term'];
    let topTracksResponse = null;
    let usedTimeRange = '';

    for (const timeRange of timeRanges) {
      console.log(`Trying time range: ${timeRange}`);
      
      // Add small delay between attempts to avoid rate limiting
      if (timeRange !== 'short_term') {
        console.log('Adding delay to avoid rate limiting...');
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      
      topTracksResponse = await makeSpotifyRequest(
        `https://api.spotify.com/v1/me/top/tracks?limit=20&time_range=${timeRange}`,
        accessToken,
        refreshToken,
        username
      );

      if (topTracksResponse) {
        usedTimeRange = timeRange;
        console.log(`Successfully got top tracks with time range: ${timeRange}`);
        break;
      } else {
        console.log(`Failed to get top tracks with time range: ${timeRange}`);
      }
    }

    if (!topTracksResponse) {
      console.error('Failed to fetch top tracks with all time ranges after token refresh attempts');
      
      // Let's try to get more specific error information
      console.log('Attempting direct API call to get more error details...');
      try {
        const directResponse = await fetch('https://api.spotify.com/v1/me/top/tracks?limit=20&time_range=medium_term', {
          headers: {
            'Authorization': `Bearer ${accessToken}`
          }
        });
        const errorData = await directResponse.text();
        console.log(`Direct API call status: ${directResponse.status}, response: ${errorData}`);
      } catch (directError) {
        console.error('Direct API call also failed:', directError);
      }
      
      return NextResponse.json({ error: 'Failed to fetch top tracks' }, { status: 500 });
    }

    const topTracks = await topTracksResponse.json();
    console.log(`Successfully fetched ${topTracks.items?.length || 0} top tracks using ${usedTimeRange} time range`);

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