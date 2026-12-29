// page.tsx
'use client';

import React, { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
    Settings, Plus, Eye, Calculator, Package,
    Beaker, ListChecks, AlertCircle, X, EyeOff, RotateCcw
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useProductMaterials } from './hooks/useProductMaterials';
import { useProductMaterialInventory } from './hooks/useProductMaterialInventory';
import { DataTable } from './components/DataTable';
import { ProductMaterialForm } from './components/ProductMaterialForm';
import { MaterialCalculator } from './components/MaterialCalculator';
import { ProductMaterialInventoryStats } from './components/ProductMaterialInventoryStats';
import { getColumns } from './utils/columns';
import type { ProductMaterial, ProductMaterialFormData } from './types/productMaterial';
import { INITIAL_PRODUCT_MATERIAL_FORM_DATA } from './utils/constants';
import authUtils from '@/utils/authUtils';
import toast from 'react-hot-toast';
import { toast as sonnerToast } from 'sonner';
import { useFeatureFlags } from '@/lib/settings/useFeatureFlags';
import { filterUnconfiguredBomProducts, normalizeBomExemptIds } from '@/lib/inventory/bomExemption';
import { formatNumber } from './utils/formatters';

export default function ProductMaterialConfigPage() {
    const router = useRouter();
    const {
        productMaterials,
        products,
        materials,
        addProductMaterial,
        updateProductMaterial,
        deleteProductMaterial,
        generateConfigId,
        loading
    } = useProductMaterials();

    const { inventoryStats, loading: inventoryLoading, refreshStats } = useProductMaterialInventory();
    const {
        config: featureConfig,
        updateConfig: updateFeatureConfig,
        isSaving: isSavingExemptions,
    } = useFeatureFlags();

    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);
    const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);
    const [showExemptList, setShowExemptList] = useState(false);
    const [editingConfig, setEditingConfig] = useState<ProductMaterial | null>(null);
    const [viewingConfig, setViewingConfig] = useState<ProductMaterial | null>(null);
    const [selectedProduct, setSelectedProduct] = useState<string>('ALL');

    const [formData, setFormData] = useState<ProductMaterialFormData>(INITIAL_PRODUCT_MATERIAL_FORM_DATA);
    const [isAdmin, setIsAdmin] = useState(false);
    const [isManager, setIsManager] = useState(false);

    // Check user permissions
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
        setFormData(INITIAL_PRODUCT_MATERIAL_FORM_DATA);
        setEditingConfig(null);
        setIsDialogOpen(false);
    };

    const handleAddNew = () => {
        if (!isAdmin && !isManager) {
            toast.error('Bạn không có quyền thực hiện chức năng này!');
            return;
        }
        setEditingConfig(null);
        const newFormData = {
            ...INITIAL_PRODUCT_MATERIAL_FORM_DATA,
            IDCauHinh: generateConfigId()
        };
        setFormData(newFormData);
        setIsDialogOpen(true);
    };

