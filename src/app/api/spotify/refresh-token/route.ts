import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { clearSpotifyConnection, isRevokedRefreshToken } from '@/lib/spotifyConnection';

const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const SPOTIFY_CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;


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
      if (await isRevokedRefreshToken(response)) {
        // Only clear the connection if this is the token we actually stored for the user
        const userDoc = await getDoc(doc(db, 'users', uid || username));
        if (userDoc.exists() && userDoc.data().spotifyRefreshToken === refreshToken) {
          await clearSpotifyConnection(uid || username);
        }
        return NextResponse.json({ error: 'spotify_reconnect_required' }, { status: 401 });
      }
      const errorText = await response.text();
      console.error('Spotify token refresh failed:', response.status, errorText);
      return NextResponse.json({ error: 'Token refresh failed' }, { status: response.status });
    }

    const tokenData = await response.json();

    // Update user's token in Firestore (use UID if provided, otherwise username for legacy support)
    const userRef = doc(db, 'users', uid || username);
    type UpdateData = {
      spotifyAccessToken: string;
      tokenRefreshedAt: string;
      spotifyRefreshToken?: string;
    };
    const updateData: UpdateData = {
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