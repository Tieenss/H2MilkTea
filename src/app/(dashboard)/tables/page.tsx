'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { MapPin, Plus, Search, X, Layers, Compass, ArrowUpDown, LayoutGrid, List, Edit2, Trash2, Map as MapIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useTables } from './hooks/useTables';
import { TableStats } from './components/TableStats';
import { TableCard } from './components/TableCard';
import { TableForm } from './components/TableForm';
import { BulkQRCodeGenerator } from './components/BulkQRCodeGenerator';
import { BulkAddTablesDialog } from './components/BulkAddTablesDialog';
import { TableFloorPlanEditor } from './components/TableFloorPlanEditor';
import type { Table, TableFormData } from './types/table';
import {
  INITIAL_TABLE_FORM_DATA,
  TABLE_STATUS,
  DEFAULT_AREAS,
  AREA_DISPLAY_ORDER,
  TABLE_SORT_OPTIONS,
  detectTableArea,
  getAreaMeta,
  sortTables,
  groupTablesByArea,
  type TableSortMode
} from './utils/constants';
import authUtils from '@/utils/authUtils';
import { cn } from '@/lib/utils';
import toast from 'react-hot-toast';
import { useFeatureFlags } from '@/lib/settings/useFeatureFlags';

export default function TablePage() {
  const router = useRouter();
  const { isFeatureEnabled } = useFeatureFlags();
  const isQrOrderEnabled = isFeatureEnabled('module_qr_order');
  const {
    tables,
    floorPlanLayouts,
    addTable,
    bulkAddTables,
    updateTable,
    deleteTable,
    generateTableId,
    applySavedFloorPlan,
    loading
  } = useTables();

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<Table | null>(null);
  const [formData, setFormData] = useState<TableFormData>(INITIAL_TABLE_FORM_DATA);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isManager, setIsManager] = useState(false);
  
  // Filters & Sorting
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [capacityFilter, setCapacityFilter] = useState<string>('all');
  const [areaFilter, setAreaFilter] = useState<string>('Tất cả');
  const [sortMode, setSortMode] = useState<TableSortMode>('name-asc');
  const [viewMode, setViewMode] = useState<'map' | 'grid' | 'list'>('grid');

  // Bulk add states & initial config
  const [isBulkDialogOpen, setIsBulkDialogOpen] = useState(false);
  const [bulkInitialConfig, setBulkInitialConfig] = useState<{
    prefix?: string;
    from?: number;
    to?: number;
    area?: string;
    capacity?: number;
  }>({
    prefix: 'BAN',
    from: 1,
    to: 15,
    area: 'Phòng hát',
    capacity: 4
  });

  // Check user permissions
  useEffect(() => {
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

  // AI Assistant listener for Bulk Table Add command & pending queue
  useEffect(() => {
    const handleOpenBulkEvent = (e: any) => {
      const config = e?.detail || {};
      setBulkInitialConfig(prev => ({
        ...prev,
        ...config
      }));
      setIsBulkDialogOpen(true);
    };

    // Check localStorage for pending bulk add from AI
    try {
      const pending = localStorage.getItem('h2_pending_bulk_add_tables');
      if (pending) {
        localStorage.removeItem('h2_pending_bulk_add_tables');
        const parsed = JSON.parse(pending);
        setBulkInitialConfig(prev => ({
          ...prev,
          ...parsed
        }));
        setIsBulkDialogOpen(true);
      }
    } catch {}

    window.addEventListener('h2_open_bulk_add_tables', handleOpenBulkEvent as EventListener);
    return () => {
      window.removeEventListener('h2_open_bulk_add_tables', handleOpenBulkEvent as EventListener);
    };
  }, []);

  const resetForm = () => {
    setFormData(INITIAL_TABLE_FORM_DATA);
    setEditingTable(null);
    setIsDialogOpen(false);
  };

  const handleAddNew = () => {
    if (!isAdmin && !isManager) {
      toast.error('Bạn không có quyền thực hiện chức năng này!');
      return;
    }
    setEditingTable(null);
    const newFormData: TableFormData = {
      ...INITIAL_TABLE_FORM_DATA,
      IDBAN: generateTableId(),
      'Khu vực': areaFilter !== 'Tất cả' ? areaFilter : 'Quầy'
    };
    setFormData(newFormData);
    setIsDialogOpen(true);
  };

  const handleSubmit = async (data: TableFormData) => {
    try {
      if (editingTable) {
        await updateTable(editingTable.IDBAN, data);
      } else {
        await addTable(data);
      }
      resetForm();
    } catch (error) {
      console.error('Submit error:', error);
    }
  };

  const handleEdit = (table: Table) => {
    if (!isAdmin && !isManager) {
      toast.error('Bạn không có quyền thực hiện chức năng này!');
      return;
    }

    setEditingTable(table);
    setFormData({
      IDBAN: table.IDBAN || '',
      'Tên bàn': table['Tên bàn'] || '',
      'Sức chứa tối đa': table['Sức chứa tối đa'] || 4,
      'Trạng thái': table['Trạng thái'] || 'Trống',
      'Khu vực': table['Khu vực'] || detectTableArea(table['Tên bàn']) || 'Quầy'
    });
    setIsDialogOpen(true);
  };

  const handleDelete = (table: Table) => {
    if (!isAdmin && !isManager) {
      toast.error('Bạn không có quyền xóa bàn!');
      return;
    }

    deleteTable(table.IDBAN);
  };

  const isTableOccupied = (table: Table): boolean => {
    const status = (table['Trạng thái'] || '').trim();
    return status === 'Đang sử dụng' || status === 'Có khách';
  };

  // Filter and sort tables with Area, Status, Capacity & SortMode
  const filteredTables = useMemo(() => {
    const filtered = tables.filter(table => {
      const matchesSearch = 
        table.IDBAN.toLowerCase().includes(searchTerm.toLowerCase()) ||
        table['Tên bàn'].toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchesStatus = statusFilter === 'all' 
        ? true 
        : (statusFilter === 'Đang hoạt động' 
            ? (table['Trạng thái'] === 'Đang hoạt động' || table['Trạng thái'] === 'Trống' || table['Trạng thái'] === 'Có khách')
            : table['Trạng thái'] === statusFilter);

      const tableArea = detectTableArea(table['Tên bàn'], table['Khu vực']);
      const matchesArea = areaFilter === 'Tất cả' || tableArea === areaFilter;
      
      const matchesCapacity = (() => {
        switch (capacityFilter) {
          case 'small': return table['Sức chứa tối đa'] <= 4;
          case 'medium': return table['Sức chứa tối đa'] > 4 && table['Sức chứa tối đa'] <= 8;
          case 'large': return table['Sức chứa tối đa'] > 8;
          default: return true;
        }
      })();

      return matchesSearch && matchesStatus && matchesArea && matchesCapacity;
    });

    return sortTables(filtered, sortMode, isTableOccupied);
  }, [tables, searchTerm, statusFilter, areaFilter, capacityFilter, sortMode]);

  // Chia nhóm theo Khu vực khi chọn "Tất cả"
  const areaGroups = useMemo(() => {
    return groupTablesByArea(filteredTables, sortMode, isTableOccupied, false);
  }, [filteredTables, sortMode]);

  const emptyAreaNames = useMemo(() => {
    if (areaFilter !== 'Tất cả') return [];
    const populated = new Set(areaGroups.map((g) => g.area));
    return AREA_DISPLAY_ORDER.filter((a) => !populated.has(a));
  }, [areaFilter, areaGroups]);

  const availableAreaTabs = useMemo(() => {
    const areaCounts = new Map<string, number>();
    for (const t of tables) {
      const area = detectTableArea(t['Tên bàn'], t['Khu vực']);
      areaCounts.set(area, (areaCounts.get(area) || 0) + 1);
    }
    const ordered: string[] = [];
    for (const known of AREA_DISPLAY_ORDER) {
      if ((areaCounts.get(known) || 0) > 0) ordered.push(known);
    }
    for (const extra of areaCounts.keys()) {
      if (!ordered.includes(extra)) ordered.push(extra);
    }
    if (ordered.length === 0) {
      return DEFAULT_AREAS;
    }
    return ['Tất cả', ...ordered];
  }, [tables]);

  const activeMapArea = useMemo(() => {
    if (areaFilter !== 'Tất cả') return areaFilter;
    return availableAreaTabs.find((a) => a !== 'Tất cả') || 'Tầng 1';
  }, [areaFilter, availableAreaTabs]);

  const activeMapAreaTables = useMemo(
    () =>
      tables.filter(
        (t) => detectTableArea(t['Tên bàn'], t['Khu vực']) === activeMapArea
      ),
    [tables, activeMapArea]
  );

  const handleSelectViewMode = (mode: 'map' | 'grid' | 'list') => {
    setViewMode(mode);
    if (mode === 'map' && areaFilter === 'Tất cả') {
      const firstArea = availableAreaTabs.find((a) => a !== 'Tất cả');
      if (firstArea) {
        setAreaFilter(firstArea);
      }
    }
  };

  // Group tables by status for summary bar
  const tablesByStatus = useMemo(() => {
    const grouped = {
      'Đang hoạt động': [] as Table[],
      'Bảo trì': [] as Table[]
    };

    filteredTables.forEach(table => {
      const status = table['Trạng thái'];
      if (status === 'Bảo trì' || status === 'Ngưng sử dụng') {
        grouped['Bảo trì'].push(table);
      } else {
        grouped['Đang hoạt động'].push(table);
      }
    });

    return grouped;
  }, [filteredTables]);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="animate-pulse space-y-4 w-full max-w-6xl">
          <div className="h-8 bg-gray-200 rounded w-64 mb-4"></div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-32 bg-gray-200 rounded"></div>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="h-48 bg-gray-200 rounded"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h3 className="text-3xl font-bold text-gray-800 dark:text-slate-100 flex items-center">
          <MapPin className="mr-2 h-6 w-6 text-blue-600" />
          Quản lý bàn
        </h3>
        
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="hidden md:flex items-center gap-2">
            {isQrOrderEnabled && <BulkQRCodeGenerator tables={tables} />}

            {(isAdmin || isManager) && (
              <Button
                variant="outline"
                onClick={() => setIsBulkDialogOpen(true)}
                className="flex items-center gap-2 border-indigo-200 text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300 font-semibold"
              >
                <Layers className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                ⚡ Tạo bàn nhanh
              </Button>
            )}
          </div>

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
                Thêm bàn
              </Button>
            </DialogTrigger>
            <DialogContent className="w-screen h-screen max-w-none max-h-none m-0 p-0 rounded-none border-0 flex flex-col">
              <DialogHeader className="flex-shrink-0 px-6 py-4 border-b border-gray-200 bg-white shadow-sm">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <MapPin className="h-6 w-6 text-blue-600" />
                    <div>
                      <DialogTitle className="text-xl md:text-2xl font-semibold text-gray-900">
                        {editingTable ? 'Cập nhật thông tin bàn' : 'Thêm bàn mới'}
                      </DialogTitle>
                      <DialogDescription className="text-sm text-gray-500">
                        {editingTable ? 'Chỉnh sửa thông tin bàn' : 'Tạo bàn mới cho nhà hàng'}
                      </DialogDescription>
                    </div>
                  </div>
                </div>
              </DialogHeader>

              <div className="flex-1 overflow-hidden min-h-0">
                <TableForm
                  table={editingTable}
                  formData={formData}
                  onFormDataChange={setFormData}
                  onSubmit={handleSubmit}
                  onCancel={resetForm}
                  isAdmin={isAdmin}
                  isManager={isManager}
                  generateTableId={generateTableId}
                />
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Stats: PC/Tablet hiện 4 thẻ đầy đủ; Mobile hiện 1 dòng tóm tắt gọn */}
      <div className="hidden md:block">
        <TableStats tables={tables} />
      </div>
      <div className="md:hidden flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs tabular-nums">
        <span className="font-semibold text-gray-800 dark:text-slate-100">
          Tổng: {tables.length} bàn
        </span>
        <div className="flex items-center gap-3 text-gray-600 dark:text-slate-300">
          <span className="text-emerald-700 dark:text-emerald-400 font-medium">
            Hoạt động: {tablesByStatus['Đang hoạt động'].length}
          </span>
          <span className="text-rose-600 dark:text-rose-400 font-medium">
            Bảo trì: {tablesByStatus['Bảo trì'].length}
          </span>
        </div>
      </div>

      {/* Area Filter Tabs (Khớp phong cách POS TableModal) */}
      <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-gray-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto shadow-2xs">
        <span className="text-xs font-bold text-gray-500 dark:text-slate-400 px-2 whitespace-nowrap flex items-center gap-1">
          <Compass className="h-3.5 w-3.5 text-indigo-500" />
          Khu vực:
        </span>
        {availableAreaTabs.map((area) => {
          const isSelected = areaFilter === area;
          const count = area === 'Tất cả'
            ? tables.length
            : tables.filter(t => detectTableArea(t['Tên bàn'], t['Khu vực']) === area).length;
          const meta = area !== 'Tất cả' ? getAreaMeta(area) : null;
          return (
            <button
              key={area}
              type="button"
              onClick={() => setAreaFilter(area)}
              className={cn(
                "px-3 py-1.5 text-xs rounded-lg font-semibold whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer",
                isSelected
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "bg-gray-100 hover:bg-gray-200 text-gray-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              )}
            >
              <span>
                {meta ? `${meta.emoji} ` : ''}
                {area}
              </span>
              <span className={cn(
                "text-[10px] px-1.5 py-0.2 rounded-full tabular-nums",
                isSelected ? "bg-white/25 text-white" : "bg-black/5 dark:bg-white/10 text-gray-500 dark:text-slate-400"
              )}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search & Secondary Filters + Sort Selector */}
      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Bộ lọc, sắp xếp và tìm kiếm</CardTitle>
            <CardDescription className="hidden sm:block text-xs">
              Sắp xếp thứ tự bàn tự nhiên (A → Z / Z → A), lọc theo trạng thái, sức chứa hoặc đổi kiểu hiển thị
            </CardDescription>
          </div>
          <div className="inline-flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0">
            <button
              type="button"
              onClick={() => handleSelectViewMode('map')}
              className={`px-2 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                viewMode === 'map'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
              title="Thiết kế Sơ đồ mặt bằng kéo thả"
            >
              <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sơ đồ</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectViewMode('grid')}
              className={`px-2 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                viewMode === 'grid'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
              title="Xem dạng Lưới"
            >
              <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Lưới</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectViewMode('list')}
              className={`px-2 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
              title="Xem dạng Danh sách gọn"
            >
              <List className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Danh sách</span>
            </button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col lg:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Tìm kiếm theo tên bàn hoặc mã bàn..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 text-sm"
              />
              {searchTerm && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-1 top-1/2 transform -translate-y-1/2 h-6 w-6 p-0"
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>

            {/* Bộ chọn Sắp xếp A -> Z / Z -> A / Ưu tiên bàn có khách */}
            <Select value={sortMode} onValueChange={(v) => setSortMode(v as TableSortMode)}>
              <SelectTrigger className="w-full sm:w-[210px]">
                <div className="flex items-center gap-1.5">
                  <ArrowUpDown className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                  <SelectValue placeholder="Sắp xếp" />
                </div>
              </SelectTrigger>
              <SelectContent>
                {TABLE_SORT_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="Trạng thái" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả trạng thái</SelectItem>
                {TABLE_STATUS.map((status) => (
                  <SelectItem key={status.value} value={status.value}>
                    {status.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={capacityFilter} onValueChange={setCapacityFilter}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="Sức chứa" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả kích cỡ</SelectItem>
                <SelectItem value="small">Nhỏ (≤4 người)</SelectItem>
                <SelectItem value="medium">Vừa (5-8 người)</SelectItem>
                <SelectItem value="large">Lớn (hơn 8 người)</SelectItem>
              </SelectContent>
            </Select>

            {(searchTerm || statusFilter !== 'all' || capacityFilter !== 'all' || areaFilter !== 'Tất cả' || sortMode !== 'name-asc') && (
              <Button
                variant="outline"
                onClick={() => {
                  setSearchTerm('');
                  setStatusFilter('all');
                  setCapacityFilter('all');
                  setAreaFilter('Tất cả');
                  setSortMode('name-asc');
                }}
              >
                <X className="h-4 w-4 mr-2" />
                Đặt lại
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Chế độ Sơ đồ mặt bằng kéo thả hoặc Lưới/Danh sách */}
      {viewMode === 'map' ? (
        <TableFloorPlanEditor
          areaName={activeMapArea}
          areaTables={activeMapAreaTables}
          layout={floorPlanLayouts[activeMapArea] || null}
          canEdit={isAdmin || isManager}
          onSaved={applySavedFloorPlan}
        />
      ) : (
      <div className="space-y-6">
        {filteredTables.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-16">
              <MapPin className="h-12 w-12 text-gray-300 mb-4" />
              <h3 className="text-lg font-medium text-gray-900 dark:text-slate-100 mb-2">
                {areaFilter !== 'Tất cả'
                  ? `Khu vực "${areaFilter}" hiện chưa có bàn nào`
                  : 'Không tìm thấy bàn nào'}
              </h3>
              <p className="text-gray-500 dark:text-slate-400 text-center mb-4">
                Thử điều chỉnh bộ lọc hoặc thêm bàn mới vào khu vực này
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearchTerm('');
                    setStatusFilter('all');
                    setCapacityFilter('all');
                    setAreaFilter('Tất cả');
                  }}
                >
                  Xem tất cả khu vực
                </Button>
                {(isAdmin || isManager) && (
                  <Button onClick={handleAddNew}>
                    <Plus className="h-4 w-4 mr-2" />
                    Thêm bàn mới
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ) : areaFilter === 'Tất cả' ? (
          <>
            {areaGroups.map((group) => (
              <section
                key={group.area}
                className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white/80 dark:bg-slate-900/50 p-4 space-y-4 shadow-2xs"
              >
                <div className={`flex flex-wrap items-center justify-between gap-2 pb-3 border-b ${group.meta.headerBorderClass}`}>
                  <div className="flex items-center gap-2.5">
                    <span className="text-lg leading-none">{group.meta.emoji}</span>
                    <h4 className="text-base font-bold text-slate-800 dark:text-slate-100">
                      {group.meta.label}
                    </h4>
                    <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${group.meta.badgeClass}`}>
                      {group.tables.length} bàn
                    </span>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Sắp xếp: <strong>{TABLE_SORT_OPTIONS.find((o) => o.value === sortMode)?.label}</strong>
                  </span>
                </div>

                {viewMode === 'grid' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {group.tables.map((table) => (
                      <TableCard
                        key={table.IDBAN}
                        table={table}
                        onEdit={handleEdit}
                        onDelete={handleDelete}
                        isAdmin={isAdmin}
                        isManager={isManager}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
                    {group.tables.map((table) => (
                      <div
                        key={table.IDBAN}
                        className="h2-perf-list-row px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={cn(
                              "w-2.5 h-2.5 rounded-full shrink-0",
                              table['Trạng thái'] === 'Bảo trì'
                                ? 'bg-red-500'
                                : table['Trạng thái sử dụng'] === 'Đang sử dụng'
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                            )}
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                              {table['Tên bàn']}
                            </div>
                            <div className="text-xs text-slate-500">
                              Mã: {table.IDBAN} · Sức chứa: {table['Sức chứa tối đa'] || 4} người · {table['Trạng thái']}
                            </div>
                          </div>
                        </div>
                        {(isAdmin || isManager) && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Button variant="outline" size="sm" onClick={() => handleEdit(table)} className="h-8 px-2.5 text-xs">
                              <Edit2 className="w-3.5 h-3.5 mr-1" />
                              Sửa
                            </Button>
                            {table['Tên bàn'] !== 'Khách mua về' && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleDelete(table)}
                                className="h-8 px-2 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ))}

            {emptyAreaNames.length > 0 && !searchTerm.trim() && statusFilter === 'all' && capacityFilter === 'all' && (
              <div className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between flex-wrap gap-2">
                <span>
                  Khu vực chưa có bàn:{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {emptyAreaNames.map((a) => `${a} (0)`).join(', ')}
                  </strong>
                </span>
                {(isAdmin || isManager) && (
                  <button
                    type="button"
                    onClick={() => setIsBulkDialogOpen(true)}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    + Tạo nhanh bàn cho khu vực này
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <section className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white/80 dark:bg-slate-900/50 p-4 space-y-4 shadow-2xs">
            <div className={`flex flex-wrap items-center justify-between gap-2 pb-3 border-b ${getAreaMeta(areaFilter).headerBorderClass}`}>
              <div className="flex items-center gap-2.5">
                <span className="text-lg leading-none">{getAreaMeta(areaFilter).emoji}</span>
                <h4 className="text-base font-bold text-slate-800 dark:text-slate-100">
                  {getAreaMeta(areaFilter).label}
                </h4>
                <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${getAreaMeta(areaFilter).badgeClass}`}>
                  {filteredTables.length} bàn
                </span>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Sắp xếp: <strong>{TABLE_SORT_OPTIONS.find((o) => o.value === sortMode)?.label}</strong>
              </span>
            </div>

            {viewMode === 'grid' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredTables.map((table) => (
                  <TableCard
                    key={table.IDBAN}
                    table={table}
                    onEdit={handleEdit}
                    onDelete={handleDelete}
                    isAdmin={isAdmin}
                    isManager={isManager}
                  />
                ))}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
                {filteredTables.map((table) => (
                  <div
                    key={table.IDBAN}
                    className="h2-perf-list-row px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={cn(
                          "w-2.5 h-2.5 rounded-full shrink-0",
                          table['Trạng thái'] === 'Bảo trì'
                            ? 'bg-red-500'
                            : table['Trạng thái sử dụng'] === 'Đang sử dụng'
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                        )}
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                          {table['Tên bàn']}
                        </div>
                        <div className="text-xs text-slate-500">
                          Mã: {table.IDBAN} · Sức chứa: {table['Sức chứa tối đa'] || 4} người · {table['Trạng thái']}
                        </div>
                      </div>
                    </div>
                    {(isAdmin || isManager) && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button variant="outline" size="sm" onClick={() => handleEdit(table)} className="h-8 px-2.5 text-xs">
                          <Edit2 className="w-3.5 h-3.5 mr-1" />
                          Sửa
                        </Button>
                        {table['Tên bàn'] !== 'Khách mua về' && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleDelete(table)}
                            className="h-8 px-2 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
      )}

      {/* Summary */}
      <Card>
        <CardContent className="py-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-sm text-gray-600 dark:text-slate-400">
              Hiển thị {filteredTables.length} trên tổng số {tables.length} bàn
            </div>
            <div className="flex items-center gap-6 text-sm text-gray-600 dark:text-slate-400">
              <span className="flex items-center gap-2">
                <div className="w-3 h-3 bg-green-100 rounded-full"></div>
                Đang hoạt động: {tablesByStatus['Đang hoạt động'].length}
              </span>
              <span className="flex items-center gap-2">
                <div className="w-3 h-3 bg-red-100 rounded-full"></div>
                Bảo trì: {tablesByStatus['Bảo trì'].length}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Bulk Add Tables Dialog */}
      <BulkAddTablesDialog
        open={isBulkDialogOpen}
        onOpenChange={setIsBulkDialogOpen}
        existingTables={tables}
        onSubmit={bulkAddTables}
        initialConfig={bulkInitialConfig}
      />
    </div>
  );
}
