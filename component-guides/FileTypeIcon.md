# FileTypeIcon

## 适用场景 / 不适用场景
- **适用**：在 KYC 证件卡片、上传列表中按 `mimeType` 或 `filename` 展示 PDF / 图片 / 通用文档图标。
- **不适用**：普通 UI 导航或操作图标（使用 `Icon`）。

## 引入方式
```tsx
import { FileTypeIcon } from '@/components/morrow-ui'; // 'use client'
```

## Props 表
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `mimeType` | `string | null` | — | MIME 类型（如 `application/pdf`、`image/png`） |
| `filename` | `string | null` | — | 文件名兜底识别扩展名 |
| `size` | `number` | `40` | 图标宽高（px） |
| `className` | `string` | — | 附加类名 |

## 最小可运行示例
```tsx
import { FileTypeIcon } from '@/components/morrow-ui';

<FileTypeIcon mimeType="application/pdf" filename="business-license.pdf" size={40} />
```

## Do / Don't
- **Do**：同时传入 `mimeType` 与 `filename` 提高识别准确率。
- **Don't**：禁止在业务代码中复制内联文件 SVG。
