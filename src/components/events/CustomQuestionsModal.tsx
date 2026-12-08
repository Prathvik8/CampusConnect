'use client';

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { CustomQuestion } from '@/types/database';
import { Button } from '@/components/ui/button';
import { X, AlertCircle, CheckCircle2 } from 'lucide-react';

interface CustomQuestionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  eventTitle: string;
  questions: CustomQuestion[];
  isWaitlist?: boolean;
  isPaid?: boolean;
  price?: number;
  isSubmitting: boolean;
  onSubmit: (responses: Record<string, any>) => void;
}

function buildInitialResponses(questions: CustomQuestion[]): Record<string, any> {
  const initial: Record<string, any> = {};
  questions.forEach((q) => {
    if (q.type === 'checkbox') {
      initial[q.id] = false;
    } else if (q.type === 'select' && q.options && q.options.length > 0) {
      initial[q.id] = q.options[0];
    } else {
      initial[q.id] = '';
    }
  });
  return initial;
}

export function CustomQuestionsModal(props: CustomQuestionsModalProps) {
  if (!props.isOpen) return null;
  return <CustomQuestionsModalInner key={props.eventTitle} {...props} />;
}

function CustomQuestionsModalInner({
  isOpen,
  onClose,
  eventTitle,
  questions,
  isWaitlist = false,
  isPaid = false,
  price = 0,
  isSubmitting,
  onSubmit,
}: CustomQuestionsModalProps) {
  const [responses, setResponses] = useState<Record<string, any>>(() =>
    buildInitialResponses(questions)
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Handle ESC key to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleChange = (id: string, value: any) => {
    setResponses((prev) => ({ ...prev, [id]: value }));
    if (errors[id]) {
      setErrors((prev) => {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const newErrors: Record<string, string> = {};
    questions.forEach((q) => {
      if (q.required) {
        const val = responses[q.id];
        if (q.type === 'checkbox' && !val) {
          newErrors[q.id] = 'This field is required';
        } else if (!val || (typeof val === 'string' && !val.trim())) {
          newErrors[q.id] = 'This field is required';
        }
      }
    });

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    onSubmit(responses);
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-200 overflow-y-auto"
    >
      <div
        className="w-full max-w-lg max-h-[90vh] flex flex-col bg-white border border-[#E5E4DF] rounded-[8px] shadow-xl overflow-hidden animate-in zoom-in-95 duration-200 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#191B20] text-white p-5 flex items-center justify-between shrink-0">
          <div className="space-y-0.5">
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#E5E4DF]/70">
              {isWaitlist ? 'Waitlist Application' : 'Event Registration'}
            </span>
            <h2 id="modal-title" className="text-base font-bold truncate max-w-sm">
              Participant Information Form
            </h2>
          </div>
          <button
            onClick={onClose}
            className="text-white/70 hover:text-white p-1 rounded transition-colors"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-6 overflow-y-auto flex-1 space-y-5">
            {/* Pricing Banner if paid event */}
            {isPaid && !isWaitlist && (
              <div className="p-3.5 bg-[#E8F5EE] border border-[#B7E2CD] rounded-[6px] flex items-center justify-between text-xs">
                <div>
                  <span className="font-semibold text-[#191B20] block">Admission Registration Fee</span>
                  <span className="text-[11px] text-[#686C75]">Secure online payment via Razorpay</span>
                </div>
                <span className="text-lg font-bold text-[#287A54]">₹{price}</span>
              </div>
            )}

            {questions.length === 0 ? (
              /* No custom questions — show a plain confirmation */
              <div className="space-y-4">
                <div className="flex items-start gap-3 p-4 bg-[#F7F6F2] border border-[#E5E4DF] rounded text-xs text-[#686C75]">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#287A54]" />
                  <p>
                    You are about to {isWaitlist ? 'join the waitlist for' : isPaid ? 'proceed to payment for' : 'register for'}{' '}
                    <strong className="text-[#191B20]">{eventTitle}</strong>.
                    {isWaitlist
                      ? ' You will be automatically promoted when a spot opens up.'
                      : isPaid
                      ? ` An admission fee of ₹${price} will be charged via Razorpay. Your QR ticket pass will be generated upon successful payment.`
                      : ' Your admission pass will be generated immediately.'}
                  </p>
                </div>
                <p className="text-[11px] text-[#686C75]">
                  By confirming, you agree to attend and abide by the event code of conduct.
                </p>
              </div>
            ) : (
              /* Has custom questions */
              <>
                <div className="p-3 bg-[#F7F6F2] border border-[#E5E4DF] rounded text-xs text-[#686C75]">
                  The event organizers of <strong>{eventTitle}</strong> require the following attendee details to finalize your {isWaitlist ? 'waitlist placement' : 'admission pass'}.
                </div>

                {questions.map((q) => {
                  const error = errors[q.id];
                  return (
                    <div key={q.id} className="space-y-1.5 text-xs">
                      <label htmlFor={q.id} className="block font-semibold text-[#191B20]">
                        {q.label} {q.required && <span className="text-[#B43C3C]">*</span>}
                      </label>

                      {q.type === 'select' && (
                        <select
                          id={q.id}
                          value={responses[q.id] || ''}
                          onChange={(e) => handleChange(q.id, e.target.value)}
                          className={`w-full h-10 px-3 rounded-[4px] border ${
                            error ? 'border-[#B43C3C]' : 'border-[#E5E4DF]'
                          } bg-white text-xs text-[#191B20] focus:ring-1 focus:ring-[#3457D5] focus:outline-none`}
                        >
                          {q.options?.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      )}

                      {q.type === 'text' && (
                        <input
                          type="text"
                          id={q.id}
                          placeholder={`Enter ${q.label.toLowerCase()}...`}
                          value={responses[q.id] || ''}
                          onChange={(e) => handleChange(q.id, e.target.value)}
                          className={`w-full h-10 px-3 rounded-[4px] border ${
                            error ? 'border-[#B43C3C]' : 'border-[#E5E4DF]'
                          } bg-white text-xs text-[#191B20] focus:ring-1 focus:ring-[#3457D5] focus:outline-none`}
                        />
                      )}

                      {q.type === 'textarea' && (
                        <textarea
                          id={q.id}
                          rows={3}
                          placeholder={`Enter ${q.label.toLowerCase()}...`}
                          value={responses[q.id] || ''}
                          onChange={(e) => handleChange(q.id, e.target.value)}
                          className={`w-full p-3 rounded-[4px] border ${
                            error ? 'border-[#B43C3C]' : 'border-[#E5E4DF]'
                          } bg-white text-xs text-[#191B20] focus:ring-1 focus:ring-[#3457D5] focus:outline-none`}
                        />
                      )}

                      {q.type === 'checkbox' && (
                        <label className="flex items-center gap-2 cursor-pointer pt-1">
                          <input
                            type="checkbox"
                            id={q.id}
                            checked={Boolean(responses[q.id])}
                            onChange={(e) => handleChange(q.id, e.target.checked)}
                            className="rounded border-[#E5E4DF] text-[#3457D5] focus:ring-[#3457D5]"
                          />
                          <span className="text-xs text-[#191B20]">I confirm / agree to this requirement</span>
                        </label>
                      )}

                      {error && (
                        <p className="text-[11px] text-[#B43C3C] flex items-center gap-1 mt-1">
                          <AlertCircle className="w-3 h-3" /> {error}
                        </p>
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </div>

          {/* Footer Actions */}
          <div className="p-4 bg-[#FAFAFA] border-t border-[#E5E4DF] flex items-center justify-end gap-3 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isSubmitting}
            >
              {isWaitlist
                ? 'Join Waitlist'
                : isPaid
                ? `Proceed to Pay ₹${price}`
                : questions.length === 0
                ? 'Confirm Registration'
                : 'Complete Registration'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalContent, document.body);
}
