# SHEIN O4「一键小游戏」GitHub 协作与合并指南

> **仓库模式**：单个 **GitHub 私有仓库（Private）**，由同学 A 创建并添加同学 B 为 Collaborator。
> **核心原则**：按目录物理隔离（后端 `java/` vs 前端 `static/`），实现**日常合并零冲突**。

---

## 1. 四分支轻量流程

```text
main          ──●─────────────────────────●──────────────●── (稳定封板/提交版：过 checker + submission_check)
                 \                       /              /
develop           ●──────●──────●───────●──────●───────●     (日常联调主干：合入后跑 mvnw spring-boot:run 联调)
                  │      ▲      │       ▲      ▲
feat/backend  ────┴──●───┘      │       │      │             (同学 A：Java 后端 / AI / 压测)
                                │       │      │
feat/frontend ──────────────────┴──●────┘──────┘             (同学 B：static H5 / 设计卡 / 截图)
```

* **`main`**：只接收经过 `develop` 联调、编译通过且跑通自检的里程碑版本（例如 12/8 联调里程碑、12/9 20:00 最终封板）。
* **`develop`**：日常联调分支。你和队友完成一小步功能后，合入 `develop` 即可在各自电脑上拉下来一条命令联调。
* **`feat/backend`**（同学 A 专用）：开发后端接口、AI 引擎、并发抽奖与评测脚本。
* **`feat/frontend`**（同学 B 专用）：开发 `index.html`、`play.html`、设计卡与界面截图。

---

## 2. 目录物理隔离约定（避免冲突的关键）

| 人员 | 独占修改目录 / 文件 | 禁止随意修改 |
| --- | --- | --- |
| **同学 A（后端）** | `src/main/java/**`、`src/main/resources/application*.yml`、`pom.xml`、`mvnw*`、评测脚本与 `eval_outputs/` | 不要改 `src/main/resources/static/` 下的业务页面 |
| **同学 B（前端）** | `src/main/resources/static/**`、`submission/design_card.md`、`submission/screenshots/**` | 不要改 `src/main/java/**` 与 `pom.xml` |
| **共同协商后修改** | `docs/**`、`submission/submission.json`、`submission/evidence.json` | 修改前在微信群说一声，谁改谁合 |

---

## 3. 首次初始化与上云流程（等骨架搭好后执行）

### 第 1 步：同学 A 在 GitHub 建库并推上初始化骨架
1. 登录 GitHub → 点击 **New repository** → 仓库名建议 `shein-o4-ootd-game` → 选择 **Private** → 不勾选 README/.gitignore（本地生成）。
2. 进入仓库 **Settings → Collaborators → Add people**，输入队友的 GitHub 用户名/邮箱发邀请。
3. 在本地 `E:\ChatGPT\shein_o4_game`（待 Spring Boot 骨架生成后）执行：
   ```powershell
   git init -b main
   git add .
   git commit -m "chore: 初始化 O4 一键小游戏项目骨架与设计文档"
   git remote add origin https://github.com/<你的用户名>/shein-o4-ootd-game.git
   git push -u origin main

   # 创建并推送 develop 与后端开发分支
   git checkout -b develop
   git push -u origin develop
   git checkout -b feat/backend
   git push -u origin feat/backend
   ```

### 第 2 步：同学 B 克隆仓库并切出前端分支
队友接受 Collaborator 邀请后，在自己电脑打开终端执行：
```bash
git clone https://github.com/<同学A用户名>/shein-o4-ootd-game.git
cd shein-o4-ootd-game
git checkout -b feat/frontend origin/develop
```

---

## 4. 日常开发、联调与合并操作（超省心流程）

### 4.1 各自提交代码（每天/每个功能块提交一次）
```bash
# 查看自己改了哪些文件（确认没有包含密钥、logs/ 或别人负责的目录）
git status
git add .
git commit -m "feat: 完成 play.html 三步 OOTD 交互与 375px 适配"
git push origin feat/frontend   # 同学 A 则是 git push origin feat/backend
```

### 4.2 合并到 `develop` 进行前后端联调
推荐用 **GitHub Pull Request（PR）** 或 **本地无快进合并**：
* **方式 A（推荐，GitHub 网页点几下）**：
  1. 在 GitHub 仓库点 **Pull requests → New pull request**；
  2. 设置 `base: develop` ← `compare: feat/frontend`（或 `feat/backend`）；
  3. 确认文件改动只在自己目录内 → 点击 **Create pull request** → **Merge pull request**（选 *Create a merge commit*，不要删分支以便继续开发）。
* **方式 B（命令行合并）**：
  ```bash
  git checkout develop
  git pull origin develop
  git merge --no-ff feat/frontend -m "merge: 合入前端 OOTD H5 页面到 develop"
  git push origin develop
  ```

### 4.3 拉取对方合进 `develop` 的最新代码（联调前必做）
例如同学 A 把后端接口合进 `develop` 后，同学 B 在 `feat/frontend` 同步后端最新接口：
```bash
git fetch origin
git merge origin/develop
```
由于两人目录完全隔离，这一步几乎 **0 冲突**；万一同一文档（如 `README.md`）有小冲突，直接保留两边内容即可。

### 4.4 里程碑封板：`develop` → `main`
在 12/8 联调完以及 12/9 20:00 封板通过 `checker.py` 与 `submission_check.py` 后：
- 在 GitHub 提一条 PR：`base: main` ← `compare: develop`，合入稳定版本并打标签（如 `git tag v1.0-submit`）。

---

## 5. 提交信息与安全红线（G3 诚信审查必查）

1. **Git 提交信息格式**：沿用标准前缀 + 中文简述即可，如：
   - `feat: 实现并发零超发 /api/draw 与 /api/stats 接口`
   - `fix: 修复 375px 手机端弹窗按钮溢出`
   - `docs: 补充玩法设计卡第 3-5 栏证据索引`
2. **严禁提交敏感文件**：`.gitignore` 会强制屏蔽以下内容，切勿使用 `git add -f` 强行提交：
   - `.env`、`*.key`、`application-local.yml`（API Key 一律通过环境变量或网页输入框临时传入）
   - `logs/`、`target/`、`.idea/`、`*.zip`（含 `teammate_pack.zip`）、`__pycache__/`
3. **推代码前习惯看一眼 `git status`**：确认没有误把个人密钥、私人日志或临时压缩包带进仓库。
