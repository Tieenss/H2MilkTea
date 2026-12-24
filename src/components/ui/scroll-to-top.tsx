'use client';

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { ChevronUp } from 'lucide-react';

export const ScrollToTop = () => {
  const pathname = usePathname();
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const mainElement = document.querySelector('[data-scroll-container]');
    if (!mainElement) return;

    const toggleVisibility = () => {
      setIsVisible(mainElement.scrollTop > 300);
    };

    mainElement.addEventListener('scroll', toggleVisibility);
    return () => mainElement.removeEventListener('scroll', toggleVisibility);
  }, []);

  const scrollToTop = () => {
    const mainElement = document.querySelector('[data-scroll-container]');
    if (mainElement) {
      mainElement.scrollTo({
        top: 0,
        behavior: 'smooth',
      });
    }
  };

  if (!isVisible || pathname === '/pos') return null;

  return (
    <button
      type="button"
      onClick={scrollToTop}
      className="fixed left-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:left-auto md:right-6 md:bottom-[9.25rem] z-[35] w-10 h-10 rounded-full backdrop-blur-md bg-white/85 dark:bg-slate-800/85 border border-slate-200/80 dark:border-slate-700/80 shadow-lg hover:bg-white dark:hover:bg-slate-700 transition-colors duration-200 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:text-slate-900 print:hidden"
      aria-label="Lên đầu trang"
    >
      <ChevronUp className="w-6 h-6" />
    </button>
  );
};
