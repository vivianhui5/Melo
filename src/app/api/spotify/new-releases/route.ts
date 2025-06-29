import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

interface SpotifyArtist {
  id: string;
  name: string;
}

interface SpotifyAlbum {
  id: string;
  name: string;
  artists: SpotifyArtist[];
  images: { url: string }[];
  release_date: string;
  album_type: string;
}

const SPOTIFY_CLIENT_ID = '5ef635a25d934d2893aabe08fe2216f4';
const SPOTIFY_CLIENT_SECRET = 'REDACTED';

// Helper function to refresh Spotify token
async function refreshSpotifyToken(refreshToken: string, username: string): Promise<string | null> {
  try {
    console.log('Refreshing Spotify token...');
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

    console.log('Token refreshed successfully');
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
    console.log('Access token expired, attempting refresh...');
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

    // Step 1: Get all followed artists with pagination
    const allFollowedArtists: SpotifyArtist[] = [];
    let nextUrl = 'https://api.spotify.com/v1/me/following?type=artist&limit=50';
    let pageCount = 0;

    while (nextUrl && pageCount < 10) { // Limit pages to prevent timeout
      pageCount++;
      console.log(`Fetching page ${pageCount} of followed artists...`);
      
      const followedResponse = await makeSpotifyRequest(nextUrl, accessToken, refreshToken, username);

      if (!followedResponse) {
        console.error('Failed to fetch followed artists');
        break; // Exit loop on error, continue with what we have
      }

      const followedData = await followedResponse.json();
      allFollowedArtists.push(...followedData.artists.items);
      nextUrl = followedData.artists.next;
      
      // Small delay to avoid rate limiting
      if (nextUrl) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }

    console.log(`Found ${allFollowedArtists.length} followed artists`);
    console.log('First 5 followed artists:', allFollowedArtists.slice(0, 5).map(a => a.name));

    if (allFollowedArtists.length === 0) {
      console.log('No followed artists found, falling back to general releases');
      return await getFallbackNewReleases(accessToken, refreshToken, username);
    }

    // Step 2: Get recent albums from followed artists
    const newReleases: SpotifyAlbum[] = [];
    const oneMonthAgo = new Date();
    oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1); // Changed from 3 months to 1 month
    console.log(`Looking for releases after: ${oneMonthAgo.toISOString().split('T')[0]}`);

    // Process artists in batches to avoid too many concurrent requests
    const batchSize = 10;
    for (let i = 0; i < allFollowedArtists.length; i += batchSize) {
      const batch = allFollowedArtists.slice(i, i + batchSize);
      console.log(`Processing batch ${Math.floor(i/batchSize) + 1}/${Math.ceil(allFollowedArtists.length/batchSize)}: ${batch.map(a => a.name).join(', ')}`);
      
      const batchPromises = batch.map(async (artist) => {
        try {
          const albumsResponse = await makeSpotifyRequest(
            `https://api.spotify.com/v1/artists/${artist.id}/albums?include_groups=album,single&market=US&limit=20`, // Increased from 10 to 20
            accessToken,
            refreshToken,
            username
          );

          if (!albumsResponse) {
            console.log(`Failed to fetch albums for ${artist.name}`);
            return [];
          }

          const albumsData = await albumsResponse.json();
          
          // Filter for recent releases (1 month instead of 3)
          const recentAlbums = albumsData.items.filter((album: SpotifyAlbum) => {
            const releaseDate = new Date(album.release_date);
            const isRecent = releaseDate >= oneMonthAgo;
            if (isRecent) {
              console.log(`Found recent release: ${album.name} by ${artist.name} (${album.release_date})`);
            }
            return isRecent;
          });
          
          return recentAlbums;
        } catch (error) {
          console.error(`Error fetching albums for artist ${artist.name}:`, error);
          return [];
        }
      });

      const batchResults = await Promise.all(batchPromises);
      newReleases.push(...batchResults.flat());
      
      // Small delay between batches
      await new Promise(resolve => setTimeout(resolve, 200));
    }

    console.log(`Found ${newReleases.length} recent releases from followed artists`);

    // Step 3: Sort by release date (newest first) and limit results
    const sortedReleases = newReleases
      .sort((a, b) => {
        const dateA = new Date(a.release_date);
        const dateB = new Date(b.release_date);
        return dateB.getTime() - dateA.getTime();
      })
      .slice(0, 20); // Increased from 15 to 20

    console.log(`Top 5 recent releases:`, sortedReleases.slice(0, 5).map(r => `${r.name} by ${r.artists[0].name} (${r.release_date})`));

    // Step 4: Transform to our format - get multiple tracks per album to find the best one
    const tracks = await Promise.all(sortedReleases.map(async (album) => {
      try {
        const tracksResponse = await makeSpotifyRequest(
          `https://api.spotify.com/v1/albums/${album.id}/tracks?limit=5`, // Get 5 tracks instead of 1
          accessToken,
          refreshToken,
          username
        );

        if (!tracksResponse) {
          return null;
        }

        const tracksData = await tracksResponse.json();
        
        // For singles, take the first track. For albums, prefer tracks with preview URLs
        let selectedTrack = tracksData.items[0];
        
        // If it's an album (not single), try to find a track with a preview
        if (album.album_type === 'album' && tracksData.items.length > 1) {
          const trackWithPreview = tracksData.items.find((track: { preview_url: string | null }) => track.preview_url);
          if (trackWithPreview) {
            selectedTrack = trackWithPreview;
          }
        }

        if (!selectedTrack) {
          return null;
        }

        return {
          id: selectedTrack.id,
          trackName: selectedTrack.name,
          artistName: album.artists[0].name,
          albumName: album.name,
          albumImage: album.images[0]?.url || '',
          releaseDate: album.release_date,
          previewUrl: selectedTrack.preview_url
        };
      } catch (error) {
        console.error(`Error fetching tracks for album ${album.name}:`, error);
        return null;
      }
    }));

    // Filter out null results
    const validTracks = tracks.filter(track => track !== null);
    console.log(`Final tracks to return: ${validTracks.length}`);
    console.log('Track names:', validTracks.map(t => `${t.trackName} by ${t.artistName}`));

    // If we don't have enough tracks, supplement with general new releases
    if (validTracks.length < 5) {
      console.log('Not enough tracks from followed artists, supplementing with general releases');
      const fallbackResponse = await getFallbackNewReleases(accessToken, refreshToken, username);
      const fallbackData = await fallbackResponse.json();
      
      // Combine and deduplicate
      const combinedTracks = [...validTracks];
      for (const fallbackTrack of fallbackData.tracks) {
        if (!combinedTracks.find(t => t.id === fallbackTrack.id)) {
          combinedTracks.push(fallbackTrack);
          if (combinedTracks.length >= 12) break;
        }
      }
      
      console.log(`Combined tracks: ${combinedTracks.length} (${validTracks.length} from followed artists + ${combinedTracks.length - validTracks.length} fallback)`);
      return NextResponse.json({ tracks: combinedTracks });
    }

    return NextResponse.json({ tracks: validTracks });
  } catch (error) {
    console.error('Error fetching new releases:', error);
    return NextResponse.json({ error: 'Failed to fetch new releases' }, { status: 500 });
  }
}

