import { NextResponse } from 'next/server';
import { collection, addDoc, serverTimestamp, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const username = searchParams.get('username');
    const trackId = searchParams.get('trackId');

    if (!username && !trackId) {
      return NextResponse.json(
        { error: 'Either username or trackId is required' },
        { status: 400 }
      );
    }

    const reviewsRef = collection(db, 'reviews');
    let q;

    if (username) {
      q = query(
        reviewsRef,
        where('username', '==', username)
      );
    } else {
      q = query(
        reviewsRef,
        where('trackId', '==', trackId)
      );
    }

    const querySnapshot = await getDocs(q);
    const reviews = querySnapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        ...data,
        createdAt: data.createdAt?.toDate?.().toISOString() || new Date().toISOString()
      };
    });

    return NextResponse.json(reviews);
  } catch (error: any) {
    console.error('Detailed error in GET /api/reviews:', error);
    return NextResponse.json(
      { error: 'Failed to fetch reviews', details: error?.message || 'Unknown error' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    
    const reviewData = {
      ...body,
      createdAt: serverTimestamp(),
    };

    const docRef = await addDoc(collection(db, 'reviews'), reviewData);
    console.log('Successfully added review with ID:', docRef.id);

    return NextResponse.json({ id: docRef.id }, { status: 201 });
  } catch (error: any) {
    console.error('Error adding review:', error);
    return NextResponse.json(
      { error: 'Failed to add review', details: error?.message || 'Unknown error' },
      { status: 500 }
    );
  }
} 