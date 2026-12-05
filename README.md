# SweeT Office

Arabic & English AI Multi-Agent Desktop Workspace built with Electron, React, TypeScript, and Vite.

---

## English

### What It Is & Key Features
SweeT Office is a local-first desktop application for orchestrating AI agents across companies, departments, and workflows:
- **4 Run Modes:** Direct Chat, Council (parallel answers + critique), Handoff Chain, and Full Company.
- **Bilingual RTL/LTR UI:** Full Arabic and English interface with dark/light themes.
- **Multi-Provider Support:** Anthropic, OpenAI-compatible endpoints, and local servers (such as FreeLLMAPI / Ollama / LM Studio).
- **2D & 3D Office Views:** Live agent activity stream, step timing/diagnostics, and interactive controls (Cancel, per-step Retry, Approval modal queue).
- **Skills & Media Tools:** Extensible `SKILL.md` workspace skills with SHA-256 integrity verification and optional media tooling.

### Requirements
- **Windows 10/11 (x64)**
- **Node.js LTS** installed and available on `PATH` (required to execute JavaScript skill scripts)
- **Python 3.x** on `PATH` (optional, for Python skill scripts)
- **FFmpeg** (optional for dev, required for `npm run dist`): download an official Windows shared build from [Gyan.dev](https://www.gyan.dev/ffmpeg/builds/) and place `ffmpeg.exe`, `ffprobe.exe`, and accompanying `*.dll` files in `resources/bin/` (see `resources/bin/README.md` for GPLv3 terms).

### Install, Run, Test & Build from Source
```bash
npm ci
npm run dev          # Start in development mode
npm run typecheck    # TypeScript check
npm test             # Run Vitest unit & UI tests
npm run build        # Build main, preload, and renderer bundles
npm run dist         # Build Windows unpacked/NSIS/portable (requires FFmpeg in resources/bin)
```

### First Run
1. **Add a Provider:** Open **Models**, select a preset (or **FreeLLMAPI** for a local server at `http://localhost:3001/v1`), enter a key if required, and click **Test Connection**.
2. **Create a Company:** Open **Agents -> Companies** to customize or create a company and departments.
3. **Start a Run:** Go to **Office**, pick a mode and agent, and submit a prompt.

### Safety Model
- **Explicit Approvals:** File writes (`write_file`), external uploads (`kie_upload`), and skill script execution (`run_skill_script`) require explicit approval; untrusted tool output gates subsequent sensitive actions.
- **Skill Trust & Integrity:** Installed skills are hashed (SHA-256) in `userData/skill-manifests/` and verified before execution.
- **No Telemetry:** All configs, secrets (encrypted via Electron `safeStorage`), runs, and rotating logs (`userData/logs/app.log`) stay on your machine.

### Known Limits
- **Unsigned Build:** Windows binaries produced locally with `npm run dist` are unsigned (`signExecutable: false`) and may trigger Windows SmartScreen warnings until signed with your own certificate.

---

## العربية

### نبذة عن التطبيق وأهم المزايا
**SweeT Office** هو تطبيق سطح مكتب محلي (Local-First) لإدارة وتشغيل فرق وكلاء الذكاء الاصطناعي عبر الشركات والأقسام:
- **أربعة أنماط تشغيل:** محادثة مباشرة (Chat)، مجلس استشاري (Council)، سلسلة تسليم (Chain)، وشركة كاملة (Company).
- **واجهة ثنائية اللغة (عربي RTL / إنجليزي LTR):** مع وضع ليلي ونهاري.
- **دعم متعدد المزودين:** Anthropic، وواجهات OpenAI المتوافقة، والمزودين المحليين (مثل FreeLLMAPI وOllama وLM Studio).
- **مراقبة حية وتحكم كامل:** إلغاء التشغيل الجاري، إعادة محاولة الخطوة الفاشلة فقط، وإدارة طابور طلبات الموافقة.
- **نظام المهارات:** دعم مهارات `SKILL.md` مع التحقق من سلامة الملفات عبر بصمة SHA-256.

### المتطلبات
- **Windows 10/11 (x64)**
- **Node.js LTS** مثبّت ومتاح في `PATH` (مطلوب لتشغيل سكربتات المهارات المكتوبة بـ JavaScript).
- **Python 3.x** في `PATH` (اختياري لسكربتات Python).
- **FFmpeg** (مطلوب عند التغليف `npm run dist`): قم بتنزيل نسخة Windows Shared من [Gyan.dev](https://www.gyan.dev/ffmpeg/builds/) وضع `ffmpeg.exe` و`ffprobe.exe` وملفات `*.dll` داخل `resources/bin/` (راجع `resources/bin/README.md` لتفاصيل ترخيص GPLv3).

### التثبيت والتشغيل والاختبار والبناء من المصدر
```bash
npm ci
npm run dev          # التشغيل في وضع التطوير
npm run typecheck    # فحص الأنواع TypeScript
npm test             # تشغيل الاختبارات
npm run build        # بناء الحزم
npm run dist         # تغليف نسخة Windows (يتطلب وجود FFmpeg في resources/bin)
```

### التشغيل الأول
1. **إضافة مزود:** افتح صفحة **النماذج (Models)** واختر مزوداً (أو **FreeLLMAPI** للخادم المحلي على `http://localhost:3001/v1`) ثم اضغط **اختبار الاتصال**.
2. **إنشاء شركة:** افتح **الوكلاء -> الشركات** لإضافة شركة أو تعديل الأقسام.
3. **بدء مهمة:** من صفحة **المكتب (Office)** اختر النمط والوكيل وأرسل طلبك.

### نموذج الأمان
- **الموافقات الصريحة:** عمليات الكتابة والرفع الخارجي وتشغيل السكربتات تتطلب موافقة صريحة، كما أن أي مخرجات غير موثوقة تفرض موافقة جديدة قبل أي إجراء حساس.
- **موثوقية المهارات:** يتم حفظ بصمة SHA-256 لكل مهارة موثوقة في `userData/skill-manifests/` والتحقق منها قبل التنفيذ.
- **بدون تتبع (No Telemetry):** جميع الإعدادات والمفاتيح (مشفرة عبر `safeStorage`) وسجلات التشغيل (`userData/logs/app.log`) تبقى محلياً على جهازك فقط.

### قيود معروفة
- **بناء غير موقّع رقمياً:** الحزم الناتجة عن `npm run dist` غير موقّعة بشهادة رقمية (`signExecutable: false`)، وقد تظهر رسالة تحذير Windows SmartScreen ما لم تقم بتوقيعها بشهادتك الخاصة.
