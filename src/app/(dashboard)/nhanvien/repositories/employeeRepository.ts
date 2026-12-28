// repositories/employeeRepository.ts
import authUtils from '@/utils/authUtils';
import type { Employee, EmployeeFormData } from '../types/employee';

export class EmployeeRepository {
  private tableName = 'DSNV';

  async getAll(options?: {
    search?: string;
    department?: string;
    role?: string;
    page?: number;
    limit?: number;
  }) {
    const rows = await authUtils.apiRequest(this.tableName, 'getall', {});
    let data = Array.isArray(rows) ? (rows as Employee[]) : [];

    if (options?.search) {
      const q = options.search.toLowerCase();
      data = data.filter(
        (item) =>
          String(item['Họ và Tên'] || '').toLowerCase().includes(q) ||
          String(item.username || '').toLowerCase().includes(q) ||
          String(item.Email || '').toLowerCase().includes(q)
      );
    }

    if (options?.department) {
      data = data.filter((item) => item['Phòng'] === options.department);
    }

    if (options?.role) {
      data = data.filter((item) => item['Phân quyền'] === options.role);
    }

    if (options?.page && options?.limit) {
      const start = (options.page - 1) * options.limit;
      data = data.slice(start, start + options.limit);
    }

    return { success: true, data };
  }

  async getById(username: string) {
    const rows = await authUtils.getNhanVienById(username);
    const data = Array.isArray(rows) && rows.length > 0 ? (rows[0] as Employee) : null;
    return { success: Boolean(data), data };
  }

  async create(employee: EmployeeFormData) {
    const existing = await this.getById(employee.username);
    if (existing.success) {
      throw new Error('Username already exists');
    }
    return authUtils.apiRequest(this.tableName, 'create', employee as unknown as Record<string, unknown>);
  }

  async update(username: string, updates: Partial<EmployeeFormData>) {
    return authUtils.updateNhanVien(username, updates as Record<string, unknown>);
  }

  async delete(username: string) {
    return authUtils.apiRequest(this.tableName, 'delete', { username });
  }
}

export const employeeRepository = new EmployeeRepository();
