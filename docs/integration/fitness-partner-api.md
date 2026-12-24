# 线上体适能训练对接说明

给合作方的工程师。版本：2026-12-25。

家长在我们的网站付款开通几个月的会员，然后从我们的网站进入你们的训练网页（下称 H5），不需要在你们那边重新注册或付款。你们要做三件事：

1. H5 打开时，从网址取出一次性票据，交给你们自己的服务器。
2. 你们的服务器拿票据向我们兑换，得到会员编号和到期日，建立或找到对应的账号。
3. 家长之后再进来、或你们需要确认有没有续费时，用会员编号向我们查询。

本文里的网址与密钥都是示例：`https://api.example.com` 代表我们的接口地址，`https://fit.example.com/app` 代表你们的 H5。实际的值见「密钥怎么交付」。

## 流程

```mermaid
sequenceDiagram
    autonumber
    participant P as 家长的浏览器
    participant S as 我们的服务器
    participant H as 你们的 H5
    participant B as 你们的服务器

    P->>S: 付款开通（已登录我们的网站）
    P->>S: 点「线上体适能训练」
    S-->>P: H5 网址，后面带 #ticket=一次性票据
    P->>H: 打开 https://fit.example.com/app#ticket=…
    H->>H: 读出票据，并把它从网址列清掉
    H->>B: 把票据交给你们的服务器
    B->>S: POST /partner/fitness/redeem（带密钥）
    S-->>B: memberId、active、endsOn
    B->>B: 用 memberId 找到或建立账号
    B-->>H: 你们自己的登录状态
    Note over B,S: 之后需要时
    B->>S: GET /partner/fitness/members/{memberId}
    S-->>B: memberId、active、endsOn
```

## 先知道这几点

- **票据 2 分钟内有效，只能兑换一次。** 每次从我们网站进入都会发一张新的。
- **必须由你们的服务器来兑换，不能在浏览器里做。** 兑换要带密钥，写进网页就等于公开。我们的接口也没有开放跨域（CORS）。
- **票据在网址的 `#` 后面。** 这一段不会送到你们的服务器日志，也不会随 Referer 传出去。H5 要用 JavaScript 读取。
- **我们只提供会员编号、是否有效、到期日。** 不提供手机号、姓名和孩子的资料，请不要要求家长在进入时补填这些来对应账号。
- **`active` 才是能不能用的依据**，不要自己用 `endsOn` 去推算。

## H5 要做的事

页面一打开就读出票据、清掉网址，再交给自己的服务器：

```js
const ticket = new URLSearchParams(location.hash.slice(1)).get('ticket');
if (ticket) {
  history.replaceState(null, '', location.pathname + location.search);
  await fetch('/your-own-api/enter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticket }),
  });
}
```

- `/your-own-api/enter` 是你们自己的接口，名称随意。
- 请不要把票据写进统计、日志或第三方脚本。
- 兑换成功后，用你们自己的登录状态（例如 Cookie）维持登录。家长刷新页面时票据已经失效，不能再兑换。

## 接口

两支接口都由你们的服务器调用，每个请求都要带：

```
Authorization: Bearer <密钥>
```

回应都是 JSON，编码 UTF-8，不可缓存。

### 1. 兑换票据

`POST /partner/fitness/redeem`

```bash
curl -X POST https://api.example.com/partner/fitness/redeem \
  -H "Authorization: Bearer $FITNESS_PARTNER_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"ticket":"Q2n0V9m3xT7bLr5KpW1aZc8YdHs4JfGe"}'
```

成功，HTTP 200：

```json
{
  "memberId": "fm_3f9a1c7e5b2d4860a1b2c3d4e5f60718",
  "active": true,
  "endsOn": "2027-03-24"
}
```

### 2. 查询会员

`GET /partner/fitness/members/{memberId}`

```bash
curl https://api.example.com/partner/fitness/members/fm_3f9a1c7e5b2d4860a1b2c3d4e5f60718 \
  -H "Authorization: Bearer $FITNESS_PARTNER_SECRET"
```

成功，HTTP 200。已经到期的会员也是 200，`active` 是 `false`：

```json
{
  "memberId": "fm_3f9a1c7e5b2d4860a1b2c3d4e5f60718",
  "active": false,
  "endsOn": "2026-12-20"
}
```

### 栏位

| 栏位 | 类型 | 说明 |
|---|---|---|
| `memberId` | 字符串 | 会员编号，`fm_` 加 32 位小写十六进制。同一位家长永远是同一个，续费、到期后再买都不变。是随机产生的，没有其他含义 |
| `active` | 布尔 | 今天能不能使用 |
| `endsOn` | 字符串 | 到期日，`YYYY-MM-DD`，北京时间。**这一天当天仍可使用**，第二天起 `active` 变成 `false`。已经续费的，是续费之后的日期 |

