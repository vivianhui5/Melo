import { NextResponse } from 'next/server';
import { collection, addDoc, query, where, getDocs, deleteDoc, doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

// Get friends list or search for users
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const username = searchParams.get('username');
    const search = searchParams.get('search');

    const usersRef = collection(db, 'users');
    let q;

    if (username) {
      // Get user's friends
      const friendsRef = collection(db, 'friends');
      q = query(friendsRef, where('status', '==', 'accepted'), 
        where('participants', 'array-contains', username));
      
      const querySnapshot = await getDocs(q);
      const friends = querySnapshot.docs.map(doc => {
        const data = doc.data();
        // Return the other participant as the friend
        const friend = data.participants.find((p: string) => p !== username);
        return {
          id: doc.id,
          username: friend,
          status: data.status,
          createdAt: data.createdAt?.toDate?.().toISOString() || new Date().toISOString()
        };
      });

      return NextResponse.json(friends);
    } else if (search) {
      // Search for users
      q = query(usersRef, where('username', '>=', search), where('username', '<=', search + '\uf8ff'));
      const querySnapshot = await getDocs(q);
      const users = querySnapshot.docs.map(doc => ({
        id: doc.id,
        username: doc.data().username,
        createdAt: doc.data().createdAt?.toDate?.().toISOString()
      }));

      return NextResponse.json(users);
    }

    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  } catch (error) {
    console.error('Error in GET /api/friends:', error);
    return NextResponse.json(
      { error: 'Failed to fetch friends', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

// Send friend request
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { sender, recipient } = body;

    // Check if friendship already exists
    const friendsRef = collection(db, 'friends');
    const q = query(
      friendsRef,
      where('participants', 'array-contains', sender)
    );
    
    const querySnapshot = await getDocs(q);
    const existingFriendship = querySnapshot.docs.find(doc => {
      const data = doc.data();
      return data.participants.includes(recipient);
    });

    if (existingFriendship) {
      return NextResponse.json(
        { error: 'Friendship already exists' },
        { status: 400 }
      );
    }

    // Create friendship document
    const friendshipData = {
      participants: [sender, recipient],
      status: 'pending',
      createdAt: new Date().toISOString(),
      sender,
      recipient
    };

    const docRef = await addDoc(friendsRef, friendshipData);

    // Create notification for recipient
    const notificationsRef = collection(db, 'notifications');
    await addDoc(notificationsRef, {
      type: 'friend_request',
      sender,
      recipient,
      status: 'unread',
      friendshipId: docRef.id,
      createdAt: new Date().toISOString()
    });

    return NextResponse.json({ id: docRef.id }, { status: 201 });
  } catch (error) {
    console.error('Error in POST /api/friends:', error);
    return NextResponse.json(
      { error: 'Failed to send friend request', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

// Update friend request status
export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { friendshipId, status } = body;

    const friendshipRef = doc(db, 'friends', friendshipId);
    const friendshipDoc = await getDoc(friendshipRef);

    if (!friendshipDoc.exists()) {
      return NextResponse.json(
        { error: 'Friendship not found' },
        { status: 404 }
      );
    }

    await friendshipDoc.ref.update({ status });

    // Update notification status
    const notificationsRef = collection(db, 'notifications');
    const q = query(notificationsRef, where('friendshipId', '==', friendshipId));
    const querySnapshot = await getDocs(q);
    
    querySnapshot.docs.forEach(async (doc) => {
      await doc.ref.update({ status: 'read' });
    });

    return NextResponse.json({ status: 'updated' });
  } catch (error) {
    console.error('Error in PATCH /api/friends:', error);
    return NextResponse.json(
      { error: 'Failed to update friend request', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
} 