import { NextResponse } from 'next/server';
import { doc, updateDoc, getDoc, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { friendshipId, notificationId, status } = body;

    if (!friendshipId || !notificationId) {
      console.error('Missing required IDs');
      return NextResponse.json(
        { error: 'Missing required IDs' },
        { status: 400 }
      );
    }

    // Update friendship status
    const friendshipRef = doc(db, 'friends', friendshipId);
    const docSnap = await getDoc(friendshipRef);
    
    if (!docSnap.exists()) {
      console.error('Friendship document not found:', friendshipId);
      return NextResponse.json(
        { error: 'Friendship not found' },
        { status: 404 }
      );
    }

    // Update the friendship document
    const updateData = {
      status: status === 'accepted' ? 'accepted' : 'rejected',
      updatedAt: new Date().toISOString()
    };
    await updateDoc(friendshipRef, updateData);

    // Delete the notification
    const notificationRef = doc(db, 'notifications', notificationId);
    await deleteDoc(notificationRef);

    // Verify the friendship update
    const updatedDoc = await getDoc(friendshipRef);

    return NextResponse.json({ 
      success: true,
      data: updatedDoc.data()
    });
  } catch (error) {
    console.error('Error updating friendship:', error);
    return NextResponse.json(
      { error: 'Failed to update friendship' },
      { status: 500 }
    );
  }
} 