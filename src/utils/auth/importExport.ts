import * as XLSX from 'xlsx';
import {
  DataRecord,
  TABLE_NAME_DISPLAY_MAP,
  TableDataMap,
  getTableDisplayName,
} from './types';

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildAndDownloadExcelTemplate(): { success: boolean; message: string } {
  try {
    const workbook = XLSX.utils.book_new();
    const templateSheets: Record<string, DataRecord[]> = {
      'Sản Phẩm': [
        {
          IDSP: 'SP001',
          'Tên sản phẩm': 'Trà Sữa Truyền Thống H2',
          'Loại sản phẩm': 'Trà sữa',
          'Đơn vị tính': 'Ly',
          'Giá vốn': 12000,
          'Đơn giá': 28000,
          'Trạng thái': 'Đang bán',
          'Hình ảnh': '',
          'Mô tả': 'Trà sữa đậm vị chuẩn H2MilkTea',
        },
      ],
      'Nguyên Liệu': [
        {
          IDNguyenLieu: 'NVL001',
          'Tên nguyên liệu': 'Hồng trà thượng hạng',
          'Đơn vị tính': 'Kg',
          'Số lượng cảnh báo': 2,
          'Đơn vị cơ sở': 'Gram',
          'Hệ số quy đổi': 1000,
          'Ghi chú': 'Bảo quản nơi khô ráo',
        },
      ],
      'Cấu Hình': [
        {
          IDCauHinh: 'CFG001',
          IDSP: 'SP001',
          'Tên sản phẩm': 'Trà Sữa Truyền Thống H2',
          IDNguyenLieu: 'NVL001',
          'Tên nguyên liệu': 'Hồng trà thượng hạng',
          'Số lượng cần': 15,
          'Đơn vị sử dụng': 'Gram',
          'Đơn vị gốc': 'Kg',
          'Hệ số quy đổi': 0.001,
          'Số lượng quy đổi': 0.015,
          'Trạng thái': 'Hoạt động',
        },
      ],
      Bàn: [
        {
          IDBAN: 'BAN001',
          'Tên bàn': 'Bàn 01 - Tầng 1',
          'Sức chứa tối đa': 4,
          'Trạng thái': 'Trống',
          'Khu vực': 'Tầng 1',
        },
      ],
      'Nhà Cung Cấp': [
        {
          IDNhaCungCap: 'NCC001',
          TenNhaCungCap: 'Công ty Nguyên liệu Trà & Sữa H2',
          SoDienThoai: '0901234567',
          Email: 'contact@ncc.vn',
          DiaChi: 'TP. Hà Nội',
          NguoiDaiDien: 'Nguyễn Văn A',
          TrangThai: 'Đang hợp tác',
        },
      ],
      'Khách Hàng': [
        {
          IDKHACHHANG: 'KH001',
          'Tên khách hàng': 'Nguyễn Thị B',
          'Số điện thoại': '0987654321',
          'Loại khách hàng': 'Thân thiết',
          'Điểm tích lũy': 0,
          'Tổng chi tiêu': 0,
          'Trạng thái': 'Hoạt động',
        },
      ],
    };

    Object.entries(templateSheets).forEach(([sheetName, rows]) => {
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(workbook, ws, sheetName);
    });

    const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([excelBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    triggerBrowserDownload(blob, 'H2MilkTea-Mau-Nhap-Lieu-Chuan.xlsx');
    return { success: true, message: 'Đã tải file Excel mẫu chuẩn cho quán H2MilkTea!' };
  } catch (error) {
    return { success: false, message: 'Lỗi tạo file mẫu: ' + (error as Error).message };
  }
}

export function exportTablesToExcel(tables: TableDataMap): { success: boolean; message: string } {
  try {
    const workbook = XLSX.utils.book_new();

    Object.keys(tables).forEach((tableName) => {
      const tableData = tables[tableName];
      if (Array.isArray(tableData) && tableData.length > 0) {
        const worksheet = XLSX.utils.json_to_sheet(tableData);
        XLSX.utils.book_append_sheet(workbook, worksheet, getTableDisplayName(tableName));
      }
    });

    const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([excelBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    triggerBrowserDownload(blob, `restaurant-data-${new Date().toISOString().split('T')[0]}.xlsx`);
    return { success: true, message: 'Export Excel thành công!' };
  } catch (error) {
    console.error('Error exporting to Excel:', error);
    return { success: false, message: 'Lỗi khi export Excel: ' + (error as Error).message };
  }
}

export function convertToCSV(data: DataRecord[]): string {
  if (!data || data.length === 0) return '';

  const headers = Object.keys(data[0]);
  const csvHeaders = headers.join(',');

  const csvRows = data.map((row) =>
    headers
      .map((header) => {
        const raw = row[header];
        let value = raw === null || raw === undefined ? '' : String(raw);
        if (value.includes(',') || value.includes('"') || value.includes('\n')) {
          value = '"' + value.replace(/"/g, '""') + '"';
        }
        return value;
      })
      .join(',')
  );

  return [csvHeaders, ...csvRows].join('\n');
}

export function downloadCSVFile(csv: string, filename: string): void {
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  triggerBrowserDownload(blob, filename);
}

export function exportTablesToCSV(
  tables: TableDataMap,
  tableName?: string
): { success: boolean; message: string } {
  try {
    const dateSuffix = new Date().toISOString().split('T')[0];
    if (tableName) {
      const tableData = tables[tableName];
      if (!Array.isArray(tableData) || tableData.length === 0) {
        throw new Error('Bảng không có dữ liệu');
      }

      const csv = convertToCSV(tableData);
      downloadCSVFile(csv, `${getTableDisplayName(tableName)}-${dateSuffix}.csv`);
    } else {
      Object.keys(tables).forEach((table) => {
        const tableData = tables[table];
        if (Array.isArray(tableData) && tableData.length > 0) {
          const csv = convertToCSV(tableData);
          downloadCSVFile(csv, `${getTableDisplayName(table)}-${dateSuffix}.csv`);
        }
      });
    }

    return { success: true, message: 'Export CSV thành công!' };
  } catch (error) {
    console.error('Error exporting to CSV:', error);
    return { success: false, message: 'Lỗi khi export CSV: ' + (error as Error).message };
  }
}

export function parseCSVRow(row: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < row.length; i++) {
    const char = row[i];

    if (char === '"') {
      if (inQuotes && row[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }

  result.push(current.trim());
  return result;
}

export async function parseExcelTables(
  file: File,
  knownTableNames: string[]
): Promise<TableDataMap> {
  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, { type: 'array' });

  const importedData: TableDataMap = {};
  const knownSet = new Set(knownTableNames);

  workbook.SheetNames.forEach((sheetName) => {
    const worksheet = workbook.Sheets[sheetName];
    const jsonData = XLSX.utils.sheet_to_json<DataRecord>(worksheet);

    const tableName =
      Object.keys(TABLE_NAME_DISPLAY_MAP).find(
        (key) => TABLE_NAME_DISPLAY_MAP[key] === sheetName
      ) || sheetName;

    if (knownSet.has(tableName)) {
      importedData[tableName] = jsonData;
    }
  });

  if (Object.keys(importedData).length === 0) {
    throw new Error('Không tìm thấy dữ liệu hợp lệ trong file Excel');
  }

  return importedData;
}

export async function parseCSVTable(file: File): Promise<DataRecord[]> {
  const text = await file.text();
  const rows = text.split('\n').filter((row) => row.trim());

  if (rows.length < 2) {
    throw new Error('File CSV phải có ít nhất 2 dòng (header + data)');
  }

  const headers = parseCSVRow(rows[0]);
  const data = rows
    .slice(1)
    .map((row, index) => {
      const values = parseCSVRow(row);
      const rowData: DataRecord = {};

      headers.forEach((header, i) => {
        rowData[header] = values[i] || '';
      });

      if (!rowData._RowNumber) {
        rowData._RowNumber = (index + 1).toString();
      }

      return rowData;
    })
    .filter((row) => Object.values(row).some((value) => value !== ''));

  if (data.length === 0) {
    throw new Error('Không có dữ liệu hợp lệ trong file CSV');
  }

  return data;
}
