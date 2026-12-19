import { z } from 'zod';

export const AiActionEnum = z.enum([
  'add',
  'remove',
  'select_table',
  'transfer_table',
  'open_checkout',
  'qa',
  'none',
]);
export type AiAction = z.infer<typeof AiActionEnum>;

export function createParsedItemSchema(maxQuantity = 10) {
  const safeMax = Math.max(1, Math.min(Math.round(maxQuantity) || 10, 100));
  return z.object({
    productId: z.string().optional().default(''),
    productName: z.string().min(1, 'productName không được rỗng'),
    quantity: z.coerce
      .number()
      .int()
      .min(1, 'Số lượng tối thiểu là 1')
      .max(safeMax, `Số lượng tối đa là ${safeMax}`),
    note: z.string().optional().default(''),
    size: z.string().optional().default('M'),
    sugar: z.string().optional().default('100%'),
    ice: z.string().optional().default('100% đá'),
    toppings: z.preprocess((val) => {
      if (Array.isArray(val)) return val.map(String).filter(Boolean);
      if (typeof val === 'string' && val.trim())
        return val
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      return [];
    }, z.array(z.string()).default([])),
  });
}

export const ParsedItemSchema = createParsedItemSchema(10);
export type ParsedItem = z.infer<typeof ParsedItemSchema>;

export const TargetTableSchema = z.preprocess((val) => {
  if (!val) return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed ? { id: trimmed, name: trimmed } : null;
  }
  if (typeof val === 'object' && val !== null) {
    const obj = val as Record<string, unknown>;
    const id = String(obj.id || obj.name || '').trim();
    const name = String(obj.name || obj.id || '').trim();
    return id && name ? { id, name } : null;
  }
  return null;
}, z.object({
  id: z.string().min(1),
  name: z.string().min(1),
}).nullable().optional());
export type TargetTable = z.infer<typeof TargetTableSchema>;

export const DisambiguationItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  price: z.number(),
  category: z.string().optional(),
});
export type DisambiguationItem = z.infer<typeof DisambiguationItemSchema>;

export const CartDiffItemSchema = z.object({
  productId: z.string(),
  productName: z.string(),
  beforeQty: z.number(),
  afterQty: z.number(),
  delta: z.number(),
  unitPrice: z.number().optional(),
  tableId: z.string().optional(),
  tableName: z.string().optional(),
});
export type CartDiffItem = z.infer<typeof CartDiffItemSchema>;

export function createAiOperationSchema(maxQuantity = 10) {
  const itemSchema = createParsedItemSchema(maxQuantity);
  return z.object({
    action: z.enum(['add', 'remove', 'select_table']),
    targetTable: TargetTableSchema.default(null),
    items: z.preprocess((val) => {
      if (Array.isArray(val)) return val;
      if (typeof val === 'object' && val !== null) return [val];
      return [];
    }, z.array(itemSchema).default([])),
  });
}

export const AiOperationSchema = createAiOperationSchema(10);
export type AiOperation = z.infer<typeof AiOperationSchema>;

export function createAiOutputSchema(maxQuantity = 10) {
  const itemSchema = createParsedItemSchema(maxQuantity);
  const opSchema = createAiOperationSchema(maxQuantity);
  return z.object({
    action: z.preprocess((val) => {
      if (typeof val === 'string') {
        const lower = val.toLowerCase().trim();
        if (['add', 'remove', 'select_table', 'transfer_table', 'open_checkout', 'qa', 'none'].includes(lower)) return lower;
      }
      return val;
    }, AiActionEnum),
    targetTable: TargetTableSchema.default(null),
    items: z.preprocess((val) => {
      if (Array.isArray(val)) return val;
      if (typeof val === 'object' && val !== null) return [val];
      return [];
    }, z.array(itemSchema).default([])),
    operations: z.array(opSchema).optional(),
    message: z.preprocess((val) => (val ? String(val) : ''), z.string().default('')),
    isBlocked: z.boolean().optional().default(false),
    blockedReason: z.string().optional().nullable(),
    disambiguation: z.array(DisambiguationItemSchema).optional(),
    cartDiff: z.array(CartDiffItemSchema).optional(),
  });
}

export const AiOutputSchema = createAiOutputSchema(10);
export type AiOutput = z.infer<typeof AiOutputSchema>;

export const AuditStatusEnum = z.enum(['previewed', 'confirmed', 'rejected', 'blocked']);
export type AuditStatus = z.infer<typeof AuditStatusEnum>;

export const AuditSourceEnum = z.enum(['rule', 'llm', 'fallback']);
export type AuditSource = z.infer<typeof AuditSourceEnum>;
