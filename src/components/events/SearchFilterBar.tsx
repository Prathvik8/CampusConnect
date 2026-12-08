'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@/lib/utils';

const CATEGORIES = ['All', 'Hackathon', 'Keynote', 'Workshop', 'Competition', 'Social'];

export function SearchFilterBar({
  currentQuery = '',
  currentCategory = 'All',
}: {
  currentQuery?: string;
  currentCategory?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(currentQuery);
  const [isPending, startTransition] = useTransition();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams(searchParams.toString());
    if (query.trim()) {
      params.set('q', query.trim());
    } else {
      params.delete('q');
    }
    startTransition(() => {
      router.push(`/events?${params.toString()}`);
    });
  };

  const handleCategoryChange = (category: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (category === 'All') {
      params.delete('category');
    } else {
      params.set('category', category);
    }
    startTransition(() => {
      router.push(`/events?${params.toString()}`);
    });
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleSearch} className="relative flex items-center max-w-md">
        <Search className="absolute left-3.5 w-4 h-4 text-[#686C75]" />
        <input
          suppressHydrationWarning
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by event title or keyword..."
          className="w-full h-11 sm:h-10 pl-10 pr-24 rounded-[6px] border border-[#E5E4DF] bg-white text-base sm:text-sm text-[#191B20] placeholder:text-[#686C75]/70 focus:outline-none focus:ring-2 focus:ring-[#3457D5] transition-all"
        />
        <button
          suppressHydrationWarning
          type="submit"
          disabled={isPending}
          className="absolute right-1.5 h-8 sm:h-7 px-3 sm:px-2.5 bg-[#3457D5] text-white rounded text-xs font-medium hover:bg-[#2643AA] transition-colors"
        >
          {isPending ? 'Searching...' : 'Search'}
        </button>
      </form>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 sm:flex-wrap">
        <span className="text-xs uppercase font-semibold tracking-wider text-[#686C75] mr-1 shrink-0">
          Categories:
        </span>
        {CATEGORIES.map((cat) => {
          const isActive = (currentCategory === cat) || (!currentCategory && cat === 'All');
          return (
            <button
              suppressHydrationWarning
              key={cat}
              onClick={() => handleCategoryChange(cat)}
              className={cn(
                'px-3 py-1.5 rounded-[4px] text-xs font-medium transition-colors border shrink-0 whitespace-nowrap',
                isActive
                  ? 'bg-[#191B20] text-white border-[#191B20]'
                  : 'bg-white text-[#686C75] border-[#E5E4DF] hover:border-[#191B20]'
              )}
            >
              {cat}
            </button>
          );
        })}
      </div>
    </div>
  );
}
