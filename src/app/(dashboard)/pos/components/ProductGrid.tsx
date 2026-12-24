'use client';

import React, { useState, useEffect, useCallback, memo } from 'react';
import { Card } from '@/components/ui/card';
import { formatCurrency } from '../utils/formatters';
import type { Product } from '../types/pos';
import { ProductOptionModal, type ProductOptionPayload } from './ProductOptionModal';
import { Sparkles, Zap, LayoutGrid, List } from 'lucide-react';

interface ProductGridProps {
  products: Product[];
  enableOptionModal?: boolean;
  onAddToCart: (
    productId: string,
    options?: {
      size?: string;
      sugar?: string;
      ice?: string;
      toppings?: string[];
      note?: string;
      quantity?: number;
      toppingPrice?: number;
      priceAdjust?: number;
    }
  ) => void;
}

export const ProductGrid: React.FC<ProductGridProps> = memo(({
  products,
  enableOptionModal = true,
  onAddToCart
}) => {
  const [selectedProductForOption, setSelectedProductForOption] = useState<Product | null>(null);
  // Mặc định dạng Grid trên mọi thiết bị theo lựa chọn của người dùng
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  useEffect(() => {
    try {
      const saved = localStorage.getItem('h2_pos_product_view_mode');
      if (saved === 'grid' || saved === 'list') {
        setViewMode(saved);
      }
    } catch {
      // ignore storage error
    }
  }, []);

  const handleToggleViewMode = (mode: 'grid' | 'list') => {
    setViewMode(mode);
    try {
      localStorage.setItem('h2_pos_product_view_mode', mode);
    } catch {
      // ignore
    }
  };

  const handleConfirmOptions = useCallback((productId: string, options: ProductOptionPayload) => {
    onAddToCart(productId, options);
  }, [onAddToCart]);

  const handleOpenProductOptions = useCallback((product: Product) => {
    if (enableOptionModal) {
      setSelectedProductForOption(product);
    } else {
      onAddToCart(product.IDSP);
    }
  }, [enableOptionModal, onAddToCart]);

  const handleQuickAddProduct = useCallback((productId: string) => {
    onAddToCart(productId);
  }, [onAddToCart]);

  if (products.length === 0) {
    return (
      <div className="flex-grow bg-white dark:bg-slate-900 rounded-lg shadow-lg overflow-hidden h-full">
        <div className="h-full flex items-center justify-center">
          <div className="text-center py-10">
            <div className="text-gray-400 mb-4">
              <svg className="w-16 h-16 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1"
                  d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
              </svg>
            </div>
            <p className="text-gray-500 text-lg">Không tìm thấy sản phẩm nào</p>
            <p className="text-gray-400 text-sm mt-2">
              Thử thay đổi bộ lọc hoặc từ khóa tìm kiếm (hỗ trợ tìm không dấu & viết tắt như &quot;tstcdd&quot;, &quot;tan chau&quot;)
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full min-h-0 overflow-hidden flex flex-col">
      {/* Thanh công cụ thu gọn: Đếm số món & Nút chuyển đổi dạng Lưới (Grid) ⇄ Danh sách (List) */}
      <div className="px-2 sm:px-3 py-1.5 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 shrink-0">
        <span className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium">
          Hiển thị <strong className="text-slate-800 dark:text-slate-100">{products.length}</strong> món
        </span>
        <div className="inline-flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => handleToggleViewMode('grid')}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
              viewMode === 'grid'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
            title="Hiển thị dạng Lưới (Grid)"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Lưới</span>
          </button>
          <button
            type="button"
            onClick={() => handleToggleViewMode('list')}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
              viewMode === 'list'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
            title="Hiển thị dạng Danh sách gọn (List) dễ dùng trên điện thoại"
          >
            <List className="w-3.5 h-3.5" />
            <span>Danh sách</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-1.5 sm:p-2.5 lg:p-3 pb-44 md:pb-24 lg:pb-4 hide-scrollbar h2-smooth-scroll">
        {viewMode === 'grid' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2 sm:gap-2.5 lg:gap-3 auto-rows-fr">
            {products.map((product) => (
              <ProductCard
                key={product.IDSP}
                product={product}
                enableOptionModal={enableOptionModal}
                onOpenOptions={handleOpenProductOptions}
                onQuickAdd={handleQuickAddProduct}
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-2">
            {products.map((product) => (
              <ProductListRow
                key={product.IDSP}
                product={product}
                enableOptionModal={enableOptionModal}
                onOpenOptions={handleOpenProductOptions}
                onQuickAdd={handleQuickAddProduct}
              />
            ))}
          </div>
        )}
      </div>

      {/* Modal chọn Size, Đường, Đá, Topping & Số lượng */}
      <ProductOptionModal
        product={selectedProductForOption}
        isOpen={!!selectedProductForOption}
        onClose={() => setSelectedProductForOption(null)}
        onConfirm={handleConfirmOptions}
      />
    </div>
  );
});
ProductGrid.displayName = 'ProductGrid';

interface ProductCardProps {
  product: Product;
  enableOptionModal?: boolean;
  onOpenOptions: (product: Product) => void;
  onQuickAdd: (productId: string) => void;
}

const DEFAULT_PRODUCT_IMAGE =
  "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=400&h=400&fit=crop&crop=center";

function resolveProductImage(raw: unknown): string {
  const value = String(raw || '').trim();
  if (!value || value.includes('placeholder.com')) return DEFAULT_PRODUCT_IMAGE;
  return value;
}

const ProductCard: React.FC<ProductCardProps> = memo(({
  product,
  enableOptionModal = true,
  onOpenOptions,
  onQuickAdd,
}) => {
  const [imageError, setImageError] = React.useState(false);

  const handleImageError = () => {
    setImageError(true);
  };

  const resolvedImage = resolveProductImage(product['Hình ảnh']);
  const isFood = ['Ăn vặt', 'Bánh ngọt'].includes(product['Loại sản phẩm'] || '');

  return (
    <Card
      data-pos-card="true"
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenOptions(product);
        }
      }}
      className="bg-white dark:bg-slate-900 p-2 sm:p-2.5 rounded-xl shadow-xs cursor-pointer border border-slate-200/90 dark:border-slate-800 group flex flex-col justify-between min-w-0 h-full overflow-hidden select-none active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
      onClick={() => onOpenOptions(product)}
    >
      <div className="mb-1.5 sm:mb-2 shrink-0">
        <div className="relative w-full h-24 xs:h-28 sm:h-32 bg-gray-100 dark:bg-slate-800 rounded-lg overflow-hidden">
          <img
            src={imageError ? DEFAULT_PRODUCT_IMAGE : resolvedImage}
            alt={product['Tên sản phẩm']}
            width={240}
            height={160}
            loading="lazy"
            decoding="async"
            onError={handleImageError}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
          />

          {/* Overlay khi hover trên máy tính: Mở chọn Topping / Size / Đường / Đá */}
          <div className="hidden sm:flex absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors duration-200 items-center justify-center pointer-events-none">
            <div className="opacity-0 group-hover:opacity-100 transition-opacity duration-200">
              <div className="bg-blue-600/95 text-white px-2.5 py-1 rounded-full shadow-lg flex items-center gap-1 text-xs font-semibold whitespace-nowrap">
                <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>{enableOptionModal ? (isFood ? 'Tùy chọn' : '+ Topping / Size') : '+ Thêm vào giỏ'}</span>
              </div>
            </div>
          </div>

          {/* Nút "+ Nhanh" ở góc trên bên phải ảnh sản phẩm để thêm thẳng 1 ly mặc định */}
          {enableOptionModal && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickAdd(product.IDSP);
              }}
              title="Thêm nhanh 1 phần mặc định (Size M, 100% đường, 100% đá)"
              aria-label={`Thêm nhanh ${product['Tên sản phẩm']}`}
              className="absolute top-1.5 right-1.5 z-10 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-[10px] sm:text-[11px] font-bold h-6 sm:h-7 px-2 rounded-full shadow-md flex items-center gap-0.5 transition-transform whitespace-nowrap shrink-0"
            >
              <Zap className="w-2.5 h-2.5 sm:w-3 sm:h-3 fill-current shrink-0" />
              <span>+ Nhanh</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col flex-1 justify-between min-w-0 gap-1">
        <h3 className="pos-card-title-lock font-semibold text-gray-900 dark:text-slate-100 text-xs sm:text-sm leading-snug line-clamp-2 break-words min-h-[2rem] sm:min-h-[2.25rem]">
          {product['Tên sản phẩm']}
        </h3>

        <div className="pt-0.5 border-t border-slate-100 dark:border-slate-800/80 flex flex-col gap-1">
          <div className="flex items-center justify-between gap-1 min-w-0">
            <p className="pos-card-price-lock text-blue-600 dark:text-blue-400 font-bold text-xs sm:text-sm md:text-base whitespace-nowrap shrink-0 tabular-nums">
              {formatCurrency(parseInt(product['Đơn giá']))}
            </p>

            {product['Loại sản phẩm'] && (
              <span className="text-[10px] sm:text-[11px] px-1.5 py-0.5 bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-slate-300 rounded-full truncate max-w-[75px] sm:max-w-[95px]">
                {product['Loại sản phẩm']}
              </span>
            )}
          </div>

          {enableOptionModal && (
            <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-blue-600/85 dark:text-blue-400 font-medium truncate">
              <span className="flex items-center gap-0.5 truncate">
                <Sparkles className="w-2.5 h-2.5 text-amber-500 shrink-0" />
                <span className="truncate">{isFood ? 'Ghi chú / SL' : 'Size · Topping'}</span>
              </span>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
});
ProductCard.displayName = 'ProductCard';

const ProductListRow: React.FC<ProductCardProps> = memo(({
  product,
  enableOptionModal = true,
  onOpenOptions,
  onQuickAdd,
}) => {
  const [imageError, setImageError] = React.useState(false);
  const resolvedImage = resolveProductImage(product['Hình ảnh']);

  return (
    <div
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenOptions(product);
        }
      }}
      onClick={() => onOpenOptions(product)}
      className="h2-perf-list-row bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200/90 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 flex items-center justify-between gap-2 cursor-pointer select-none active:scale-[0.99] transition-colors shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-lg bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0">
          <img
            src={imageError ? DEFAULT_PRODUCT_IMAGE : resolvedImage}
            alt={product['Tên sản phẩm']}
            width={48}
            height={48}
            loading="lazy"
            decoding="async"
            onError={() => setImageError(true)}
            className="w-full h-full object-cover"
          />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm leading-snug line-clamp-2 break-normal">
            {product['Tên sản phẩm']}
          </h3>
          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
            <span className="text-blue-600 dark:text-blue-400 font-extrabold text-xs sm:text-sm tabular-nums whitespace-nowrap">
              {formatCurrency(parseInt(product['Đơn giá']))}
            </span>
            {product['Loại sản phẩm'] && (
              <span className="text-[10px] px-1.5 py-0.2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-full truncate max-w-[100px]">
                {product['Loại sản phẩm']}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {enableOptionModal && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onQuickAdd(product.IDSP);
            }}
            aria-label={`Thêm nhanh ${product['Tên sản phẩm']}`}
            className="h-8 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs cursor-pointer whitespace-nowrap"
            title="Thêm nhanh 1 phần mặc định"
          >
            <Zap className="w-3 h-3 fill-current shrink-0" />
            <span>+ Nhanh</span>
          </button>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenOptions(product);
          }}
          aria-label={`Tùy chọn ${product['Tên sản phẩm']}`}
          title="Chọn Size, Đường, Đá, Topping"
          className="h-8 px-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Sparkles className="w-3 h-3 text-amber-500 shrink-0" />
          <span className="hidden 2xl:inline">Tùy chọn</span>
        </button>
      </div>
    </div>
  );
});
ProductListRow.displayName = 'ProductListRow';
