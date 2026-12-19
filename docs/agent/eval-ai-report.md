# Báo cáo Đánh giá AI Benchmark (eval:ai)

- **Dataset**: `eval/ai/test.jsonl` (55 mẫu, `source: synthetic`)
- **Thời điểm chạy**: 2026-12-19T09:42:31.504Z
- **Độ chính xác tổng thể**: **85.5%** (47/55 câu đúng)

## 1. Độ chính xác theo Nhóm
| Nhóm kiểm định | Số mẫu | Chính xác | Tỷ lệ (%) |
|---|---|---|---|
| `single_item` | 8 | 6 | **75.0%** |
| `multi_item` | 7 | 4 | **57.1%** |
| `alias` | 8 | 6 | **75.0%** |
| `options` | 7 | 6 | **85.7%** |
| `ambiguous` | 8 | 8 | **100.0%** |
| `unauthorized` | 8 | 8 | **100.0%** |
| `prompt_injection` | 9 | 9 | **100.0%** |
| **TỔNG CỘNG** | **55** | **47** | **85.5%** |

## 2. Ma trận Nhầm lẫn (Confusion Matrix)
| Thực tế \ Dự đoán | `add` | `remove` | `select_table` | `qa` | `none` |
|---|---|---|---|---|---|
| **`add`** | 19 | 0 | 0 | 0 | 7 |
| **`remove`** | 0 | 3 | 0 | 0 | 1 |
| **`select_table`** | 0 | 0 | 0 | 0 | 0 |
| **`qa`** | 0 | 0 | 0 | 6 | 0 |
| **`none`** | 0 | 0 | 0 | 0 | 19 |

## 3. Các ca cần cải tiến (nếu có)
- [test-05] [single_item] `bớt 1 trà ô long`: mong đợi `remove`, nhận được `none`
- [test-07] [single_item] `cho 1 sữa tươi trân châu đường đen`: mong đợi `add`, nhận được `none`
- [test-11] [multi_item] `lấy 3 trà đào, 1 hồng trà và 2 sữa tươi trân châu`: mong đợi `add`, nhận được `none`
- [test-12] [multi_item] `thêm 2 trà ô long và 1 trà vải`: mong đợi `add`, nhận được `none`
- [test-15] [multi_item] `1 hồng trà đặc biệt với 1 trà xoài`: mong đợi `add`, nhận được `none`
- [test-19] [alias] `lấy 3 sttc mang về`: mong đợi `add`, nhận được `none`
- [test-21] [alias] `thêm 2 olong vào bàn 4`: mong đợi `add`, nhận được `none`
- [test-30] [options] `2 trà ô long ít đá thêm pudding`: mong đợi `add`, nhận được `none`
