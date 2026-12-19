import type React from 'react';
import type { PosAiOperation } from '@/lib/pos/commandBus';
import type { SupportCardPayload } from '@/components/assistant/SupportActionCard';

export interface AssistantOrderItem {
  productId: string;
  productName: string;
  quantity: number;
  size?: string;
  sugar?: string;
  ice?: string;
  toppings?: string[];
  note?: string;
  price?: number;
}

export interface DisambiguationCandidate {
  id: string;
  name: string;
  price: number;
  category?: string;
}

export interface CartDiffEntry {
  productId: string;
  productName: string;
  beforeQty: number;
  afterQty: number;
  delta: number;
  unitPrice?: number;
  tableId?: string;
  tableName?: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  source?: 'rule' | 'llm' | 'fallback';
  action?:
    | 'add'
    | 'remove'
    | 'select_table'
    | 'clear_cart'
    | 'transfer_table'
    | 'open_checkout'
    | 'qa'
    | 'none';
  targetTable?: { id: string; name: string } | null;
  sourceTable?: { id: string; name: string } | null;
  transferIntent?: 'transfer' | 'merge';
  items?: AssistantOrderItem[];
  operations?: PosAiOperation[];
  logId?: string;
  disambiguation?: DisambiguationCandidate[];
  originalRequest?: string;
  cartDiff?: CartDiffEntry[];
  approvalStatus?: 'pending' | 'confirmed' | 'rejected';
  approvalTimestamp?: string;
  quickNav?: { label: string; route: string };
  supportCard?: SupportCardPayload;
}

export interface ChatSessionRecord {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface PageContextInfo {
  name: string;
  category: string;
  description: string;
  icon: React.ReactNode;
  suggestedChips: string[];
}

export const VI_WORD_NUM_MAP: Record<string, number> = {
  một: 1,
  mot: 1,
  hai: 2,
  ba: 3,
  bốn: 4,
  bon: 4,
  tư: 4,
  tu: 4,
  năm: 5,
  nam: 5,
  sáu: 6,
  sau: 6,
  bảy: 7,
  bay: 7,
  tám: 8,
  tam: 8,
  chín: 9,
  chin: 9,
  mười: 10,
  muoi: 10,
};

export const SUGAR_CYCLE = ['100%', '70%', '50%', '30%', '0%'];
export const ICE_CYCLE = ['100% đá', '70% đá', '50% đá', '30% đá', '0% đá', 'Nóng'];
export const QUICK_TOPPINGS = [
  'Trân châu đen',
  'Trân châu trắng',
  'Kem cheese',
  'Pudding trứng',
  'Thạch củ năng',
];
