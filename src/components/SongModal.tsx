'use client';

import { Fragment, useState, useEffect } from 'react';
import { Dialog, Transition } from '@headlessui/react';
import { StarIcon, PencilIcon, PlusIcon } from '@heroicons/react/24/solid';
import { query, where, getDocs, collection } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import ReviewCard from './ReviewCard';
import { Review } from '@/types';
import WriteReviewModal from './WriteReviewModal';
import { useAuthContext } from './AuthProvider';

interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  image: string;
  year: string;
}

interface SongModalProps {
  isOpen: boolean;
  onClose: () => void;
  track: Track | null;
  reviews: Review[];
}

export default function SongModal({ isOpen, onClose, track, reviews }: SongModalProps) {
  const { user } = useAuthContext();
  const [friends, setFriends] = useState<string[]>([]);
  const [userReview, setUserReview] = useState<Review | null>(null);
  const [isWriteReviewOpen, setIsWriteReviewOpen] = useState(false);
  const [currentReviews, setCurrentReviews] = useState<Review[]>(reviews);

  // Update current reviews when reviews prop changes
  useEffect(() => {
    setCurrentReviews(reviews);
  }, [reviews]);

  useEffect(() => {
    const fetchFriends = async () => {
      if (!user) return;

      try {
        const friendsRef = collection(db, 'friends');
        const friendsQuery = query(
          friendsRef,
          where('status', '==', 'accepted'),
          where('participantIds', 'array-contains', user.uid)
        );
        const friendsSnapshot = await getDocs(friendsQuery);
        
        const friendUsernames = friendsSnapshot.docs.map(doc => {
          const data = doc.data();
          return data.participants?.find((p: string) => p !== user.username) || '';
        }).filter(Boolean);

        setFriends(friendUsernames);
      } catch (error) {
        console.error('Error fetching friends:', error);
      }
    };

    fetchFriends();
  }, [user]);

  useEffect(() => {
    const checkUserReview = async () => {
      if (!user || !track) return;

      console.log('🔍 Checking user review for track:', track.id, 'user:', user.uid);

      try {
        const reviewsRef = collection(db, 'reviews');
        const userReviewQuery = query(
          reviewsRef,
          where('userId', '==', user.uid),
          where('trackId', '==', track.id)
        );
        const userReviewSnapshot = await getDocs(userReviewQuery);
        
        if (!userReviewSnapshot.empty) {
          const reviewData = userReviewSnapshot.docs[0].data();
          const userReviewData = {
            id: userReviewSnapshot.docs[0].id,
            ...reviewData
          } as Review;
          
          console.log('✅ Found user review:', {
            id: userReviewData.id,
            rating: userReviewData.rating,
            comment: userReviewData.comment
          });
          
          setUserReview(userReviewData);
        } else {
          console.log('❌ No user review found for this track');
          setUserReview(null);
        }
      } catch (error) {
        console.error('❌ Error checking user review:', error);
      }
    };

    checkUserReview();
  }, [user, track, currentReviews]); // Add currentReviews as dependency

  const fetchFreshReviews = async () => {
    if (!track) return;

    console.log('🔄 Fetching fresh reviews for track:', track.id);

    try {
      const timestamp = Date.now();
      const response = await fetch(`/api/reviews?trackId=${track.id}&_t=${timestamp}`);
      if (response.ok) {
        const freshReviews = await response.json();
        console.log('✅ Fetched fresh reviews:', {
          count: freshReviews.length,
          reviews: freshReviews.map((r: Review) => ({
            id: r.id,
            rating: r.rating,
            comment: r.comment,
            username: r.username
          }))
        });
        setCurrentReviews(freshReviews);
      } else {
        console.error('❌ Failed to fetch fresh reviews:', response.status);
      }
    } catch (error) {
      console.error('❌ Error fetching fresh reviews:', error);
    }
  };

  const handleWriteReview = () => {
    if (!track) return;
    setIsWriteReviewOpen(true);
  };

  const handleReviewSubmitted = async () => {
    // Fetch fresh reviews to update the modal immediately
    await fetchFreshReviews();
    setIsWriteReviewOpen(false);
    // Don't close the song modal - let user see their new review
  };

  // Convert track to Spotify format for WriteReviewModal
  const getSpotifyTrack = () => {
    if (!track) return null;
    return {
      id: track.id,
      name: track.title,
      artists: [{ name: track.artist }],
      album: {
        name: track.album,
        images: [{ url: track.image }],
        release_date: track.year + '-01-01'
      },
      uri: `spotify:track:${track.id}`,
      duration_ms: 0
    };
  };

  // Calculate average rating using current reviews
  const averageRating = currentReviews.length > 0 
    ? currentReviews.reduce((sum, review) => sum + review.rating, 0) / currentReviews.length 
    : 0;

  // Separate friends reviews from other reviews and sort by likes using current reviews
  const friendsReviews = currentReviews
    .filter(review => friends.includes(review.username))
    .sort((a, b) => (b.likes || 0) - (a.likes || 0));
  
  const otherReviews = currentReviews
    .filter(review => !friends.includes(review.username))
    .sort((a, b) => (b.likes || 0) - (a.likes || 0)); // Sort by likes descending

  const renderStars = (rating: number) => {
    return [...Array(5)].map((_, index) => (
      <StarIcon
        key={index}
        className={`w-4 h-4 ${
          index < Math.floor(rating) ? 'text-white' : 'text-zinc-600'
        }`}
      />
    ));
  };

  if (!track) return null;

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-50" onClose={onClose}>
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
              <Dialog.Panel className="w-full max-w-2xl transform overflow-hidden rounded-xl bg-zinc-900 shadow-xl transition-all max-h-[90vh] overflow-y-auto">
                <div className="p-6">
                  <div className="flex items-start justify-between">
                    <div className="flex items-start space-x-4">
                      <img
                        src={track.image}
                        alt={track.album}
                        className="w-24 h-24 object-cover rounded"
                      />
                      <div>
                        <Dialog.Title className="text-lg font-light text-white">
                          {track.title}
                        </Dialog.Title>
                        <p className="text-sm text-zinc-400">{track.artist}</p>
                        <p className="text-xs text-zinc-600">
                          {track.album} ({track.year})
                        </p>
                        
                        {/* Average Rating */}
                        {currentReviews.length > 0 && (
                          <div className="flex items-center space-x-2 mt-2">
                            <div className="flex items-center space-x-1">
                              {renderStars(averageRating)}
                            </div>
                            <span className="text-sm text-zinc-400">
                              {averageRating.toFixed(1)} ({currentReviews.length} review{currentReviews.length !== 1 ? 's' : ''})
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                    
                    {/* Write/Edit Review Button */}
                    {user && (
                      <button
                        onClick={handleWriteReview}
                        className="flex items-center space-x-2 px-6 py-3 bg-white/5 hover:bg-white/15 border border-white/10 hover:border-white/20 rounded-lg transition-all duration-200 text-sm font-medium text-white hover:scale-105"
                      >
                        {userReview ? (
                          <>
                            <PencilIcon className="w-4 h-4" />
                            <span>Edit Review</span>
                          </>
                        ) : (
                          <>
                            <PlusIcon className="w-4 h-4" />
                            <span>Write Review</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Friends Reviews Section */}
                {friendsReviews.length > 0 && (
                  <div className="border-t border-white/10 p-6">
                    <h3 className="text-sm font-light text-white mb-4">
                      Friends&apos; Reviews ({friendsReviews.length})
                    </h3>
                    <div className="space-y-4">
                      {friendsReviews.map((review) => (
                        <ReviewCard
                          key={review.id}
                          review={review}
                          currentUsername={user?.username || ''}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* All Other Reviews Section */}
                {otherReviews.length > 0 && (
                  <div className="border-t border-white/10 p-6">
                    <h3 className="text-sm font-light text-white mb-4">
                      All Reviews ({otherReviews.length})
                    </h3>
                    <div className="space-y-4">
                      {otherReviews.map((review) => (
                        <ReviewCard
                          key={review.id}
                          review={review}
                          currentUsername={user?.username || ''}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* No Reviews Message */}
                {currentReviews.length === 0 && (
                  <div className="border-t border-white/10 p-6">
                    <p className="text-center text-zinc-500">
                      no reviews yet. be the first to review this song!
                    </p>
                  </div>
                )}
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>

      <WriteReviewModal
        isOpen={isWriteReviewOpen}
        onClose={() => setIsWriteReviewOpen(false)}
        preselectedTrack={getSpotifyTrack()}
        existingReview={userReview}
        onReviewSubmitted={handleReviewSubmitted}
      />
    </Transition>
  );
} 