'use client';
import { ErrorState } from '@/components/ui';

export default function AppError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="py-10">
      <ErrorState error={new Error(error.message || 'משהו השתבש בטעינת העמוד')} onRetry={reset} />
    </div>
  );
}
