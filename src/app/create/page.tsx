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
  const [isDraggingNeedle, setIsDraggingNeedle] = useState(false);

  // Spotify Player
  const {
    isReady: isPlayerReady,
    isPlaying,
    position,
    playTrack,
    pauseTrack,
    seekToPosition,
    connectionError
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

  // Refresh user data to get latest Spotify token
  const refreshUserData = async () => {
    const userStr = localStorage.getItem('user');
    if (!userStr) return;
    
    const userData = JSON.parse(userStr);
    try {
      const response = await fetch(`/api/users/${userData.username}?includeTokens=true`);
      if (response.ok) {
        const latestUserData = await response.json();
        setUser(latestUserData);
        localStorage.setItem('user', JSON.stringify(latestUserData));
        console.log('User data refreshed:', {
          hasSpotifyToken: !!latestUserData.spotifyAccessToken,
          spotifyId: latestUserData.spotifyId
        });
      } else {
        console.error('Failed to refresh user data:', response.status);
      }
    } catch (error) {
      console.error('Error refreshing user data:', error);
    }
  };

  // Refresh user data when component mounts and when step changes to cover
  useEffect(() => {
    if (createType === 'cover') {
      refreshUserData();
    }
  }, [createType]);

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

  const handleTimelineClick = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (!selectedTrack || isDraggingNeedle) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percentage = clickX / rect.width;
    
    // Use correct duration based on source
    const maxDurationSeconds = selectedTrack.preview_url ? 30 : (selectedTrack.duration_ms / 1000);
    
    // Calculate center time from click position
    const centerTime = percentage * maxDurationSeconds;
    
    // Calculate start time (center - 7.5s), ensuring we don't go out of bounds
    const clipDuration = 15;
    const halfClip = clipDuration / 2;
    const maxStart = maxDurationSeconds - clipDuration;
    const newStart = Math.max(0, Math.min(maxStart, centerTime - halfClip));
    
    setAudioClip({
      startTime: newStart,
      endTime: newStart + clipDuration,
      duration: clipDuration
    });

    // Auto-play from the new position
    if (selectedTrack && user?.spotifyAccessToken && !selectedTrack.preview_url) {
      try {
        console.log('Timeline clicked, starting playback at:', newStart);
        await playTrack(selectedTrack.uri, newStart * 1000);
      } catch (error) {
        console.error('Error starting playback from timeline click:', error);
      }
    }
  };

  const handleClipDragStart = (e: React.MouseEvent, type: 'start' | 'end' | 'move') => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingNeedle(true);
  };

  const handleClipDragMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDraggingNeedle) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percentage = Math.max(0, Math.min(1, clickX / rect.width));
    
    // Use correct duration based on source
    const maxDurationSeconds = selectedTrack.preview_url ? 30 : (selectedTrack.duration_ms / 1000);
    
    // Calculate the position where the CENTER of the 15s block should be
    const centerTime = percentage * maxDurationSeconds;
    
    // Calculate start time (center - 7.5s), ensuring we don't go out of bounds
    const clipDuration = 15;
    const halfClip = clipDuration / 2;
      const maxStart = maxDurationSeconds - clipDuration;
    const newStart = Math.max(0, Math.min(maxStart, centerTime - halfClip));
    
      setAudioClip({
        startTime: newStart,
        endTime: newStart + clipDuration,
        duration: clipDuration
      });
  };

  const handleClipDragEnd = async () => {
    setIsDraggingNeedle(false);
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
      
      // CRITICAL FIX: Revoke previous URL before creating new one
      if (previewUrl) {
        console.log('Revoking previous object URL:', previewUrl);
        URL.revokeObjectURL(previewUrl);
      }
      
      // Create preview URL and reset crop state
      const url = URL.createObjectURL(file);
      console.log('Created new object URL:', url);
      setPreviewUrl(url);
      
      // CRITICAL FIX: Clean up previous image object
      if (imageRef.current) {
        imageRef.current.src = '';
        imageRef.current.onload = null;
      }
      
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

        // CRITICAL FIX: Clean up image object after use
        img.onload = null;
        img.src = '';
      };
      img.src = url;
    }
  };

  // CRITICAL FIX: Enhanced cleanup - revoke URL when component unmounts
  useEffect(() => {
    return () => {
      if (previewUrl) {
        console.log('Component unmounting, revoking object URL:', previewUrl);
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, []); // Empty dependency array - runs only on unmount

  // CRITICAL FIX: Enhanced cleanup - revoke URL when previewUrl changes
  useEffect(() => {
    return () => {
      if (previewUrl) {
        console.log('PreviewUrl changing, scheduling cleanup for:', previewUrl);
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

      canvas.toBlob((blob) => {
        // CRITICAL FIX: Clear canvas after use
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.width = 0;
        canvas.height = 0;
        resolve(blob);
      }, 'image/jpeg', 0.9);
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

      // CRITICAL FIX: Clean up object URL after successful submission
      if (previewUrl) {
        console.log('Cover submitted, revoking object URL:', previewUrl);
        URL.revokeObjectURL(previewUrl);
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
    // Clean up object URL before resetting
    if (previewUrl) {
      console.log('Resetting form, revoking object URL:', previewUrl);
      URL.revokeObjectURL(previewUrl);
    }

    setCurrentStep('choose');
    setCreateType(null);
    setSelectedTrack(null);
    setRating(0);
    setComment('');
    setExistingReview(null);
    setIsEditing(false);
    setSelectedFile(null);
    setPreviewUrl(null);
    setCoverDescription('');
    setImageNaturalSize({ width: 0, height: 0 });
    setImageDisplaySize({ width: 0, height: 0 });
    setCropArea({ x: 0, y: 0, width: 0, height: 0 });
    setAudioClip({ startTime: 0, endTime: 15, duration: 15 });
    
    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleChooseType = (type: 'review' | 'cover') => {
    setCreateType(type);
    setCurrentStep('search');
    setTimeout(() => setShowSearch(true), 200);
  };

  const handleSelectTrack = (track: SpotifyTrack) => {
    setSelectedTrack(track);
    setCurrentStep(createType!);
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

  // New record player functions
  const getTotalDuration = () => {
    return selectedTrack?.preview_url ? 30 : (selectedTrack?.duration_ms ? selectedTrack.duration_ms / 1000 : 180);
  };

  const angleToTime = (angle: number) => {
    const totalDuration = getTotalDuration();
    // Convert angle (0-360) to time (0-totalDuration)
    const normalizedAngle = ((angle % 360) + 360) % 360; // Ensure positive
    return (normalizedAngle / 360) * totalDuration;
  };

  const timeToAngle = (time: number) => {
    const totalDuration = getTotalDuration();
    return (time / totalDuration) * 360;
  };

  const handleRecordClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const x = e.clientX - rect.left - centerX;
    const y = e.clientY - rect.top - centerY;
    
    // Calculate angle from center
    let angle = Math.atan2(y, x) * (180 / Math.PI);
    angle = (angle + 360) % 360; // Normalize to 0-360
    
    // Convert angle to time
    const clickTime = angleToTime(angle);
    
    // Set 15-second clip centered on click
    const totalDuration = getTotalDuration();
    const startTime = Math.max(0, clickTime - 7.5);
    const endTime = Math.min(totalDuration, startTime + 15);
    
    setAudioClip({
      startTime,
      endTime,
      duration: 15
    });

    // Start playback at the new position
    if (user?.spotifyAccessToken && selectedTrack && !selectedTrack.preview_url) {
      playTrack(selectedTrack.uri, startTime * 1000);
    }
  };

  const handleNeedleDrag = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDraggingNeedle) return;
    
    e.preventDefault();
    e.stopPropagation();
    
    const rect = e.currentTarget.getBoundingClientRect();
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const x = e.clientX - rect.left - centerX;
    const y = e.clientY - rect.top - centerY;
    
    let angle = Math.atan2(y, x) * (180 / Math.PI);
    angle = (angle + 360) % 360;
    
    const clickTime = angleToTime(angle);
    const totalDuration = getTotalDuration();
    const startTime = Math.max(0, clickTime - 7.5);
    const endTime = Math.min(totalDuration, startTime + 15);
    
    setAudioClip({
      startTime,
      endTime,
      duration: 15
    });

    // Start playback at the new position when dragging
    if (user?.spotifyAccessToken && selectedTrack && !selectedTrack.preview_url) {
      seekToPosition(startTime * 1000);
    }
  };

  // Add global mouse event handling for needle dragging
  const handleGlobalMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDraggingNeedle) return;
    handleNeedleDrag(e);
  };

  const handleGlobalMouseUp = () => {
    if (isDraggingNeedle) {
      setIsDraggingNeedle(false);
    }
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
          <div className="relative flex items-center justify-center min-h-[calc(100vh-200px)] overflow-hidden">
            {/* Spinning vinyl background */}
            <div className="absolute inset-0 flex items-center justify-center">
              <div 
                className="w-96 h-96 rounded-full bg-zinc-900 border border-zinc-800"
                style={{
                  animation: 'spin 8s linear infinite'
                }}
              >
                {/* Vinyl grooves */}
                <div className="absolute inset-4 rounded-full border border-zinc-800"></div>
                <div className="absolute inset-8 rounded-full border border-zinc-800"></div>
                <div className="absolute inset-12 rounded-full border border-zinc-800"></div>
                <div className="absolute inset-16 rounded-full border border-zinc-800"></div>
                <div className="absolute inset-20 rounded-full border border-zinc-800"></div>
                
                {/* Center label */}
                <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-24 h-24 bg-zinc-800 rounded-full border-2 border-zinc-700 flex items-center justify-center">
                  <div className="w-2 h-2 bg-zinc-600 rounded-full"></div>
                </div>
              </div>
              
              {/* Needle/Tonearm - stationary */}
              <div className="absolute top-1/2 right-1/2 transform translate-x-24 -translate-y-32 origin-bottom-right">
                {/* Needle arm */}
                <div className="w-32 h-1 bg-zinc-700 rounded-full transform rotate-45 shadow-lg"></div>
                {/* Needle tip */}
                <div className="absolute -bottom-1 -right-1 w-3 h-3 bg-zinc-600 rounded-full"></div>
                {/* Base/pivot */}
                <div className="absolute -top-2 left-0 w-4 h-4 bg-zinc-600 rounded-full border-2 border-zinc-500"></div>
              </div>
            </div>
            
            {/* Buttons positioned over the vinyl */}
            <div className="relative z-10 flex space-x-12">
              <button
                onClick={() => handleChooseType('review')}
                className="text-2xl font-light tracking-wide transition-all duration-300 text-zinc-400 hover:text-white backdrop-blur-sm"
              >
                review
              </button>
              <button
                onClick={() => handleChooseType('cover')}
                className="text-2xl font-light tracking-wide transition-all duration-300 text-zinc-400 hover:text-white backdrop-blur-sm"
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

            {!user?.spotifyAccessToken ? (
              <div className="text-center py-12 space-y-4">
                <div className="w-16 h-16 mx-auto bg-zinc-800 rounded-full flex items-center justify-center">
                  <svg className="w-8 h-8 text-green-500" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
                  </svg>
                </div>
                <div>
                  <h3 className="text-lg font-medium mb-2">Connect Spotify</h3>
                  <p className="text-sm text-zinc-400 mb-4">
                    Connect your Spotify account to select music clips and create covers
                  </p>
                  <a
                    href="/profile"
                    className="inline-flex items-center px-6 py-3 bg-green-500 hover:bg-green-600 text-black rounded-lg font-medium transition-colors"
                  >
                    Connect Spotify
                  </a>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Simple Timeline Interface */}
                <div className="p-6 bg-zinc-950 rounded-xl">
                  <h3 className="text-sm font-medium text-white mb-6 text-center">Select Your 15-Second Clip</h3>
                  
                  {/* Play/Pause Button */}
                  <div className="flex justify-center mb-6">
                    <button
                      onClick={handlePlayPause}
                      className="w-16 h-16 bg-green-500 hover:bg-green-600 rounded-full flex items-center justify-center text-black transition-colors text-2xl shadow-lg"
                    >
                      {isPlaying ? '⏸' : '▶'}
                    </button>
                        </div>
                        
                  {/* Simple Timeline */}
                  <div className="space-y-4">
                        {/* Time display */}
                    <div className="text-center">
                      <div className="text-lg font-mono text-green-400 mb-1">
                        {formatTime(audioClip.startTime)} - {formatTime(audioClip.endTime)}
                        </div>
                      <div className="text-xs text-zinc-500">
                        15 second clip
                      </div>
                    </div>

                    {/* Visual Timeline */}
                    <div className="relative">
                      {/* Background track */}
                      <div className="h-2 bg-zinc-800 rounded-full relative overflow-hidden">
                        {/* Full track background */}
                        <div className="absolute inset-0 bg-gradient-to-r from-zinc-700 to-zinc-600 rounded-full"></div>
                        
                        {/* Selected 15-second segment */}
                        <div
                          className="absolute top-0 h-full bg-gradient-to-r from-green-500 to-green-400 rounded-full shadow-lg"
                          style={{
                            left: `${(audioClip.startTime / getTotalDuration()) * 100}%`,
                            width: `${(15 / getTotalDuration()) * 100}%`
                          }}
                        />

                        {/* Current playback position */}
                        <div
                          className="absolute top-0 w-1 h-full bg-white shadow-lg rounded-full"
                              style={{
                            left: `${(position / 1000 / getTotalDuration()) * 100}%`
                          }}
                            />
                          </div>
                          
                      {/* Timeline labels */}
                      <div className="flex justify-between text-xs text-zinc-500 mt-2">
                        <span>0:00</span>
                        <span>{formatTime(getTotalDuration())}</span>
                          </div>
                        </div>

                    {/* Single Drag Slider */}
                    <div className="space-y-3">
                      <input
                        type="range"
                        min="0"
                        max={Math.max(0, getTotalDuration() - 15)}
                        step="0.1"
                        value={audioClip.startTime}
                        onChange={(e) => {
                          const startTime = parseFloat(e.target.value);
                          const endTime = Math.min(getTotalDuration(), startTime + 15);
                          const newClip = { startTime, endTime, duration: 15 };
                          setAudioClip(newClip);
                        }}
                        onMouseUp={() => {
                          // Auto-play when user finishes dragging
                          if (user?.spotifyAccessToken && selectedTrack && !selectedTrack.preview_url) {
                            playTrack(selectedTrack.uri, audioClip.startTime * 1000);
                          }
                        }}
                        className="w-full h-3 bg-zinc-800 rounded-lg appearance-none cursor-pointer slider"
                        style={{
                          background: `linear-gradient(to right, 
                            #27272a 0%, 
                            #27272a ${(audioClip.startTime / Math.max(getTotalDuration() - 15, 1)) * 100}%, 
                            #22c55e ${(audioClip.startTime / Math.max(getTotalDuration() - 15, 1)) * 100}%, 
                            #22c55e ${((audioClip.startTime + 0.1) / Math.max(getTotalDuration() - 15, 1)) * 100}%, 
                            #27272a ${((audioClip.startTime + 0.1) / Math.max(getTotalDuration() - 15, 1)) * 100}%, 
                            #27272a 100%)`
                        }}
                      />
                        </div>
                    </div>
                </div>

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
        )}
      </div>
    </div>
  );
} 