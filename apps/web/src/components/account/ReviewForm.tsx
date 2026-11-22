'use client';

import { reviewSchema, type ReviewableItem } from '@bb/shared';
import { Star } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Overlay';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { apiErrors, zodErrors, type FieldErrors } from '@/lib/forms';

/** "write a review" for one delivered piece. Reviews are published after approval. */
export function ReviewForm({
  item,
  onClose,
  onDone,
}: {
  item: ReviewableItem | null;
  onClose: () => void;
  onDone: (rating: number) => void;
}) {
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = () => {
    if (!item) return;
    setMessage(null);
    const parsed = reviewSchema.safeParse({ orderItemId: item.orderItemId, rating, title, body });
    if (!parsed.success) {
      const e = zodErrors(parsed.error);
      if (e.rating) e.rating = 'Pick a star rating.';
      setErrors(e);
      return;
    }
    setErrors({});
    setBusy(true);
    api
      .post('/me/reviews', parsed.data)
      .then(() => {
        onDone(rating);
      })
      .catch((err: unknown) => {
        const { fields, message: m } = apiErrors(err);
        setErrors(fields);
        setMessage(m);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <Dialog
      open={item !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title="write a review"
      description={
        item ? `${item.productName}. Reviews appear once our team has checked them.` : undefined
      }
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {message ? (
          <p role="alert" className="m-0 text-[14px] text-rose">
            {message}
          </p>
        ) : null}
        <fieldset className="m-0 border-0 p-0">
          <legend className="field-label p-0">your rating</legend>
          <div role="radiogroup" aria-label="Rating" className="flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <label
                key={n}
                className="relative flex size-11 cursor-pointer items-center justify-center"
              >
                <input
                  type="radio"
                  name="rating"
                  value={n}
                  checked={rating === n}
                  aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`}
                  onChange={() => {
                    setRating(n);
                  }}
                  className="peer absolute inset-0 z-[1] m-0 size-full cursor-pointer appearance-none rounded-full opacity-0"
                />
                <Star
                  aria-hidden
                  size={28}
                  strokeWidth={1.6}
                  className={cn(
                    'rounded-full text-rosegold peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink',
                    n <= rating && 'fill-rosegold',
                  )}
                />
              </label>
            ))}
          </div>
          {errors.rating ? (
            <span className="field-error" role="alert">
              {errors.rating}
            </span>
          ) : null}
        </fieldset>
        <Input
          id="review-title"
          label="title"
          maxLength={80}
          value={title}
          error={errors.title}
          onChange={(e) => {
            setTitle(e.target.value);
          }}
        />
        <Textarea
          id="review-body"
          label="your review"
          className="min-h-[120px] rounded-[20px] py-3"
          maxLength={1000}
          value={body}
          error={errors.body}
          hint="what did she think? how does it look and feel?"
          onChange={(e) => {
            setBody(e.target.value);
          }}
        />
        <Button type="submit" variant="dark" disabled={busy}>
          {busy ? 'sending…' : 'send review'}
        </Button>
      </form>
    </Dialog>
  );
}
