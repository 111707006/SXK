# 成人筛查平台（暂放）

成人 ADHD、成人心理等筛查的平台。**与儿童的森心康是不同产品**，暂时放在这个 repo 的 `adult/` 底下，
之后整个资料夹搬到独立 repo `sxk-adult`（使用者 2026-12-02）。

- 这里的东西**不进**儿童系统的建置、测试与部署；`src/` 不要 import 这里任何档案。
- 架构：`docs/adr/0001`（一个平台，子网域只是入口）、`docs/adr/0002`（嵌客户的 HTML，加回传接口）
- 后台权限：`docs/specs/admin-permissions.md`
- 已决定／待决定：`docs/specs/open-questions.md`
- 量表原档：`scales/psych/`（客户给的 HTML，原封不动）
