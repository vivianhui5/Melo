import { NextRequest, NextResponse } from 'next/server';
import { collection, addDoc, getDocs, query, where, orderBy } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, storage } from '@/lib/firebase';

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    
    const file = formData.get('file') as File;
    const username = formData.get('username') as string;
    const trackId = formData.get('trackId') as string;
    const trackName = formData.get('trackName') as string;
    const artistName = formData.get('artistName') as string;
    const albumName = formData.get('albumName') as string;
    const albumImage = formData.get('albumImage') as string;
    const releaseDate = formData.get('releaseDate') as string;
    const description = formData.get('description') as string;
    const createdAt = formData.get('createdAt') as string;
    
    // Audio clip data
    const audioClipStart = formData.get('audioClipStart') as string;
    const audioClipEnd = formData.get('audioClipEnd') as string;
    const audioClipDuration = formData.get('audioClipDuration') as string;
    const trackUri = formData.get('trackUri') as string;

    if (!file || !username || !trackId) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Generate unique filename
    const timestamp = Date.now();
    const fileExtension = file.name.split('.').pop();
    const fileName = `covers/${username}/${trackId}_${timestamp}.${fileExtension}`;

    // Upload file to Firebase Storage
    const storageRef = ref(storage, fileName);
    const uploadResult = await uploadBytes(storageRef, file);
    const downloadURL = await getDownloadURL(uploadResult.ref);

    // Save cover data to Firestore
    const coverData = {
      username,
      trackId,
      trackName,
      artistName,
      albumName,
      albumImage,
      releaseDate,
      description: description || '',
      imageUrl: downloadURL,
      fileName,
      createdAt,
      likes: 0,
      likedBy: [],
      // Audio clip data with track URI
      audioClip: trackUri ? {
        startTime: parseFloat(audioClipStart) || 0,
        endTime: parseFloat(audioClipEnd) || 15,
        duration: parseFloat(audioClipDuration) || 15,
        trackUri: trackUri
      } : null
    };

    const docRef = await addDoc(collection(db, 'covers'), coverData);

    return NextResponse.json({ 
      id: docRef.id,
      message: 'Cover uploaded successfully',
      imageUrl: downloadURL
    });
  } catch (error) {
    console.error('Error uploading cover:', error);
    return NextResponse.json({ error: 'Failed to upload cover' }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const username = searchParams.get('username');
    const trackId = searchParams.get('trackId');

    let coversQuery;
    
    if (username) {
      // Get covers by specific user
      coversQuery = query(
        collection(db, 'covers'),
        where('username', '==', username),
        orderBy('createdAt', 'desc')
      );
    } else if (trackId) {
      // Get covers for specific track
      coversQuery = query(
        collection(db, 'covers'),
        where('trackId', '==', trackId),
        orderBy('createdAt', 'desc')
      );
    } else {
      // Get all covers
      coversQuery = query(
        collection(db, 'covers'),
        orderBy('createdAt', 'desc')
      );
    }

    const snapshot = await getDocs(coversQuery);
    const covers = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    return NextResponse.json(covers);
  } catch (error) {
    console.error('Error fetching covers:', error);
    return NextResponse.json({ error: 'Failed to fetch covers' }, { status: 500 });
  }
} 