我们以后可能增加栏位，请忽略不认识的栏位。

### 错误

| HTTP | 内容 | 意思 | 怎么处理 |
|---|---|---|---|
| 401 | `{"error":"unauthorized"}` | 密钥没带或不对 | 检查密钥设置，不要重试 |
| 404 | `{"error":"not_found"}` | 票据不存在、过期、已经用过，或会员编号不存在。**我们不区分是哪一种** | 请家长回到我们的网站重新进入 |
| 429 | `{"error":"…"}` | 请求太频繁。每个来源 IP 每 15 分钟上限 1200 次，两支接口合计 | 稍后再试 |
| 5xx | 例如 `{"error":"internal_error"}` | 我们这边暂时有问题 | 隔几秒再试，最多两三次。**不要当成会员到期** |

`POST /partner/fitness/redeem` 如果超时没有收到回应，票据可能已经用掉了。重试一次，得到 404 就请家长重新进入。

## 用 memberId 建立账号

1. 兑换成功后，用 `memberId` 查你们的账号表。
2. 没有就新建一个，把 `memberId` 存成唯一键；有就直接登录那个账号。
3. 训练进度等资料都挂在这个账号下。同一位家长下次进来（包括到期几个月后再买）会得到同一个 `memberId`，进度就接得上。

需要显示名称或头像时，请由家长在你们那边自己填，并说明用途。

## 续费与到期

家长一律在我们的网站续费，你们不需要处理付款。

- **提前续费**：新的时间接在原来的到期日后面，`endsOn` 会往后移。
- **到期后再买**：从购买当天重新计算，`memberId` 不变。
- **退款**：由我们人工处理，会员资格如有变动，`active` 与 `endsOn` 会跟着变。

我们目前不会主动通知你们，请用查询的方式：

- 家长每次从我们的网站进入时，兑换的回应已经是最新状态。
- 家长在你们那边已经登录、直接打开 H5 时，请查询一次。结果可以缓存，最长 24 小时。
- 你们记录的 `endsOn` 过了，先查一次再判定到期，家长可能刚续费。

确认到期后，请停止提供训练内容，并提示家长回到我们的网站续费。请不要删除账号与训练进度。

## 密钥怎么交付

- 密钥由我们产生，至少 32 个字符，正式环境与测试环境各一把。
- 不用微信、QQ、邮件正文或工单传送。我们会与你们指定的一位技术负责人约定方式，例如只能打开一次的密码管理器分享链接，或当面、电话交付。
- 请存在服务器的环境变量或密钥管理服务里，不要写进代码、网页、App 或截图。
- 怀疑外泄时马上告诉我们，我们会换一把。换的时候旧的立刻失效，请先约好时间。更换密钥不影响已经发出的 `memberId`。

## 测试步骤

拿到测试环境的地址、密钥和一个已经开通的测试账号后，请逐条确认：

1. 从我们的测试网站进入，H5 能读到 `#ticket=`，读完网址列上就没有了。
2. 服务器兑换成功，得到 `memberId`、`active: true`、`endsOn`，并建立账号。
3. 同一张票据再兑换一次，得到 404，页面请家长重新进入，而不是空白或报错。
4. 等超过 2 分钟再兑换一张新票据，得到 404。
5. 不带密钥、带错密钥，都得到 401。
6. 同一个测试账号再次进入，`memberId` 与上次相同，进度还在。
7. 用查询接口查这个 `memberId`，结果与兑换时一致。
8. 请我们把测试账号续费、再改成到期，确认 `endsOn` 与 `active` 变化后，你们的画面跟着变。
9. 在微信内置浏览器、iPhone Safari、安卓浏览器和电脑浏览器各走一遍。
10. 检查你们的网页源代码、日志和统计里都没有密钥与票据。

## 请你们提供

- [ ] H5 的正式网址与测试网址（必须是 `https://`，网址里不要带 `#`）。如果 H5 用 `#` 做路由，请给一个不带 `#` 的入口页。
- [ ] H5 域名的备案情况，以及能不能在微信内置浏览器里打开。
- [ ] 价格，以及开放哪几种月数（1、3、6、9、12 个月里选）。
- [ ] 技术负责人与联系方式，以及接收密钥的人。
- [ ] 服务器的出口 IP（正式、测试）。我们目前不限制来源，先留作排查用。
- [ ] 到期后家长在 H5 上会看到什么，以及「去续费」要连回我们的哪一页。
- [ ] 你们会收集哪些资料、保留多久，以及隐私政策的网址。
- [ ] 家长使用训练内容遇到问题时的客服窗口。
- [ ] 预计的上线时间，以及服务中断时怎么通知我们。
