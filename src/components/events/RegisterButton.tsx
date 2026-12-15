'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { registerForEventAction } from '@/lib/actions/registration';
import { CustomQuestionsModal } from '@/components/events/CustomQuestionsModal';
import { createPaymentOrderAction, verifyPaymentAction } from '@/lib/actions/payments';
import type { CustomQuestion } from '@/types/database';
import { CheckCircle2, AlertCircle, Clock, Users, CreditCard } from 'lucide-react';

interface RegisterButtonProps {
  eventId: string;
  eventSlug?: string;
  eventTitle?: string;
  isRegistered: boolean;
  isWaitlisted?: boolean;
  waitlistPosition?: number;
  registrationId?: string;
  isClosed: boolean;
  isEventEnded?: boolean;
  isFull: boolean;
  isAuthenticated: boolean;
  isClubOrAdmin?: boolean;
  customQuestions?: CustomQuestion[];
  isPaid?: boolean;
  price?: number;
  clubName?: string;
  paymentStatus?: string;
}

declare global {
  interface Window {
    Razorpay?: any;
  }
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function RegisterButton({
  eventId,
  eventSlug,
  eventTitle = 'Campus Event',
  isRegistered,
  isWaitlisted = false,
  waitlistPosition,
  registrationId,
  isClosed,
  isEventEnded = false,
  isFull,
  isAuthenticated,
  isClubOrAdmin = false,
  customQuestions = [],
  isPaid = false,
  price = 0,
  clubName = 'Campus Club',
  paymentStatus = 'free',
}: RegisterButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  if (!isAuthenticated) {
    const returnPath = eventSlug ? `/events/${eventSlug}` : `/events/${eventId}`;
    return (
      <Button
        onClick={() => router.push(`/login?next=${encodeURIComponent(returnPath)}`)}
        variant="primary"
        size="lg"
        className="w-full"
      >
        Sign in to Register
      </Button>
    );
  }

  if (isClubOrAdmin) {
    return (
      <div className="space-y-2 p-3 bg-[#FEF7EB] border border-[#FCE1B6] rounded text-xs text-[#A96818]">
        <p className="font-semibold flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0 text-[#A96818]" />
          Club / Admin Account
        </p>
        <p className="text-[11px] leading-relaxed text-[#686C75]">
          Organizers manage event operations and cannot claim attendee admission passes. To register as an attendee, sign in with a student participant account.
        </p>
      </div>
    );
  }

  // Already Registered State (Confirmed & Verified)
  if (isRegistered && registrationId && (paymentStatus === 'paid' || !isPaid)) {
    if (isEventEnded) {
      return (
        <div className="space-y-3">
          <div className="flex items-center gap-2 p-3 bg-[#F7F6F2] border border-[#E5E4DF] rounded text-xs text-[#686C75] font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#287A54]" />
            <span>This event has concluded. Admission passes are closed.</span>
          </div>
          <Button
            onClick={() => router.push(`/participant/dashboard`)}
            variant="outline"
            size="lg"
            className="w-full font-semibold"
          >
            View in Passbook
          </Button>
        </div>
      );
    }

    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2 p-3 bg-[#E8F5EE] border border-[#B7E2CD] rounded text-xs text-[#287A54] font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>You have an active confirmed registration pass.</span>
        </div>
        <Button
          onClick={() => router.push(`/tickets/${registrationId}`)}
          variant="secondary"
          size="lg"
          className="w-full font-semibold"
        >
          View QR Ticket Pass
        </Button>
      </div>
    );
  }

  // Already Waitlisted State
  if (isWaitlisted && registrationId) {
    if (isEventEnded) {
      return (
        <div className="p-3 bg-[#F7F6F2] border border-[#E5E4DF] rounded text-xs text-[#686C75]">
          <span>This event has concluded. Waitlist reservations have ended.</span>
        </div>
      );
    }

    return (
      <div className="space-y-3">
        <div className="flex items-start gap-2 p-3 bg-[#FEF7EB] border border-[#FCE1B6] rounded text-xs text-[#A96818]">
          <Clock className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold block">
              You are on the Waitlist {waitlistPosition ? `(Queue Position #${waitlistPosition})` : ''}
            </span>
            <span className="text-[11px] text-[#686C75] mt-0.5 block">
              If an attendee cancels, you will automatically be moved to registered and receive an email confirmation.
            </span>
          </div>
        </div>
        <Button
          onClick={() => router.push(`/tickets/${registrationId}`)}
          variant="outline"
          size="lg"
          className="w-full font-semibold"
        >
          View Waitlist Pass Details
        </Button>
      </div>
    );
  }

  if (isClosed) {
    return (
      <Button disabled variant="outline" size="lg" className="w-full opacity-60">
        Registration Closed
      </Button>
    );
  }

  const handleRegisterClick = () => {
    setMessage(null);
    setError(null);
    setIsModalOpen(true);
  };

  const handleRazorpayVerification = async ({
    orderId,
    paymentId,
    signature,
    registrationId: orderRegId,
    customResponses,
  }: {
    orderId: string;
    paymentId: string;
    signature: string;
    registrationId?: string;
    customResponses: Record<string, any>;
  }) => {
    setLoading(true);
    setError(null);
    setMessage('Verifying payment securely with backend...');

    try {
      const verifyRes = await verifyPaymentAction({
        eventId,
        registrationId: orderRegId,
        orderId,
        paymentId,
        signature,
        customResponses,
      });

      if (verifyRes.success && verifyRes.registrationId) {
        setMessage(verifyRes.message);
        setIsModalOpen(false);
        router.refresh();
        router.push(`/tickets/${verifyRes.registrationId}`);
      } else {
        setMessage(null);
        setError(verifyRes.message || 'Payment verification failed. Registration was not confirmed.');
      }
    } catch (err: any) {
      setMessage(null);
      setError(err?.message || 'Could not complete backend payment verification.');
    } finally {
      setLoading(false);
    }
  };

  const executeRegistration = async (customResponses: Record<string, any>) => {
    setLoading(true);
    setMessage(null);
    setError(null);

    // Paid Event Flow: Razorpay Gateway Checkout (supports UPI GPay/PhonePe/Paytm, Cards, Netbanking, Wallets)
    if (isPaid && price > 0 && !isFull) {
      try {
        const orderRes = await createPaymentOrderAction({
          eventId,
          customResponses,
        });

        if (!orderRes.success || !orderRes.orderId) {
          setError(orderRes.message || 'Unable to initiate Razorpay payment order.');
          setLoading(false);
          return;
        }

        // Simulated test mode when developer keys are placeholders
        if (orderRes.orderId.startsWith('order_test_')) {
          const mockPaymentId = `pay_test_${Date.now()}`;
          await handleRazorpayVerification({
            orderId: orderRes.orderId,
            paymentId: mockPaymentId,
            signature: `sig_test_${orderRes.orderId}_${mockPaymentId}`,
            registrationId: orderRes.registrationId,
            customResponses,
          });
          return;
        }

        const scriptLoaded = await loadRazorpayCheckoutScript();
        if (!scriptLoaded || !window.Razorpay) {
          setError('Failed to load Razorpay Checkout SDK. Please check your connection and try again.');
          setLoading(false);
          return;
        }

        setIsModalOpen(false);

        const isTestApiKey = Boolean(orderRes.keyId?.startsWith('rzp_test_'));

        const rzpOptions = {
          key: orderRes.keyId,
          amount: orderRes.amount,
          currency: orderRes.currency || 'INR',
          name: clubName || 'CampusConnect',
          description: orderRes.eventTitle || eventTitle,
          order_id: orderRes.orderId,
          prefill: {
            name: orderRes.userDetails?.name || '',
            email: orderRes.userDetails?.email || '',
          },
          ...(isTestApiKey
            ? {
                config: {
                  display: {
                    blocks: {
                      test_methods: {
                        name: 'Razorpay Test API (Netbanking • Card • Wallet)',
                        instruments: [
                          { method: 'netbanking' },
                          { method: 'card' },
                          { method: 'wallet' },
                        ],
                      },
                      test_upi: {
                        name: 'UPI Test ID (No App Redirect)',
                        instruments: [
                          { method: 'upi', flows: ['collect'] },
                        ],
                      },
                    },
                    sequence: ['block.test_methods', 'block.test_upi'],
                    preferences: {
                      show_default_blocks: false,
                    },
                  },
                },
              }
            : {}),
          theme: {
            color: '#3457D5',
          },
          handler: async function (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) {
            await handleRazorpayVerification({
              orderId: response.razorpay_order_id,
              paymentId: response.razorpay_payment_id,
              signature: response.razorpay_signature,
              registrationId: orderRes.registrationId,
              customResponses,
            });
          },
          modal: {
            ondismiss: () => {
              setLoading(false);
              setError('Payment checkout was cancelled. Registration is not confirmed until payment completes.');
            },
          },
        };

        const rzp = new window.Razorpay(rzpOptions);
        rzp.on('payment.failed', function (response: any) {
          setLoading(false);
          const desc = response?.error?.description || 'Payment failed at gateway. Please try again.';
          setError(desc);
        });
        rzp.open();
      } catch (err: any) {
        setError(err?.message || 'An error occurred while opening Razorpay payment gateway.');
        setLoading(false);
      }
      return;
    }

    // Standard Free Event / Waitlist Flow
    const formData = new FormData();
    formData.append('eventId', eventId);
    if (Object.keys(customResponses).length > 0) {
      formData.append('customResponses', JSON.stringify(customResponses));
    }

    try {
      const res = await registerForEventAction(formData);
      if (res.success) {
        setMessage(res.message);
        setIsModalOpen(false);
        if (res.registrationId) {
          router.push(`/tickets/${res.registrationId}`);
        }
      } else {
        setError(res.message);
      }
    } catch (err: any) {
      setError(err?.message || 'An error occurred during registration.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      {error && (
        <div className="flex items-center gap-2 p-3 bg-[#FDF0F0] border border-[#F8C8C8] rounded text-xs text-[#B43C3C]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {message && (
        <div className="flex items-center gap-2 p-3 bg-[#E8F5EE] border border-[#B7E2CD] rounded text-xs text-[#287A54]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {isFull ? (
        <div className="space-y-2">
          <div className="p-2.5 bg-[#FEF7EB] border border-[#FCE1B6] rounded text-[11px] text-[#A96818] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>Capacity reached. Join waitlist for automated spot auto-promotion.</span>
          </div>
          <Button
            onClick={handleRegisterClick}
            isLoading={loading}
            variant="primary"
            size="lg"
            className="w-full bg-[#A96818] hover:bg-[#8B5412]"
          >
            <Users className="w-4 h-4 mr-1.5" /> Join Event Waitlist
          </Button>
        </div>
      ) : (
        <Button
          onClick={handleRegisterClick}
          isLoading={loading}
          variant="primary"
          size="lg"
          className="w-full"
        >
          {isPaid && price > 0 ? (
            <span className="flex items-center gap-1.5">
              <CreditCard className="w-4 h-4" /> Pay &amp; Register (₹{price})
            </span>
          ) : (
            'Claim Attendee Pass'
          )}
        </Button>
      )}

      {/* Custom Questions / Confirmation Modal */}
      <CustomQuestionsModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        eventTitle={eventTitle}
        questions={customQuestions}
        isWaitlist={isFull}
        isPaid={isPaid && !isFull}
        price={price}
        isSubmitting={loading}
        onSubmit={executeRegistration}
      />
    </div>
  );
}
