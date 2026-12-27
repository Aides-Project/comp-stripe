# Aides 的 Stripe 组件

[English](README.md) · [沙箱授权](docs/access.zh-Hans.md)

## 概述 {#overview}

核对 Stripe 沙箱的收款和未结发票，查看订阅并按币种统计逾期余额。请在专用沙箱中使用合成记录。组件仅支持读取，不能扣款、退款、催收或取消订阅。

## 功能 {#features}

- 按创建日期、币种和状态筛选支付意向、未结发票与订阅。用支付意向 ID 查看每次扣款尝试、已捕获金额和退款金额。查看订阅当前状态和本计费周期结束时是否取消。
- 按币种核对未结余额。仅将已过到期时间、仍有余额且由客户主动付款的未结发票计为逾期。自动扣款单独列出。
- 按单张未结发票核对 [Invoice Payments](https://docs.stripe.com/api/invoice-payment/list) 的已付分摊款与发票已付金额。记录不完整时，分摊总额与是否相符均为未知。若有差异，请在沙箱 Dashboard 核对原件。
- 可选的小组件按币种展示逾期笔数和余额。技能引导你在原生页面核查部分付款，无法读取查询结果。

## 开始使用 {#getting-started}

1. 请沙箱管理员先[核对账户与读取权限](docs/access.zh-Hans.md)。第一次可只查看发票。聊天中请勿发送客户信息、凭据或记录 ID。
2. 在「设置 → 账户」中选择 Stripe。在账户专用表单填写便于区分的名称、沙箱账户 ID 和专用受限密钥。勾选 `invoices.read`。如需逐笔核对分摊，再勾选 `allocations.read`。
3. 在目标领域启用 Stripe，选择这条连接。唯一资源填写**同一个沙箱账户 ID**。仅允许原生显示和所需的读取操作。在主机或配对客户端确认账户无误后再批准查询。
4. 打开「Stripe 沙箱对账」，填写「创建起日」「创建止日」和「币种」。点击「查看逾期余额」可查汇总。日期留空时查询含今天在内的最近 30 个 UTC 日。也可自选不超过 366 天的区间，结束日不晚于今天。首尾两天都计入，筛选依据是**创建时间**。较早创建、近期才逾期的发票可能在区间之外。填写三字母币种代码，或留空查看所有币种。
5. 在「扣款尝试与退款」中填入支付意向 ID（`pi_`），或在「发票付款分摊」中填入未结发票 ID（`in_`）。如已获得相应的明细读取权限，也可从当前列表结果选取 ID。明细需另行查询，按对象核对，不受列表日期限制。如有下一页，按提示页码继续。切换列表、更改筛选或 ID 后从第 1 页重新查询。

在仪表盘中打开「编辑小组件」，选择「Stripe 逾期发票」。小号预览显示逾期总笔数，中号和大号还按币种显示余额。默认使用中号。所有预览都使用虚构数字，离线也可查看。

在领域设置中选择与 Stripe 页面相同的沙箱账户和连接。授予发票读取权限并启用逾期汇总。点「查询逾期发票」查看查询时间以及各币种的逾期笔数和未付余额。余额以各币种的最小单位显示为整数。仅统计最近 30 天内创建的发票，按 UTC 计算，含今天。更早创建的发票即使昨天到期也不计入。

查询后点按标题可在 Stripe 页面核对同一时段。要查看明细，请单独允许读取发票列表，核对账户、日期及逾期筛选后再查询。若结果不完整，请缩短创建时段。只查了部分发票时，即使没有匹配记录，也无法断定没有逾期发票。小组件不会自动刷新，也不会显示发票编号。

## 示例 {#examples}

**“找出已部分付款但仍逾期的发票。”** 在 Stripe 沙箱页面选择**发票筛选** → **已部分付款且逾期** → **查看未结发票**。按 UTC 筛选发票创建日期。更改筛选后将列表页码重设为 1。在同一页面填写发票 ID，从第 1 页开始**核对付款分摊**。只计已付分摊，缺项时无法判断是否相符。技能只提供指引，标识符和结果都留在原生页面。

例如，日元 3,000 的发票分两笔支付 600 和 400，已付 1,000，未结余额为 2,000。失败的扣款尝试不计入实收。金额都按最小货币单位的整数显示，JPY 100 为 100 日元，USD 100 为 1 美元。请分别查看实收毛额、已退金额、税额与余额。同一笔款项同时出现在发票和支付意向中，不能重复计入。此处不计算费用、打款或结算净额。

## 使用条件 {#requirements}

主机和客户端均需 Aides 0.8.6 或更高版本，支持原生展示 4、service v1、ecosystemServices v2、serviceGroups v1、widgetPresentation v1 和受审 Stripe 适配器。如有端点不兼容，请先升级。公开发布须另行审批。运行包不含现成账户或密钥。

工作区主机需要联网访问 Stripe 并能核验沙箱自身账户。组件无需购买或升级付费方案。沙箱访问资格及服务商可能收取的费用由商户核实。禁止使用生产账户或全权限密钥。

## 权限 {#permissions}

工作区主机向 Stripe 发送携带凭据的只读请求，每次查询前先核验账户。筛选条件、对象 ID 和分页信息仅用于获准流程。跳转 Dashboard 前请核对目标账户和对象。浏览器需单独登录有权访问的 Stripe 账户。

结果仅供原生界面显示。组件不申请模型处理、留存交易记录、索引、训练、转发、通知或定时同步权限。主机单独保管账户连接，直至断开。停用时请关闭领域中的来源，在「设置 → 账户」断开连接，并在 Stripe 单独让密钥失效。卸载不改动 Stripe 原件。重新连接前请逐项核对授权。

出现部分结果时请缩小时间范围。拒绝访问时核对相应权限和密钥，不要扩大无关权限。限流时请等到指定间隔结束再重试。读取失败或缺项不能推断欠款金额。详见[授权和排错](docs/access.zh-Hans.md)。

## 开发 {#development}

使用 Node.js 24.12 或更高版本。将 AIDES_COMPONENT_CLI 设为[固定版本工具](https://github.com/Aides-Project/components/tree/62a415fbe88026cf3556d43ffaf778fe7aac7020)中 cli/index.mts 的绝对路径，CLI 和 SDK 使用同一版本。按[英文开发步骤](README.md#development)执行检查。安装前确认 `inspect` 的 hostRequirements 包含 service v1、ecosystemServices v2 和 serviceGroups v1。

~~~sh
node --test test/*.test.mjs
node "$AIDES_COMPONENT_CLI" inspect
node "$AIDES_COMPONENT_CLI" validate
node "$AIDES_COMPONENT_CLI" locales
node "$AIDES_COMPONENT_CLI" test component test/fixtures/contracts.json
node "$AIDES_COMPONENT_CLI" publication check
node "$AIDES_COMPONENT_CLI" publication check --version 1.0.0
node "$AIDES_COMPONENT_CLI" package component dist
node "$AIDES_COMPONENT_CLI" verify dist/stripe-1.0.0.zip dist/stripe-1.0.0.zip.sha256
~~~

将 AIDES_DEBUG_SERVER 设为调试版 AidesServer 绝对路径，执行隔离安装测试。测试使用两个临时客户端身份、合成凭据和新的本地回环工作区，不向 Stripe 发出请求。

~~~sh
node "$AIDES_COMPONENT_CLI" inspect dist/stripe-1.0.0.zip
node test/isolated.mjs dist/stripe-1.0.0.zip
~~~

在调试桌面端检查英中两种语言的正常、空、错误和拒绝状态。ZIP 只含 component/ 的内容。获准使用独立沙箱后，按[核查清单](docs/access.zh-Hans.md)逐笔对照 Dashboard。升级失败时保留原安装，重新安装后复核原先关闭的操作和所选资源。

## 贡献 {#contributing}

遵循[贡献指南](CONTRIBUTING.md)。测试、报告和截图仅使用合成数据。同步更新两种语言和[更新日志](CHANGELOG.zh-Hans.md)。

## 许可 {#license}

[MIT](LICENSE)。Stripe 数据与服务另受其条款约束。
