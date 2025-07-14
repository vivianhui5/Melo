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
  artists: { id: string; name: string }[];
  images: { url: string }[];
  release_date: string;
  album_type: string;
}

interface SpotifyTrack {
  id: string;
  name: string;
  artists: { id: string; name: string }[];
  album: {
    id: string;
    name: string;
    images: { url: string }[];
    release_date: string;
  };
  preview_url: string | null;
}

const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const SPOTIFY_CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;


async function refreshSpotifyToken(refreshToken: string, username: string): Promise<string | null> {
  try {
    console.log('🔄 Refreshing Spotify token for new releases...');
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
      console.error('❌ Token refresh failed:', response.status, response.statusText);
      return null;
    }

    const tokenData = await response.json();
    
    await updateDoc(doc(db, 'users', username), {
      spotifyAccessToken: tokenData.access_token,
      ...(tokenData.refresh_token && { spotifyRefreshToken: tokenData.refresh_token })
    });

    console.log('✅ Token refreshed successfully for new releases');
    return tokenData.access_token;
  } catch (error) {
    console.error('❌ Error refreshing token:', error);
    return null;
  }
}

async function makeSpotifyRequest(url: string, accessToken: string, refreshToken: string, username: string): Promise<Response | null> {
  console.log(`🌐 Making Spotify request to: ${url.split('?')[0]}`);
  
  const maxRetries = 3;
  let retryCount = 0;
  
  while (retryCount <= maxRetries) {
    const response = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${accessToken}`
    }
  });

    console.log(`📡 Response status: ${response.status} (attempt ${retryCount + 1})`);

    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After');
      const waitTime = retryAfter ? parseInt(retryAfter) * 1000 : Math.pow(2, retryCount) * 1000;
      
      console.log(`⏰ Rate limited. Waiting ${waitTime}ms before retry (attempt ${retryCount + 1}/${maxRetries + 1})`);
      
      if (retryCount < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, waitTime));
        retryCount++;
        continue;
      } else {
        console.error('❌ Max retries reached for rate limiting');
        return null;
      }
    }

    if (response.status === 401 && refreshToken && retryCount === 0) {
      console.log('🔑 Access token expired for new releases, attempting refresh...');
    const newAccessToken = await refreshSpotifyToken(refreshToken, username);
    
    if (newAccessToken) {
        console.log('✅ Token refresh successful, retrying request...');
        accessToken = newAccessToken;
        retryCount++;
        continue;
      } else {
        console.error('❌ Token refresh failed, cannot retry request');
        return null;
      }
    }

    if (response.ok) {
      return response;
    }

    const errorText = await response.text();
    console.error(`❌ Request failed with status ${response.status}:`, errorText);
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
    console.log(`🎵 FOLLOWED ARTISTS NEW RELEASES REQUEST for user: ${username}`);
    
    // Get user's Spotify access token
    const userRef = doc(db, 'users', username);
    const userDoc = await getDoc(userRef);

    if (!userDoc.exists()) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const userData = userDoc.data();
    const accessToken = userData.spotifyAccessToken;
    const refreshToken = userData.spotifyRefreshToken;

    console.log(`🔑 Has access token: ${!!accessToken}`);
    console.log(`🔄 Has refresh token: ${!!refreshToken}`);

    if (!accessToken) {
      return NextResponse.json({ error: 'Spotify not connected' }, { status: 400 });
    }

    // Step 1: Get ALL followed artists (handle pagination)
    console.log('👥 Fetching ALL followed artists...');
    const allFollowedArtists: SpotifyArtist[] = [];
    let nextUrl = 'https://api.spotify.com/v1/me/following?type=artist&limit=50';
    let batchCount = 1;

    while (nextUrl && batchCount <= 10) { // Safety limit of 10 batches (up to 500 artists)
      console.log(`📦 Fetching artist batch ${batchCount}...`);
      
      const followedResponse = await makeSpotifyRequest(
        nextUrl,
        accessToken,
        refreshToken,
        username
      );

      if (!followedResponse) {
        console.error(`❌ Failed to fetch artist batch ${batchCount} - stopping pagination`);
        break;
      }

      const followedData = await followedResponse.json();
      const batchArtists: SpotifyArtist[] = followedData.artists?.items || [];
      
      console.log(`  ✅ Batch ${batchCount}: Found ${batchArtists.length} artists`);
      allFollowedArtists.push(...batchArtists);
      
      // Check if there's a next page
      nextUrl = followedData.artists?.next || null;
      batchCount++;
      
      if (nextUrl) {
        console.log(`  ➡️  More artists available, fetching next batch...`);
        // Small delay between pagination requests
        await new Promise(resolve => setTimeout(resolve, 500));
      } else {
        console.log(`  🏁 No more artist batches available`);
      }
    }

    if (!allFollowedArtists.length) {
      console.error('❌ Failed to fetch any followed artists - falling back to general new releases');
      
      // Fallback to general new releases if followed artists fails
      const fallbackResponse = await makeSpotifyRequest(
        'https://api.spotify.com/v1/browse/new-releases?market=US&limit=20',
        accessToken,
        refreshToken,
        username
      );
      
      if (fallbackResponse) {
        const fallbackData = await fallbackResponse.json();
        const albums = fallbackData.albums?.items || [];
        
        const tracks = albums.slice(0, 6).map((album: SpotifyAlbum) => ({
          id: album.id,
          trackName: album.name,
          artistName: album.artists[0]?.name || 'Unknown Artist',
          albumName: album.name,
          albumImage: album.images[0]?.url || '',
          releaseDate: album.release_date,
          previewUrl: null
        }));
        
        console.log(`📻 Returning ${tracks.length} fallback new releases`);
        return NextResponse.json({ tracks });
      }
      
      return NextResponse.json({ error: 'Failed to fetch followed artists' }, { status: 500 });
    }

    console.log(`👥 TOTAL: Found ${allFollowedArtists.length} followed artists across ${batchCount - 1} batches`);
    console.log(`🎤 Sample artists: ${allFollowedArtists.slice(0, 10).map(a => a.name).join(', ')}${allFollowedArtists.length > 10 ? '...' : ''}`);

    // Step 2: Use search API to find recent releases for each artist (MUCH more efficient!)
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
    const cutoffDate = threeMonthsAgo.toISOString().split('T')[0]; // YYYY-MM-DD format

    console.log(`📅 Looking for releases after: ${cutoffDate}`);
    console.log(`🚀 Using OPTIMIZED search approach - 1 query per artist instead of multiple!`);

    // Define a type for recent tracks
    type RecentTrack = {
      id: string;
      trackName: string;
      artistName: string;
      albumName: string;
      albumImage: string;
      releaseDate: string;
      previewUrl: string | null;
      artistId: string;
    };

    const recentTracks: RecentTrack[] = [];
    
    // Process artists in batches to avoid overwhelming the API
    const processingBatchSize = 10; // Increased batch size since we're making fewer calls per artist
    const maxArtistsToProcess = Math.min(allFollowedArtists.length, 200); // Increased since it's more efficient
    
    console.log(`🔄 Will process ${maxArtistsToProcess} of ${allFollowedArtists.length} total followed artists`);
    
    for (let i = 0; i < maxArtistsToProcess; i += processingBatchSize) {
      const batch = allFollowedArtists.slice(i, i + processingBatchSize);
      console.log(`🔄 Processing artist batch ${Math.floor(i/processingBatchSize) + 1}/${Math.ceil(maxArtistsToProcess/processingBatchSize)}: ${batch.map(a => a.name).join(', ')}`);
      
      const batchPromises = batch.map(async (artist) => {
        try {
          // Use search API to find recent releases by this artist - MUCH more efficient!
          const searchQuery = `artist:${encodeURIComponent(artist.name)} year:${new Date().getFullYear()-1}-${new Date().getFullYear()}`;
          const searchResponse = await makeSpotifyRequest(
            `https://api.spotify.com/v1/search?q=${searchQuery}&type=track&market=US&limit=5`,
            accessToken,
            refreshToken,
            username
          );

          if (!searchResponse) {
            console.log(`❌ Failed to search recent tracks for ${artist.name}`);
            return null;
          }

          const searchData = await searchResponse.json();
          const tracks: SpotifyTrack[] = searchData.tracks?.items || [];

          if (tracks.length === 0) {
            console.log(`  ⏭️  No recent tracks found for ${artist.name}`);
            return null;
          }

          // Find the most recent track from this artist that's actually recent
          const recentTrack = tracks
            .filter(track => {
              // Make sure it's actually by this artist (search can return collaborations)
              const isMainArtist = track.artists.some(a => a.id === artist.id);
              const isRecent = track.album.release_date >= cutoffDate;
              return isMainArtist && isRecent;
            })
            .sort((a, b) => new Date(b.album.release_date).getTime() - new Date(a.album.release_date).getTime())[0];

          if (!recentTrack) {
            console.log(`  ⏭️  No qualifying recent tracks for ${artist.name}`);
            return null;
          }

          console.log(`  ✅ Found recent track: ${recentTrack.name} by ${artist.name} (${recentTrack.album.release_date})`);

          return {
            id: recentTrack.id,
            trackName: recentTrack.name,
            artistName: artist.name,
            albumName: recentTrack.album.name,
            albumImage: recentTrack.album.images[0]?.url || '',
            releaseDate: recentTrack.album.release_date,
            previewUrl: recentTrack.preview_url,
            artistId: artist.id
          };
        } catch (error) {
          console.error(`❌ Error searching recent tracks for ${artist.name}:`, error);
          return null;
        }
      });

      const batchResults = await Promise.all(batchPromises);
      const validTracks = batchResults.filter(track => track !== null);
      recentTracks.push(...validTracks);

      console.log(`📊 After batch ${Math.floor(i/processingBatchSize) + 1}: ${recentTracks.length} total tracks collected`);

      // Reduced delay since we're making fewer API calls per artist
      if (i + processingBatchSize < maxArtistsToProcess) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    // Step 3: Sort by release date (most recent first) and limit results
    const sortedTracks = recentTracks
      .sort((a, b) => new Date(b.releaseDate).getTime() - new Date(a.releaseDate).getTime())
      .slice(0, 12); // Limit to 12 most recent tracks

    console.log(`🎉 OPTIMIZED RESULT: Returning ${sortedTracks.length} recent tracks from followed artists`);
    console.log('🎵 Recent releases:');
    sortedTracks.forEach((track, i) => {
      console.log(`  ${i + 1}. ${track.trackName} by ${track.artistName} (${track.releaseDate})`);
    });

    return NextResponse.json({ tracks: sortedTracks });

  } catch (error) {
    console.error('💥 Error fetching new releases from followed artists:', error);
    return NextResponse.json({ error: 'Failed to fetch new releases' }, { status: 500 });
  }
}