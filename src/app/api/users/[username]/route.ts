import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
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
      return NextResponse.json({ error: 'Username or UID is required' }, { status: 400 });
    }

    let userDoc;
    let userData;

    // Check if the parameter is a UID (Firebase UIDs are typically 28 characters)
    if (username.length === 28 && !username.includes('.') && !username.includes('_')) {
      // Direct UID lookup
      const userRef = doc(db, 'users', username);
      userDoc = await getDoc(userRef);
      
      if (userDoc.exists()) {
        userData = userDoc.data();
      }
    } else {
      // Username lookup - query users collection by username
      const usersRef = collection(db, 'users');
      const usernameQuery = query(usersRef, where('username', '==', username));
      const usernameSnapshot = await getDocs(usernameQuery);
      
      if (!usernameSnapshot.empty) {
        userDoc = usernameSnapshot.docs[0];
        userData = userDoc.data();
      }
    }

    if (!userData) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }
    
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