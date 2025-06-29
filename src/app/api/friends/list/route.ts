import { NextResponse } from 'next/server';
import { collection, query, where, getDocs, or } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const username = searchParams.get('username');

    if (!username) {
      return NextResponse.json(
        { error: 'Username is required' },
        { status: 400 }
      );
    }

    // Query friendships where the user is either sender or recipient
    const friendshipsRef = collection(db, 'friendships');
    const friendshipsQuery = query(
      friendshipsRef,
      or(
        where('sender', '==', username),
        where('recipient', '==', username)
      )
    );

    const friendshipsSnapshot = await getDocs(friendshipsQuery);
    const friends = friendshipsSnapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        username: data.sender === username ? data.recipient : data.sender,
        status: data.status,
        createdAt: data.createdAt
      };
    });

    return NextResponse.json(friends);
  } catch (error) {
    console.error('Error fetching friends:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
} 