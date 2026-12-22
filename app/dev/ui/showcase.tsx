'use client';

import { useState } from 'react';
import {
  Plus,
  Package,
  Receipt,
  Bell,
  Wallet,
  Settings,
  LayoutDashboard,
  Store,
  PackageSearch,
  ShieldCheck,
  Landmark,
  Filter,
  Download,
  Inbox,
  CircleAlert,
  Ban,
  Pencil,
  Copy,
  Archive,
  Trash2,
  MoreHorizontal
} from 'lucide-react';
import {
  Button,
  Checkbox,
  EmptyState,
  FilterChip,
  ForbiddenView,
  Input,
  MetricCard,
  Modal,
  Notice,
  NotFoundView,
  PageHeader,
  Select,
  StatusBadge,
  Table,
  THead,
  TBody,
  TR,
  TH,
  TD,
  TableSub,
  TableChevron,
  Tabs,
  Textarea,
  Sidebar,
  AppShell,
  Icon,
  Toast,
  ToastViewport,
  Menu,
  MenuItem,
  MenuDivider,
  DropdownMenu
} from '@/components/fewori-ui';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: 48 }}>
      <h2
        style={{
          margin: '0 0 16px',
          fontSize: 17,
          lineHeight: '28px',
          fontWeight: 400,
          color: 'var(--text-title)'
        }}
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>{children}</div>;
}

