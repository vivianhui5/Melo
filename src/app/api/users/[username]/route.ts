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
    
    // Variable to store UID for sensitive data verification
    let requestedUidForSensitiveData: string | null = null;

    if (!username) {
      return NextResponse.json({ error: 'Username or UID is required' }, { status: 400 });
    }

    // SECURITY: Check if user is requesting their own sensitive data
    if (includeTokens) {
      const authHeader = request.headers.get('authorization');
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return NextResponse.json({ 
          error: 'Authentication required for sensitive data access' 
        }, { status: 401 });
      }
      
      // Extract the UID from the Bearer token (this should be the Firebase UID)
      // Client-side should send the UID in the Bearer token for self-verification
      const providedUid = authHeader.split('Bearer ')[1];
      
      // Store for later verification after we fetch user data
      requestedUidForSensitiveData = providedUid;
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
    
    // Always remove sensitive data from public responses
    const sanitizedUserData = {
      username: userData.username,
      spotifyDisplayName: userData.spotifyDisplayName,
      spotifyImage: userData.spotifyImage,
      createdAt: userData.createdAt,
      isSpotifyConnected: isSpotifyConnected
    };
    
    // SECURITY: Only include sensitive data if user is requesting their own data
    if (includeTokens) {
      // Verify the user is requesting their own data
      const userUid = userDoc?.id || userData.uid;
      if (userUid !== requestedUidForSensitiveData) {
        return NextResponse.json({ 
          error: 'Unauthorized: Can only access your own sensitive data' 
        }, { status: 403 });
      }
      
      return NextResponse.json({
        ...sanitizedUserData,
        email: userData.email,
        phoneNumber: userData.phoneNumber,
        spotifyId: userData.spotifyId,
        spotifyAccessToken: userData.spotifyAccessToken,
        spotifyRefreshToken: userData.spotifyRefreshToken,
        spotifyConnectedAt: userData.spotifyConnectedAt,
        uid: userData.uid
      });
    }

    // Return only safe public profile data
    return NextResponse.json(sanitizedUserData);
  } catch (error) {
    console.error('Error fetching user:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
} 