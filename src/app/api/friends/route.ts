import { NextResponse } from 'next/server';
import { collection, addDoc, query, where, getDocs, deleteDoc, doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';


// Get friends list or search for users
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const username = searchParams.get('username');
    const uid = searchParams.get('uid');
    const search = searchParams.get('search');

    if (uid) {
      // Get user's friends by UID
      const friendsRef = collection(db, 'friends');
      const q = query(friendsRef, where('status', '==', 'accepted'), 
        where('participantIds', 'array-contains', uid));
      
      const querySnapshot = await getDocs(q);
      const friends = querySnapshot.docs.map(doc => {
        const data = doc.data();
        // Return the other participant's info
        const otherUid = data.participantIds.find((id: string) => id !== uid);
        const otherUsername = data.participants.find((p: string) => p !== username);
        return {
          id: doc.id,
          uid: otherUid,
          username: otherUsername,
          status: data.status,
          createdAt: data.createdAt?.toDate?.().toISOString() || new Date().toISOString()
        };
      });

      return NextResponse.json(friends);
    } else if (username) {
      // Legacy support - get friends by username
      const friendsRef = collection(db, 'friends');
      const q = query(friendsRef, where('status', '==', 'accepted'), 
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
      // Search for users - ONLY return safe public data
      console.log('🔍 Backend: Searching for users with query:', search);
      
      const usersRef = collection(db, 'users');
      const searchLower = search.toLowerCase();
      
      // Try both exact and lowercase searches to handle case sensitivity
      const exactQuery = query(usersRef, where('username', '>=', search), where('username', '<=', search + '\uf8ff'));
      const lowerQuery = query(usersRef, where('username', '>=', searchLower), where('username', '<=', searchLower + '\uf8ff'));
      
      console.log('🔍 Backend: Executing exact query for:', search);
      const exactSnapshot = await getDocs(exactQuery);
      console.log('🔍 Backend: Exact query returned', exactSnapshot.docs.length, 'documents');
      
      console.log('🔍 Backend: Executing lowercase query for:', searchLower);
      const lowerSnapshot = await getDocs(lowerQuery);
      console.log('🔍 Backend: Lowercase query returned', lowerSnapshot.docs.length, 'documents');
      
      // Combine and deduplicate results
      const allDocs = [...exactSnapshot.docs, ...lowerSnapshot.docs];
      const seenIds = new Set();
      const uniqueDocs = allDocs.filter(doc => {
        if (seenIds.has(doc.id)) return false;
        seenIds.add(doc.id);
        return true;
      });
      
      const users = uniqueDocs.map(doc => {
        const data = doc.data();
        console.log('🔍 Backend: Found user:', data.username);
        return {
          id: doc.id,
          uid: data.uid,
          username: data.username,
          // REMOVED: email exposure - this was a security vulnerability
          spotifyImage: data.spotifyImage,
          createdAt: data.createdAt?.toDate?.().toISOString() || data.createdAt
        };
      });
      
      // Also do client-side filtering for partial matches
      const searchRegex = new RegExp(search, 'i'); // case-insensitive
      const filteredUsers = users.filter(user => searchRegex.test(user.username));

      console.log('🔍 Backend: Returning', filteredUsers.length, 'users after filtering');
      
      // If no results found, do a debug query to see all users
      if (filteredUsers.length === 0) {
        console.log('🔍 Backend: No results found, checking all users for debugging...');
        const allUsersQuery = query(usersRef);
        const allUsersSnapshot = await getDocs(allUsersQuery);
        console.log('🔍 Backend: Total users in database:', allUsersSnapshot.docs.length);
        allUsersSnapshot.docs.forEach(doc => {
          console.log('🔍 Backend: User in DB:', doc.data().username);
        });
      }
      
      return NextResponse.json(filteredUsers);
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
    const { senderUid, senderUsername, recipientUsername } = await request.json();

    if (!senderUid || !senderUsername || !recipientUsername) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Get recipient's UID by querying users collection
    const usersRef = collection(db, 'users');
    const recipientQuery = query(usersRef, where('username', '==', recipientUsername));
    const recipientSnapshot = await getDocs(recipientQuery);
    
    if (recipientSnapshot.empty) {
      return NextResponse.json({ error: 'Recipient not found' }, { status: 404 });
    }
    
    const recipientUid = recipientSnapshot.docs[0].id;

    // Check if friendship already exists
    const friendsRef = collection(db, 'friends');
    const existingQuery = query(
      friendsRef,
      where('participantIds', 'array-contains', senderUid)
    );
    
    const existingSnapshot = await getDocs(existingQuery);
    const existingFriendship = existingSnapshot.docs.find(doc => {
      const data = doc.data();
      return data.participantIds.includes(recipientUid);
    });

    if (existingFriendship) {
      return NextResponse.json({ error: 'Friendship already exists' }, { status: 400 });
    }

    // Create friend request
    const friendshipData = {
      participantIds: [senderUid, recipientUid],
      participants: [senderUsername, recipientUsername],
      status: 'pending',
      requestedBy: senderUid,
      createdAt: new Date()
    };

    const docRef = await addDoc(friendsRef, friendshipData);

    // Create notification for recipient
    await addDoc(collection(db, 'notifications'), {
      type: 'friend_request',
      recipientId: recipientUid,
      recipient: recipientUsername,
      senderId: senderUid,
      sender: senderUsername,
      friendshipId: docRef.id, // Add the friendship ID to the notification
      message: `${senderUsername} sent you a friend request`,
      status: 'unread',
      createdAt: new Date()
    });

    return NextResponse.json({ 
      id: docRef.id, 
      message: 'Friend request sent successfully' 
    });
  } catch (error) {
    console.error('Error in POST /api/friends:', error);
    return NextResponse.json(
      { error: 'Failed to send friend request', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

// Accept/reject friend request or remove friend
export async function PUT(request: Request) {
  try {
    const { friendshipId, action, userUid } = await request.json();

    if (!friendshipId || !action || !userUid) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const friendshipRef = doc(db, 'friends', friendshipId);
    const friendshipDoc = await getDoc(friendshipRef);

    if (!friendshipDoc.exists()) {
      return NextResponse.json({ error: 'Friendship not found' }, { status: 404 });
    }

    const friendshipData = friendshipDoc.data();

    // Verify user is part of this friendship
    if (!friendshipData.participantIds.includes(userUid)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    if (action === 'accept') {
      // Update status to accepted
      await updateDoc(friendshipRef, {
        status: 'accepted',
        acceptedAt: new Date()
      });

      return NextResponse.json({ message: 'Friend request accepted' });
    } else if (action === 'reject' || action === 'remove') {
      // Delete the friendship
      await deleteDoc(friendshipRef);

      return NextResponse.json({ message: 'Friendship removed' });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    console.error('Error in PUT /api/friends:', error);
    return NextResponse.json(
      { error: 'Failed to update friendship', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
} 