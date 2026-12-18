'use client';

import { useState, useEffect } from 'react';
import { ChevronUp } from 'lucide-react';

export const ScrollToTop = () => {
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
        behavior: 'smooth'
      });
    }
  };

  if (!isVisible) return null;

  return (
    <button
      onClick={scrollToTop}
      className="fixed bottom-[9.25rem] right-6 z-40 w-10 h-10 rounded-full backdrop-blur-md bg-white/85 dark:bg-slate-800/85 border border-slate-200/80 dark:border-slate-700/80 shadow-lg hover:bg-white dark:hover:bg-slate-700 transition-all duration-300 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:text-slate-900 print:hidden"
      aria-label="Lên đầu trang"
    >
      <ChevronUp className="w-6 h-6" />
    </button>
  );
};