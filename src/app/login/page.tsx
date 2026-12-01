'use client';

import React, { Suspense } from 'react';
import LoginPage from '../login';

function LoginLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#1C1613]">
      <div className="w-10 h-10 border-4 border-amber-200/30 border-t-[#D97706] rounded-full animate-spin" />
    </div>
  );
}

export default function LoginRoutePage() {
  return (
    <Suspense fallback={<LoginLoading />}>
      <LoginPage />
    </Suspense>
  );
}
