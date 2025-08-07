import { NextResponse } from 'next/server';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export async function POST(request: Request) {
  try {
    const { friendUsernames } = await request.json();

    if (!friendUsernames || !Array.isArray(friendUsernames) || friendUsernames.length === 0) {
      return NextResponse.json([]);
    }

    console.log('🔍 Fetching reviews for friends:', friendUsernames);

    const reviewsRef = collection(db, 'reviews');
    const q = query(
      reviewsRef,
      where('username', 'in', friendUsernames)
    );

    const querySnapshot = await getDocs(q);
    const reviews = querySnapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        ...data,
        createdAt: data.createdAt?.toDate?.().toISOString() || new Date().toISOString()
      };
    });

    console.log('🔍 Found', reviews.length, 'friend reviews');
    return NextResponse.json(reviews);
  } catch (error) {
    console.error('Error fetching friend reviews:', error);
    return NextResponse.json(
      { error: 'Failed to fetch friend reviews', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}