const handleSubmit = async (data: ProductMaterialFormData) => {
  try {
    if (editingConfig) {
      await updateProductMaterial(editingConfig.IDCauHinh, data);
    } else {
      await addProductMaterial(data);
    }
    // Refresh inventory stats after changes
    refreshStats();
    // Chỉ reset form sau khi thành công
    resetForm();
  } catch (error) {
    // Error đã được handle trong hook, không cần làm gì thêm
    console.error('Submit error:', error);
  }
};

    const handleEdit = (config: ProductMaterial) => {
        if (!isAdmin && !isManager) {
            toast.error('Bạn không có quyền thực hiện chức năng này!');
            return;
        }

        setEditingConfig(config);
        setFormData({
            IDCauHinh: config.IDCauHinh,
            IDSP: config.IDSP,
            IDNguyenLieu: config.IDNguyenLieu,
            'Số lượng cần': config['Số lượng cần'],
            'Đơn vị sử dụng': config['Đơn vị sử dụng'],
            'Ghi chú': config['Ghi chú'] || '',
            'Trạng thái': config['Trạng thái']
        });
        setIsDialogOpen(true);
    };

    const handleView = (config: ProductMaterial) => {
        setViewingConfig(config);
        setIsViewDialogOpen(true);
    };

    const handleDelete = (config: ProductMaterial) => {
        if (!isAdmin && !isManager) {
            toast.error('Bạn không có quyền xóa cấu hình!');
            return;
        }
        deleteProductMaterial(config.IDCauHinh);
        // Refresh inventory stats after deletion
        refreshStats();
    };

    const columns = useMemo(
        () => getColumns({
            onEdit: handleEdit,
            onDelete: handleDelete,
            onView: handleView,
            isAdmin,
            isManager
        }),
        [handleEdit, handleDelete, handleView, isAdmin, isManager]
    );

    // Filter data based on selected product
  const filteredData = useMemo(() => {
  if (selectedProduct === 'ALL') return productMaterials;
  return productMaterials.filter(config => config.IDSP === selectedProduct);
}, [productMaterials, selectedProduct]);

    const productOptions = useMemo(() =>
        products.map(p => ({ label: p['Tên sản phẩm'], value: p.IDSP })),
        [products]
    );

    const bomExemptIds = useMemo(
        () => normalizeBomExemptIds(featureConfig?.bomExemptProductIds),
        [featureConfig?.bomExemptProductIds]
    );

    // Danh sách các món trong thực đơn (DMHH) chưa được cấu hình công thức nguyên liệu (CAUHINH)
    // và chưa được đánh dấu miễn cảnh báo BOM (không phải đồ pha chế)
    const unconfiguredProducts = useMemo(
        () => filterUnconfiguredBomProducts(products as any[], productMaterials as any[], bomExemptIds),
        [products, productMaterials, bomExemptIds]
    );

    // Danh sách các món không phải đồ pha chế đã được tắt cảnh báo BOM
    const exemptProducts = useMemo(() => {
        const configuredIds = new Set(productMaterials.map((pm) => String(pm.IDSP || '').trim()));
        const exemptSet = new Set(bomExemptIds);
        return products.filter((p) => {
            const id = String(p.IDSP || '').trim();
            return id && exemptSet.has(id) && !configuredIds.has(id);
        });
    }, [products, productMaterials, bomExemptIds]);

    const handleSaveBomExemptions = async (nextIds: string[], successMessage: string) => {
        if (!isAdmin && !isManager) {
            sonnerToast.error('Chỉ Quản trị viên hoặc Quản lý mới có quyền thay đổi cảnh báo BOM.');
            return;
        }
        const normalizedNext = normalizeBomExemptIds(nextIds);
        const result = await updateFeatureConfig({
            ...featureConfig,
            bomExemptProductIds: normalizedNext,
        });
        if (result.success) {
            sonnerToast.success(successMessage);
        } else {
            sonnerToast.error(result.error || 'Không thể lưu danh sách miễn cảnh báo BOM.');
        }
    };

    const handleExemptSingleProduct = (prod: any) => {
        const id = String(prod?.IDSP || '').trim();
        if (!id) return;
        handleSaveBomExemptions(
            [...bomExemptIds, id],
            `Đã tắt cảnh báo BOM cho "${prod['Tên sản phẩm'] || id}"`
        );
    };

    const handleExemptAllUnconfigured = () => {
        if (unconfiguredProducts.length === 0) return;
        const allIds = unconfiguredProducts.map((p) => String(p.IDSP || '').trim()).filter(Boolean);
        handleSaveBomExemptions(
            [...bomExemptIds, ...allIds],
            `Đã tắt cảnh báo BOM cho ${allIds.length} món không phải đồ pha chế`
        );
    };

    const handleRestoreSingleProduct = (prod: any) => {
        const id = String(prod?.IDSP || '').trim();
        if (!id) return;
        handleSaveBomExemptions(
            bomExemptIds.filter((item) => item !== id),
            `Đã bật lại cảnh báo BOM cho "${prod['Tên sản phẩm'] || id}"`
        );
    };

    const handleRestoreAllExempt = () => {
        if (exemptProducts.length === 0) return;
        handleSaveBomExemptions([], 'Đã bật lại cảnh báo BOM cho tất cả các món đã ẩn');
        setShowExemptList(false);
    };

    // Tính toán Giá vốn định mức (COGS) & Tỷ suất Lợi nhuận gộp (%) của từng sản phẩm theo BOM (Chuẩn ERP)
    const productCogsAnalytics = useMemo(() => {
        const materialMap = new Map<string, any>();
        materials.forEach((m: any) => {
            if (m?.IDNguyenLieu) materialMap.set(String(m.IDNguyenLieu).trim(), m);
        });

        const items = products
            .map((prod: any) => {
                const idsp = String(prod?.IDSP || '').trim();
                const configs = productMaterials.filter(
                    (pm) => String(pm.IDSP || '').trim() === idsp && pm['Trạng thái'] !== 'Ngừng hoạt động'
                );
                if (configs.length === 0) return null;

                const sellingPrice = Number(prod['Đơn giá']) || 0;
                let cogs = 0;

                configs.forEach((cfg: any) => {
                    const mat = materialMap.get(String(cfg.IDNguyenLieu || '').trim());
                    const unitCost = Number(mat?.['Giá nhập'] ?? mat?.['Đơn giá'] ?? cfg['Giá vốn'] ?? 0) || 0;
                    if (unitCost <= 0) return;

                    const convertedQty = Number(cfg['Số lượng quy đổi']) || 0;
                    const rawNeeded = Number(cfg['Số lượng cần']) || 0;
                    const useUnit = String(cfg['Đơn vị sử dụng'] || '').toLowerCase().trim();
                    const stockUnit = String(mat?.['Đơn vị tính'] || '').toLowerCase().trim();

                    let factor = convertedQty > 0 ? convertedQty : rawNeeded;
                    // Nếu chưa có Số lượng quy đổi mà đơn vị dùng là g/ml trong khi kho là kg/lít -> chia 1000
                    if (convertedQty <= 0 && rawNeeded > 0) {
                        const isSmallUnit = ['g', 'gram', 'gam', 'ml'].includes(useUnit);
                        const isLargeUnit = ['kg', 'kilogram', 'l', 'lít', 'lit', 'hộp', 'chai', 'gói', 'bao'].some((u) =>
                            stockUnit.includes(u)
                        );
                        if (isSmallUnit && isLargeUnit && rawNeeded >= 1) {
                            factor = rawNeeded / 1000;
                        }
                    }

                    cogs += factor * unitCost;
                });

                const roundedCogs = Math.round(cogs);
                const grossProfit = Math.max(0, sellingPrice - roundedCogs);
                const marginPercent = sellingPrice > 0 ? Math.round((grossProfit / sellingPrice) * 1000) / 10 : 0;

                return {
                    idsp,
                    name: String(prod['Tên sản phẩm'] || idsp),
                    category: String(prod['Loại sản phẩm'] || ''),
                    sellingPrice,
                    cogs: roundedCogs,
                    grossProfit,
                    marginPercent,
                    ingredientCount: configs.length,
                };
            })
            .filter(Boolean) as Array<{
            idsp: string;
            name: string;
            category: string;
            sellingPrice: number;
            cogs: number;
            grossProfit: number;
            marginPercent: number;
            ingredientCount: number;
        }>;

        const count = items.length;
        const avgCogs = count > 0 ? Math.round(items.reduce((s, i) => s + i.cogs, 0) / count) : 0;
        const avgProfit = count > 0 ? Math.round(items.reduce((s, i) => s + i.grossProfit, 0) / count) : 0;
        const avgMargin =
            count > 0 ? Math.round((items.reduce((s, i) => s + i.marginPercent, 0) / count) * 10) / 10 : 0;

        return {
            items,
            avgCogs,
            avgProfit,
            avgMargin,
        };
    }, [products, materials, productMaterials]);

    React.useEffect(() => {
        if (!loading && products.length > 0) {
            try {
                localStorage.setItem('h2_unconfigured_bom_count', String(unconfiguredProducts.length));
                window.dispatchEvent(new Event('h2_feature_state_updated'));
            } catch {}
        }
    }, [loading, products.length, unconfiguredProducts.length]);

    const handleQuickConfigureProduct = (product: any) => {
        if (!isAdmin && !isManager) {
            toast.error('Bạn không có quyền thực hiện chức năng này!');
            return;
        }
        setEditingConfig(null);
        setFormData({
            ...INITIAL_PRODUCT_MATERIAL_FORM_DATA,
            IDCauHinh: generateConfigId(),
            IDSP: product.IDSP,
            'Tên sản phẩm': product['Tên sản phẩm'] || '',
        });
        setIsDialogOpen(true);
    };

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
        <div className="h-full flex flex-col space-y-6">
            {/* Header */}
            <div className="flex justify-between items-center">
                <h3 className="text-3xl font-bold text-gray-800 flex items-center">
                    <Settings className="mr-2 h-6 w-6 text-purple-600" />
                    Cấu hình nguyên vật liệu sản phẩm
                </h3>
                <div className="flex items-center gap-2">
                    <Button
                        onClick={() => setIsCalculatorOpen(true)}
                        variant="outline"
                        className="flex items-center gap-2"
                    >
                        <Calculator className="h-4 w-4" />
                        Máy tính định mức
                    </Button>

                    <Dialog
                        open={isDialogOpen}
                        onOpenChange={(isOpen) => {
                            if (!isOpen) resetForm();
                            setIsDialogOpen(isOpen);
                        }}
                    >
                        <DialogTrigger asChild>
                            <Button
                                className="flex items-center gap-2 bg-purple-600 hover:bg-purple-700"
                                onClick={handleAddNew}
                            >
                                <Plus className="h-4 w-4" />
                                Thêm cấu hình
                            </Button>
                        </DialogTrigger>
                        <DialogContent className="w-screen h-screen max-w-none max-h-none m-0 p-0 rounded-none border-0 flex flex-col">
                            <DialogHeader className="flex-shrink-0 px-4 sm:px-6 py-4 border-b border-gray-200 bg-white shadow-sm">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                        <Settings className="h-5 w-5 sm:h-6 sm:w-6 text-purple-600" />
                                        <div>
                                            <DialogTitle className="text-lg sm:text-xl md:text-2xl font-semibold text-gray-900">
                                                {editingConfig ? 'Cập nhật cấu hình nguyên vật liệu' : 'Thêm cấu hình mới'}
                                            </DialogTitle>
                                        </div>
                                    </div>
                                </div>
                            </DialogHeader>

                            <div className="flex-1 overflow-hidden min-h-0">
                                <ProductMaterialForm
                                    config={editingConfig}
                                    formData={formData}
                                    onFormDataChange={setFormData}
                                    onSubmit={handleSubmit}
                                    onCancel={resetForm}
                                    isAdmin={isAdmin}
                                    isManager={isManager}
                                    products={products}
                                    materials={materials}
                                    generateConfigId={generateConfigId}
                                />
                            </div>
                        </DialogContent>
                    </Dialog>
                </div>
            </div>

       
            {/* Cảnh báo chấm đỏ các món trong thực đơn chưa cấu hình công thức BOM */}
            {unconfiguredProducts.length > 0 && (
                <div className="bg-red-50/80 border border-red-200 rounded-xl p-4 space-y-3 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                            <span className="relative flex h-3 w-3">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-3 w-3 bg-red-600"></span>
                            </span>
                            <h4 className="font-bold text-red-900 text-sm sm:text-base">
                                Phát hiện {unconfiguredProducts.length}/{products.length} món trong thực đơn chưa cấu hình công thức pha chế (BOM)
                            </h4>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs text-red-700 font-medium hidden sm:inline">
                                Bấm tên món để thêm BOM hoặc bấm ✕ nếu không phải đồ pha chế
                            </span>
                            {(isAdmin || isManager) && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={isSavingExemptions}
                                    onClick={handleExemptAllUnconfigured}
                                    className="h-7 px-2.5 text-xs font-semibold border-red-300 bg-white text-red-800 hover:bg-red-100 hover:text-red-900"
                                >
                                    <EyeOff className="h-3.5 w-3.5 mr-1.5" />
                                    Bỏ qua tất cả {unconfiguredProducts.length} món (Không cần BOM)
                                </Button>
                            )}
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto pt-1">
                        {unconfiguredProducts.map((prod) => (
                            <div
                                key={prod.IDSP}
                                className="inline-flex items-center rounded-lg bg-white border border-red-200 shadow-2xs overflow-hidden"
                            >
                                <button
                                    type="button"
                                    onClick={() => handleQuickConfigureProduct(prod)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-gray-800 hover:bg-red-50 transition-colors"
                                    title="Bấm để cấu hình công thức BOM cho món này"
                                >
                                    <span className="h-2 w-2 rounded-full bg-red-500 shrink-0" />
                                    <span>{prod['Tên sản phẩm']}</span>
                                    <span className="text-[10px] text-gray-400">({prod.IDSP})</span>
                                </button>
                                {(isAdmin || isManager) && (
                                    <button
                                        type="button"
                                        disabled={isSavingExemptions}
                                        onClick={() => handleExemptSingleProduct(prod)}
                                        className="px-1.5 py-1 text-gray-400 hover:text-red-700 hover:bg-red-100 border-l border-red-100 transition-colors"
                                        title="Không phải món pha chế — tắt cảnh báo BOM cho món này"
                                        aria-label={`Tắt cảnh báo BOM cho ${prod['Tên sản phẩm']}`}
                                    >
                                        <X className="h-3.5 w-3.5" />
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Thanh gọn hiển thị các món không phải đồ pha chế đã tắt cảnh báo BOM */}
            {exemptProducts.length > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-700 font-medium">
                            <EyeOff className="h-4 w-4 text-slate-500 shrink-0" />
                            <span>
                                Đã tắt cảnh báo BOM cho <strong>{exemptProducts.length}</strong> món không phải đồ pha chế
                            </span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setShowExemptList((prev) => !prev)}
                                className="h-7 px-2.5 text-xs text-slate-700 hover:bg-slate-200/70"
                            >
                                {showExemptList ? 'Thu gọn' : 'Xem / Khôi phục'}
                            </Button>
                            {showExemptList && (isAdmin || isManager) && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={isSavingExemptions}
                                    onClick={handleRestoreAllExempt}
                                    className="h-7 px-2.5 text-xs text-slate-700 border-slate-300 bg-white hover:bg-slate-100"
                                >
                                    <RotateCcw className="h-3 w-3 mr-1" />
                                    Bật lại tất cả
                                </Button>
                            )}
                        </div>
                    </div>
                    {showExemptList && (
                        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-200/80 max-h-32 overflow-y-auto">
                            {exemptProducts.map((prod) => (
                                <span
                                    key={prod.IDSP}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-white border border-slate-200 text-slate-700"
                                >
                                    <span>{prod['Tên sản phẩm']}</span>
                                    <span className="text-[10px] text-slate-400">({prod.IDSP})</span>
                                    {(isAdmin || isManager) && (
                                        <button
                                            type="button"
                                            disabled={isSavingExemptions}
                                            onClick={() => handleRestoreSingleProduct(prod)}
                                            className="ml-0.5 text-slate-400 hover:text-indigo-600 transition-colors"
                                            title="Bật lại cảnh báo BOM cho món này"
                                            aria-label={`Bật lại cảnh báo BOM cho ${prod['Tên sản phẩm']}`}
                                        >
                                            <RotateCcw className="h-3 w-3" />
                                        </button>
                                    )}
                                </span>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Inventory Stats */}
            <ProductMaterialInventoryStats stats={inventoryStats} loading={inventoryLoading} />

            {/* Bảng Phân tích Giá vốn định mức (COGS) & Lợi nhuận gộp theo Công thức BOM (Chuẩn ERP) */}
            {productCogsAnalytics.items.length > 0 && (
                <Card className="border-indigo-200 bg-gradient-to-r from-indigo-50/60 via-white to-emerald-50/50 shadow-xs">
                    <CardHeader className="pb-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <CardTitle className="text-base sm:text-lg text-indigo-950 flex items-center gap-2">
                                    <Calculator className="h-5 w-5 text-indigo-600" />
                                    Phân Tích Giá Vốn Định Mức (COGS) &amp; Lợi Nhuận Gộp Thực Đơn (ERP Costing)
                                </CardTitle>
                                <CardDescription className="text-xs mt-0.5">
                                    Tự động tính giá vốn 1 ly từ định lượng nguyên liệu BOM × Giá nhập kho hiện hành ({productCogsAnalytics.items.length} món đã có công thức)
                                </CardDescription>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                                <div className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 shadow-2xs">
                                    <span className="text-slate-500">Giá vốn TB/ly: </span>
                                    <strong className="text-amber-700">{formatNumber(productCogsAnalytics.avgCogs)}đ</strong>
                                </div>
                                <div className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 shadow-2xs">
                                    <span className="text-slate-500">Lãi gộp TB/ly: </span>
                                    <strong className="text-emerald-700">+{formatNumber(productCogsAnalytics.avgProfit)}đ</strong>
                                </div>
                                <div className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold shadow-2xs">
                                    Tỷ suất lãi gộp TB: {productCogsAnalytics.avgMargin}%
                                </div>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 max-h-56 overflow-y-auto pr-1">
                            {(selectedProduct === 'ALL'
                                ? productCogsAnalytics.items
                                : productCogsAnalytics.items.filter((i) => i.idsp === selectedProduct)
                            ).map((item) => (
                                <button
                                    key={item.idsp}
                                    type="button"
                                    onClick={() => setSelectedProduct(selectedProduct === item.idsp ? 'ALL' : item.idsp)}
                                    className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                                        selectedProduct === item.idsp
                                            ? 'border-indigo-500 bg-indigo-50/90 ring-1 ring-indigo-500'
                                            : 'border-slate-200 bg-white hover:border-indigo-300'
                                    }`}
                                    title="Bấm để lọc xem chi tiết công thức của món này"
                                >
                                    <div className="flex items-center justify-between gap-1">
                                        <span className="font-bold text-xs text-slate-900 truncate">{item.name}</span>
                                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 shrink-0">
                                            Lãi {item.marginPercent}%
                                        </span>
                                    </div>
                                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-600">
                                        <span>Bán: <strong>{formatNumber(item.sellingPrice)}đ</strong></span>
                                        <span>Vốn BOM: <strong className="text-amber-700">{formatNumber(item.cogs)}đ</strong></span>
                                    </div>
                                    <div className="mt-0.5 flex items-center justify-between text-[10.5px] text-emerald-700 font-semibold">
                                        <span>Lãi gộp: +{formatNumber(item.grossProfit)}đ/ly</span>
                                        <span className="text-slate-400">{item.ingredientCount} NVL</span>
                                    </div>
                                </button>
                            ))}
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* Data Table */}
            <Card>
                <CardHeader>
                    <CardTitle>Danh sách cấu hình nguyên vật liệu</CardTitle>
                    <CardDescription>
                        Quản lý định mức nguyên vật liệu cho từng sản phẩm.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <DataTable
                        columns={columns}
                        data={filteredData}
                        products={productOptions}
                        onAddNew={handleAddNew}
                        selectedProduct={selectedProduct}
                        onProductChange={setSelectedProduct}
                        isAdmin={isAdmin}
                        isManager={isManager}
                    />
                </CardContent>
            </Card>

            {/* Material Calculator Modal */}
            <MaterialCalculator
                isOpen={isCalculatorOpen}
                onClose={() => setIsCalculatorOpen(false)}
                products={products}
                materials={materials}
                productMaterials={productMaterials}
            />

            {/* View Config Dialog */}
            <Dialog open={isViewDialogOpen} onOpenChange={setIsViewDialogOpen}>
                <DialogContent className="max-w-4xl">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Eye className="h-5 w-5 text-purple-600" />
                            Chi tiết cấu hình nguyên vật liệu
                        </DialogTitle>
                    </DialogHeader>
                    {viewingConfig && (
                        <div className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-4">
                                    <div>
                                        <label className="text-sm font-medium text-gray-500">Mã cấu hình</label>
                                        <p className="font-mono font-semibold text-purple-600">{viewingConfig.IDCauHinh}</p>
                                    </div>
                                    <div>
                                        <label className="text-sm font-medium text-gray-500">Sản phẩm</label>
                                        <div className="flex items-center gap-2 mt-1">
                                            <Package className="h-4 w-4 text-blue-500" />
                                            <span className="font-medium">{viewingConfig['Tên sản phẩm']}</span>
                                        </div>
                                        <p className="text-xs text-gray-500">Mã: {viewingConfig.IDSP}</p>
                                    </div>
                                    <div>
                                        <label className="text-sm font-medium text-gray-500">Nguyên vật liệu</label>
                                        <div className="flex items-center gap-2 mt-1">
                                            <Beaker className="h-4 w-4 text-green-500" />
                                            <span className="font-medium">{viewingConfig['Tên nguyên liệu']}</span>
                                        </div>
                                        <p className="text-xs text-gray-500">Mã: {viewingConfig.IDNguyenLieu}</p>
                                    </div>
                                    <div>
                                        <label className="text-sm font-medium text-gray-500">Trạng thái</label>
                                        <div className="mt-1">
                                            <span className={`inline-block px-2 py-1 rounded text-xs font-medium ${viewingConfig['Trạng thái'] === 'Hoạt động'
                                                    ? 'bg-green-100 text-green-800'
                                                    : 'bg-gray-100 text-gray-800'
                                                }`}>
                                                {viewingConfig['Trạng thái']}
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-4">
                                    <div>
                                        <label className="text-sm font-medium text-gray-500">Số lượng cần</label>
                                        <p className="font-semibold text-lg text-blue-600">
                                            {formatNumber(viewingConfig['Số lượng cần'])} {viewingConfig['Đơn vị sử dụng']}
                                        </p>
                                    </div>
                                    <div>
                                        <label className="text-sm font-medium text-gray-500">Quy đổi ra đơn vị gốc</label>
                                        <p className="font-medium text-orange-600">
                                            {formatNumber(viewingConfig['Số lượng quy đổi'])} {viewingConfig['Đơn vị gốc']}
                                        </p>
                                        <p className="text-xs text-gray-500 mt-1">
                                            Hệ số: {formatNumber(viewingConfig['Hệ số quy đổi'])}
                                        </p>
                                    </div>
                                    <div>
                                        <label className="text-sm font-medium text-gray-500">Ngày tạo</label>
                                        <p>{new Date(viewingConfig['Ngày tạo']).toLocaleDateString('vi-VN')}</p>
                                    </div>
                                    <div>
                                        <label className="text-sm font-medium text-gray-500">Cập nhật lần cuối</label>
                                        <p>{new Date(viewingConfig['Ngày cập nhật']).toLocaleDateString('vi-VN')}</p>
                                    </div>
                                </div>
                            </div>

                            {/* Conversion Info */}
                            <div className="bg-blue-50 p-4 rounded-lg">
                                <div className="flex items-center gap-2 mb-3">
                                    <Calculator className="h-5 w-5 text-blue-600" />
                                    <h4 className="font-medium text-blue-800">Công thức tính toán</h4>
                                </div>
                                <div className="text-sm text-blue-700">
                                    <p className="mb-2">
                                        <strong>Để sản xuất 1 {viewingConfig['Tên sản phẩm']}:</strong>
                                    </p>
                                    <p className="font-mono bg-white p-2 rounded border">
                                        Cần {formatNumber(viewingConfig['Số lượng cần'])} {viewingConfig['Đơn vị sử dụng']}
                                        = {formatNumber(viewingConfig['Số lượng quy đổi'])} {viewingConfig['Đơn vị gốc']}
                                        của {viewingConfig['Tên nguyên liệu']}
                                    </p>
                                </div>
                            </div>

                            {viewingConfig['Ghi chú'] && (
                                <div>
                                    <label className="text-sm font-medium text-gray-500">Ghi chú</label>
                                    <p className="mt-1 text-gray-700 whitespace-pre-wrap">{viewingConfig['Ghi chú']}</p>
                                </div>
                            )}

                            <div className="flex justify-end gap-2 pt-4 border-t">
                                <Button
                                    variant="outline"
                                    onClick={() => setIsViewDialogOpen(false)}
                                >
                                    Đóng
                                </Button>
                                {(isAdmin || isManager) && (
                                    <Button
                                        onClick={() => {
                                            setIsViewDialogOpen(false);
                                            handleEdit(viewingConfig);
                                        }}
                                    >
                                        Chỉnh sửa
                                    </Button>
                                )}
                            </div>
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}