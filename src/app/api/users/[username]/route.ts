import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ username: string }> }
) {
  try {
    const { username } = await params;
    const { searchParams } = new URL(request.url);
    const includeTokens = searchParams.get('includeTokens') === 'true';

    if (!username) {
      return NextResponse.json({ error: 'Username is required' }, { status: 400 });
    }

    // Get user document from Firestore
    const userRef = doc(db, 'users', username);
    const userDoc = await getDoc(userRef);

    if (!userDoc.exists()) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const userData = userDoc.data();
    
    // Determine if Spotify is connected based on available data
    const isSpotifyConnected = !!(userData.spotifyId && (userData.spotifyAccessToken || userData.spotifyRefreshToken));
    
    // Add the isSpotifyConnected field
    userData.isSpotifyConnected = isSpotifyConnected;
    
    // Remove sensitive data unless specifically requested
    if (!includeTokens) {
      delete userData.spotifyAccessToken;
      delete userData.spotifyRefreshToken;
    }

    // Return user data
    return NextResponse.json(userData);
  } catch (error) {
    console.error('Error fetching user:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
} 