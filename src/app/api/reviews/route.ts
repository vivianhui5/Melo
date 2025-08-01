import { NextResponse } from 'next/server';
import { collection, addDoc, serverTimestamp, query, where, getDocs, orderBy, doc, deleteDoc, updateDoc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const username = searchParams.get('username');
    const uid = searchParams.get('uid');
    const trackId = searchParams.get('trackId');

    const reviewsRef = collection(db, 'reviews');
    let q;

    if (uid) {
      // Query by UID (preferred method)
      q = query(
        reviewsRef,
        where('userId', '==', uid)
      );
    } else if (username) {
      // Query by username (legacy support)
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

    if (uid || username || trackId) {
      reviews.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    return NextResponse.json(reviews);
  } catch (error: unknown) {
    console.error('Detailed error in GET /api/reviews:', error);
    return NextResponse.json(
      { error: 'Failed to fetch reviews', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    // SECURITY: Require authentication to prevent identity spoofing
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const authenticatedUid = authHeader.split('Bearer ')[1];

    const body = await request.json();
    const { 
      uid,
      username, 
      trackId, 
      trackName, 
      artistName, 
      albumName, 
      albumImage, 
      rating, 
      comment 
    } = body;

    if (!uid || !username || !trackId || !trackName || !artistName || !rating) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // SECURITY: Verify the user can only create reviews for themselves
    if (uid !== authenticatedUid) {
      return NextResponse.json(
        { error: 'Unauthorized: Can only create reviews for yourself' },
        { status: 403 }
      );
    }

    const reviewData = {
      userId: uid,
      username,
      trackId,
      trackName,
      artistName,
      albumName,
      albumImage,
      rating,
      comment: comment || '',
      createdAt: serverTimestamp()
    };

    const docRef = await addDoc(collection(db, 'reviews'), reviewData);

    return NextResponse.json({ 
      id: docRef.id, 
      ...reviewData,
      createdAt: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error creating review:', error);
    return NextResponse.json({ error: 'Failed to create review' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    // SECURITY: Require authentication
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const authenticatedUid = authHeader.split('Bearer ')[1];

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const uid = searchParams.get('uid');
    const username = searchParams.get('username');

    if (!id || (!uid && !username)) {
      return NextResponse.json({ error: 'Missing review ID or user identifier' }, { status: 400 });
    }

    // Get review data first to check ownership
    const reviewDoc = await getDoc(doc(db, 'reviews', id));
    if (!reviewDoc.exists()) {
      return NextResponse.json({ error: 'Review not found' }, { status: 404 });
    }

    const reviewData = reviewDoc.data();
    
    // SECURITY: Verify authenticated user owns this review
    if (reviewData.userId !== authenticatedUid) {
      return NextResponse.json({ error: 'Unauthorized: Can only delete your own reviews' }, { status: 403 });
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
    // SECURITY: Require authentication
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const authenticatedUid = authHeader.split('Bearer ')[1];

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const body = await request.json();
    const { uid, username, rating, comment } = body;

    console.log('🔍 PUT /api/reviews - Debug:', {
      id,
      uid,
      username,
      rating,
      comment,
      hasId: !!id,
      hasUid: !!uid,
      hasUsername: !!username
    });

    if (!id || (!uid && !username)) {
      console.log('❌ Missing required fields for PUT request');
      return NextResponse.json({ error: 'Missing review ID or user identifier' }, { status: 400 });
    }

    // Get review data first to check ownership
    const reviewDoc = await getDoc(doc(db, 'reviews', id));
    if (!reviewDoc.exists()) {
      console.log('❌ Review not found:', id);
      return NextResponse.json({ error: 'Review not found' }, { status: 404 });
    }

    const reviewData = reviewDoc.data();
    console.log('📄 Existing review data:', {
      id,
      userId: reviewData.userId,
      username: reviewData.username,
      currentRating: reviewData.rating,
      currentComment: reviewData.comment
    });
    
    // Check if user owns this review (check both UID and username for compatibility)
    const isOwner = uid ? reviewData.userId === uid : reviewData.username === username;
    
    // SECURITY: Verify authenticated user owns this review
    if (reviewData.userId !== authenticatedUid) {
      return NextResponse.json({ 
        error: 'Unauthorized: Can only update your own reviews' 
      }, { status: 403 });
    }

    const updateData = {
      rating: rating,
      comment: comment || '',
      updatedAt: new Date().toISOString()
    };

    console.log('📝 Updating review with:', updateData);

    // Update the review
    await updateDoc(doc(db, 'reviews', id), updateData);

    console.log('✅ Review updated successfully:', id);

    return NextResponse.json({ 
      message: 'Review updated successfully',
      id,
      ...updateData
    });
  } catch (error) {
    console.error('❌ Error updating review:', error);
    return NextResponse.json({ error: 'Failed to update review' }, { status: 500 });
  }
} 