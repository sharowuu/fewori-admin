# MetricCard

## 适用场景 / 不适用场景
- **适用**：页面顶部的核心数字指标卡（可提现余额、待结算资金、待处理订单、待审核商家）。
- **不适用**：普通文本提示卡片（使用 `Notice` 或 `.mui-panel`）。

## 引入方式
```tsx
import { MetricCard } from '@/components/fewori-ui';
```

## Props 表
| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `title` | `ReactNode` | 必填 | 指标名称（15px） |
| `value` | `ReactNode` | 必填 | 核心数值（28px 轻字重） |
| `hint` | `ReactNode` | — | 底部补充说明（14px） |
| `href` | `string` | — | 传入时整卡变为可点击跳转链接 |
| `onClick` | `() => void` | — | 点击回调（客户端交互） |
| `className` | `string` | — | 附加类名 |

## 最小可运行示例
```tsx
import { MetricCard } from '@/components/fewori-ui';

<section className="mui-metrics">
  <MetricCard title="可提现余额" value="¥1,280.00" hint="满足最低 ¥10.00 提现门槛" />
  <MetricCard title="待结算金额" value="¥640.00" hint="确认收货 30 天后可提现" href="/merchant/finance" />
</section>
```

## Do / Don't
- **Do**：多张指标卡放在 `.mui-metrics` 网格容器中保持等宽对齐。
- **Don't**：禁止用内联样式自己拼装 KPI 数值卡片。
