export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: 'driver' | 'admin' | 'user';
  balance: number;
}

export interface ParkingSpot {
  id: string;
  location: string;
  status: 'available' | 'booked' | 'occupied';
  isShared: boolean;
  pricePerHour: number;
  currentBookingId?: string;
}

export interface Booking {
  id: string;
  userId: string;
  spotId: string;
  spotLocation?: string;
  startTime: any; // Firestore Timestamp
  endTime: any;
  status: 'active' | 'completed' | 'cancelled' | 'violated';
  totalFee: number;
  isShared: boolean;
  subscriptionType?: 'hourly' | 'weekly' | 'monthly';
  shareRequestedBy?: string;
  sharedUserId?: string;
  shareStatus?: 'none' | 'requested' | 'approved' | 'rejected';
  hours?: number;
}

export interface Violation {
  id: string;
  userId: string;
  bookingId: string;
  spotLocation: string;
  description: string;
  fineAmount: number;
  timestamp: any;
  status: 'pending' | 'paid';
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'booking' | 'cancellation' | 'violation' | 'share_request';
  timestamp: any;
  isRead: boolean;
  relatedId?: string; // bookingId or violationId
}
