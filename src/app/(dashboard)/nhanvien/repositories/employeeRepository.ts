import authUtils from '@/utils/authUtils';
import type { Employee, EmployeeFormData } from '../types/employee';

export class EmployeeRepository {
  private tableName = 'DSNV';

  async getAll(options?: {
    search?: string;
    department?: string;
    role?: string;
  }): Promise<{ success: boolean; data: Employee[] }> {
    const raw = await authUtils.apiRequest(this.tableName, 'getAll', {});
    let list: Employee[] = Array.isArray(raw) ? raw : [];

    if (options?.search) {
      const q = options.search.toLowerCase();
      list = list.filter(
        (e) =>
          String(e['Họ và Tên'] || '').toLowerCase().includes(q) ||
          String(e.username || '').toLowerCase().includes(q) ||
          String(e.Email || '').toLowerCase().includes(q)
      );
    }
    if (options?.department) {
      list = list.filter((e) => e['Phòng'] === options.department);
    }
    if (options?.role) {
      list = list.filter((e) => e['Phân quyền'] === options.role);
    }

    return { success: true, data: list };
  }

  async getById(username: string): Promise<{ success: boolean; data?: Employee }> {
    const all = await this.getAll();
    const found = all.data.find((e) => e.username === username);
    return found ? { success: true, data: found } : { success: false };
  }

  async create(employee: EmployeeFormData) {
    const existing = await this.getById(employee.username);
    if (existing.success) {
      throw new Error('Username already exists');
    }
    const data = await authUtils.apiRequest(this.tableName, 'create', employee);
    return { success: true, data };
  }

  async update(username: string, updates: Partial<EmployeeFormData>) {
    const data = await authUtils.apiRequest(this.tableName, 'update', {
      ...updates,
      username,
    });
    return { success: true, data };
  }

  async delete(username: string) {
    await authUtils.apiRequest(this.tableName, 'delete', { username });
    return { success: true };
  }
}

export const employeeRepository = new EmployeeRepository();
