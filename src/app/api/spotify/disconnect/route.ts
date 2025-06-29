import { NextRequest, NextResponse } from 'next/server';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export async function POST(request: NextRequest) {
  try {
    const { username } = await request.json();

    if (!username) {
      return NextResponse.json({ error: 'Username is required' }, { status: 400 });
    }

    // Remove Spotify data from user document
    const userRef = doc(db, 'users', username);
    await updateDoc(userRef, {
      spotifyId: null,
      spotifyDisplayName: null,
      spotifyImage: null,
      spotifyAccessToken: null,
      spotifyRefreshToken: null,
      spotifyConnectedAt: null
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Spotify disconnect error:', error);
    return NextResponse.json({ error: 'Failed to disconnect Spotify' }, { status: 500 });
  }
} 