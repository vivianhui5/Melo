'use client';

import { Fragment, useState, useEffect } from 'react';
import { Dialog, Transition } from '@headlessui/react';
import { StarIcon, MagnifyingGlassIcon } from '@heroicons/react/24/solid';
import { useDebounce } from 'use-debounce';
import { Review } from '@/types';
import { useAuthContext } from './AuthProvider';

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

interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  image: string;
  year: string;
}

interface WriteReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  preselectedTrack?: SpotifyTrack | null;
  existingReview?: Review | null; // Add existing review prop for editing
  onReviewSubmitted?: () => void;
  onTrackSelect?: (track: Track, reviews: Review[]) => void; // Add callback for track selection
}

export default function WriteReviewModal({ 
  isOpen, 
  onClose, 
  preselectedTrack, 
  existingReview,
  onReviewSubmitted,
  onTrackSelect 
}: WriteReviewModalProps) {
  const { user } = useAuthContext();
  const [step, setStep] = useState<'search' | 'review'>('search');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery] = useDebounce(searchQuery, 500);
  const [searchResults, setSearchResults] = useState<SpotifyTrack[]>([]);
  const [selectedTrack, setSelectedTrack] = useState<SpotifyTrack | null>(null);
  const [rating, setRating] = useState(0);
  const [hoveredRating, setHoveredRating] = useState(0);
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [accessToken, setAccessToken] = useState('');

  // Get Spotify access token
  useEffect(() => {
    const getSpotifyToken = async () => {
      const clientId = process.env.SPOTIFY_CLIENT_ID;
      const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;

      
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

  // Handle preselected track
  useEffect(() => {
    if (preselectedTrack) {
      setSelectedTrack(preselectedTrack);
      setStep('review');
    }
  }, [preselectedTrack]);

  // Handle existing review for editing
  useEffect(() => {
    if (existingReview) {
      setRating(existingReview.rating);
      setComment(existingReview.comment || '');
      console.log('📝 Loading existing review for editing:', existingReview.trackName);
    } else {
      // Reset form when not editing
      setRating(0);
      setComment('');
    }
  }, [existingReview]);

  const resetForm = () => {
    setStep('search');
    setSearchQuery('');
    setSearchResults([]);
    setSelectedTrack(null);
    setRating(0);
    setHoveredRating(0);
    setComment('');
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleTrackSelect = async (track: SpotifyTrack) => {
    if (onTrackSelect) {
      // Convert to Track format and fetch reviews
      const convertedTrack: Track = {
        id: track.id,
        title: track.name,
        artist: track.artists[0].name,
        album: track.album.name,
        image: track.album.images[0]?.url || '',
        year: track.album.release_date.split('-')[0]
      };
      
      try {
        // Fetch reviews for this track
        const response = await fetch('/api/reviews?trackId=' + track.id);
        const reviews = response.ok ? await response.json() : [];
        
        // Close this modal and open SongModal with reviews
        onClose();
        onTrackSelect(convertedTrack, reviews);
      } catch (error) {
        console.error('Error fetching reviews:', error);
        onClose();
        onTrackSelect(convertedTrack, []);
      }
    } else {
      // Fallback to old behavior if no callback provided
      setSelectedTrack(track);
      setStep('review');
    }
  };

  const handleSubmitReview = async () => {
    const isEditing = !!existingReview;
    
    console.log(`🔍 ${isEditing ? 'Editing' : 'Creating'} review:`, {
      track: selectedTrack?.name,
      rating,
      hasComment: !!comment,
      isSubmitting,
      existingReviewId: existingReview?.id
    });

    if (!user || !selectedTrack || rating === 0) {
      console.log('❌ Submit blocked:', {
        noUser: !user,
        noTrack: !selectedTrack,
        noRating: rating === 0
      });
      return;
    }

    setIsSubmitting(true);

    try {
      const requestBody = {
        uid: user.uid,
        username: user.username,
        trackId: selectedTrack.id,
        trackName: selectedTrack.name,
        artistName: selectedTrack.artists[0].name,
        albumName: selectedTrack.album.name,
        albumImage: selectedTrack.album.images[0]?.url,
        rating,
        comment
      };

      const url = isEditing ? `/api/reviews?id=${existingReview.id}` : '/api/reviews';
      const method = isEditing ? 'PUT' : 'POST';

      console.log('📤 API Request:', {
        url,
        method,
        body: requestBody
      });

      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestBody)
      });

      console.log('📥 API Response:', {
        status: response.status,
        ok: response.ok
      });

      if (response.ok) {
        const responseData = await response.json();
        console.log('✅ Review operation successful:', responseData);
        onReviewSubmitted?.(); // Callback to refresh reviews
        onClose();
        resetForm();
      } else {
        const errorData = await response.text();
        console.error('❌ API Error:', response.status, errorData);
        throw new Error(`Failed to ${isEditing ? 'update' : 'submit'} review`);
      }
    } catch (error) {
      console.error(`❌ Error ${isEditing ? 'updating' : 'submitting'} review:`, error);
      alert(`Failed to ${isEditing ? 'update' : 'submit'} review. Please try again.`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderEditableStars = (rating: number, onChange: (rating: number) => void) => {
    
    return (
      <div 
        className="flex space-x-1"
        onMouseLeave={() => setHoveredRating(0)}
      >
        {[...Array(5)].map((_, index) => {
          const starValue = index + 1;
          const isActive = starValue <= (hoveredRating || rating);
          
          return (
            <button
              key={index}
              onClick={() => onChange(starValue)}
              onMouseEnter={() => setHoveredRating(starValue)}
              className={`w-8 h-8 transition-all duration-200 transform hover:scale-110 ${
                isActive 
                  ? hoveredRating > 0 
                    ? 'text-yellow-400' 
                    : 'text-white'
                  : 'text-zinc-600 hover:text-zinc-400'
              }`}
              aria-label={`Rate ${starValue} stars`}
            >
              <StarIcon className="w-full h-full" />
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-50" onClose={handleClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" />
        </Transition.Child>

        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <Dialog.Panel className="w-full max-w-md transform overflow-hidden rounded-xl bg-zinc-900 shadow-xl transition-all">
                <div className="p-6">
                  <Dialog.Title className="text-lg font-light text-white mb-6 flex items-center space-x-3">
                    <StarIcon className="w-6 h-6" />
                    <span>{existingReview ? 'Edit Review' : 'Write Review'}</span>
                  </Dialog.Title>

                  {/* Step 1: Search for Track */}
                  {step === 'search' && (
                    <div className="space-y-4">
                      <div className="relative">
                        <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-zinc-600" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="search for a song to see reviews..."
                          className="w-full pl-10 pr-4 py-3 bg-black/20 border border-zinc-800 rounded-xl text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-700"
                          autoFocus
                        />
                      </div>

                      {searchResults.length > 0 && (
                        <div className="space-y-2 max-h-64 overflow-y-auto">
                          {searchResults.map((track) => (
                            <button
                              key={track.id}
                              onClick={() => handleTrackSelect(track)}
                              className="w-full flex items-center space-x-3 p-3 hover:bg-black/20 rounded-xl transition-colors text-left"
                            >
                              <img
                                src={track.album.images[0]?.url}
                                alt=""
                                className="w-10 h-10 object-cover rounded-lg"
                              />
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium truncate text-white">{track.name}</p>
                                <p className="text-xs text-zinc-500 truncate">{track.artists[0].name}</p>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}

                      {searchQuery && searchResults.length === 0 && debouncedQuery && (
                        <div className="text-center py-4">
                          <p className="text-zinc-500 text-sm">no songs found</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Step 2: Write Review */}
                  {step === 'review' && selectedTrack && (
                    <div className="space-y-6">
                      {/* Song info */}
                      <div className="flex items-center space-x-3">
                        <img
                          src={selectedTrack.album.images[0]?.url}
                          alt=""
                          className="w-16 h-16 object-cover rounded-lg"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-white">{selectedTrack.name}</p>
                          <p className="text-sm text-zinc-400">{selectedTrack.artists[0].name}</p>
                          <p className="text-xs text-zinc-600">{selectedTrack.album.name}</p>
                        </div>
                      </div>

                      {/* Rating */}
                      <div>
                        <label className="block text-sm text-zinc-400 mb-3">Rating</label>
                        {renderEditableStars(rating, setRating)}
                      </div>

                      {/* Comment */}
                      <div>
                        <label className="block text-sm text-zinc-400 mb-2">Comment</label>
                        <textarea
                          value={comment}
                          onChange={(e) => setComment(e.target.value)}
                          rows={4}
                          className="w-full bg-black/20 border border-zinc-800 rounded-xl px-3 py-3 text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-700 resize-none"
                          placeholder="Share your thoughts about this song..."
                        />
                      </div>

                      {/* Action buttons */}
                      <div className="flex space-x-3">
                        <button
                          onClick={() => preselectedTrack ? handleClose() : setStep('search')}
                          className="flex-1 px-4 py-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-white text-sm transition-colors"
                        >
                          {preselectedTrack ? 'Cancel' : 'Back'}
                        </button>
                        <button
                          onClick={handleSubmitReview}
                          disabled={rating === 0 || isSubmitting}
                          className="flex-1 px-4 py-2 bg-white text-black rounded-lg text-sm font-medium hover:bg-zinc-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {isSubmitting 
                            ? (existingReview ? 'Updating...' : 'Submitting...') 
                            : (existingReview ? 'Update Review' : 'Submit Review')
                          }
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
} 