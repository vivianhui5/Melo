import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

// Spotify answers 400 invalid_grant when a refresh token has been revoked or expired.
// Retrying can never succeed; the user has to connect Spotify again.
export async function isRevokedRefreshToken(response: Response): Promise<boolean> {
  if (response.status !== 400) return false;
  try {
    const body = await response.clone().json();
    return body?.error === 'invalid_grant';
  } catch {
    return false;
  }
}

// Clears the stored Spotify connection so the app shows "Connect Spotify" again.
export async function clearSpotifyConnection(userDocId: string): Promise<void> {
  await updateDoc(doc(db, 'users', userDocId), {
    spotifyId: null,
    spotifyDisplayName: null,
    spotifyImage: null,
    spotifyAccessToken: null,
    spotifyRefreshToken: null,
    spotifyConnectedAt: null,
  });
}
