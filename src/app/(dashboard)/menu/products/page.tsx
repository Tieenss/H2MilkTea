'use client';

import React, { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Package, Plus, Upload, Copy, Eye, Sparkles, CopyCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useProducts } from './hooks/useProducts';
import { ProductStats } from './components/ProductStats';
import { DataTable } from './components/DataTable';
import { ProductForm } from './components/ProductForm';
import { getColumns } from './utils/columns';
import type { Product, ProductFormData } from './types/product';
import { INITIAL_PRODUCT_FORM_DATA } from './utils/constants';
import authUtils from '@/utils/authUtils';
import { getSafeImageUrl } from '@/utils/imageUtils';
import toast from 'react-hot-toast';
import { ImportModal } from './components/ImportModal';
import { AIProductCreatorModal } from './components/AIProductCreatorModal';
import { DuplicateProductCheckerModal } from './components/DuplicateProductCheckerModal';
import { ExportDropdownButton } from '@/components/reports/ExportDropdownButton';
import { useFeatureFlags } from '@/lib/settings/useFeatureFlags';

export default function ProductPage() {
  const router = useRouter();
  const { isFeatureEnabled } = useFeatureFlags();
  const isAiSuiteEnabled = isFeatureEnabled('module_ai_suite');
  const {
    products,
    addProduct,
    updateProduct,
    copyProduct,
    deleteProduct,
    removeDuplicateIndices,
    addMultipleProducts,
    generateProductId,
    loading,
  } = useProducts();

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [viewingProduct, setViewingProduct] = useState<Product | null>(null);
  const [formData, setFormData] = useState<ProductFormData>(INITIAL_PRODUCT_FORM_DATA);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isManager, setIsManager] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isAIModalOpen, setIsAIModalOpen] = useState(false);
  const [isDuplicateCheckerOpen, setIsDuplicateCheckerOpen] = useState(false);
  const [viewImageError, setViewImageError] = useState(false);

  // Đếm nhanh số lượng sản phẩm bị trùng mã hoặc trùng tên để hiển thị badge
  const duplicateCountBadge = useMemo(() => {
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    let count = 0;

    products.forEach((p) => {
      const id = String(p.IDSP || '').trim().toUpperCase();
      const name = String(p['Tên sản phẩm'] || '').trim().toLowerCase();
      if ((id && seenIds.has(id)) || (name && seenNames.has(name))) {
        count++;
      }
      if (id) seenIds.add(id);
      if (name) seenNames.add(name);
    });

    return count;
  }, [products]);

  React.useEffect(() => {
    const userData = authUtils.getUserData();
    if (!userData) {
      router.push('/login');
      return;
    }

    const isAdminUser = userData['Phân quyền'] === 'Admin';
    const isManagerUser = userData['Phân quyền'] === 'Quản lý';
    setIsAdmin(isAdminUser);
    setIsManager(isManagerUser);
  }, [router]);

  const resetForm = () => {
    setFormData(INITIAL_PRODUCT_FORM_DATA);
    setEditingProduct(null);
    setIsDialogOpen(false);
  };

  const handleAddNew = () => {
    if (!isAdmin && !isManager) {
      toast.error('Bạn không có quyền thực hiện chức năng này!');
      return;
    }
    setEditingProduct(null);
    const newFormData = {
      ...INITIAL_PRODUCT_FORM_DATA,
      IDSP: generateProductId(),
    };
    setFormData(newFormData);
    setIsDialogOpen(true);
  };

  const handleSubmit = async (data: ProductFormData) => {
    try {
      if (editingProduct) {
        await updateProduct(editingProduct.IDSP, data);
        resetForm();
      } else {
        const added = await addProduct(data);
        if (added !== false) {
          resetForm();
        }
      }
    } catch (error) {
      console.error('Submit error:', error);
    }
  };

  const handleEdit = (product: Product) => {
    if (!isAdmin && !isManager) {
      toast.error('Bạn không có quyền thực hiện chức năng này!');
      return;
    }

    setEditingProduct(product);
    setFormData({
      IDSP: product.IDSP || '',
      'Tên sản phẩm': product['Tên sản phẩm'] || '',
      'Hình ảnh': product['Hình ảnh'] || '',
      'Loại sản phẩm': product['Loại sản phẩm'] || '',
      'Đơn vị tính': product['Đơn vị tính'] || 'Cái',
      'Giá vốn': product['Giá vốn'] || 0,
      'Đơn giá': product['Đơn giá'] || 0,
      'Mô tả': product['Mô tả'] || '',
      'Trạng thái': product['Trạng thái'] || 'Hoạt động',
    });
    setIsDialogOpen(true);
  };

  const handleView = (product: Product) => {
    setViewingProduct(product);
    setViewImageError(false);
    setIsViewDialogOpen(true);
  };

  const handleCopy = (product: Product) => {
    const newFormData = {
      ...product,
      IDSP: generateProductId(),
      'Tên sản phẩm': product['Tên sản phẩm'] + ' (Copy)',
    };
    setEditingProduct(null);
    setFormData(newFormData);
    setIsDialogOpen(true);
    setIsViewDialogOpen(false);
  };

  const handleDelete = (product: Product) => {
    if (!isAdmin && !isManager) {
      toast.error('Bạn không có quyền xóa sản phẩm!');
      return;
    }
    deleteProduct(product.IDSP);
  };

  const handleImportExcel = () => {
    if (!isAdmin && !isManager) {
      toast.error('Bạn không có quyền import dữ liệu!');
      return;
    }
    setIsImportModalOpen(true);
  };

  const handleImportConfirm = async (data: any[]) => {
    const productsData: ProductFormData[] = data.map((row) => ({
      IDSP: '',
      'Tên sản phẩm': row['Tên sản phẩm'],
      'Loại sản phẩm': row['Loại sản phẩm'],
      'Đơn vị tính': row['Đơn vị tính'],
      'Giá vốn': Number(row['Giá vốn']) || 0,
      'Đơn giá': Number(row['Đơn giá']) || 0,
      'Mô tả': row['Mô tả'] || '',
      'Trạng thái': row['Trạng thái'] || 'Hoạt động',
      'Hình ảnh': row['Hình ảnh'] || '',
    }));

    const success = await addMultipleProducts(productsData);
    if (success) {
      setIsImportModalOpen(false);
    }
  };

  const columns = useMemo(
    () =>
      getColumns({
        onEdit: handleEdit,
        onDelete: handleDelete,
        onCopy: handleCopy,
        onView: handleView,
        isAdmin,
        isManager,
      }),
    [handleEdit, handleDelete, handleCopy, handleView, isAdmin, isManager]
  );

  const categoriesList = useMemo(
    () => Array.from(new Set(products.map((p) => p['Loại sản phẩm']).filter(Boolean))),
    [products]
  );

  const unitsList = useMemo(
    () => Array.from(new Set(products.map((p) => p['Đơn vị tính']).filter(Boolean))),
    [products]
  );

  const exportColumns = useMemo(
    () => [
      { key: 'IDSP', label: 'Mã SP', align: 'center' as const },
      { key: 'Tên sản phẩm', label: 'Tên sản phẩm', align: 'left' as const },
      { key: 'Loại sản phẩm', label: 'Phân loại', align: 'left' as const },
      { key: 'Đơn vị tính', label: 'ĐVT', align: 'center' as const },
      {
        key: 'Giá vốn',
        label: 'Giá vốn (VNĐ)',
        align: 'right' as const,
        format: (v: any) => Number(v || 0),
      },
      {
        key: 'Đơn giá',
        label: 'Đơn giá bán (VNĐ)',
        align: 'right' as const,
        format: (v: any) => Number(v || 0),
      },
      { key: 'Trạng thái', label: 'Trạng thái', align: 'center' as const },
    ],
    []
  );

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="animate-pulse space-y-4 w-full max-w-4xl">
          <div className="h-8 bg-gray-200 rounded w-64 mb-4"></div>
          <div className="h-64 bg-gray-200 rounded mb-4"></div>
          <div className="h-96 bg-gray-200 rounded"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full min-w-0 flex flex-col space-y-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h3 className="text-3xl font-bold text-gray-800 flex items-center">
          <Package className="mr-2 h-6 w-6 text-blue-600" />
          Quản lý sản phẩm
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <ExportDropdownButton
            label="Xuất thực đơn / In"
            title="DANH MỤC SẢN PHẨM & THỰC ĐƠN QUÁN"
            subtitle={`Tổng cộng: ${products.length} sản phẩm`}
            filename="Danh_Muc_San_Pham_H2MilkTea"
            columns={exportColumns}
            data={products}
            summaryRows={[
              { label: 'Tổng số sản phẩm', value: `${products.length} món` },
              {
                label: 'Số nhóm danh mục',
                value: `${categoriesList.length} danh mục`,
              },
            ]}
          />

          <Button
            type="button"
            variant="outline"
            onClick={() => setIsDuplicateCheckerOpen(true)}
            className="flex items-center gap-1.5 border-amber-300 text-amber-800 hover:bg-amber-50 font-semibold relative"
          >
            <CopyCheck className="h-4 w-4 text-amber-600" />
            <span>Kiểm tra trùng lặp</span>
            {duplicateCountBadge > 0 && (
              <span className="ml-1 px-1.5 py-0.5 text-[10px] font-black rounded-full bg-red-600 text-white">
                {duplicateCountBadge}
              </span>
            )}
          </Button>

          {isAiSuiteEnabled && (
            <Button
              onClick={() => {
                if (!isAdmin && !isManager) {
                  toast.error('Bạn không có quyền thực hiện chức năng này!');
                  return;
                }
                setIsAIModalOpen(true);
              }}
              className="flex items-center gap-1.5 bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white shadow-sm font-semibold"
            >
              <Sparkles className="h-4 w-4 text-yellow-300 animate-pulse" />
              Thêm bằng AI ✨
            </Button>
          )}

          <Dialog
            open={isDialogOpen}
            onOpenChange={(isOpen) => {
              if (!isOpen) resetForm();
              setIsDialogOpen(isOpen);
            }}
          >
            <DialogTrigger asChild>
              <Button
                className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700"
                onClick={handleAddNew}
              >
                <Plus className="h-4 w-4" />
                Thêm sản phẩm
              </Button>
            </DialogTrigger>
            <DialogContent className="w-screen h-screen max-w-none max-h-none m-0 p-0 rounded-none border-0 flex flex-col">
              <DialogHeader className="flex-shrink-0 px-4 sm:px-6 py-4 border-b border-gray-200 bg-white shadow-sm">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Package className="h-5 w-5 sm:h-6 sm:w-6 text-blue-600" />
                    <div>
                      <DialogTitle className="text-lg sm:text-xl md:text-2xl font-semibold text-gray-900">
                        {editingProduct ? 'Cập nhật thông tin sản phẩm' : 'Thêm sản phẩm mới'}
                      </DialogTitle>
                    </div>
                  </div>
                </div>
              </DialogHeader>

              <div className="flex-1 overflow-hidden min-h-0">
                <ProductForm
                  product={editingProduct}
                  formData={formData}
                  onFormDataChange={setFormData}
                  onSubmit={handleSubmit}
                  onCancel={resetForm}
                  isAdmin={isAdmin}
                  isManager={isManager}
                  categories={categoriesList}
                  generateProductId={generateProductId}
                />
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Stats */}
      <ProductStats products={products} />

      {/* Data Table */}
      <Card className="min-w-0 overflow-hidden">
        <CardHeader>
          <CardTitle>Danh sách sản phẩm</CardTitle>
          <CardDescription>Quản lý tất cả sản phẩm trong hệ thống của bạn.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={columns}
            data={products}
            categories={categoriesList}
            units={unitsList}
            onAddNew={handleAddNew}
            onImportExcel={handleImportExcel}
            isAdmin={isAdmin}
            isManager={isManager}
            onOpenAIModal={
              isAiSuiteEnabled
                ? () => {
                    if (!isAdmin && !isManager) {
                      toast.error('Bạn không có quyền thực hiện chức năng này!');
                      return;
                    }
                    setIsAIModalOpen(true);
                  }
                : undefined
            }
            onOpenDuplicateChecker={() => setIsDuplicateCheckerOpen(true)}
            duplicateCount={duplicateCountBadge}
          />
        </CardContent>
      </Card>

      <ImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onConfirm={handleImportConfirm}
      />

      {/* View Product Dialog */}
      <Dialog open={isViewDialogOpen} onOpenChange={setIsViewDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Eye className="h-5 w-5 text-blue-600" />
              Chi tiết sản phẩm
            </DialogTitle>
          </DialogHeader>
          {viewingProduct && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div>
                    <label className="text-sm font-medium text-gray-500">Mã sản phẩm</label>
                    <p className="font-mono font-semibold text-blue-600">{viewingProduct.IDSP}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-500">Tên sản phẩm</label>
                    <p className="font-medium">{viewingProduct['Tên sản phẩm']}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-500">Loại sản phẩm</label>
                    <p>{viewingProduct['Loại sản phẩm'] || 'Chưa phân loại'}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-500">Đơn vị tính</label>
                    <p>{viewingProduct['Đơn vị tính']}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-500">Trạng thái</label>
                    <p
                      className={`inline-block px-2 py-1 rounded text-xs font-medium ${
                        viewingProduct['Trạng thái'] === 'Hoạt động'
                          ? 'bg-green-100 text-green-800'
                          : viewingProduct['Trạng thái'] === 'Hết hàng'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-gray-100 text-gray-800'
                      }`}
                    >
                      {viewingProduct['Trạng thái']}
                    </p>
                  </div>
                </div>
                <div className="space-y-4">
                  <div>
                    <label className="text-sm font-medium text-gray-500">Hình ảnh</label>
                    <div className="w-32 h-32 border rounded-lg overflow-hidden bg-gray-50 flex items-center justify-center">
                      {getSafeImageUrl(viewingProduct['Hình ảnh']) && !viewImageError ? (
                        <img
                          src={getSafeImageUrl(viewingProduct['Hình ảnh'])}
                          alt={viewingProduct['Tên sản phẩm']}
                          className="w-full h-full object-cover"
                          onError={() => setViewImageError(true)}
                        />
                      ) : (
                        <Package className="h-12 w-12 text-gray-300" />
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-500">Giá vốn</label>
                    <p className="font-medium text-orange-600">
                      {new Intl.NumberFormat('vi-VN', {
                        style: 'currency',
                        currency: 'VND',
                      }).format(viewingProduct['Giá vốn'])}
                    </p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-500">Đơn giá</label>
                    <p className="font-semibold text-green-600">
                      {new Intl.NumberFormat('vi-VN', {
                        style: 'currency',
                        currency: 'VND',
                      }).format(viewingProduct['Đơn giá'])}
                    </p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-500">Lợi nhuận</label>
                    <p className="font-medium text-blue-600">
                      {new Intl.NumberFormat('vi-VN', {
                        style: 'currency',
                        currency: 'VND',
                      }).format(viewingProduct['Đơn giá'] - viewingProduct['Giá vốn'])}
                    </p>
                  </div>
                </div>
              </div>
              {viewingProduct['Mô tả'] && (
                <div>
                  <label className="text-sm font-medium text-gray-500">Mô tả</label>
                  <p className="mt-1 text-gray-700 whitespace-pre-wrap">{viewingProduct['Mô tả']}</p>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-4 border-t">
                <Button variant="outline" onClick={() => setIsViewDialogOpen(false)}>
                  Đóng
                </Button>
                {(isAdmin || isManager) && (
                  <>
                    <Button variant="outline" onClick={() => handleCopy(viewingProduct)}>
                      <Copy className="h-4 w-4 mr-2" />
                      Sao chép
                    </Button>
                    <Button
                      onClick={() => {
                        setIsViewDialogOpen(false);
                        handleEdit(viewingProduct);
                      }}
                    >
                      Chỉnh sửa
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AIProductCreatorModal
        isOpen={isAIModalOpen}
        onClose={() => setIsAIModalOpen(false)}
        currentProducts={products}
        onAddProduct={addProduct}
        onAddMultipleProducts={addMultipleProducts}
        generateProductId={generateProductId}
      />

      <DuplicateProductCheckerModal
        isOpen={isDuplicateCheckerOpen}
        onClose={() => setIsDuplicateCheckerOpen(false)}
        products={products}
        onRemoveDuplicateIndices={removeDuplicateIndices}
      />
    </div>
  );
}
