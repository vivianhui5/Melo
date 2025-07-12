import { NextRequest, NextResponse } from 'next/server';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

const SPOTIFY_CLIENT_ID = '5ef635a25d934d2893aabe08fe2216f4';
const SPOTIFY_CLIENT_SECRET = 'REDACTED';

export async function POST(request: NextRequest) {
  try {
    const { uid, username, refreshToken } = await request.json();

    if ((!uid && !username) || !refreshToken) {
      return NextResponse.json({ error: 'User identifier and refresh token required' }, { status: 400 });
    }

    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': 'Basic ' + Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString('base64')
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Spotify token refresh failed:', response.status, errorText);
      return NextResponse.json({ error: 'Token refresh failed' }, { status: response.status });
    }

    const tokenData = await response.json();

    // Update user's token in Firestore (use UID if provided, otherwise username for legacy support)
    const userRef = doc(db, 'users', uid || username);
    const updateData: any = {
      spotifyAccessToken: tokenData.access_token,
      tokenRefreshedAt: new Date().toISOString()
    };

    // Sometimes Spotify returns a new refresh token
    if (tokenData.refresh_token) {
      updateData.spotifyRefreshToken = tokenData.refresh_token;
    }

    await updateDoc(userRef, updateData);

    return NextResponse.json({
      access_token: tokenData.access_token,
      ...(tokenData.refresh_token && { refresh_token: tokenData.refresh_token })
    });

  } catch (error) {
    console.error('Error refreshing Spotify token:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
} 