// Helper function for fallback new releases
async function getFallbackNewReleases(accessToken: string, refreshToken: string, username: string) {
  const newReleasesResponse = await fetch('https://api.spotify.com/v1/browse/new-releases?limit=15', {
    headers: {
      'Authorization': `Bearer ${accessToken}`
    }
  });

  if (!newReleasesResponse) {
    throw new Error('Failed to fetch fallback new releases');
  }

  const newReleases = await newReleasesResponse.json();
  
  const sortedAlbums = newReleases.albums.items.sort((a: SpotifyAlbum, b: SpotifyAlbum) => {
    const dateA = new Date(a.release_date);
    const dateB = new Date(b.release_date);
    return dateB.getTime() - dateA.getTime();
  });
  
  const tracks = await Promise.all(sortedAlbums.slice(0, 12).map(async (album: SpotifyAlbum) => {
    try {
      const tracksResponse = await makeSpotifyRequest(
        `https://api.spotify.com/v1/albums/${album.id}/tracks?limit=1`, // Get 1 track instead of 1
        accessToken,
        refreshToken,
        username
      );

      if (!tracksResponse) {
        return null;
      }

      const tracksData = await tracksResponse.json();
      const firstTrack = tracksData.items[0];

      return {
        id: firstTrack.id,
        trackName: firstTrack.name,
        artistName: album.artists[0].name,
        albumName: album.name,
        albumImage: album.images[0]?.url || '',
        releaseDate: album.release_date,
        previewUrl: firstTrack.preview_url
      };
    } catch {
      return null;
    }
  }));

  const validTracks = tracks.filter(track => track !== null);
  return NextResponse.json({ tracks: validTracks });
}