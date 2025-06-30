import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

interface SpotifyAlbum {
  id: string;
  name: string;
  artists: { name: string }[];
  images: { url: string }[];
  release_date: string;
  album_type: string;
}

const SPOTIFY_CLIENT_ID = '5ef635a25d934d2893aabe08fe2216f4';
const SPOTIFY_CLIENT_SECRET = 'REDACTED';

async function refreshSpotifyToken(refreshToken: string, username: string): Promise<string | null> {
  try {
    console.log('Refreshing Spotify token for new releases...');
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
    
    // Update the user's access token in Firestore (same as top tracks)
    const userRef = doc(db, 'users', username);
    await updateDoc(userRef, {
      spotifyAccessToken: tokenData.access_token,
      ...(tokenData.refresh_token && { spotifyRefreshToken: tokenData.refresh_token })
    });

    console.log('Token refreshed successfully for new releases');
    return tokenData.access_token;
  } catch (error) {
    console.error('Error refreshing token:', error);
    return null;
  }
}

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

    // Handle rate limiting (429) - same logic as top tracks
    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After');
      const waitTime = retryAfter ? parseInt(retryAfter) * 1000 : Math.pow(2, retryCount) * 1000;
      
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

    // Handle token expiration (401) - same logic as top tracks
    if (response.status === 401 && refreshToken && retryCount === 0) {
      console.log('Access token expired for new releases, attempting refresh...');
      const newAccessToken = await refreshSpotifyToken(refreshToken, username);
      
      if (newAccessToken) {
        console.log('Token refresh successful, retrying request...');
        accessToken = newAccessToken;
        retryCount++;
        continue;
      } else {
        console.error('Token refresh failed, cannot retry request');
        return null;
      }
    }

    if (response.ok) {
      return response;
    }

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
    // Get user's Spotify access token (same as top tracks)
    const userRef = doc(db, 'users', username);
    const userDoc = await getDoc(userRef);

    if (!userDoc.exists()) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const userData = userDoc.data();
    const accessToken = userData.spotifyAccessToken;
    const refreshToken = userData.spotifyRefreshToken;

    console.log(`New releases request for user: ${username}`);
    console.log(`Has access token: ${!!accessToken}`);
    console.log(`Has refresh token: ${!!refreshToken}`);

    if (!accessToken) {
      return NextResponse.json({ error: 'Spotify not connected' }, { status: 400 });
    }

    // Use Spotify's new releases endpoint - SINGLE API CALL
    console.log('Fetching Spotify new releases...');
    const newReleasesResponse = await makeSpotifyRequest(
      'https://api.spotify.com/v1/browse/new-releases?market=US&limit=20',
      accessToken,
      refreshToken,
      username
    );

    if (!newReleasesResponse) {
      console.error('Failed to fetch new releases');
      return NextResponse.json({ error: 'Failed to fetch new releases' }, { status: 500 });
    }

    const newReleasesData = await newReleasesResponse.json();
    const albums = newReleasesData.albums?.items || [];

    console.log(`Successfully fetched ${albums.length} new releases`);

    // Transform albums to tracks format (no additional API calls)
    const tracks = albums.slice(0, 20).map((album: SpotifyAlbum) => ({
      id: album.id, // Use album ID as track ID for now
      trackName: album.name, // Use album name as track name
      artistName: album.artists[0]?.name || 'Unknown Artist',
      albumName: album.name,
      albumImage: album.images[0]?.url || '',
      releaseDate: album.release_date,
      previewUrl: null // Albums don't have preview URLs, would need track data
    }));

    console.log(`Returning ${tracks.length} new releases`);
    return NextResponse.json({ tracks });

  } catch (error) {
    console.error('Error fetching new releases:', error);
    return NextResponse.json({ error: 'Failed to fetch new releases' }, { status: 500 });
  }
}