import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

interface SpotifyArtist {
  id: string;
  name: string;
  followers: {
    total: number;
  };
  genres: string[];
  images: { url: string }[];
  popularity: number;
}

const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const SPOTIFY_CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;


// Helper function to refresh Spotify token
async function refreshSpotifyToken(refreshToken: string, username: string): Promise<string | null> {
  try {
    console.log('Refreshing Spotify token for followed artists...');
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

    console.log('Token refreshed successfully for followed artists');
    return tokenData.access_token;
  } catch (error) {
    console.error('Error refreshing token:', error);
    return null;
  }
}

// Helper function to make authenticated Spotify API calls with automatic token refresh
async function makeSpotifyRequest(url: string, accessToken: string, refreshToken: string, username: string): Promise<Response | null> {
  let response = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${accessToken}`
    }
  });

  // If token is expired (401), try to refresh it
  if (response.status === 401 && refreshToken) {
    console.log('Access token expired for followed artists, attempting refresh...');
    const newAccessToken = await refreshSpotifyToken(refreshToken, username);
    
    if (newAccessToken) {
      // Retry the request with the new token
      response = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${newAccessToken}`
        }
      });
    }
  }

  return response.ok ? response : null;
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

    if (!accessToken) {
      return NextResponse.json({ error: 'Spotify not connected' }, { status: 400 });
    }

    // Get user's followed artists
    const allFollowedArtists: SpotifyArtist[] = [];
    let nextUrl = 'https://api.spotify.com/v1/me/following?type=artist&limit=50';
    let pageCount = 0;

    // Paginate through all followed artists
    while (nextUrl && pageCount < 20) { // Safety limit to prevent infinite loops
      pageCount++;
      console.log(`Fetching page ${pageCount} of followed artists...`);
      
      const followedArtistsResponse = await makeSpotifyRequest(nextUrl, accessToken, refreshToken, username);

      if (!followedArtistsResponse) {
        console.error('Failed to fetch followed artists:', {
          page: pageCount,
          artistsCollectedSoFar: allFollowedArtists.length
        });
        
        return NextResponse.json({ 
          error: `Failed to fetch followed artists on page ${pageCount}`,
          details: {
            page: pageCount,
            artistsCollectedSoFar: allFollowedArtists.length
          }
        }, { status: 500 });
      }

      const followedData = await followedArtistsResponse.json();
      const batchSize = followedData.artists.items.length;
      console.log(`Page ${pageCount}: Got ${batchSize} artists, total so far: ${allFollowedArtists.length + batchSize}`);
      
      allFollowedArtists.push(...followedData.artists.items);
      
      // Check if there are more pages
      nextUrl = followedData.artists.next;
      console.log(`Next URL: ${nextUrl ? 'exists' : 'null'}`);
      
      // Small delay to avoid rate limiting
      if (nextUrl) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }

    console.log(`Total artists collected: ${allFollowedArtists.length} across ${pageCount} pages`);

    // Transform to a cleaner format
    const artists = allFollowedArtists.map((artist: SpotifyArtist) => ({
      id: artist.id,
      name: artist.name,
      followers: artist.followers.total,
      genres: artist.genres.slice(0, 3), // First 3 genres
      image: artist.images[0]?.url || '',
      popularity: artist.popularity
    }));

    return NextResponse.json({ 
      artists,
      total: allFollowedArtists.length,
      count: artists.length,
      pagesProcessed: pageCount
    });
  } catch (error) {
    console.error('Error fetching followed artists:', error);
    return NextResponse.json({ error: 'Failed to fetch followed artists' }, { status: 500 });
  }
} 