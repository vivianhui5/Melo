import { NextRequest, NextResponse } from 'next/server';
import { doc, updateDoc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const SPOTIFY_CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;

export async function GET(request: NextRequest) {
  
  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const error = searchParams.get('error');

  // Handle both localhost and 127.0.0.1 by normalizing to localhost
  const requestUrl = new URL(request.url);
  const port = requestUrl.port || '3000';
  const REDIRECT_URI = process.env.NODE_ENV === 'production'
  ? process.env.SPOTIFY_REDIRECT_URI!
  : `http://localhost:${port}/api/spotify/callback`;

  // const REDIRECT_URI = process.env.SPOTIFY_REDIRECT_URI!;
  const BASE_URL = process.env.NODE_ENV === 'production'
  ? process.env.SPOTIFY_REDIRECT_URI!.replace('/api/spotify/callback', '')
  : `http://localhost:${port}`;

  if (error) {
    console.error('Spotify authorization error:', error);
    return NextResponse.redirect(`${BASE_URL}/profile?spotify_error=${encodeURIComponent(error)}`);
  }

  if (!code || !state) {
    console.error('Missing required parameters:', { code: !!code, state: !!state });
    return NextResponse.redirect(`${BASE_URL}/profile?spotify_error=missing_parameters`);
  }

  try {
    // Decode state to get user identifier
    const { uid } = JSON.parse(atob(state));

    // Exchange authorization code for access token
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
      console.error('Token exchange failed - status:', tokenResponse.status);
      throw new Error('Failed to exchange code for token');
    }

    const tokenData = await tokenResponse.json();

    // Get user profile from Spotify
    const profileResponse = await fetch('https://api.spotify.com/v1/me', {
      headers: {
        'Authorization': `Bearer ${tokenData.access_token}`
      }
    });

    if (!profileResponse.ok) {
      // SECURITY: Don't log detailed error responses
      console.error('Profile fetch failed - status:', profileResponse.status);
      throw new Error('Failed to fetch Spotify profile');
    }

    const profileData = await profileResponse.json();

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
      isSpotifyConnected: true
    };

    if (userDoc.exists()) {
      // Update existing document
      await updateDoc(userRef, spotifyData);
    } else {
      // User document should exist (created during auth), but if not, we can't create without username
      console.error('User document not found for UID:', uid);
      throw new Error('User document not found');
    }

    return NextResponse.redirect(`${BASE_URL}/profile?spotify_success=true`);
  } catch (error) {
    console.error('Spotify callback error:', error);
    return NextResponse.redirect(`${BASE_URL}/profile?spotify_error=connection_failed`);
  }
} 