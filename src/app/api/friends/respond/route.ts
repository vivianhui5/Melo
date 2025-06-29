import { NextResponse } from 'next/server';
import { doc, updateDoc, getDoc, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    console.log('Received request body:', body);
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

    console.log('Current friendship data:', docSnap.data());

    // Update the friendship document
    const updateData = {
      status: status === 'accepted' ? 'accepted' : 'rejected',
      updatedAt: new Date().toISOString()
    };
    console.log('Updating friendship with:', updateData);
    await updateDoc(friendshipRef, updateData);

    // Delete the notification
    const notificationRef = doc(db, 'notifications', notificationId);
    console.log('Deleting notification:', notificationId);
    await deleteDoc(notificationRef);

    // Verify the friendship update
    const updatedDoc = await getDoc(friendshipRef);
    console.log('Updated friendship data:', updatedDoc.data());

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