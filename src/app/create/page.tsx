'use client';

import { useState, useEffect, useRef } from 'react';
import { StarIcon } from '@heroicons/react/24/solid';
import { StarIcon as StarOutlineIcon, MagnifyingGlassIcon, PhotoIcon, ArrowLeftIcon, PlayIcon, PauseIcon } from '@heroicons/react/24/outline';
import { useDebounce } from 'use-debounce';
import { useRouter } from 'next/navigation';
import { collection, query, where, getDocs, updateDoc, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useSpotifyPlayer } from '@/hooks/useSpotifyPlayer';

interface SpotifyTrack {
  id: string;
  name: string;
  artists: { name: string }[];
  album: {
    name: string;
    images: { url: string }[];
    release_date: string;
  };
  uri: string;
  duration_ms: number;
  preview_url?: string;
}

interface User {
  username: string;
  phoneNumber: string;
  createdAt: string;
  spotifyAccessToken?: string;
  spotifyId?: string;
}

interface ExistingReview {
  id: string;
  rating: number;
  comment: string;
}

interface CropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface AudioClip {
  startTime: number;
  endTime: number;
  duration: number;
}

type CreateStep = 'choose' | 'search' | 'review' | 'cover';

export default function CreatePage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  
  const [user, setUser] = useState<User | null>(null);
  const [currentStep, setCurrentStep] = useState<CreateStep>('choose');
  const [createType, setCreateType] = useState<'review' | 'cover' | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery] = useDebounce(searchQuery, 500);
  const [searchResults, setSearchResults] = useState<SpotifyTrack[]>([]);
  const [selectedTrack, setSelectedTrack] = useState<SpotifyTrack | null>(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [accessToken, setAccessToken] = useState('');
  const [existingReview, setExistingReview] = useState<ExistingReview | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  
  // Enhanced cover-specific state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [coverDescription, setCoverDescription] = useState('');
  const [imageNaturalSize, setImageNaturalSize] = useState({ width: 0, height: 0 });
  const [imageDisplaySize, setImageDisplaySize] = useState({ width: 0, height: 0 });
  const [cropArea, setCropArea] = useState<CropArea>({ x: 0, y: 0, width: 0, height: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [dragHandle, setDragHandle] = useState<string>('');
  const [dragStart, setDragStart] = useState({ x: 0, y: 0, cropX: 0, cropY: 0, cropWidth: 0, cropHeight: 0 });
  
  // Audio playback state
  const [audioClip, setAudioClip] = useState<AudioClip>({ startTime: 0, endTime: 15, duration: 15 });
  const [isDraggingClip, setIsDraggingClip] = useState(false);
  const [dragType, setDragType] = useState<'start' | 'end' | 'move' | null>(null);

  // Spotify Player
  const {
    isReady: isPlayerReady,
    isPlaying,
    position,
    playTrack,
    pauseTrack,
    seekToPosition
  } = useSpotifyPlayer({
    accessToken: user?.spotifyAccessToken || null
  });

  // Check if user is logged in and handle pre-selected track
  useEffect(() => {
    const userStr = localStorage.getItem('user');
    if (!userStr) {
      router.push('/login');
      return;
    }
    const userData = JSON.parse(userStr);
    setUser(userData);

    // Check for pre-selected track from SongModal
    const preselectedTrackStr = localStorage.getItem('preselectedTrack');
    if (preselectedTrackStr) {
      const preselectedTrack = JSON.parse(preselectedTrackStr);
      setSelectedTrack(preselectedTrack);
      setCurrentStep('review'); // Default to review for pre-selected tracks
      setCreateType('review');
      // Clear the pre-selected track from localStorage
      localStorage.removeItem('preselectedTrack');
    }
  }, [router]);

  // Initialize audio clip when track is selected
  useEffect(() => {
    if (selectedTrack && createType === 'cover') {
      const durationSeconds = selectedTrack.duration_ms / 1000;
      const clipDuration = Math.min(15, durationSeconds);
      setAudioClip({ startTime: 0, endTime: clipDuration, duration: clipDuration });
    }
  }, [selectedTrack, createType]);

  // Check for existing review when track is selected and in review mode
  useEffect(() => {
    const checkExistingReview = async () => {
      if (!selectedTrack || !user || createType !== 'review') return;

      try {
        const reviewsRef = collection(db, 'reviews');
        const existingReviewQuery = query(
          reviewsRef,
          where('username', '==', user.username),
          where('trackId', '==', selectedTrack.id)
        );
        const existingReviewSnapshot = await getDocs(existingReviewQuery);
        
        if (!existingReviewSnapshot.empty) {
          const reviewData = existingReviewSnapshot.docs[0].data();
          const review = {
            id: existingReviewSnapshot.docs[0].id,
            rating: reviewData.rating,
            comment: reviewData.comment
          };
          setExistingReview(review);
          setIsEditing(true);
          setRating(review.rating);
          setComment(review.comment);
        } else {
          setExistingReview(null);
          setIsEditing(false);
          setRating(0);
          setComment('');
        }
      } catch (error) {
        console.error('Error checking existing review:', error);
      }
    };

    checkExistingReview();
  }, [selectedTrack, user, createType]);

  // Get Spotify access token for search
  useEffect(() => {
    const getSpotifyToken = async () => {
      const clientId = '5ef635a25d934d2893aabe08fe2216f4';
      const clientSecret = 'REDACTED';
      
      try {
        const response = await fetch('https://accounts.spotify.com/api/token', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': 'Basic ' + btoa(clientId + ':' + clientSecret)
          },
          body: 'grant_type=client_credentials'
        });
        
        const data = await response.json();
        setAccessToken(data.access_token);
      } catch (error) {
        console.error('Error getting Spotify token:', error);
      }
    };

    getSpotifyToken();
  }, []);

  // Search tracks when query changes
  useEffect(() => {
    const searchTracks = async () => {
      if (!debouncedQuery || !accessToken) return;

      try {
        const response = await fetch(
          `https://api.spotify.com/v1/search?q=${encodeURIComponent(debouncedQuery)}&type=track&limit=8`,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`
            }
          }
        );
        
        const data = await response.json();
        setSearchResults(data.tracks.items);
      } catch (error) {
        console.error('Error searching tracks:', error);
      }
    };

    searchTracks();
  }, [debouncedQuery, accessToken]);

  // Audio control functions
  const handlePlayPause = async () => {
    if (!selectedTrack || !user?.spotifyAccessToken) {
      console.log('handlePlayPause failed: missing track or token', {
        hasTrack: !!selectedTrack,
        hasToken: !!user?.spotifyAccessToken
      });
      return;
    }

    console.log('handlePlayPause called', {
      isPlaying,
      isPlayerReady,
      trackUri: selectedTrack.uri,
      clipStartTime: audioClip.startTime
    });

    if (isPlaying) {
      console.log('Pausing track...');
      await pauseTrack();
    } else {
      // Play from clip start time
      const startPositionMs = audioClip.startTime * 1000;
      console.log('Playing track from position:', startPositionMs);
      await playTrack(selectedTrack.uri, startPositionMs);
    }
  };

  // Monitor playback and stop at clip end
  useEffect(() => {
    if (isPlaying && position > 0) {
      const currentSeconds = position / 1000;
      if (currentSeconds >= audioClip.endTime) {
        pauseTrack();
      }
    }
  }, [isPlaying, position, audioClip.endTime, pauseTrack]);

  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!selectedTrack) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percentage = clickX / rect.width;
    const durationSeconds = selectedTrack.duration_ms / 1000;
    const newTime = percentage * durationSeconds;
    
    seekToPosition(newTime * 1000);
  };

  const handleClipDragStart = (e: React.MouseEvent, type: 'start' | 'end' | 'move') => {
    e.preventDefault();
    setIsDraggingClip(true);
    setDragType(type);
  };

  const handleClipDragMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDraggingClip || !dragType || !selectedTrack) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percentage = Math.max(0, Math.min(1, clickX / rect.width));
    
    // Use 30 seconds for preview, full duration for Web Playback SDK
    const maxDurationSeconds = selectedTrack.preview_url ? 30 : (selectedTrack.duration_ms / 1000);
    const newTime = percentage * maxDurationSeconds;

    if (dragType === 'start') {
      const maxStart = Math.min(audioClip.endTime - 1, maxDurationSeconds - 1);
      const newStart = Math.max(0, Math.min(maxStart, newTime));
      setAudioClip(prev => ({
        ...prev,
        startTime: newStart,
        duration: prev.endTime - newStart
      }));
    } else if (dragType === 'end') {
      const minEnd = Math.max(audioClip.startTime + 1, 1);
      const maxEnd = Math.min(audioClip.startTime + 15, maxDurationSeconds);
      const newEnd = Math.max(minEnd, Math.min(maxEnd, newTime));
      setAudioClip(prev => ({
        ...prev,
        endTime: newEnd,
        duration: newEnd - prev.startTime
      }));
    } else if (dragType === 'move') {
      const clipDuration = audioClip.duration;
      const maxStart = maxDurationSeconds - clipDuration;
      const newStart = Math.max(0, Math.min(maxStart, newTime - clipDuration / 2));
      setAudioClip({
        startTime: newStart,
        endTime: newStart + clipDuration,
        duration: clipDuration
      });
    }
  };

  const handleClipDragEnd = () => {
    setIsDraggingClip(false);
    setDragType(null);
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Handle file selection for covers
  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      // Check file type
      if (!file.type.startsWith('image/')) {
        alert('Please select an image file');
        return;
      }
      
      // Check file size (max 10MB for better quality)
      if (file.size > 10 * 1024 * 1024) {
        alert('File size must be less than 10MB');
        return;
      }

      setSelectedFile(file);
      
      // Create preview URL and reset crop state
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
      
      // Load image to get natural dimensions and set up crop area
      const img = new Image();
      img.onload = () => {
        setImageNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
        
        // Calculate display size to fit container
        const maxWidth = 320;
        const maxHeight = 400;
        const aspectRatio = img.naturalWidth / img.naturalHeight;
        
        let displayWidth, displayHeight;
        if (aspectRatio > maxWidth / maxHeight) {
          displayWidth = maxWidth;
          displayHeight = maxWidth / aspectRatio;
        } else {
          displayHeight = maxHeight;
          displayWidth = maxHeight * aspectRatio;
        }
        
        setImageDisplaySize({ width: displayWidth, height: displayHeight });
        
        // Initialize crop area to center square or full image
        const cropSize = Math.min(displayWidth, displayHeight) * 0.8;
        const cropX = (displayWidth - cropSize) / 2;
        const cropY = (displayHeight - cropSize) / 2;
        
        setCropArea({
          x: cropX,
          y: cropY,
          width: cropSize,
          height: cropSize
        });
      };
      img.src = url;
    }
  };

  // Clean up preview URL
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  // Crop area drag handlers
  const handleCropMouseDown = (e: React.MouseEvent, handle: string) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (handle === 'move') {
      setIsDragging(true);
    } else {
      setIsResizing(true);
      setDragHandle(handle);
    }
    
    setDragStart({
      x: e.clientX,
      y: e.clientY,
      cropX: cropArea.x,
      cropY: cropArea.y,
      cropWidth: cropArea.width,
      cropHeight: cropArea.height
    });
  };

  const handleCropMouseMove = (e: React.MouseEvent) => {
    if (!isDragging && !isResizing) return;
    
    const deltaX = e.clientX - dragStart.x;
    const deltaY = e.clientY - dragStart.y;
    
    if (isDragging) {
      // Move crop area
      const newX = Math.max(0, Math.min(imageDisplaySize.width - cropArea.width, dragStart.cropX + deltaX));
      const newY = Math.max(0, Math.min(imageDisplaySize.height - cropArea.height, dragStart.cropY + deltaY));
      
      setCropArea(prev => ({
        ...prev,
        x: newX,
        y: newY
      }));
    } else if (isResizing) {
      // Resize crop area based on handle
      const newCrop = { ...cropArea };
      
      switch (dragHandle) {
        case 'nw':
          newCrop.x = Math.max(0, dragStart.cropX + deltaX);
          newCrop.y = Math.max(0, dragStart.cropY + deltaY);
          newCrop.width = dragStart.cropWidth - deltaX;
          newCrop.height = dragStart.cropHeight - deltaY;
          break;
        case 'ne':
          newCrop.y = Math.max(0, dragStart.cropY + deltaY);
          newCrop.width = dragStart.cropWidth + deltaX;
          newCrop.height = dragStart.cropHeight - deltaY;
          break;
        case 'sw':
          newCrop.x = Math.max(0, dragStart.cropX + deltaX);
          newCrop.width = dragStart.cropWidth - deltaX;
          newCrop.height = dragStart.cropHeight + deltaY;
          break;
        case 'se':
          newCrop.width = dragStart.cropWidth + deltaX;
          newCrop.height = dragStart.cropHeight + deltaY;
          break;
      }
      
      // Ensure crop area stays within bounds and has minimum size
      newCrop.width = Math.max(50, Math.min(imageDisplaySize.width - newCrop.x, newCrop.width));
      newCrop.height = Math.max(50, Math.min(imageDisplaySize.height - newCrop.y, newCrop.height));
      
      setCropArea(newCrop);
    }
  };

  const handleCropMouseUp = () => {
    setIsDragging(false);
    setIsResizing(false);
    setDragHandle('');
  };

  const resetCrop = () => {
    const cropSize = Math.min(imageDisplaySize.width, imageDisplaySize.height) * 0.8;
    const cropX = (imageDisplaySize.width - cropSize) / 2;
    const cropY = (imageDisplaySize.height - cropSize) / 2;
    
    setCropArea({
      x: cropX,
      y: cropY,
      width: cropSize,
      height: cropSize
    });
  };

  // Convert canvas to blob for upload
  const getEditedImageBlob = (): Promise<Blob | null> => {
    return new Promise((resolve) => {
      const canvas = canvasRef.current;
      const img = imageRef.current;
      
      if (!canvas || !img) {
        resolve(null);
        return;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }

      // Calculate the crop area in original image coordinates
      const scaleX = imageNaturalSize.width / imageDisplaySize.width;
      const scaleY = imageNaturalSize.height / imageDisplaySize.height;
      
      const sourceX = cropArea.x * scaleX;
      const sourceY = cropArea.y * scaleY;
      const sourceWidth = cropArea.width * scaleX;
      const sourceHeight = cropArea.height * scaleY;

      // Set canvas to crop dimensions
      canvas.width = sourceWidth;
      canvas.height = sourceHeight;

      // Draw the cropped portion
      ctx.drawImage(
        img,
        sourceX, sourceY, sourceWidth, sourceHeight,
        0, 0, sourceWidth, sourceHeight
      );

      canvas.toBlob(resolve, 'image/jpeg', 0.9);
    });
  };

  const handleSubmitReview = async () => {
    if (!selectedTrack || !rating || !comment || !user) return;

    setIsSubmitting(true);
    
    try {
      if (isEditing && existingReview) {
        // Update existing review
        await updateDoc(doc(db, 'reviews', existingReview.id), {
          rating,
          comment,
          updatedAt: new Date().toISOString()
        });
      } else {
        // Create new review
    const review = {
          username: user.username,
          phoneNumber: user.phoneNumber,
      trackId: selectedTrack.id,
      trackName: selectedTrack.name,
      artistName: selectedTrack.artists[0].name,
      albumName: selectedTrack.album.name,
      albumImage: selectedTrack.album.images[0]?.url,
      releaseDate: selectedTrack.album.release_date,
      rating,
      comment,
          createdAt: new Date().toISOString(),
          likes: 0,
          likedBy: []
    };

      const response = await fetch('/api/reviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(review)
      });

        if (!response.ok) {
          throw new Error('Failed to submit review');
        }
      }

      // Reset form and navigate
      resetForm();
      router.push('/profile');
    } catch (error) {
      console.error('Error submitting review:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitCover = async () => {
    if (!selectedTrack || !selectedFile || !user) return;

    setIsSubmitting(true);

    try {
      // Get edited image blob
      const editedBlob = await getEditedImageBlob();
      const fileToUpload = editedBlob || selectedFile;

      // Create FormData for file upload
      const formData = new FormData();
      formData.append('file', fileToUpload);
      formData.append('username', user.username);
      formData.append('trackId', selectedTrack.id);
      formData.append('trackName', selectedTrack.name);
      formData.append('artistName', selectedTrack.artists[0].name);
      formData.append('albumName', selectedTrack.album.name);
      formData.append('albumImage', selectedTrack.album.images[0]?.url || '');
      formData.append('releaseDate', selectedTrack.album.release_date);
      formData.append('description', coverDescription);
      formData.append('createdAt', new Date().toISOString());
      
      // Add audio clip data - use track URI
      formData.append('audioClipStart', audioClip.startTime.toString());
      formData.append('audioClipEnd', audioClip.endTime.toString());
      formData.append('audioClipDuration', audioClip.duration.toString());
      formData.append('trackUri', selectedTrack.uri);

      const response = await fetch('/api/covers', {
        method: 'POST',
        body: formData
      });

      if (!response.ok) {
        throw new Error('Failed to submit cover');
      }

      // Reset form and navigate
      resetForm();
      router.push('/profile');
    } catch (error) {
      console.error('Error submitting cover:', error);
      alert('Failed to submit cover. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setSelectedTrack(null);
    setRating(0);
    setComment('');
    setSelectedFile(null);
    setPreviewUrl(null);
    setCoverDescription('');
    setSearchQuery('');
    setExistingReview(null);
    setIsEditing(false);
    setCurrentStep('choose');
    setCreateType(null);
    setCropArea({ x: 0, y: 0, width: 0, height: 0 });
    setAudioClip({ startTime: 0, endTime: 15, duration: 15 });
  };

  const handleChooseType = (type: 'review' | 'cover') => {
    setCreateType(type);
    setCurrentStep('search');
    setTimeout(() => setShowSearch(true), 200);
  };

  const handleSelectTrack = (track: SpotifyTrack) => {
    setSelectedTrack(track);
    setCurrentStep(createType === 'review' ? 'review' : 'cover');
    setShowSearch(false);
  };

  const handleBack = () => {
    if (currentStep === 'search') {
      setCurrentStep('choose');
      setCreateType(null);
      setShowSearch(false);
    } else if (currentStep === 'review' || currentStep === 'cover') {
      setCurrentStep('search');
      setSelectedTrack(null);
      setRating(0);
      setComment('');
      setSelectedFile(null);
      setPreviewUrl(null);
      setCoverDescription('');
      setCropArea({ x: 0, y: 0, width: 0, height: 0 });
      setAudioClip({ startTime: 0, endTime: 15, duration: 15 });
      setTimeout(() => setShowSearch(true), 200);
    }
  };

  const renderStars = (currentRating: number, interactive = true) => {
    return [...Array(5)].map((_, index) => {
      const starValue = index + 1;
      const filled = starValue <= currentRating;
      
      return interactive ? (
        <button
          key={index}
          onClick={() => setRating(starValue)}
          className="focus:outline-none transition-transform duration-150 hover:scale-110"
        >
          {filled ? (
            <StarIcon className="w-5 h-5 text-yellow-400" />
          ) : (
            <StarOutlineIcon className="w-5 h-5 text-zinc-600 hover:text-yellow-400/60" />
          )}
        </button>
      ) : (
        filled ? (
          <StarIcon key={index} className="w-5 h-5 text-yellow-400" />
        ) : (
          <StarOutlineIcon key={index} className="w-5 h-5 text-zinc-600" />
        )
      );
    });
  };

  return (
    <div className="min-h-screen bg-black text-white pt-16 pb-20">
      <div className="max-w-md mx-auto px-4">
        {/* Back button */}
        {currentStep !== 'choose' && (
          <button
            onClick={handleBack}
            className="mb-8 p-2 hover:bg-zinc-900 rounded-full transition-colors"
            aria-label="back"
          >
            <ArrowLeftIcon className="w-4 h-4" />
          </button>
        )}

        {/* Choose what to create */}
        {currentStep === 'choose' && (
          <div className="pt-12">
            <div className="flex space-x-6 mb-8">
              <button
                onClick={() => handleChooseType('review')}
                className="text-lg font-light tracking-wide transition-all duration-300 text-zinc-500 hover:text-white"
              >
                review
              </button>
              <button
                onClick={() => handleChooseType('cover')}
                className="text-lg font-light tracking-wide transition-all duration-300 text-zinc-500 hover:text-white"
              >
                cover
              </button>
            </div>
          </div>
        )}

        {/* Search for song */}
        {currentStep === 'search' && (
          <div className={`pt-4 transition-all duration-300 ${showSearch ? 'opacity-100' : 'opacity-0'}`}>
            <div className="relative mb-6">
              <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-zinc-600" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="search..."
                className="w-full pl-10 pr-4 py-3 bg-zinc-950 border border-zinc-800 rounded-xl text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-700"
                autoFocus
              />
            </div>

            {searchResults.length > 0 && (
              <div className="space-y-2">
                {searchResults.map((track) => (
                  <button
                    key={track.id}
                    onClick={() => handleSelectTrack(track)}
                    className="w-full flex items-center space-x-3 p-3 hover:bg-zinc-950 rounded-xl transition-colors text-left"
                  >
                    <img
                      src={track.album.images[0]?.url}
                      alt=""
                      className="w-10 h-10 object-cover rounded-lg"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{track.name}</p>
                      <p className="text-xs text-zinc-500 truncate">{track.artists[0].name}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {searchQuery && searchResults.length === 0 && debouncedQuery && (
              <div className="text-center py-8">
                <p className="text-zinc-600 text-sm">nothing found</p>
              </div>
            )}
          </div>
        )}

        {/* Write review */}
        {currentStep === 'review' && selectedTrack && (
          <div className="pt-4 space-y-6">
            {/* Song info */}
            <div className="flex items-center space-x-3">
              <img
                src={selectedTrack.album.images[0]?.url}
                alt=""
                className="w-12 h-12 object-cover rounded-lg"
              />
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{selectedTrack.name}</p>
                <p className="text-sm text-zinc-500 truncate">{selectedTrack.artists[0].name}</p>
                {isEditing && <p className="text-xs text-yellow-500 mt-1">editing</p>}
              </div>
            </div>

            {/* Stars */}
            <div className="flex space-x-1">
                {renderStars(rating)}
            </div>

            {/* Comment */}
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="thoughts..."
              className="w-full h-24 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-3 text-sm placeholder:text-zinc-600 focus:outline-none focus:border-zinc-700 resize-none"
            />

            {/* Submit */}
            <button
              onClick={handleSubmitReview}
              disabled={!rating || !comment || isSubmitting}
              className="w-full py-3 bg-white text-black rounded-xl text-sm font-medium hover:bg-zinc-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? '...' : isEditing ? 'save' : 'post'}
            </button>
          </div>
        )}

        {/* Create cover */}
        {currentStep === 'cover' && selectedTrack && (
          <div className="pt-4 space-y-6">
            {/* Song info */}
            <div className="flex items-center space-x-3">
              <img
                src={selectedTrack.album.images[0]?.url}
                alt=""
                className="w-12 h-12 object-cover rounded-lg"
              />
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{selectedTrack.name}</p>
                <p className="text-sm text-zinc-500 truncate">{selectedTrack.artists[0].name}</p>
              </div>
            </div>

            {/* Spotify connection check */}
            {!user?.spotifyAccessToken ? (
              <div className="p-4 bg-zinc-900 rounded-xl">
                <p className="text-sm text-zinc-400 mb-3">Connect Spotify to select audio clips</p>
                <a
                  href="/profile"
                  className="inline-block px-4 py-2 bg-green-500/20 hover:bg-green-500/30 border border-green-500/30 rounded-lg text-green-400 transition-colors text-sm"
                >
                  Connect Spotify
                </a>
              </div>
            ) : (
              /* Audio player with clip selector */
              <div className="space-y-4">
                <div className="p-4 bg-zinc-950 rounded-xl">
                  <h3 className="text-sm font-medium text-white mb-3">Select Audio Clip</h3>
                  
                  {/* Always show preview player as fallback */}
                  {selectedTrack?.preview_url ? (
                    <div className="space-y-3">
                      <p className="text-xs text-zinc-500">Using 30-second preview</p>
                      
                      {/* HTML5 Audio Player */}
                      <audio
                        controls
                        src={selectedTrack.preview_url}
                        className="w-full"
                        onLoadedMetadata={(e) => {
                          const audio = e.target as HTMLAudioElement;
                          const duration = Math.min(30, audio.duration);
                          setAudioClip({
                            startTime: 0,
                            endTime: Math.min(15, duration),
                            duration: Math.min(15, duration)
                          });
                        }}
                      />
                      
                      {/* Timeline with clip selector for preview */}
                      <div className="space-y-2">
                        <div
                          className="relative h-3 bg-zinc-800 rounded-full cursor-pointer"
                          onMouseMove={handleClipDragMove}
                          onMouseUp={handleClipDragEnd}
                          onMouseLeave={handleClipDragEnd}
                        >
                          {/* Full timeline (30 seconds max) */}
                          <div className="absolute inset-0 bg-zinc-700 rounded-full" />
                          
                          {/* Selected clip area */}
                          <div
                            className="absolute top-0 h-3 bg-green-500 rounded-full cursor-move"
                            style={{
                              left: `${(audioClip.startTime / 30) * 100}%`,
                              width: `${(audioClip.duration / 30) * 100}%`
                            }}
                            onMouseDown={(e) => handleClipDragStart(e, 'move')}
                          />
                          
                          {/* Start handle */}
                          <div
                            className="absolute top-0 w-4 h-3 bg-green-400 rounded-l-full cursor-ew-resize"
                            style={{ left: `${(audioClip.startTime / 30) * 100}%` }}
                            onMouseDown={(e) => handleClipDragStart(e, 'start')}
                          />
                          
                          {/* End handle */}
                          <div
                            className="absolute top-0 w-4 h-3 bg-green-400 rounded-r-full cursor-ew-resize"
                            style={{ left: `${(audioClip.endTime / 30) * 100 - 1.5}%` }}
                            onMouseDown={(e) => handleClipDragStart(e, 'end')}
                          />
                        </div>
                        
                        {/* Time display */}
                        <div className="flex justify-between text-xs text-zinc-500">
                          <span>{formatTime(audioClip.startTime)}</span>
                          <span>{audioClip.duration.toFixed(1)}s selected</span>
                          <span>{formatTime(audioClip.endTime)}</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Web Playback SDK player (Premium) with better error handling */
                    <div className="space-y-3">
                      {/* Player status */}
                      <div className="mb-4">
                        {!isPlayerReady ? (
                          <div className="flex items-center space-x-2 text-yellow-500 text-sm">
                            <div className="w-2 h-2 bg-yellow-500 rounded-full animate-pulse"></div>
                            <span>Connecting to Spotify...</span>
                          </div>
                        ) : (
                          <div className="flex items-center space-x-2 text-green-500 text-sm">
                            <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                            <span>Spotify connected</span>
                          </div>
                        )}
                        
                        {/* Debug info */}
                        <div className="mt-2 text-xs text-zinc-600 space-y-1">
                          <div>Token: {user?.spotifyAccessToken ? 'Available' : 'Missing'}</div>
                          <div>Player Ready: {isPlayerReady ? 'Yes' : 'No'}</div>
                          <div>Currently Playing: {isPlaying ? 'Yes' : 'No'}</div>
                          <div>Position: {Math.floor(position / 1000)}s</div>
                        </div>
                      </div>

                      {/* Play/pause button */}
                      <div className="flex items-center justify-center">
                        <button
                          onClick={handlePlayPause}
                          disabled={!isPlayerReady}
                          className="p-3 bg-white text-black rounded-full hover:bg-zinc-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                          aria-label={isPlaying ? 'Pause' : 'Play'}
                        >
                          {isPlaying ? (
                            <PauseIcon className="w-5 h-5" />
                          ) : (
                            <PlayIcon className="w-5 h-5" />
                          )}
                        </button>
                      </div>

                      {/* Timeline with clip selector */}
                      {selectedTrack && (
                        <div className="space-y-2">
                          <div
                            className="relative h-3 bg-zinc-800 rounded-full cursor-pointer"
                            onClick={handleTimelineClick}
                            onMouseMove={handleClipDragMove}
                            onMouseUp={handleClipDragEnd}
                            onMouseLeave={handleClipDragEnd}
                          >
                            {/* Full timeline */}
                            <div className="absolute inset-0 bg-zinc-700 rounded-full" />
                            
                            {/* Current time indicator */}
                            <div
                              className="absolute top-0 h-3 w-1 bg-white rounded-full"
                              style={{ left: `${((position / 1000) / (selectedTrack.duration_ms / 1000)) * 100}%` }}
                            />
                            
                            {/* Selected clip area */}
                            <div
                              className="absolute top-0 h-3 bg-green-500 rounded-full cursor-move"
                              style={{
                                left: `${(audioClip.startTime / (selectedTrack.duration_ms / 1000)) * 100}%`,
                                width: `${(audioClip.duration / (selectedTrack.duration_ms / 1000)) * 100}%`
                              }}
                              onMouseDown={(e) => handleClipDragStart(e, 'move')}
                            />
                            
                            {/* Start handle */}
                            <div
                              className="absolute top-0 w-4 h-3 bg-green-400 rounded-l-full cursor-ew-resize"
                              style={{ left: `${(audioClip.startTime / (selectedTrack.duration_ms / 1000)) * 100}%` }}
                              onMouseDown={(e) => handleClipDragStart(e, 'start')}
                            />
                            
                            {/* End handle */}
                            <div
                              className="absolute top-0 w-4 h-3 bg-green-400 rounded-r-full cursor-ew-resize"
                              style={{ left: `${(audioClip.endTime / (selectedTrack.duration_ms / 1000)) * 100 - 1.5}%` }}
                              onMouseDown={(e) => handleClipDragStart(e, 'end')}
                            />
                          </div>
                          
                          {/* Time display */}
                          <div className="flex justify-between text-xs text-zinc-500">
                            <span>{formatTime(audioClip.startTime)}</span>
                            <span>{audioClip.duration.toFixed(1)}s selected</span>
                            <span>{formatTime(audioClip.endTime)}</span>
                          </div>
                        </div>
                      )}
                      
                      {!isPlayerReady && (
                        <div className="text-center space-y-2">
                          <p className="text-xs text-zinc-600">
                            Web Playback SDK not connecting. Make sure:
                          </p>
                          <ul className="text-xs text-zinc-700 space-y-1">
                            <li>• No other Spotify app is playing</li>
                            <li>• You have Spotify Premium</li>
                            <li>• Browser allows autoplay</li>
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Photos app-style crop interface */}
            <div className="space-y-4">
              {!previewUrl ? (
                <div 
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full h-64 bg-zinc-950 border border-dashed border-zinc-800 rounded-xl flex items-center justify-center cursor-pointer hover:border-zinc-700 transition-colors"
                >
                  <div className="text-center">
                    <PhotoIcon className="w-8 h-8 text-zinc-700 mx-auto mb-2" />
                    <p className="text-zinc-600 text-sm">tap to add image</p>
                    <p className="text-zinc-700 text-xs mt-1">any size • up to 10MB</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Image with crop overlay */}
                  <div 
                    ref={containerRef}
                    className="relative mx-auto bg-zinc-950 rounded-xl overflow-hidden select-none"
                    style={{
                      width: imageDisplaySize.width,
                      height: imageDisplaySize.height
                    }}
                    onMouseMove={handleCropMouseMove}
                    onMouseUp={handleCropMouseUp}
                    onMouseLeave={handleCropMouseUp}
                  >
                    <img
                      ref={imageRef}
                      src={previewUrl}
                      alt=""
                      className="w-full h-full object-contain pointer-events-none"
                      draggable={false}
                    />
                    
                    {/* Crop overlay */}
                    <div className="absolute inset-0">
                      {/* Dark overlay outside crop area */}
                      <div 
                        className="absolute inset-0 bg-black bg-opacity-50"
                        style={{
                          clipPath: `polygon(0 0, 0 100%, ${cropArea.x}px 100%, ${cropArea.x}px ${cropArea.y}px, ${cropArea.x + cropArea.width}px ${cropArea.y}px, ${cropArea.x + cropArea.width}px ${cropArea.y + cropArea.height}px, ${cropArea.x}px ${cropArea.y + cropArea.height}px, ${cropArea.x}px 100%, 100% 100%, 100% 0)`
                        }}
                      />
                      
                      {/* Crop selection box */}
                      <div
                        className="absolute border-2 border-white cursor-move"
                        style={{
                          left: cropArea.x,
                          top: cropArea.y,
                          width: cropArea.width,
                          height: cropArea.height
                        }}
                        onMouseDown={(e) => handleCropMouseDown(e, 'move')}
                      >
                        {/* Corner handles */}
                        <div 
                          className="absolute w-3 h-3 bg-white border border-black -top-1 -left-1 cursor-nw-resize"
                          onMouseDown={(e) => handleCropMouseDown(e, 'nw')}
                        />
                        <div 
                          className="absolute w-3 h-3 bg-white border border-black -top-1 -right-1 cursor-ne-resize"
                          onMouseDown={(e) => handleCropMouseDown(e, 'ne')}
                        />
                        <div 
                          className="absolute w-3 h-3 bg-white border border-black -bottom-1 -left-1 cursor-sw-resize"
                          onMouseDown={(e) => handleCropMouseDown(e, 'sw')}
                        />
                        <div 
                          className="absolute w-3 h-3 bg-white border border-black -bottom-1 -right-1 cursor-se-resize"
                          onMouseDown={(e) => handleCropMouseDown(e, 'se')}
                        />
                      </div>
                    </div>
                    
                    {/* Hidden canvas for export */}
                    <canvas
                      ref={canvasRef}
                      className="hidden"
                    />
                  </div>
                  
                  {/* Crop controls */}
                  <div className="flex items-center justify-center space-x-2">
                    <button
                      onClick={resetCrop}
                      className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-sm transition-colors"
                    >
                      reset
                    </button>
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-sm transition-colors"
                    >
                      change photo
                    </button>
                  </div>
                </div>
              )}
              
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileSelect}
                className="hidden"
                aria-label="Upload image"
              />
            </div>

            {/* Optional description */}
            <textarea
              value={coverDescription}
              onChange={(e) => setCoverDescription(e.target.value)}
              placeholder="say something... (optional)"
              className="w-full h-16 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-3 text-sm placeholder:text-zinc-600 focus:outline-none focus:border-zinc-700 resize-none"
            />

            {/* Submit */}
            <button
              onClick={handleSubmitCover}
              disabled={!selectedFile || isSubmitting}
              className="w-full py-3 bg-white text-black rounded-xl text-sm font-medium hover:bg-zinc-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? '...' : 'share'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
} 