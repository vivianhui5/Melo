import { NextRequest, NextResponse } from 'next/server';

const SPOTIFY_CLIENT_ID = '5ef635a25d934d2893aabe08fe2216f4';
const REDIRECT_URI = process.env.NODE_ENV === 'production' 
  ? 'https://your-domain.com/api/spotify/callback'
  : 'http://127.0.0.1:3000/api/spotify/callback';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const username = searchParams.get('username');
  const uid = searchParams.get('uid');
  
  if (!username && !uid) {
    return NextResponse.json({ error: 'User identifier is required' }, { status: 400 });
  }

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

  const authUrl = new URL('https://accounts.spotify.com/authorize');
  authUrl.searchParams.append('response_type', 'code');
  authUrl.searchParams.append('client_id', SPOTIFY_CLIENT_ID);
  authUrl.searchParams.append('scope', scopes);
  authUrl.searchParams.append('redirect_uri', REDIRECT_URI);
  authUrl.searchParams.append('state', state);

  return NextResponse.redirect(authUrl.toString());
} 