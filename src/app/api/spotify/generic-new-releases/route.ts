import { NextResponse } from 'next/server';
import { NextRequest } from 'next/server';

const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const SPOTIFY_CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;


interface PersonalizedTrack {
  id: string;
  trackName: string;
  artistName: string;
  albumName: string;
  albumImage: string;
  releaseDate: string;
  previewUrl: string | null;
}

// Get client credentials access token (doesn't require user auth)
async function getClientCredentialsToken(): Promise<string | null> {
  try {
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': 'Basic ' + btoa(SPOTIFY_CLIENT_ID + ':' + SPOTIFY_CLIENT_SECRET)
      },
      body: 'grant_type=client_credentials'
    });

    if (!response.ok) {
      console.error('Failed to get client credentials token:', response.status);
      return null;
    }

    const tokenData = await response.json();
    return tokenData.access_token;
  } catch (error) {
    console.error('Error getting client credentials token:', error);
    return null;
  }
}

export async function GET(request: NextRequest) {
  try {
    // SECURITY: Require authentication to prevent API abuse
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    console.log('🎵 Fetching generic new releases...');
    
    // Get client credentials token
    const accessToken = await getClientCredentialsToken();
    if (!accessToken) {
      return NextResponse.json({ error: 'Failed to get Spotify access token' }, { status: 500 });
    }

    // Get new releases from Spotify
    const newReleasesResponse = await fetch(
      'https://api.spotify.com/v1/browse/new-releases?limit=20&country=US',
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`
        }
      }
    );

    if (!newReleasesResponse.ok) {
      console.error('Failed to fetch new releases:', newReleasesResponse.status);
      return NextResponse.json({ error: 'Failed to fetch new releases' }, { status: 500 });
    }

    const newReleasesData = await newReleasesResponse.json();
    console.log(`✅ Fetched ${newReleasesData.albums.items.length} new releases`);

    // Transform albums to tracks format
    const tracks: PersonalizedTrack[] = [];
    
    for (const album of newReleasesData.albums.items.slice(0, 12)) {
      // Get the first track from each album
      const albumTracksResponse = await fetch(
        `https://api.spotify.com/v1/albums/${album.id}/tracks?limit=1`,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`
          }
        }
      );

      if (albumTracksResponse.ok) {
        const albumTracksData = await albumTracksResponse.json();
        const firstTrack = albumTracksData.items[0];
        
        if (firstTrack) {
          tracks.push({
            id: firstTrack.id,
            trackName: firstTrack.name,
            artistName: album.artists[0].name,
            albumName: album.name,
            albumImage: album.images[0]?.url || '',
            releaseDate: album.release_date,
            previewUrl: firstTrack.preview_url
          });
        }
      }
      
      // Small delay to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    console.log(`✅ Processed ${tracks.length} tracks from new releases`);
    return NextResponse.json({ tracks });

  } catch (error) {
    console.error('Error fetching generic new releases:', error);
    return NextResponse.json({ error: 'Failed to fetch new releases' }, { status: 500 });
  }
} 