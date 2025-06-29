import { NextRequest, NextResponse } from 'next/server';
import { doc, updateDoc, setDoc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

const SPOTIFY_CLIENT_ID = '5ef635a25d934d2893aabe08fe2216f4';
const SPOTIFY_CLIENT_SECRET = 'REDACTED';
const REDIRECT_URI = process.env.NODE_ENV === 'production' 
  ? 'https://your-domain.com/api/spotify/callback'
  : 'http://127.0.0.1:3000/api/spotify/callback';

const BASE_URL = process.env.NODE_ENV === 'production' 
  ? 'https://your-domain.com'
  : 'http://127.0.0.1:3000';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const error = searchParams.get('error');

  if (error) {
    return NextResponse.redirect(`${BASE_URL}/profile?spotify_error=${encodeURIComponent(error)}`);
  }

  if (!code || !state) {
    return NextResponse.redirect(`${BASE_URL}/profile?spotify_error=missing_parameters`);
  }

  try {
    // Decode state to get username
    const { username } = JSON.parse(atob(state));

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
      const errorData = await tokenResponse.text();
      console.error('Token exchange failed:', errorData);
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
      const errorData = await profileResponse.text();
      console.error('Profile fetch failed:', errorData);
      throw new Error('Failed to fetch Spotify profile');
    }

    const profileData = await profileResponse.json();

    // Check if user document exists, create or update accordingly
    const userRef = doc(db, 'users', username);
    const userDoc = await getDoc(userRef);
    
    const spotifyData = {
      spotifyId: profileData.id,
      spotifyDisplayName: profileData.display_name,
      spotifyImage: profileData.images?.[0]?.url || null,
      spotifyAccessToken: tokenData.access_token,
      spotifyRefreshToken: tokenData.refresh_token,
      spotifyConnectedAt: new Date().toISOString()
    };

    if (userDoc.exists()) {
      // Update existing document
      await updateDoc(userRef, spotifyData);
    } else {
      // Create new document with basic user info + Spotify data
      await setDoc(userRef, {
        username: username,
        createdAt: new Date().toISOString(),
        ...spotifyData
      });
    }

    return NextResponse.redirect(`${BASE_URL}/profile?spotify_success=true`);
  } catch (error) {
    console.error('Spotify callback error:', error);
    return NextResponse.redirect(`${BASE_URL}/profile?spotify_error=connection_failed`);
  }
} 