'use client';

import React, { useState, useEffect, useRef, memo } from 'react';
import { Plus } from 'lucide-react';
import type { Product } from '../types/customer-order';
import { getSafeImageUrl } from '@/utils/imageUtils';

interface ProductCardProps {
  product: Product;
  onSelect: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  viewMode?: 'grid' | 'list';
  selectedQty?: number;
}

export const ProductCard = memo(function ProductCard({
  product,
  onSelect,
  onQuickAdd,
  viewMode = 'grid',
  selectedQty = 0,
}: ProductCardProps) {
  const [imgError, setImgError] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const price = parseInt(product['Đơn giá']) || 0;
  const safeImageUrl = getSafeImageUrl(product['Hình ảnh']);
  const hasValidImage = Boolean(safeImageUrl) && !imgError;

  useEffect(() => {
    setImgError(false);
    setImgLoaded(false);
  }, [safeImageUrl]);

  useEffect(() => {
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setImgLoaded(true);
    }
  }, [safeImageUrl]);

  const handleCardKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(product);
    }
  };

  // Chế độ xem Danh sách (List View - Dễ nhìn & thao tác nhanh trên điện thoại)
  if (viewMode === 'list') {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(product)}
        onKeyDown={handleCardKeyDown}
        className={`h2-perf-list-row group bg-white rounded-2xl shadow-2xs border p-2.5 flex items-center gap-3 cursor-pointer active:scale-[0.98] transition-colors hover:shadow-md ${
          selectedQty > 0 ? 'border-orange-500 ring-1 ring-orange-500/30 bg-orange-50/15' : 'border-slate-200/80 hover:border-orange-300'
        }`}
      >
        <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-slate-100 overflow-hidden shrink-0">
          {hasValidImage ? (
            <img
              src={safeImageUrl}
              alt={product['Tên sản phẩm']}
              width={160}
              height={160}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
              onError={() => setImgError(true)}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-2xl sm:text-3xl">🧋</div>
          )}
          {selectedQty > 0 && (
            <span className="absolute top-1 right-1 min-w-[22px] h-5 px-1.5 rounded-full bg-orange-600 text-white text-[11px] font-extrabold flex items-center justify-center shadow-sm num-tabular">
              {selectedQty}
            </span>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-orange-50 text-orange-700">
              {product['Loại sản phẩm']}
            </span>
            {selectedQty > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 num-tabular">
                Đã chọn {selectedQty}
              </span>
            )}
          </div>
          <h3 className="text-sm font-bold text-slate-900 truncate mt-1">
            {product['Tên sản phẩm']}
          </h3>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-base font-extrabold text-orange-600 num-tabular">
              {price.toLocaleString('vi-VN')}đ
            </span>
            <span className="text-[11px] text-slate-500 font-medium uppercase mr-2">{product['Đơn vị tính']}</span>
          </div>
        </div>

        {/* Nút Quick Add đạt chuẩn vùng chạm 44px */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onQuickAdd(product);
          }}
          className="relative w-11 h-11 rounded-xl bg-orange-600 hover:bg-orange-700 text-white shadow-md shadow-orange-600/20 flex items-center justify-center shrink-0 active:scale-90 transition-transform"
          title="Chọn món"
          aria-label={`Chọn món ${product['Tên sản phẩm']}`}
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>
    );
  }

  // Chế độ xem Lưới mặc định (Grid View)
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(product)}
      onKeyDown={handleCardKeyDown}
      className={`h2-perf-card h2-interactive-card group bg-white rounded-2xl shadow-xs border overflow-hidden cursor-pointer active:scale-[0.97] flex flex-col justify-between ${
        selectedQty > 0 ? 'border-orange-500 ring-1 ring-orange-500/30' : 'border-slate-200/80 hover:border-orange-300'
      }`}
    >
      <div>
        {/* Image */}
        <div className="relative aspect-square bg-slate-100 overflow-hidden">
          {hasValidImage ? (
            <>
              {!imgLoaded && (
                <div className="absolute inset-0 animate-pulse bg-slate-200" />
              )}
              <img
                ref={imgRef}
                src={safeImageUrl}
                alt={product['Tên sản phẩm']}
                width={320}
                height={320}
                className={`w-full h-full object-cover group-hover:scale-105 transition-transform duration-200 ${imgLoaded ? 'opacity-100' : 'opacity-0'}`}
                onLoad={() => setImgLoaded(true)}
                onError={() => setImgError(true)}
                loading="lazy"
                decoding="async"
              />
            </>
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <span className="text-4xl">🧋</span>
            </div>
          )}

          {/* Category badge */}
          <div className="absolute top-2 left-2">
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/95 text-slate-800 shadow-2xs">
              {product['Loại sản phẩm']}
            </span>
          </div>

          {/* Selected Quantity in Cart Badge (Top Right) */}
          {selectedQty > 0 && (
            <div className="absolute top-2 right-2">
              <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-orange-600 text-white shadow-md ring-2 ring-white num-tabular">
                {selectedQty} trong giỏ
              </span>
            </div>
          )}

          {/* Quick Add Button - Đạt chuẩn kích thước 40px */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onQuickAdd(product);
            }}
            className="absolute bottom-2 right-2 w-10 h-10 rounded-xl bg-orange-600 hover:bg-orange-700 
                       text-white shadow-md shadow-orange-600/30 flex items-center justify-center
                       active:scale-90 transition-transform duration-200"
            aria-label={`Chọn món ${product['Tên sản phẩm']}`}
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>

        {/* Info */}
        <div className="p-3">
          <h3 className="text-sm font-bold text-slate-900 line-clamp-2 leading-snug min-h-[2.5rem]">
            {product['Tên sản phẩm']}
          </h3>
          <div className="mt-1.5 flex items-center justify-between">
            <span className="text-base font-extrabold text-orange-600 num-tabular">
              {price.toLocaleString('vi-VN')}đ
            </span>
            <span className="text-[11px] text-slate-500 font-medium uppercase">{product['Đơn vị tính']}</span>
          </div>
        </div>
      </div>
    </div>
  );
});
