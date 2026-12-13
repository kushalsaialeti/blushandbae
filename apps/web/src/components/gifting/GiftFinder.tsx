'use client';

import {
  FINDER_BUDGETS,
  FINDER_OCCASIONS,
  FINDER_VIBES,
  formatINR,
  type FinderResponse,
  type GiftingContent,
} from '@bb/shared';
import {
  Cake,
  Coffee,
  Flower2,
  Gem,
  GraduationCap,
  Heart,
  HeartHandshake,
  IndianRupee,
  Lamp,
  Landmark,
  PartyPopper,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import Image from '@/components/ui/Image';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Placeholder, toneFor } from '@/components/brand/Placeholder';
import { ScriptWord } from '@/components/brand/ScriptWord';
import { Button } from '@/components/ui/Button';
import { api, ClientApiError } from '@/lib/api';
import { useGiftBoxStore } from '@/lib/giftbox';

interface Question {
  key: 'occasion' | 'vibe' | 'budget';
  before: string;
  script: string;
  after: string;
  answers: { value: string; label: string; icon: LucideIcon }[];
}

const OCCASION_ICONS: Record<(typeof FINDER_OCCASIONS)[number], LucideIcon> = {
  birthday: Cake,
  'bestie day': HeartHandshake,
  'just because': Flower2,
  anniversary: Gem,
  festive: Lamp,
  congrats: GraduationCap,
};
const VIBE_ICONS: Record<(typeof FINDER_VIBES)[number], LucideIcon> = {
  coquette: Heart,
  'clean girl': Sparkles,
  'desi glam': Gem,
  'cosy homebody': Coffee,
  'college cutie': PartyPopper,
  'old money': Landmark,
};

/** The three questions; headings and answer labels are edited in the admin (gifting studio). */
function questionsFor(copy: GiftingContent['finder']): Question[] {
  return [
    {
      key: 'occasion',
      ...copy.occasion,
      answers: FINDER_OCCASIONS.map((o) => ({
        value: o,
        label: copy.occasions[o],
        icon: OCCASION_ICONS[o],
      })),
    },
    {
      key: 'vibe',
      ...copy.vibe,
      answers: FINDER_VIBES.map((v) => ({ value: v, label: copy.vibes[v], icon: VIBE_ICONS[v] })),
    },
    {
      key: 'budget',
      ...copy.budget,
      answers: FINDER_BUDGETS.map((b) => ({
        value: b,
        label: copy.budgets[b],
        icon: IndianRupee,
      })),
    },
  ];
}

type Answers = Partial<Record<Question['key'], string>>;

