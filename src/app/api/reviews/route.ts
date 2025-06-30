import { NextResponse } from 'next/server';
import { collection, addDoc, serverTimestamp, query, where, getDocs, orderBy, doc, deleteDoc, updateDoc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const username = searchParams.get('username');
    const trackId = searchParams.get('trackId');

    const reviewsRef = collection(db, 'reviews');
    let q;

    if (username) {
      q = query(
        reviewsRef,
        where('username', '==', username)
      );
    } else if (trackId) {
      q = query(
        reviewsRef,
        where('trackId', '==', trackId)
      );
    } else {
      q = query(
        reviewsRef,
        orderBy('createdAt', 'desc')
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

    if (username || trackId) {
      reviews.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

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

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const username = searchParams.get('username');

    if (!id || !username) {
      return NextResponse.json({ error: 'Missing review ID or username' }, { status: 400 });
    }

    // Get review data first to check ownership
    const reviewDoc = await getDoc(doc(db, 'reviews', id));
    if (!reviewDoc.exists()) {
      return NextResponse.json({ error: 'Review not found' }, { status: 404 });
    }

    const reviewData = reviewDoc.data();
    
    // Check if user owns this review
    if (reviewData.username !== username) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    // Delete the review
    await deleteDoc(doc(db, 'reviews', id));

    return NextResponse.json({ message: 'Review deleted successfully' });
  } catch (error) {
    console.error('Error deleting review:', error);
    return NextResponse.json({ error: 'Failed to delete review' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const body = await request.json();
    const { username, rating, comment } = body;

    if (!id || !username) {
      return NextResponse.json({ error: 'Missing review ID or username' }, { status: 400 });
    }

    // Get review data first to check ownership
    const reviewDoc = await getDoc(doc(db, 'reviews', id));
    if (!reviewDoc.exists()) {
      return NextResponse.json({ error: 'Review not found' }, { status: 404 });
    }

    const reviewData = reviewDoc.data();
    
    // Check if user owns this review
    if (reviewData.username !== username) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    // Update the review
    await updateDoc(doc(db, 'reviews', id), {
      rating: rating,
      comment: comment || ''
    });

    return NextResponse.json({ message: 'Review updated successfully' });
  } catch (error) {
    console.error('Error updating review:', error);
    return NextResponse.json({ error: 'Failed to update review' }, { status: 500 });
  }
} 