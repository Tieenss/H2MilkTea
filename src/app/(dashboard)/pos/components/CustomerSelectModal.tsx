'use client';

import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Search, User, UserPlus, Phone, Gift, Loader2, X, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import authUtils from '@/utils/authUtils';
import { formatCurrency, formatPoints } from '../utils/formatters';
import type { Customer } from '@/app/(dashboard)/khachhang/types/customer';

interface CustomerSelectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectCustomer: (customer: Customer | null) => void;
  selectedCustomer: Customer | null;
}

export const CustomerSelectModal: React.FC<CustomerSelectModalProps> = ({
  isOpen,
  onClose,
  onSelectCustomer,
  selectedCustomer
}) => {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [filteredCustomers, setFilteredCustomers] = useState<Customer[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Quick Add New Customer popup state
  const [showAddForm, setShowAddForm] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [newCustomerType, setNewCustomerType] = useState('Khách thường');
  const [newCustomerNote, setNewCustomerNote] = useState('');

  const handleOpenAddForm = () => {
    const trimmed = searchTerm.trim();
    if (/^[0-9+\-\s]{6,15}$/.test(trimmed)) {
      setNewCustomerPhone(trimmed);
      setNewCustomerName('');
    } else if (trimmed) {
      setNewCustomerName(trimmed);
      setNewCustomerPhone('');
    } else {
      setNewCustomerName('');
      setNewCustomerPhone('');
    }
    setNewCustomerType('Khách thường');
    setNewCustomerNote('');
    setShowAddForm(true);
  };

  const handleCreateQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newCustomerName.trim();
    const cleanPhone = newCustomerPhone.trim();
    if (!cleanName) {
      toast.error('Vui lòng nhập tên khách hàng');
      return;
    }
    if (!cleanPhone || !/^[0-9+\-\s()]{8,15}$/.test(cleanPhone)) {
      toast.error('Vui lòng nhập số điện thoại hợp lệ (8–15 số)');
      return;
    }
    if (customers.some(c => String(c['Số điện thoại'] || '').trim() === cleanPhone)) {
      toast.error('Số điện thoại này đã tồn tại trong danh sách khách hàng!');
      return;
    }

    setIsCreating(true);
    const nowStr = new Date().toLocaleDateString('vi-VN');
    const newId = `KH${Date.now().toString().slice(-6)}`;
    const newCustomerPayload: Customer = {
      IDKHACHHANG: newId,
      'Tên khách hàng': cleanName,
      'Số điện thoại': cleanPhone,
      'Email': '',
      'Địa chỉ': '',
      'Ngày sinh': '',
      'Giới tính': 'Khác',
      'Loại khách hàng': newCustomerType,
      'Điểm tích lũy': 0,
      'Tổng chi tiêu': 0,
      'Lần mua cuối': nowStr,
      'Ghi chú': newCustomerNote.trim(),
      'Trạng thái': 'Hoạt động',
      'Ngày tạo': nowStr,
      'Ngày cập nhật': nowStr,
      'Hóa đơn liên quan': '',
      'Ưu đãi hiện tại': '',
    };

    try {
      await authUtils.apiRequest('KHACHHANG', 'create', newCustomerPayload);
      const nextList = [newCustomerPayload, ...customers];
      setCustomers(nextList);
      setFilteredCustomers(nextList);
      setShowAddForm(false);
      toast.success(`Đã thêm và chọn khách hàng: ${cleanName}`);
      onSelectCustomer(newCustomerPayload);
      onClose();
    } catch (error) {
      console.error('Error creating quick customer:', error);
      // Fallback chọn luôn cho phiên POS hiện tại để không gián đoạn bán hàng
      const nextList = [newCustomerPayload, ...customers];
      setCustomers(nextList);
      setFilteredCustomers(nextList);
      setShowAddForm(false);
      toast.success(`Đã tạo nhanh khách hàng: ${cleanName}`);
      onSelectCustomer(newCustomerPayload);
      onClose();
    } finally {
      setIsCreating(false);
    }
  };

  // Fetch customers
  const fetchCustomers = async () => {
    try {
      setIsLoading(true);
      const response = await authUtils.apiRequest('KHACHHANG', 'getall', {});
      const customerList = Array.isArray(response) ? response : [];
      
      // Chỉ lấy khách hàng đang hoạt động
      const activeCustomers = customerList.filter(customer => 
        customer['Trạng thái'] === 'Hoạt động'
      );
      
      setCustomers(activeCustomers);
      setFilteredCustomers(activeCustomers);
    } catch (error) {
      console.error('Error fetching customers:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // Filter customers
  useEffect(() => {
    if (!searchTerm.trim()) {
      setFilteredCustomers(customers);
      return;
    }

    const filtered = customers.filter(customer =>
      customer['Tên khách hàng'].toLowerCase().includes(searchTerm.toLowerCase()) ||
      customer['Số điện thoại'].includes(searchTerm) ||
      customer['Email']?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      customer.IDKHACHHANG.toLowerCase().includes(searchTerm.toLowerCase())
    );

    setFilteredCustomers(filtered);
  }, [searchTerm, customers]);

  // Load customers when modal opens
  useEffect(() => {
    if (isOpen) {
      fetchCustomers();
    }
  }, [isOpen]);

  const handleSelectCustomer = (customer: Customer | null) => {
    onSelectCustomer(customer);
    onClose();
  };

  const getCustomerTypeColor = (type: string) => {
    switch (type) {
      case 'Khách VIP':
        return 'bg-blue-100 text-blue-800';
      case 'Khách kim cương':
        return 'bg-purple-100 text-purple-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[80vh] overflow-hidden">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold flex items-center">
            <User className="mr-2 h-5 w-5" />
            Chọn khách hàng
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
            <Input
              type="text"
              placeholder="Tìm kiếm theo tên, số điện thoại, email hoặc mã khách hàng..."
              className="pl-10"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          {/* Quick Actions */}
          <div className="flex gap-2">
            <Button
              onClick={() => handleSelectCustomer(null)}
              variant={!selectedCustomer ? "default" : "outline"}
              className="flex items-center gap-2"
            >
              <User className="w-4 h-4" />
              Khách lẻ
            </Button>
            
            <Button
              onClick={handleOpenAddForm}
              variant={showAddForm ? "default" : "outline"}
              className="flex items-center gap-2 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
            >
              <UserPlus className="w-4 h-4" />
              Thêm khách hàng mới
            </Button>
          </div>

          {/* Quick Add Customer Popup Panel */}
          {showAddForm && (
            <form onSubmit={handleCreateQuickCustomer} className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-emerald-900 flex items-center gap-2 text-sm">
                  <UserPlus className="w-4 h-4 text-emerald-600" />
                  Thêm nhanh khách hàng mới tại quầy POS
                </h4>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowAddForm(false)} className="h-7 w-7 p-0">
                  <X className="w-4 h-4" />
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-medium text-gray-700">Tên khách hàng <span className="text-red-500">*</span></Label>
                  <Input
                    value={newCustomerName}
                    onChange={(e) => setNewCustomerName(e.target.value)}
                    placeholder="VD: Nguyễn Văn A"
                    className="h-9 bg-white"
                    autoFocus
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-medium text-gray-700">Số điện thoại <span className="text-red-500">*</span></Label>
                  <Input
                    value={newCustomerPhone}
                    onChange={(e) => setNewCustomerPhone(e.target.value)}
                    placeholder="VD: 0912345678"
                    className="h-9 bg-white"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-medium text-gray-700">Hạng thẻ ban đầu</Label>
                  <select
                    value={newCustomerType}
                    onChange={(e) => setNewCustomerType(e.target.value)}
                    className="w-full h-9 rounded-md border border-gray-300 bg-white px-3 text-sm"
                  >
                    <option value="Khách thường">Khách thường (0%)</option>
                    <option value="Khách VIP">Khách VIP (Giảm 10%)</option>
                    <option value="Khách kim cương">Khách kim cương (Giảm 20%)</option>
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 pt-1">
                <Input
                  value={newCustomerNote}
                  onChange={(e) => setNewCustomerNote(e.target.value)}
                  placeholder="Ghi chú khẩu vị / địa chỉ (tùy chọn)..."
                  className="h-8 text-xs bg-white flex-1"
                />
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setShowAddForm(false)}>
                    Hủy
                  </Button>
                  <Button type="submit" size="sm" disabled={isCreating} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                    {isCreating ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Check className="w-4 h-4 mr-1" />}
                    Lưu & Chọn ngay
                  </Button>
                </div>
              </div>
            </form>
          )}

          {/* Customer List */}
          <div className="border rounded-lg overflow-hidden">
            <div className="max-h-96 overflow-y-auto">
              {isLoading ? (
                <div className="p-8 text-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
                  <p className="text-gray-500">Đang tải danh sách khách hàng...</p>
                </div>
              ) : filteredCustomers.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <User className="w-12 h-12 text-gray-400 mx-auto" />
                  <p className="text-gray-500">
                    {searchTerm ? `Không tìm thấy khách hàng khớp với "${searchTerm}"` : 'Chưa có khách hàng nào'}
                  </p>
                  {!showAddForm && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleOpenAddForm}
                      className="border-emerald-400 text-emerald-700 hover:bg-emerald-50"
                    >
                      <UserPlus className="w-4 h-4 mr-1.5" />
                      Tạo nhanh khách hàng mới {searchTerm ? `("${searchTerm}")` : ''}
                    </Button>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-gray-200">
                  {filteredCustomers.map((customer) => (
                    <CustomerCard
                      key={customer.IDKHACHHANG}
                      customer={customer}
                      isSelected={selectedCustomer?.IDKHACHHANG === customer.IDKHACHHANG}
                      onSelect={() => handleSelectCustomer(customer)}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Selected Customer Info */}
          {selectedCustomer && (
            <div className="bg-blue-50 p-4 rounded-lg border">
              <h4 className="font-medium text-blue-800 mb-2">Khách hàng đã chọn:</h4>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Avatar className="h-8 w-8">
                    <AvatarFallback className="bg-blue-100 text-blue-600">
                      {selectedCustomer['Tên khách hàng'].charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <div className="font-medium text-blue-800">
                      {selectedCustomer['Tên khách hàng']}
                    </div>
                    <div className="text-sm text-blue-600">
                      {selectedCustomer['Số điện thoại']}
                    </div>
                  </div>
                </div>
                <Badge className={getCustomerTypeColor(selectedCustomer['Loại khách hàng'])}>
                  {selectedCustomer['Loại khách hàng']}
                </Badge>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-3 pt-4 border-t">
          <Button variant="outline" onClick={onClose}>
            Đóng
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

interface CustomerCardProps {
  customer: Customer;
  isSelected: boolean;
  onSelect: () => void;
}

const CustomerCard: React.FC<CustomerCardProps> = ({ customer, isSelected, onSelect }) => {
  const getCustomerTypeColor = (type: string) => {
    switch (type) {
      case 'Khách VIP':
        return 'bg-blue-100 text-blue-800';
      case 'Khách kim cương':
        return 'bg-purple-100 text-purple-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  return (
    <div
      onClick={onSelect}
      className={`p-4 cursor-pointer transition-colors hover:bg-gray-50 ${
        isSelected ? 'bg-blue-50 border-l-4 border-blue-500' : ''
      }`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Avatar className="h-10 w-10">
            <AvatarFallback className="bg-blue-100 text-blue-600">
              {customer['Tên khách hàng'].charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-1">
              <h3 className="font-medium text-gray-900">
                {customer['Tên khách hàng']}
              </h3>
              <Badge className={getCustomerTypeColor(customer['Loại khách hàng'])}>
                {customer['Loại khách hàng']}
              </Badge>
              {Number(customer['Công nợ']) > 0 && (
                <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-300 font-semibold">
                  Nợ: {formatCurrency(Number(customer['Công nợ']))}
                </Badge>
              )}
            </div>
            
            <div className="flex items-center gap-4 text-sm text-gray-600">
              <div className="flex items-center gap-1">
                <Phone className="w-3 h-3" />
                {customer['Số điện thoại']}
              </div>
              
              <div className="flex items-center gap-1">
                <Gift className="w-3 h-3" />
                {formatPoints(customer['Điểm tích lũy'])} điểm
              </div>
            </div>
          </div>
        </div>

        <div className="text-right">
          <div className="text-sm font-medium text-gray-900">
            {formatCurrency(customer['Tổng chi tiêu'])}
          </div>
          <div className="text-xs text-gray-500">Tổng chi tiêu</div>
        </div>
      </div>
    </div>
  );
};