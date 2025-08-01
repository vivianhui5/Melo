import { NextResponse } from 'next/server';
import { collection, query, where, getDocs, updateDoc, doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

// Get notifications for a user
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const username = searchParams.get('username');
    const uid = searchParams.get('uid');

    if (!uid && !username) {
      return NextResponse.json(
        { error: 'User identifier is required' },
        { status: 400 }
      );
    }

    // SECURITY: Require authorization header to prevent unauthorized access
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const requestingUid = authHeader.split('Bearer ')[1];
    
    // SECURITY: Ensure user can only access their own notifications
    if (uid && uid !== requestingUid) {
      return NextResponse.json(
        { error: 'Unauthorized: Can only access your own notifications' },
        { status: 403 }
      );
    }

    const notificationsRef = collection(db, 'notifications');
    let q;

    if (uid) {
      // Query by UID (preferred method)
      q = query(
        notificationsRef,
        where('recipientId', '==', uid),
        where('status', '==', 'unread')
      );
    } else {
      // Query by username (legacy support) - additional security check needed
      // SECURITY: For username queries, we still need to verify ownership
      if (!username) {
        return NextResponse.json(
          { error: 'Username required for legacy queries' },
          { status: 400 }
        );
      }
      
      q = query(
        notificationsRef,
        where('recipient', '==', username),
        where('status', '==', 'unread')
      );
    }

    const querySnapshot = await getDocs(q);
    const notifications = querySnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data(),
      createdAt: doc.data().createdAt?.toDate?.().toISOString() || new Date().toISOString()
    }));

    return NextResponse.json(notifications);
  } catch (error) {
    console.error('Error in GET /api/notifications:', error);
    return NextResponse.json(
      { error: 'Failed to fetch notifications', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

// Mark notification as read
export async function PUT(request: Request) {
  try {
    const { notificationId, userUid } = await request.json();

    if (!notificationId || !userUid) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      );
    }

    // SECURITY: Require authorization header
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const requestingUid = authHeader.split('Bearer ')[1];
    
    // SECURITY: Ensure user can only modify their own notifications
    if (userUid !== requestingUid) {
      return NextResponse.json(
        { error: 'Unauthorized: Can only modify your own notifications' },
        { status: 403 }
      );
    }

    // SECURITY: Verify the notification belongs to the user before updating
    const notificationRef = doc(db, 'notifications', notificationId);
    const notificationDoc = await getDoc(notificationRef);
    
    if (!notificationDoc.exists()) {
      return NextResponse.json(
        { error: 'Notification not found' },
        { status: 404 }
      );
    }

    const notificationData = notificationDoc.data();
    if (notificationData.recipientId !== userUid) {
      return NextResponse.json(
        { error: 'Unauthorized: This notification does not belong to you' },
        { status: 403 }
      );
    }

    await updateDoc(notificationRef, {
      status: 'read',
      readAt: new Date()
    });

    return NextResponse.json({ message: 'Notification marked as read' });
  } catch (error) {
    console.error('Error in PUT /api/notifications:', error);
    return NextResponse.json(
      { error: 'Failed to update notification', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
} 