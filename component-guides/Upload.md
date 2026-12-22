# Upload

## 适用场景 / 不适用场景
- **适用**：点击或拖拽选择文件上传（商品主图、企业 KYC 证件照/PDF），内部保留真实 `<input type="file">` 以支持原生表单提交。
- **不适用**：仅展示已上传文件图标（使用 `FileTypeIcon`）。

## 引入方式
```tsx
import { Upload } from '@/components/fewori-ui'; // 'use client'
```

## Props 表（继承 `Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange' | 'value'>`）
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `label` | `ReactNode` | — | 字段标签 |
| `hint` | `ReactNode` | — | 格式/大小限制说明 |
| `error` | `ReactNode` | — | 校验错误信息 |
| `placeholder` | `ReactNode` | `'拖拽文件到此处，或点击选择'` | 拖拽区默认提示 |
| `onFileChange` | `(file: File | null) => void` | — | 文件变更回调 |
| `showSelectedFile` | `boolean` | `true` | 自动上传场景可设 `false` 保持占位态 |

## 最小可运行示例
```tsx
import { Upload } from '@/components/fewori-ui';

<Upload
  label="营业执照扫描件 *"
  name="businessLicense"
  accept="image/jpeg,image/png,application/pdf"
  hint="支持 JPG / PNG / PDF，单文件不超过 10MB"
  required
/>
```

## Do / Don't
- **Do**：在 `hint` 中写清允许的文件类型与大小上限。
- **Don't**：禁止在业务页面手写裸 `<input type="file">`。
