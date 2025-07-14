import { NextRequest, NextResponse } from 'next/server';

const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;


export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const username = searchParams.get('username');
  const uid = searchParams.get('uid');
  
  if (!username && !uid) {
    return NextResponse.json({ error: 'User identifier is required' }, { status: 400 });
  }

  // Handle both localhost and 127.0.0.1 by normalizing to localhost
  const requestUrl = new URL(request.url);
  const port = requestUrl.port || '3000';
  const REDIRECT_URI = process.env.NODE_ENV === 'production'
    ? process.env.SPOTIFY_REDIRECT_URI || 'https://melo-i8g9.vercel.app/api/spotify/callback'
    : `http://localhost:${port}/api/spotify/callback`;

  console.log('🎵 Auth request from:', requestUrl.host);
  console.log('🎵 Using redirect URI:', REDIRECT_URI);

  const scopes = [
    'user-read-private',
    'user-read-email',
    'user-library-read',
    'playlist-read-private',
    'user-top-read',
    'user-read-recently-played',
    'user-follow-read',
    'streaming',
    'user-read-playback-state',
    'user-modify-playback-state'
  ].join(' ');

  const state = btoa(JSON.stringify({ username, uid }));

  if (!SPOTIFY_CLIENT_ID) {
    return NextResponse.json({ error: 'Spotify client ID is not set in environment variables.' }, { status: 500 });
  }
  const authUrl = new URL('https://accounts.spotify.com/authorize');
  authUrl.searchParams.append('response_type', 'code');
  authUrl.searchParams.append('client_id', SPOTIFY_CLIENT_ID);
  authUrl.searchParams.append('scope', scopes);
  authUrl.searchParams.append('redirect_uri', REDIRECT_URI);
  authUrl.searchParams.append('state', state);

  return NextResponse.redirect(authUrl.toString());
} 