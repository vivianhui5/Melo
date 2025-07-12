import { NextRequest, NextResponse } from 'next/server';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export async function POST(request: NextRequest) {
  try {
    const { uid, username } = await request.json();

    if (!uid && !username) {
      return NextResponse.json({ error: 'User identifier is required' }, { status: 400 });
    }

    // Use UID if provided, otherwise fall back to username for legacy support
    const userRef = doc(db, 'users', uid || username);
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