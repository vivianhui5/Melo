import { NextRequest, NextResponse } from 'next/server';

async function makeSpotifyRequest(url: string, accessToken: string): Promise<Response | null> {
  try {
    console.log('🌐 Making Spotify request:', url);
    const response = await fetch(url, {
      headers: { 'Authorization': `Bearer ${accessToken}` }
    });

    console.log('📊 Response status:', response.status);

    if (response.status === 429) {
      console.log('⏰ Rate limited! Headers:', Object.fromEntries(response.headers.entries()));
    }

    return response.ok ? response : null;
  } catch (error) {
    console.error('❌ Spotify request failed:', error);
    return null;
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const username = searchParams.get('username');

  console.log('🔍 DEBUG: Checking followed artists for user:', username);

  if (!username) {
    return NextResponse.json({ error: 'Username required' }, { status: 400 });
  }

  try {
    // Get user's Spotify tokens
    const baseUrl = new URL(request.url).origin;
    const userResponse = await fetch(`${baseUrl}/api/users/${username}?includeTokens=true`);
    
    if (!userResponse.ok) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const userData = await userResponse.json();
    const { spotifyAccessToken: accessToken } = userData;

    if (!accessToken) {
      return NextResponse.json({ error: 'Spotify not connected' }, { status: 401 });
    }

    // Get followed artists
    console.log('🎤 Fetching followed artists...');
    const followedArtistsResponse = await makeSpotifyRequest(
      'https://api.spotify.com/v1/me/following?type=artist&limit=50',
      accessToken
    );

    if (!followedArtistsResponse) {
      console.log('❌ Failed to fetch followed artists');
      return NextResponse.json({ error: 'Failed to fetch followed artists' }, { status: 500 });
    }

    const followedData = await followedArtistsResponse.json();
    const allFollowedArtists = followedData.artists?.items || [];

    console.log(`🎤 Found ${allFollowedArtists.length} followed artists:`, allFollowedArtists.map((a: any) => a.name));

    // Test one artist's albums
    if (allFollowedArtists.length > 0) {
      const testArtist = allFollowedArtists[0];
      console.log(`🔍 Testing albums for ${testArtist.name}...`);
      
      const albumsResponse = await makeSpotifyRequest(
        `https://api.spotify.com/v1/artists/${testArtist.id}/albums?include_groups=album,single&market=US&limit=20`,
        accessToken
      );

      if (albumsResponse) {
        const albumsData = await albumsResponse.json();
        console.log(`📀 Found ${albumsData.items?.length || 0} albums for ${testArtist.name}`);
        
        if (albumsData.items && albumsData.items.length > 0) {
          console.log('Recent albums:', albumsData.items.slice(0, 3).map((album: any) => 
            `${album.name} (${album.release_date})`
          ));
        }

        // Check date filtering
        const threeMonthsAgo = new Date();
        threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
        console.log('📅 Looking for releases since:', threeMonthsAgo.toISOString());

        const recentAlbums = albumsData.items?.filter((album: any) => {
          const releaseDate = new Date(album.release_date);
          return releaseDate >= threeMonthsAgo;
        }) || [];

        console.log(`📅 Recent albums (last 3 months): ${recentAlbums.length}`);
        if (recentAlbums.length > 0) {
          console.log('Recent releases:', recentAlbums.map((album: any) => 
            `${album.name} (${album.release_date})`
          ));
        }
      }
    }

    return NextResponse.json({
      followedArtistsCount: allFollowedArtists.length,
      followedArtists: allFollowedArtists.map((a: any) => ({ id: a.id, name: a.name })),
      message: 'Check server logs for detailed debug info'
    });

  } catch (error) {
    console.error('❌ Error in debug endpoint:', error);
    return NextResponse.json({ error: 'Debug failed' }, { status: 500 });
  }
} 