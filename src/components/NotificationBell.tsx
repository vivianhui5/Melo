'use client';

import { useState, useEffect } from 'react';
import { BellIcon } from '@heroicons/react/24/outline';
import { Dialog, Transition } from '@headlessui/react';
import { Fragment } from 'react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuthContext } from './AuthProvider';

interface Notification {
  id: string;
  type: string;
  sender: string;
  status: string;
  createdAt: string;
  friendshipId?: string;
}

interface Props {
  onFriendsUpdate?: () => void;
}

export default function NotificationBell({ onFriendsUpdate }: Props) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const { user } = useAuthContext();

  useEffect(() => {
    const fetchNotifications = async () => {
      if (!user) {
        console.log('🔔 No user available, skipping notification fetch');
        return;
      }

      if (!user.uid) {
        console.error('🔔 User object missing UID:', user);
        setFetchError('User authentication incomplete');
        return;
      }

      try {
        console.log('🔔 Fetching notifications for user:', user.uid);
        
        // Use Firebase client SDK directly with authentication context
        const notificationsRef = collection(db, 'notifications');
        const q = query(
          notificationsRef,
          where('recipientId', '==', user.uid),
          where('status', '==', 'unread')
        );

        const querySnapshot = await getDocs(q);
        const notificationsList = querySnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data(),
          createdAt: doc.data().createdAt?.toDate?.().toISOString() || new Date().toISOString()
        })) as Notification[];

        console.log('🔔 Notifications fetched successfully:', notificationsList);
        setNotifications(notificationsList);
        setFetchError(null);
      } catch (error) {
        console.error('🔔 Fetch error:', error);
        // Provide more specific error messages
        if (error instanceof Error && error.message.includes('Missing or insufficient permissions')) {
          setFetchError('Authentication error - please try refreshing the page');
        } else if (error instanceof TypeError && error.message.includes('Failed to fetch')) {
          setFetchError('Network connection error - please check your internet connection');
        } else {
          setFetchError(error instanceof Error ? error.message : 'Unknown error');
        }
      }
    };

    if (user && user.uid) {
      fetchNotifications();
      // Poll for new notifications every 30 seconds
      const interval = setInterval(fetchNotifications, 30000);
      return () => clearInterval(interval);
    }
  }, [user]);

  const handleFriendRequest = async (notification: Notification, accept: boolean) => {
    if (!notification.friendshipId || !notification.id) {
      console.error('Missing required IDs:', notification);
      return;
    }

    try {
      console.log('Sending friend request update:', {
        friendshipId: notification.friendshipId,
        notificationId: notification.id,
        status: accept ? 'accepted' : 'rejected'
      });

      const response = await fetch('/api/friends/respond', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          friendshipId: notification.friendshipId,
          notificationId: notification.id,
          status: accept ? 'accepted' : 'rejected'
        })
      });

      const data = await response.json();
      console.log('Response from server:', data);

      if (!response.ok) {
        throw new Error(data.error || 'Failed to update friend request');
      }

      // Only remove notification and update friends if the update was successful
      if (data.success) {
        console.log('Successfully updated friendship. Removing notification.');
        setNotifications(prev => prev.filter(n => n.id !== notification.id));
        
        if (accept && onFriendsUpdate) {
          console.log('Triggering friends list update');
          onFriendsUpdate();
        }
      }
    } catch (error) {
      console.error('Error updating friend request:', error);
    }
  };

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor(diff / (1000 * 60));

    if (hours > 24) {
      return date.toLocaleDateString();
    } else if (hours > 0) {
      return `${hours}h ago`;
    } else {
      return `${minutes}m ago`;
    }
  };

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(true)}
        className="relative p-2 text-zinc-400 hover:text-white transition-colors rounded-full hover:bg-white/5"
      >
        <BellIcon className="w-6 h-6" />
        {notifications.length > 0 && (
          <span className="absolute top-0 right-0 w-4 h-4 bg-white text-black text-xs flex items-center justify-center rounded-full">
            {notifications.length}
          </span>
        )}
      </button>

      <Transition appear show={isOpen} as={Fragment}>
        <Dialog as="div" className="relative z-50" onClose={() => setIsOpen(false)}>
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
                <Dialog.Panel className="w-full max-w-md transform overflow-hidden rounded-xl bg-zinc-900 p-6 shadow-xl transition-all">
                  <Dialog.Title className="text-lg font-light text-white mb-4">
                    notifications
                  </Dialog.Title>

                  <div className="space-y-4">
                    {fetchError && (
                      <p className="text-red-500 text-center py-4">{fetchError}</p>
                    )}
                    {notifications.length === 0 ? (
                      <p className="text-zinc-500 text-center py-4">no new notifications</p>
                    ) : (
                      notifications.map((notification) => (
                        <div
                          key={notification.id}
                          className="bg-black/20 rounded-lg p-4"
                        >
                          {notification.type === 'friend_request' && (
                            <div>
                              <div className="flex items-center justify-between mb-2">
                                <span className="text-white">
                                  <span className="font-medium">{notification.sender}</span> sent you a friend request
                                </span>
                                <span className="text-xs text-zinc-500">
                                  {formatTime(notification.createdAt)}
                                </span>
                              </div>
                              <div className="flex space-x-2">
                                <button
                                  onClick={() => handleFriendRequest(notification, true)}
                                  className="flex-1 px-3 py-1 bg-white/5 hover:bg-white/10 rounded-lg text-white text-sm transition-colors"
                                >
                                  accept
                                </button>
                                <button
                                  onClick={() => handleFriendRequest(notification, false)}
                                  className="flex-1 px-3 py-1 bg-white/5 hover:bg-white/10 rounded-lg text-zinc-400 text-sm transition-colors"
                                >
                                  decline
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>
    </div>
  );
} 