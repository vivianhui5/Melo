import { NextRequest, NextResponse } from 'next/server';
import { collection, addDoc, getDocs, query, where, orderBy, doc, deleteDoc, updateDoc, getDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { db, storage } from '@/lib/firebase';
import { imageAnalysisService } from '@/lib/imageAnalysis';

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

    // After the cover is successfully saved, analyze the image
    const imageAnalysis = await imageAnalysisService.analyzeImage(downloadURL);
    
    // Update the cover document with image analysis
    await updateDoc(doc(db, 'covers', docRef.id), {
      imageAnalysis: {
        ...imageAnalysis,
        analyzedAt: new Date().toISOString()
      }
    });

    console.log('✅ Image analysis completed for cover:', docRef.id);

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
      // Remove orderBy to avoid needing composite index - we'll sort on client
      coversQuery = query(
        collection(db, 'covers'),
        where('username', '==', username)
      );
    } else if (trackId) {
      // Remove orderBy to avoid needing composite index - we'll sort on client
      coversQuery = query(
        collection(db, 'covers'),
        where('trackId', '==', trackId)
      );
    } else {
      // Keep orderBy for general queries since it doesn't need composite index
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

    // Sort on client side for username/trackId queries
    if (username || trackId) {
      covers.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    return NextResponse.json(covers);
  } catch (error) {
    console.error('Error fetching covers:', error);
    return NextResponse.json({ error: 'Failed to fetch covers' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const username = searchParams.get('username');

    if (!id || !username) {
      return NextResponse.json({ error: 'Missing cover ID or username' }, { status: 400 });
    }

    // Get cover data first to check ownership and get fileName for storage deletion
    const coverDoc = await getDoc(doc(db, 'covers', id));
    if (!coverDoc.exists()) {
      return NextResponse.json({ error: 'Cover not found' }, { status: 404 });
    }

    const coverData = coverDoc.data();
    
    // Check if user owns this cover
    if (coverData.username !== username) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    // Delete from Storage if fileName exists
    if (coverData.fileName) {
      try {
        const storageRef = ref(storage, coverData.fileName);
        await deleteObject(storageRef);
      } catch (storageError) {
        console.error('Error deleting from storage:', storageError);
        // Continue with Firestore deletion even if storage deletion fails
      }
    }

    // Delete from Firestore
    await deleteDoc(doc(db, 'covers', id));

    return NextResponse.json({ message: 'Cover deleted successfully' });
  } catch (error) {
    console.error('Error deleting cover:', error);
    return NextResponse.json({ error: 'Failed to delete cover' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const body = await request.json();
    const { username, description } = body;

    if (!id || !username) {
      return NextResponse.json({ error: 'Missing cover ID or username' }, { status: 400 });
    }

    // Get cover data first to check ownership
    const coverDoc = await getDoc(doc(db, 'covers', id));
    if (!coverDoc.exists()) {
      return NextResponse.json({ error: 'Cover not found' }, { status: 404 });
    }

    const coverData = coverDoc.data();
    
    // Check if user owns this cover
    if (coverData.username !== username) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    // Update the cover
    await updateDoc(doc(db, 'covers', id), {
      description: description || ''
    });

    return NextResponse.json({ message: 'Cover updated successfully' });
  } catch (error) {
    console.error('Error updating cover:', error);
    return NextResponse.json({ error: 'Failed to update cover' }, { status: 500 });
  }
} 