export function Showcase() {
  const [tab, setTab] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [filterActive, setFilterActive] = useState(true);
  const [toastDemo, setToastDemo] = useState<'success' | 'error' | null>(null);

  return (
    <div style={{ background: 'var(--bg-page)', minHeight: '100vh' }}>
      <AppShell
        sidebar={
          <Sidebar
            brand={<span>Fewori UI</span>}
            groups={[
              {
                id: 'merchant',
                title: '商家端',
                items: [
                  { id: 'products', label: '商品', icon: Package, href: '#', active: true, count: 12 },
                  { id: 'orders', label: '订单', icon: Receipt, href: '#', count: 3 },
                  { id: 'notifications', label: '通知', icon: Bell, href: '#' },
                  { id: 'finance', label: '资金', icon: Wallet, href: '#' },
                  { id: 'settings', label: '设置', icon: Settings, href: '#' }
                ]
              },
              {
                id: 'ops',
                title: '平台端',
                items: [
                  { id: 'overview', label: '平台概览', icon: LayoutDashboard, href: '#' },
                  { id: 'merchants', label: '卖家管理', icon: Store, href: '#' },
                  { id: 'review', label: '商品审核', icon: PackageSearch, href: '#' },
                  { id: 'kyc', label: '支付资质审核', icon: ShieldCheck, href: '#' },
                  { id: 'ledger', label: '财务对账', icon: Landmark, href: '#' },
                  { id: 'next', label: '工作台 · 下一步', muted: true }
                ]
              }
            ]}
            account={{ name: '演示商家', email: 'merchant@example.com', avatar: '演' }}
          />
        }
      >
        <PageHeader
          title="组件库展示"
          subtitle="仅本地开发可见 · 对照 Fewori 改版规范 §2–§8 验收 · 不读写业务数据"
          actions={
            <>
              <Button variant="secondary" icon={Download}>
                导出样例
              </Button>
              <Button variant="primary" icon={Plus} onClick={() => setModalOpen(true)}>
                打开弹窗
              </Button>
            </>
          }
        />

        <Section title="按钮 Button（§7.2 胶囊）">
          <Row>
            <Button variant="primary" icon={Plus}>
              主按钮
            </Button>
            <Button variant="secondary" icon={Download}>
              次按钮
            </Button>
            <Button variant="ghost">文字按钮</Button>
            <Button variant="danger" icon={Ban}>
              危险
            </Button>
            <Button variant="elevated">浮起</Button>
            <Button variant="primary" size="lg" icon={Plus}>
              大号主按钮
            </Button>
            <Button variant="primary" loading>
              加载中
            </Button>
            <Button variant="secondary" disabled>
              禁用
            </Button>
            <Button variant="ghost" iconOnly icon={Settings} aria-label="设置" />
          </Row>
        </Section>

        <Section title="图标 Icon（Lucide，描边 2.25）">
          <Row>
            <Icon icon={Package} size="sidebar" />
            <Icon icon={Plus} size="button" />
            <Icon icon={Filter} size="filter" />
            <Icon icon={Inbox} size="empty" />
            <span style={{ color: 'var(--text-tertiary)', fontSize: 12 }}>侧栏 12 / 按钮 11 / 筛选 13 / 空状态 28</span>
          </Row>
        </Section>

        <Section title="表单 Input / Textarea / Select / Checkbox（§7.3）">
          <div style={{ display: 'grid', gap: 16, maxWidth: 420 }}>
            <Input label="商品名称" placeholder="请输入商品名称" defaultValue="示例商品" />
            <Input label="错误示例" placeholder="必填" error="请填写商品名称" />
            <Textarea label="商品描述" placeholder="补充说明" hint="最少 12px 辅助文字" />
            <Select
              label="类目"
              placeholder="选择类目"
              defaultValue=""
              options={[
                { value: 'a', label: '数码' },
                { value: 'b', label: '服饰' }
              ]}
            />
            <Checkbox label="我已阅读并同意平台规则" defaultChecked />
          </div>
        </Section>

        <Section title="状态徽标 StatusBadge（§7.6，必须有文字）">
          <Row>
            <StatusBadge tone="success">已发布</StatusBadge>
            <StatusBadge tone="warning">待审核</StatusBadge>
            <StatusBadge tone="pending">处理中</StatusBadge>
            <StatusBadge tone="error" icon={CircleAlert}>
              审核驳回
            </StatusBadge>
            <StatusBadge tone="neutral">已下架</StatusBadge>
            <StatusBadge tone="highlight">新提交</StatusBadge>
          </Row>
        </Section>

        <Section title="指标卡 MetricCard（§7.7：标题 15 / 数值 28 / 说明 14）">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
            <MetricCard title="今日成交" value="¥12,480.00" hint="较昨日 +8%" />
            <MetricCard title="待发货订单" value="18" hint="需要尽快处理" href="#" />
            <MetricCard title="待审核商品" value="5" hint="平台审核队列" />
          </div>
        </Section>

        <Section title="标签页 Tabs / 筛选胶囊 FilterChip（§7.4）">
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { id: 'all', label: '全部', count: 24 },
              { id: 'pending', label: '待审核', count: 5 },
              { id: 'live', label: '已发布', count: 16 },
              { id: 'rejected', label: '已驳回', count: 3 }
            ]}
          />
          <div style={{ height: 16 }} />
          <Row>
            <FilterChip icon={Filter} active={filterActive} onClick={() => setFilterActive((v) => !v)}>
              状态
            </FilterChip>
            <FilterChip icon={Filter} active={false}>
              时间范围
            </FilterChip>
            <FilterChip showChevron={false} active={false}>
              仅看低库存
            </FilterChip>
          </Row>
        </Section>

        <Section title="表格 Table（§7.5）">
          <Table>
            <THead>
              <TR>
                <TH>商品</TH>
                <TH>状态</TH>
                <TH>库存</TH>
                <TH className="mui-table__amount">金额</TH>
                <TH aria-label="进入" />
              </TR>
            </THead>
            <TBody>
              <TR>
                <TD>
                  陶瓷马克杯
                  <TableSub>SKU-10086 · 昨天更新</TableSub>
                </TD>
                <TD>
                  <StatusBadge tone="success">已发布</StatusBadge>
                </TD>
                <TD secondary>42</TD>
                <TD amount>¥68.00</TD>
                <TD>
                  <TableChevron />
                </TD>
              </TR>
              <TR selected>
                <TD>
                  亚麻围裙
                  <TableSub>SKU-10087</TableSub>
                </TD>
                <TD>
                  <StatusBadge tone="warning">待审核</StatusBadge>
                </TD>
                <TD secondary>8</TD>
                <TD amount>¥128.00</TD>
                <TD>
                  <TableChevron />
                </TD>
              </TR>
              <TR>
                <TD>
                  旧版帆布袋
                  <TableSub>SKU-09901</TableSub>
                </TD>
                <TD>
                  <StatusBadge tone="error">已驳回</StatusBadge>
                </TD>
                <TD secondary>0</TD>
                <TD amount>
                  <span style={{ textDecoration: 'line-through' }}>¥45.00</span>
                </TD>
                <TD>
                  <TableChevron />
                </TD>
              </TR>
            </TBody>
          </Table>
        </Section>

        <Section title="空状态 EmptyState（§7.9）">
          <EmptyState
            icon={Inbox}
            title="还没有商品"
            description="创建第一个商品后，就可以提交审核并发布独立商品页。"
            action={
              <Button variant="primary" icon={Plus}>
                新建商品
              </Button>
            }
          />
        </Section>

        <Section title="页面内提示条 Notice（§7.8：提示 / 警告 / 错误 / 成功）">
          <div className="mui-stack">
            <Notice>当前为只读状态。审核期间或完成后不能修改文件。</Notice>
            <Notice tone="warning">本地 MVP 只接受虚构测试资料。不要上传真实的企业文件、个人证件、税号或银行信息。</Notice>
            <Notice tone="error">保存失败，请稍后重试。</Notice>
            <Notice tone="success">商品已发布。</Notice>
          </div>
        </Section>

        <Section title="提示 Toast / 下拉菜单 Menu（§7.8）">
          <Row>
            <Toast tone="success">商品已发布</Toast>
            <Toast tone="error">保存失败，请稍后重试</Toast>
            <Toast tone="info">已复制商品链接</Toast>
            <Toast tone="success" onClose={() => undefined}>
              带关闭按钮
            </Toast>
          </Row>
          <div style={{ height: 16 }} />
          <Row>
            <Menu inline>
              <MenuItem icon={Pencil}>编辑商品</MenuItem>
              <MenuItem icon={Copy}>复制链接</MenuItem>
              <MenuItem icon={Archive}>下架商品</MenuItem>
              <MenuDivider />
              <MenuItem icon={Trash2} danger>
                删除商品
              </MenuItem>
              <MenuItem disabled>不可用项</MenuItem>
            </Menu>
            <DropdownMenu
              trigger={
                <>
                  <Icon icon={MoreHorizontal} size="filter" />
                  更多操作
                </>
              }
            >
              <MenuItem icon={Pencil}>编辑商品</MenuItem>
              <MenuItem icon={Copy}>复制链接</MenuItem>
              <MenuDivider />
              <MenuItem icon={Trash2} danger>
                删除商品
              </MenuItem>
            </DropdownMenu>
          </Row>
          {toastDemo ? (
            <ToastViewport>
              <Toast tone={toastDemo} onClose={() => setToastDemo(null)}>
                {toastDemo === 'success' ? '已保存（固定在底部 48px）' : '操作失败（固定在底部 48px）'}
              </Toast>
            </ToastViewport>
          ) : null}
          <div style={{ height: 16 }} />
          <Row>
            <Button variant="secondary" onClick={() => setToastDemo('success')}>
              显示成功 Toast
            </Button>
            <Button variant="secondary" onClick={() => setToastDemo('error')}>
              显示错误 Toast
            </Button>
          </Row>
        </Section>

        <Section title="404 / 无权限（§7.10）">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 24 }}>
            <div style={{ border: '1px solid var(--border-default)', borderRadius: 12 }}>
              <NotFoundView actionHref="#" actionLabel="返回商品列表" />
            </div>
            <div style={{ border: '1px solid var(--border-default)', borderRadius: 12 }}>
              <ForbiddenView actionHref="#" actionLabel="返回平台首页" />
            </div>
          </div>
        </Section>

        <Section title="字号样张（§3，最小 12px）">
          <div style={{ display: 'grid', gap: 8 }}>
            <div style={{ fontSize: 28, lineHeight: '36px', fontWeight: 380, color: 'var(--text-title)' }}>
              页面标题 28/36 · 字重 380
            </div>
            <div style={{ fontSize: 17, lineHeight: '28px', color: 'var(--text-title)' }}>区块标题 17/28</div>
            <div style={{ fontSize: 15, lineHeight: '24px' }}>正文 15/24 · The quick brown fox 1234567890</div>
            <div style={{ fontSize: 14, lineHeight: '20px', color: 'var(--text-secondary)' }}>次级正文 14/20</div>
            <div style={{ fontSize: 12, lineHeight: '20px', color: 'var(--text-tertiary)' }}>辅助 12/20 · 最小字号</div>
            <div style={{ color: 'var(--text-link)' }}>链接色 #465bd1</div>
          </div>
        </Section>
      </AppShell>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="确认发布商品"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              取消
            </Button>
            <Button variant="primary" onClick={() => setModalOpen(false)}>
              确认发布
            </Button>
          </>
        }
      >
        <p style={{ margin: 0 }}>
          弹窗遮罩使用半透明冷灰 + 8px 模糊；面板圆角 12px。此弹窗仅用于组件验收，不会写入数据库。
        </p>
      </Modal>
    </div>
  );
}