/** Gift finder (section 5.4): occasion → vibe → budget, then picks that fit one box. */
export function GiftFinder({ copy }: { copy: GiftingContent['finder'] }) {
  const QUESTIONS = questionsFor(copy);
  const router = useRouter();
  const prefill = useGiftBoxStore((s) => s.prefill);
  const [answers, setAnswers] = useState<Answers>({});
  const [result, setResult] = useState<FinderResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const index = QUESTIONS.findIndex((q) => !answers[q.key]);
  const question = index >= 0 ? QUESTIONS[index] : undefined;
  const answered = index < 0 ? QUESTIONS.length : index;

  const choose = (key: Question['key'], value: string) => {
    const next = { ...answers, [key]: value };
    setAnswers(next);
    if (QUESTIONS.every((q) => next[q.key])) {
      setBusy(true);
      setError(null);
      api
        .post<FinderResponse>('/gifting/finder', next)
        .then(setResult)
        .catch((err: unknown) => {
          setError(err instanceof ClientApiError ? err.message : 'Something went wrong.');
        })
        .finally(() => {
          setBusy(false);
        });
    }
  };

  const restart = () => {
    setAnswers({});
    setResult(null);
    setError(null);
  };

  return (
    <section
      aria-label="Gift finder"
      className="mx-auto max-w-[900px] overflow-x-clip px-5 pt-10 pb-24 text-center lg:px-12 lg:pt-12"
    >
      <p className="m-0 text-[13px] text-cocoa-700" aria-live="polite">
        {question ? `question ${answered + 1} of ${QUESTIONS.length}` : 'all done'}
      </p>
      <div
        className="mx-auto mt-3 h-1 max-w-[300px] overflow-hidden rounded-pill bg-blush"
        role="progressbar"
        aria-label="Questions answered"
        aria-valuemin={0}
        aria-valuemax={QUESTIONS.length}
        aria-valuenow={answered}
      >
        <div
          className="h-full origin-left bg-ink transition-transform duration-300"
          style={{ transform: `scaleX(${answered / QUESTIONS.length})` }}
        />
      </div>

      {question ? (
        <div key={question.key} style={{ animation: 'slidein 0.32s var(--ease-out) both' }}>
          <h2 className="h2 mt-7 mb-0">
            {question.before} <ScriptWord>{question.script}</ScriptWord>
            {question.after ? ` ${question.after}` : null}
          </h2>
          <div
            role="group"
            aria-label={question.key}
            className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:gap-4"
          >
            {question.answers.map((a, i) => {
              const Icon = a.icon;
              return (
                <button
                  key={a.value}
                  type="button"
                  className="rise flex min-h-[96px] flex-col items-center justify-center gap-1.5 rounded-[22px] border-[1.5px] border-line bg-paper p-5 text-[17px] text-ink transition-colors duration-200 hover:border-ink"
                  style={{ animationDelay: `${Math.min(i, 5) * 0.05}s` }}
                  onClick={() => {
                    choose(question.key, a.value);
                  }}
                >
                  <Icon aria-hidden size={26} strokeWidth={1.6} className="text-rose" />
                  {a.label}
                </button>
              );
            })}
          </div>
          {answered > 0 ? (
            <button
              type="button"
              className="mt-6 min-h-11 border-0 bg-transparent text-[14px] underline underline-offset-2"
              onClick={() => {
                const prev = QUESTIONS[answered - 1];
                if (prev) setAnswers((a) => ({ ...a, [prev.key]: undefined }));
              }}
            >
              back
            </button>
          ) : null}
        </div>
      ) : busy ? (
        <p className="mt-10 text-[16px]" role="status">
          Finding her favourites…
        </p>
      ) : error ? (
        <div className="mt-10 flex flex-col items-center gap-4" role="alert">
          <p className="m-0 text-rose">{error}</p>
          <Button variant="line" onClick={restart}>
            start again
          </Button>
        </div>
      ) : result ? (
        <div className="rise">
          <h2 className="h2 mt-7 mb-0">
            we found <ScriptWord>her vibe</ScriptWord>
          </h2>
          <p className="muted">
            {[
              answers.occasion,
              answers.vibe,
              answers.budget ? copy.budgets[answers.budget as keyof typeof copy.budgets] : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {result.picks.length ? (
            <>
              <ul className="m-0 mt-6 grid list-none grid-cols-1 gap-5 p-0 text-left sm:grid-cols-3">
                {result.picks.map((p, i) => (
                  <li key={p.variantId} className="rise" style={{ animationDelay: `${i * 0.08}s` }}>
                    <span className="relative block aspect-[4/5] overflow-hidden rounded-[18px_18px_4px_4px]">
                      {p.image ? (
                        <Image
                          src={p.image}
                          alt=""
                          fill
                          sizes="(min-width: 640px) 30vw, 90vw"
                          className="object-cover"
                        />
                      ) : (
                        <Placeholder tone={toneFor(p.productId)} className="absolute inset-0" />
                      )}
                    </span>
                    <span className="mt-3 block text-[15px]">{p.name}</span>
                    <span className="price text-[15px]">{formatINR(p.price)}</span>
                  </li>
                ))}
              </ul>
              <p className="muted mt-5 text-[14px]">
                in a box with a ribbon and her note: {formatINR(result.total)}
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                <Button
                  variant="dark"
                  disabled={!result.boxId}
                  onClick={() => {
                    if (!result.boxId) return;
                    prefill(
                      result.boxId,
                      result.picks.map((p) => p.variantId),
                    );
                    router.push('/gifting/build');
                  }}
                >
                  put these in a box
                </Button>
                <Button variant="line" onClick={restart}>
                  start again
                </Button>
              </div>
            </>
          ) : (
            <div className="mt-6 flex flex-col items-center gap-4">
              <p className="m-0">We couldn’t find a match in stock right now.</p>
              <Button variant="line" onClick={restart}>
                start again
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
