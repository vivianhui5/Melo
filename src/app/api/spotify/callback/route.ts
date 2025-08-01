import { NextRequest, NextResponse } from 'next/server';
import { doc, updateDoc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const SPOTIFY_CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;




export async function GET(request: NextRequest) {
  console.log('🎵 Spotify callback received:', request.url);
  
  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const error = searchParams.get('error');

  // Handle both localhost and 127.0.0.1 by normalizing to localhost
  const requestUrl = new URL(request.url);
  const port = requestUrl.port || '3000'; // 💥 You forgot this line
  const REDIRECT_URI = process.env.NODE_ENV === 'production'
  ? process.env.SPOTIFY_REDIRECT_URI!
  : `http://localhost:${port}/api/spotify/callback`;

  // const REDIRECT_URI = process.env.SPOTIFY_REDIRECT_URI!;
  const BASE_URL = process.env.NODE_ENV === 'production'
  ? process.env.SPOTIFY_REDIRECT_URI!.replace('/api/spotify/callback', '')
  : `http://localhost:${port}`;

  console.log('🎵 Callback request from:', requestUrl.host);
  console.log('🎵 Callback parameters:', { code: !!code, state: !!state, error });
  console.log('🎵 Using redirect URI:', REDIRECT_URI);
  console.log('🎵 Using base URL:', BASE_URL);

  if (error) {
    console.error('🎵 Spotify authorization error:', error);
    return NextResponse.redirect(`${BASE_URL}/profile?spotify_error=${encodeURIComponent(error)}`);
  }

  if (!code || !state) {
    console.error('🎵 Missing required parameters:', { code: !!code, state: !!state });
    return NextResponse.redirect(`${BASE_URL}/profile?spotify_error=missing_parameters`);
  }

  try {
    // Decode state to get user identifier
    const { uid } = JSON.parse(atob(state));
    // SECURITY: Don't log user identifiers in production
    // console.log('🎵 Processing callback for user:', { uid });

    // Exchange authorization code for access token
    // SECURITY: Don't log token exchange details
    // console.log('🎵 Exchanging code for token...');
    const tokenResponse = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': 'Basic ' + btoa(SPOTIFY_CLIENT_ID + ':' + SPOTIFY_CLIENT_SECRET)
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: REDIRECT_URI
      })
    });

    if (!tokenResponse.ok) {
      // SECURITY: Don't log detailed error responses that might contain sensitive info
      console.error('🎵 Token exchange failed - status:', tokenResponse.status);
      throw new Error('Failed to exchange code for token');
    }

    const tokenData = await tokenResponse.json();
    // SECURITY: Don't log token expiration details
    // console.log('🎵 Token exchange successful, expires in:', tokenData.expires_in);

    // Get user profile from Spotify
    // SECURITY: Don't log API calls
    // console.log('🎵 Fetching Spotify profile...');
    const profileResponse = await fetch('https://api.spotify.com/v1/me', {
      headers: {
        'Authorization': `Bearer ${tokenData.access_token}`
      }
    });

    if (!profileResponse.ok) {
      // SECURITY: Don't log detailed error responses
      console.error('🎵 Profile fetch failed - status:', profileResponse.status);
      throw new Error('Failed to fetch Spotify profile');
    }

    const profileData = await profileResponse.json();
    // SECURITY: Sanitized logging - only log non-sensitive info
    if (process.env.NODE_ENV === 'development') {
      console.log('🎵 Spotify profile fetched:', { 
        id: profileData.id, 
        display_name: profileData.display_name,
        has_image: !!profileData.images?.[0]?.url
      });
    }

    // Use UID to reference user document
    const userRef = doc(db, 'users', uid);
    const userDoc = await getDoc(userRef);
    
    const spotifyData = {
      spotifyId: profileData.id,
      spotifyDisplayName: profileData.display_name,
      spotifyImage: profileData.images?.[0]?.url || null,
      spotifyAccessToken: tokenData.access_token,
      spotifyRefreshToken: tokenData.refresh_token,
      spotifyConnectedAt: new Date().toISOString(),
      isSpotifyConnected: true // ✅ This was missing!
    };

    console.log('🎵 Updating user document with Spotify data...');
    if (userDoc.exists()) {
      // Update existing document
      await updateDoc(userRef, spotifyData);
      console.log('🎵 User document updated successfully');
    } else {
      // User document should exist (created during auth), but if not, we can't create without username
      console.error('🎵 User document not found for UID:', uid);
      throw new Error('User document not found');
    }

    console.log('🎵 Redirecting to profile with success...');
    return NextResponse.redirect(`${BASE_URL}/profile?spotify_success=true`);
  } catch (error) {
    console.error('🎵 Spotify callback error:', error);
    return NextResponse.redirect(`${BASE_URL}/profile?spotify_error=connection_failed`);
  }
} 