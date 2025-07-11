'use client';

import { Fragment, useState, useEffect } from 'react';
import { Dialog, Transition } from '@headlessui/react';
import { StarIcon, PencilIcon, PlusIcon } from '@heroicons/react/24/solid';
import { query, where, getDocs, collection } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import ReviewCard from './ReviewCard';
import { Review } from '@/types';
import WriteReviewModal from './WriteReviewModal';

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
  const [user, setUser] = useState<{ username: string } | null>(null);
  const [friends, setFriends] = useState<string[]>([]);
  const [userReview, setUserReview] = useState<Review | null>(null);
  const [isWriteReviewOpen, setIsWriteReviewOpen] = useState(false);

  useEffect(() => {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      setUser(JSON.parse(userStr));
    }
  }, []);

  useEffect(() => {
    const fetchFriends = async () => {
      if (!user) return;

      try {
        const friendsRef = collection(db, 'friends');
        const friendsQuery = query(
          friendsRef,
          where('status', '==', 'accepted'),
          where('participants', 'array-contains', user.username)
        );
        const friendsSnapshot = await getDocs(friendsQuery);
        
        const friendUsernames = friendsSnapshot.docs.map(doc => {
          const data = doc.data();
          return data.participants.find((p: string) => p !== user.username);
        });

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

      try {
        const reviewsRef = collection(db, 'reviews');
        const userReviewQuery = query(
          reviewsRef,
          where('username', '==', user.username),
          where('trackId', '==', track.id)
        );
        const userReviewSnapshot = await getDocs(userReviewQuery);
        
        if (!userReviewSnapshot.empty) {
          const reviewData = userReviewSnapshot.docs[0].data();
          setUserReview({
            id: userReviewSnapshot.docs[0].id,
            ...reviewData
          } as Review);
        } else {
          setUserReview(null);
        }
      } catch (error) {
        console.error('Error checking user review:', error);
      }
    };

    checkUserReview();
  }, [user, track]);

  const handleWriteReview = () => {
    if (!track) return;
    setIsWriteReviewOpen(true);
  };

  const handleReviewSubmitted = () => {
    // Refresh reviews here if needed
    setIsWriteReviewOpen(false);
    // Don't close the song modal automatically - let user decide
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

  // Calculate average rating
  const averageRating = reviews.length > 0 
    ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length 
    : 0;

  // Separate friends reviews from other reviews and sort by likes
  const friendsReviews = reviews
    .filter(review => friends.includes(review.username))
    .sort((a, b) => (b.likes || 0) - (a.likes || 0)); // Sort by likes descending
  
  const otherReviews = reviews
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
                        {reviews.length > 0 && (
                          <div className="flex items-center space-x-2 mt-2">
                            <div className="flex items-center space-x-1">
                              {renderStars(averageRating)}
                            </div>
                            <span className="text-sm text-zinc-400">
                              {averageRating.toFixed(1)} ({reviews.length} review{reviews.length !== 1 ? 's' : ''})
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
                {reviews.length === 0 && (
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
        onReviewSubmitted={handleReviewSubmitted}
      />
    </Transition>
  );
} 