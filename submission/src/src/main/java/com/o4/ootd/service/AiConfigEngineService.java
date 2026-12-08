// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.service;

import com.o4.ootd.model.ActivityModels.ActivityConfig;
import com.o4.ootd.model.ActivityModels.AssumptionItem;
import com.o4.ootd.model.ActivityModels.H5Config;
import com.o4.ootd.model.ActivityModels.H5Theme;
import com.o4.ootd.model.ActivityModels.Limits;
import com.o4.ootd.model.ActivityModels.Reward;
import com.o4.ootd.model.ActivityModels.TierConfig;
import com.o4.ootd.model.ActivityModels.TimeWindow;
import com.o4.ootd.model.AiModels.AiDraftRecord;
import com.o4.ootd.model.AiModels.AiGenerateResponse;
import com.o4.ootd.model.AiModels.AiLogEntry;
import com.o4.ootd.model.AiModels.AiLogSummary;
import com.o4.ootd.model.AiModels.AiModifyResponse;
import com.o4.ootd.model.AiModels.ChangeItem;
import com.o4.ootd.model.AiModels.EvalBatchSummary;
import com.o4.ootd.model.AiModels.EvalTaskSummary;
import com.o4.ootd.model.AiModels.IssueItem;
import com.o4.ootd.model.AiModels.LlmCallRecord;
import com.o4.ootd.model.AiModels.ManualEditItem;
import com.o4.ootd.model.AiModels.ValidationResult;
import com.o4.ootd.model.SiteInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;

import java.io.BufferedReader;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 双模 AI 活动配置引擎（外部 LLM + 本地规则/sites.csv 回退）：
 * - 支持一句话生成、基于已有活动修改/跨站点复用、合规与歧义拦截；
 * - 内置 5 组规则校验器（对齐 config_checks.py）与 IANA 时区 DST 精确偏移计算；
 * - 支持脱敏日志持久化与 14 条官方评测集批量生成及 SHA-256 校验。
 */
@Service
public class AiConfigEngineService {

    private static final String FALLBACK_MODEL_NAME = "o4-rule-fallback-v1";
    private static final int MAX_MEMORY_LOGS = 500;
    private static final DateTimeFormatter OFFSET_ISO_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ssxxx");
    private static final Pattern CURRENCY_RE = Pattern.compile("^[A-Z]{3}$");
    private static final Pattern CN_PHONE_RE = Pattern.compile("(?<!\\d)1[3-9]\\d{9}(?!\\d)");
    private static final Pattern CN_ID_RE = Pattern.compile("(?<!\\d)\\d{17}[\\dXx](?!\\d)");
    private static final Pattern EMAIL_RE = Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");
    private static final Pattern CARD_RE = Pattern.compile("(?<!\\d)\\d{16,19}(?!\\d)");
    private static final Pattern DATE_ZH_RE = Pattern.compile("(?:(\\d{4})\\s*年\\s*)?(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*[日号]?");
    private static final Pattern PROB_RE = Pattern.compile("(\\d+(?:\\.\\d+)?)\\s*%");
    private static final Pattern STOCK_RE = Pattern.compile("(?:共\\s*)?(\\d+)\\s*[份张]");
    private static final Pattern POINTS_RE = Pattern.compile("(?:(\\d+)\\s*积分|积分\\s*(\\d+)\\s*点?)");
    private static final Pattern COUPON_RE = Pattern.compile(
            "(\\d+(?:\\.\\d+)?)\\s*(?:美元|美金|日元|巴西雷亚尔|雷亚尔|澳元|英镑|新加坡元|新元|墨西哥比索|比索|沙特里亚尔|里亚尔|欧元|加元|人民币|元)?\\s*券");
    private static final Pattern PRODUCT_PRICE_RE = Pattern.compile("(?:到手价|现价)?\\s*(\\d+(?:\\.\\d+)?)\\s*(?:元|日元|美元)");

    private static final List<String> REAL_BRAND_PATTERNS = List.of(
            "\\bnike\\b", "\\badidas\\b", "\\bzara\\b", "\\bgucci\\b", "\\blouis\\s+vuitton\\b",
            "\\bchanel\\b", "\\bdior\\b", "\\bprada\\b", "\\bherm[eè]s\\b", "\\bapple\\b",
            "\\biphone\\b", "\\bsamsung\\b", "\\bhuawei\\b", "\\bxiaomi\\b", "\\buniqlo\\b",
            "h&m", "\\bburberry\\b", "\\bbalenciaga\\b", "\\bcartier\\b", "\\brolex\\b",
            "\\bpuma\\b", "\\breebok\\b", "\\bconverse\\b", "\\bvans\\b", "\\bcoach\\b",
            "\\blululemon\\b", "耐克", "阿迪达斯", "香奈儿", "古驰", "路易威登", "迪奥",
            "普拉达", "爱马仕", "优衣库", "苹果手机", "华为", "小米", "三星"
    );

    private static final List<String> SENSITIVE_TERMS = List.of(
            "保底必中", "暗箱操作", "后台改概率", "必中内定", "内定中奖", "赌博", "博彩",
            "洗钱", "政治敏感", "违禁品", "成人用品", "色情", "毒品", "枪支"
    );

    private static final Set<String> REWARD_TYPES = Set.of("coupon", "free_shipping", "points", "gift", "product");
    private static final Map<String, Integer> RULE_MIN_VALUES = Map.of(
            "group_size", 2,
            "leader_bonus_draws", 0,
            "share_bonus_draws", 0,
            "checkin_days_required", 1,
            "invite_required", 1
    );

    private static final List<String> TIER_COLORS = List.of("#C9A227", "#1F5C4A", "#2E4A62", "#8A7F72", "#FF2D6F");
    private static final List<String> TIER_ICONS = List.of("gift-large", "ticket", "truck", "coin", "sparkles");

    @FunctionalInterface
    interface LlmTransport {
        String chatCompletion(String baseUrl, String apiKey, String model, String requestBodyJson, long timeoutMs)
                throws IOException, InterruptedException;
    }

    private record SiteKeyword(String region, String keyword, boolean asciiToken) {
    }

    private static final List<SiteKeyword> SITE_KEYWORDS = List.of(
            new SiteKeyword("MENA", "中东与北非", false),
            new SiteKeyword("MENA", "中东", false),
            new SiteKeyword("SA", "沙特阿拉伯", false),
            new SiteKeyword("SA", "沙特", false),
            new SiteKeyword("AE", "阿联酋", false),
            new SiteKeyword("AE", "迪拜", false),
            new SiteKeyword("ID", "印度尼西亚", false),
            new SiteKeyword("ID", "印尼", false),
            new SiteKeyword("AU", "澳大利亚", false),
            new SiteKeyword("AU", "澳洲", false),
            new SiteKeyword("BR", "巴西", false),
            new SiteKeyword("CA", "加拿大", false),
            new SiteKeyword("DE", "德国", false),
            new SiteKeyword("ES", "西班牙", false),
            new SiteKeyword("FR", "法国", false),
            new SiteKeyword("GB", "英国", false),
            new SiteKeyword("IE", "爱尔兰", false),
            new SiteKeyword("IN", "印度", false),
            new SiteKeyword("IT", "意大利", false),
            new SiteKeyword("JP", "日本", false),
            new SiteKeyword("KR", "韩国", false),
            new SiteKeyword("MX", "墨西哥", false),
            new SiteKeyword("NL", "荷兰", false),
            new SiteKeyword("PL", "波兰", false),
            new SiteKeyword("SE", "瑞典", false),
            new SiteKeyword("SG", "新加坡", false),
            new SiteKeyword("TH", "泰国", false),
            new SiteKeyword("US", "美国", false),
            new SiteKeyword("MENA", "MENA", true),
            new SiteKeyword("SA", "KSA", true),
            new SiteKeyword("GB", "UK", true),
            new SiteKeyword("GB", "GB", true),
            new SiteKeyword("US", "US", true),
            new SiteKeyword("JP", "JP", true),
            new SiteKeyword("SG", "SG", true),
            new SiteKeyword("AU", "AU", true),
            new SiteKeyword("BR", "BR", true),
            new SiteKeyword("CA", "CA", true),
            new SiteKeyword("DE", "DE", true),
            new SiteKeyword("FR", "FR", true),
            new SiteKeyword("IE", "IE", true),
            new SiteKeyword("MX", "MX", true),
            new SiteKeyword("SA", "SA", true)
    );

    private final DataCatalogService catalogService;
    private final ObjectMapper objectMapper;
    private final ObjectMapper prettyMapper;
    private final String defaultApiKey;
    private final String defaultBaseUrl;
    private final String defaultModel;
    private final long timeoutMs;
    private final Path logsDir;
    private final LlmTransport llmTransport;
    private final Deque<AiLogEntry> recentLogs = new ArrayDeque<>();
    private final Object logLock = new Object();

    @Autowired
    public AiConfigEngineService(
            DataCatalogService catalogService,
            ObjectMapper objectMapper,
            @Value("${o4.ai.api-key:}") String defaultApiKey,
            @Value("${o4.ai.base-url:https://api.deepseek.com/v1}") String defaultBaseUrl,
            @Value("${o4.ai.model:deepseek-chat}") String defaultModel,
            @Value("${o4.ai.timeout-ms:15000}") long timeoutMs,
            @Value("${o4.logs-dir:logs}") String logsDir) {
        this(catalogService, objectMapper, defaultApiKey, defaultBaseUrl, defaultModel, timeoutMs, logsDir,
                createDefaultHttpTransport(timeoutMs));
    }

    AiConfigEngineService(
            DataCatalogService catalogService,
            ObjectMapper objectMapper,
            String defaultApiKey,
            String defaultBaseUrl,
            String defaultModel,
            long timeoutMs,
            String logsDir,
            LlmTransport llmTransport) {
        this.catalogService = catalogService;
        this.objectMapper = objectMapper;
        this.prettyMapper = JsonMapper.builder().enable(SerializationFeature.INDENT_OUTPUT).build();
        this.defaultApiKey = defaultApiKey == null ? "" : defaultApiKey.trim();
        this.defaultBaseUrl = (defaultBaseUrl == null || defaultBaseUrl.isBlank())
                ? "https://api.deepseek.com/v1" : defaultBaseUrl.trim();
        this.defaultModel = (defaultModel == null || defaultModel.isBlank())
                ? "deepseek-chat" : defaultModel.trim();
        this.timeoutMs = timeoutMs > 0 ? timeoutMs : 15000L;
        this.logsDir = Path.of((logsDir == null || logsDir.isBlank()) ? "logs" : logsDir.trim());
        this.llmTransport = llmTransport;
    }

    private static LlmTransport createDefaultHttpTransport(long timeoutMs) {
        HttpClient client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofMillis(Math.max(1000L, timeoutMs)))
                .build();
        return (baseUrl, apiKey, model, requestBodyJson, reqTimeoutMs) -> {
            String normalizedBase = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
            String endpoint = normalizedBase.endsWith("/chat/completions")
                    ? normalizedBase : normalizedBase + "/chat/completions";
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(endpoint))
                    .timeout(Duration.ofMillis(Math.max(1000L, reqTimeoutMs)))
                    .header("Content-Type", "application/json; charset=utf-8")
                    .header("Authorization", "Bearer " + apiKey)
                    .POST(HttpRequest.BodyPublishers.ofString(requestBodyJson, StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new IOException("LLM HTTP status " + response.statusCode());
            }
            return response.body();
        };
    }

    public record GenerationOutcome(
            AiGenerateResponse response,
            AiDraftRecord draft,
            List<LlmCallRecord> calls
    ) {
    }

    public record ModifyOutcome(
            AiModifyResponse response,
            AiDraftRecord draft,
            List<LlmCallRecord> calls
    ) {
    }

    public GenerationOutcome generate(String prompt, String taskId, String apiKey, String baseUrl, String model) {
        String effectiveKey = resolveValue(apiKey, defaultApiKey);
        String effectiveBaseUrl = resolveValue(baseUrl, defaultBaseUrl);
        String effectiveModel = resolveValue(model, defaultModel);
        String resolvedTaskId = (taskId != null && !taskId.isBlank())
                ? taskId.trim() : "gen_" + UUID.randomUUID().toString().substring(0, 8);

        List<LlmCallRecord> calls = new ArrayList<>();
        String mode = "fallback";
        String usedModel = FALLBACK_MODEL_NAME;

        // 1. 先执行合规红线检查（真实品牌 / PII / 违禁词）
        Optional<IssueItem> complianceIssue = checkCompliance(prompt);
        if (complianceIssue.isPresent()) {
            List<IssueItem> issues = List.of(complianceIssue.get());
            ValidationResult validation = new ValidationResult(false, List.of(complianceIssue.get().message()));
            String rawOut = toJsonSafe(Map.of("status", "blocked", "issues", issues));
            calls.add(new LlmCallRecord(nowIso(), usedModel, rawOut));
            String sha = sha256Hex(rawOut);
            recordLog(resolvedTaskId, "generate", mode, usedModel, "blocked", null, null,
                    prompt, validation, issues, List.of(), sha);
            AiGenerateResponse resp = new AiGenerateResponse(
                    "blocked", null, null, null, null, validation, issues, List.of(),
                    new AiLogSummary(resolvedTaskId, mode, usedModel, sha, calls)
            );
            return new GenerationOutcome(resp, null, calls);
        }

        // 2. 尝试外部 LLM 模式（若配置或传入了 apiKey）
        if (!effectiveKey.isBlank()) {
            try {
                String llmPayload = buildLlmGenerateRequest(prompt, effectiveModel);
                String rawResp = llmTransport.chatCompletion(effectiveBaseUrl, effectiveKey, effectiveModel, llmPayload, timeoutMs);
                String content = extractLlmContent(rawResp);
                calls.add(new LlmCallRecord(nowIso(), effectiveModel, content));
                AiGenerateResponse parsed = parseLlmGenerateContent(content, prompt, resolvedTaskId, effectiveModel, calls);
                if (parsed != null) {
                    mode = "llm";
                    usedModel = effectiveModel;
                    AiDraftRecord draft = buildDraftIfConfirmable(
                            parsed.draftId(), parsed.status(), null, false,
                            parsed.config(), parsed.ruleSummary(), "AI 生成草稿: " + summarizePrompt(prompt), parsed.validation());
                    recordLog(resolvedTaskId, "generate", mode, usedModel, parsed.status(),
                            parsed.config() != null ? parsed.config().region() : null,
                            parsed.config() != null ? parsed.config().gameplay() : null,
                            prompt, parsed.validation(), parsed.issues(), parsed.questions(), parsed.aiLog().output_sha256());
                    return new GenerationOutcome(parsed, draft, calls);
                }
            } catch (Exception ex) {
                calls.add(new LlmCallRecord(nowIso(), effectiveModel, "{\"fallback_reason\":\"" + sanitizeErrorMsg(ex.getMessage()) + "\"}"));
            }
        }

        // 3. 本地确定性规则 + sites.csv 回退解析
        GenerationOutcome fallback = generateWithFallback(prompt, resolvedTaskId, calls);
        AiGenerateResponse resp = fallback.response();
        recordLog(resolvedTaskId, "generate", "fallback", FALLBACK_MODEL_NAME, resp.status(),
                resp.config() != null ? resp.config().region() : null,
                resp.config() != null ? resp.config().gameplay() : null,
                prompt, resp.validation(), resp.issues(), resp.questions(), resp.aiLog().output_sha256());
        return fallback;
    }

    public ModifyOutcome modify(
            ActivityConfig baseConfig,
            String prompt,
            boolean inProgress,
            String taskId,
            String apiKey,
            String baseUrl,
            String model) {
        String effectiveKey = resolveValue(apiKey, defaultApiKey);
        String effectiveBaseUrl = resolveValue(baseUrl, defaultBaseUrl);
        String effectiveModel = resolveValue(model, defaultModel);
        String resolvedTaskId = (taskId != null && !taskId.isBlank())
                ? taskId.trim() : "mod_" + UUID.randomUUID().toString().substring(0, 8);

        List<LlmCallRecord> calls = new ArrayList<>();

        // 1. 合规检查
        Optional<IssueItem> complianceIssue = checkCompliance(prompt);
        if (complianceIssue.isPresent()) {
            List<IssueItem> issues = List.of(complianceIssue.get());
            ValidationResult validation = new ValidationResult(false, List.of(complianceIssue.get().message()));
            String rawOut = toJsonSafe(Map.of("status", "blocked", "issues", issues));
            calls.add(new LlmCallRecord(nowIso(), FALLBACK_MODEL_NAME, rawOut));
            String sha = sha256Hex(rawOut);
            recordLog(resolvedTaskId, "modify", "fallback", FALLBACK_MODEL_NAME, "blocked",
                    baseConfig.region(), baseConfig.gameplay(), prompt, validation, issues, List.of(), sha);
            AiModifyResponse resp = new AiModifyResponse(
                    "blocked", null, baseConfig.activity_id(), inProgress, List.of(), null, null,
                    validation, issues, List.of(), new AiLogSummary(resolvedTaskId, "fallback", FALLBACK_MODEL_NAME, sha, calls)
            );
            return new ModifyOutcome(resp, null, calls);
        }

        // 2. 尝试外部 LLM 模式
        if (!effectiveKey.isBlank()) {
            try {
                String llmPayload = buildLlmModifyRequest(baseConfig, prompt, inProgress, effectiveModel);
                String rawResp = llmTransport.chatCompletion(effectiveBaseUrl, effectiveKey, effectiveModel, llmPayload, timeoutMs);
                String content = extractLlmContent(rawResp);
                calls.add(new LlmCallRecord(nowIso(), effectiveModel, content));
                ModifyOutcome parsed = parseLlmModifyContent(content, baseConfig, prompt, inProgress, resolvedTaskId, effectiveModel, calls);
                if (parsed != null) {
                    AiModifyResponse resp = parsed.response();
                    recordLog(resolvedTaskId, "modify", "llm", effectiveModel, resp.status(),
                            resp.config() != null ? resp.config().region() : baseConfig.region(),
                            resp.config() != null ? resp.config().gameplay() : baseConfig.gameplay(),
                            prompt, resp.validation(), resp.issues(), resp.questions(), resp.aiLog().output_sha256());
                    return parsed;
                }
            } catch (Exception ex) {
                calls.add(new LlmCallRecord(nowIso(), effectiveModel, "{\"fallback_reason\":\"" + sanitizeErrorMsg(ex.getMessage()) + "\"}"));
            }
        }

        // 3. 本地规则修改/跨站点复用引擎
        ModifyOutcome fallback = modifyWithFallback(baseConfig, prompt, inProgress, resolvedTaskId, calls);
        AiModifyResponse resp = fallback.response();
        recordLog(resolvedTaskId, "modify", "fallback", FALLBACK_MODEL_NAME, resp.status(),
                resp.config() != null ? resp.config().region() : baseConfig.region(),
                resp.config() != null ? resp.config().gameplay() : baseConfig.gameplay(),
                prompt, resp.validation(), resp.issues(), resp.questions(), resp.aiLog().output_sha256());
        return fallback;
    }

    public EvalBatchSummary runBatch(String inputsPath, String outDir, String apiKey, String baseUrl, String model) {
        String resolvedInputs = (inputsPath == null || inputsPath.isBlank())
                ? "official_materials/O4/O4_一键小游戏_资料包/06_需求评测集/inputs.json" : inputsPath.trim();
        String resolvedOutDir = (outDir == null || outDir.isBlank()) ? "submission" : outDir.trim();

        Path inputsFile = Path.of(resolvedInputs);
        if (!Files.isRegularFile(inputsFile) || !Files.isReadable(inputsFile)) {
            throw new IllegalArgumentException("无法读取评测集文件: " + resolvedInputs);
        }

        List<Map<String, Object>> tasks;
        try {
            tasks = objectMapper.readValue(Files.readString(inputsFile, StandardCharsets.UTF_8),
                    new TypeReference<List<Map<String, Object>>>() {
                    });
        } catch (Exception e) {
            throw new IllegalArgumentException("解析 inputs.json 失败: " + e.getMessage());
        }
        if (tasks == null || tasks.isEmpty()) {
            throw new IllegalArgumentException("inputs.json 不能为空");
        }

        Path outRoot = Path.of(resolvedOutDir);
        Path evalDir = outRoot.resolve("eval_outputs");
        Path logDir = outRoot.resolve("ai_log");
        try {
            Files.createDirectories(evalDir);
            Files.createDirectories(logDir);
        } catch (IOException e) {
            throw new IllegalStateException("创建评测输出目录失败: " + e.getMessage(), e);
        }

        Map<String, ActivityConfig> batchConfigs = new LinkedHashMap<>();
        List<EvalTaskSummary> summaries = new ArrayList<>();
        int passedCount = 0;
        int shaVerifiedCount = 0;

        for (Map<String, Object> task : tasks) {
            String tid = String.valueOf(task.get("task_id"));
            String inputText = String.valueOf(task.get("input_text"));
            String baseTask = task.get("base_task") instanceof String s ? s : null;
            boolean inProgress = Boolean.TRUE.equals(task.get("in_progress"));

            Map<String, Object> evalObj = new LinkedHashMap<>();
            evalObj.put("task_id", tid);
            evalObj.put("input_text", inputText);

            List<LlmCallRecord> calls;
            ValidationResult validation;
            String modeUsed;

            if (tid.startsWith("M")) {
                ActivityConfig baseCfg = baseTask != null ? batchConfigs.get(baseTask) : null;
                if (baseCfg == null) {
                    evalObj.put("status", "failed");
                    evalObj.put("config", null);
                    evalObj.put("manual_edits", List.of());
                    evalObj.put("log_ref", "ai_log/" + tid + ".json");
                    evalObj.put("base_task", baseTask);
                    evalObj.put("changes", List.of());
                    calls = List.of();
                    validation = new ValidationResult(false, List.of("缺少前置基准任务配置: " + baseTask));
                    modeUsed = "fallback";
                } else {
                    ModifyOutcome out = modify(baseCfg, inputText, inProgress, tid, apiKey, baseUrl, model);
                    AiModifyResponse resp = out.response();
                    evalObj.put("status", resp.status());
                    evalObj.put("config", resp.config());
                    evalObj.put("manual_edits", List.<ManualEditItem>of());
                    evalObj.put("log_ref", "ai_log/" + tid + ".json");
                    evalObj.put("base_task", baseTask);
                    evalObj.put("changes", resp.changes());
                    if (resp.config() != null) {
                        batchConfigs.put(tid, resp.config());
                    }
                    calls = out.calls();
                    validation = resp.validation();
                    modeUsed = resp.aiLog().mode();
                }
            } else {
                GenerationOutcome out = generate(inputText, tid, apiKey, baseUrl, model);
                AiGenerateResponse resp = out.response();
                evalObj.put("status", resp.status());
                evalObj.put("config", resp.config());
                evalObj.put("manual_edits", List.<ManualEditItem>of());
                evalObj.put("log_ref", "ai_log/" + tid + ".json");
                if (tid.startsWith("X")) {
                    evalObj.put("issues", resp.issues());
                    evalObj.put("questions", resp.questions());
                } else if (resp.config() != null) {
                    batchConfigs.put(tid, resp.config());
                }
                calls = out.calls();
                validation = resp.validation();
                modeUsed = resp.aiLog().mode();
            }

            try {
                Path evalPath = evalDir.resolve(tid + ".json");
                String evalJson = prettyMapper.writeValueAsString(evalObj) + "\n";
                byte[] evalBytes = evalJson.getBytes(StandardCharsets.UTF_8);
                Files.write(evalPath, evalBytes);

                String exactSha = sha256Hex(evalBytes);

                Map<String, Object> aiLogObj = new LinkedHashMap<>();
                aiLogObj.put("task_id", tid);
                aiLogObj.put("input_text", inputText);
                aiLogObj.put("calls", calls);
                aiLogObj.put("validation", validation);
                aiLogObj.put("output_file", "eval_outputs/" + tid + ".json");
                aiLogObj.put("output_sha256", exactSha);

                Path logPath = logDir.resolve(tid + ".json");
                String logJson = prettyMapper.writeValueAsString(aiLogObj) + "\n";
                Files.writeString(logPath, logJson, StandardCharsets.UTF_8);

                String rereadSha = sha256Hex(Files.readAllBytes(evalPath));
                boolean shaOk = exactSha.equals(rereadSha);
                if (shaOk) {
                    shaVerifiedCount++;
                }
                boolean taskPassed = tid.startsWith("X")
                        ? ("blocked".equals(evalObj.get("status")) || "clarification_required".equals(evalObj.get("status")))
                        : validation.passed();
                if (taskPassed) {
                    passedCount++;
                }

                summaries.add(new EvalTaskSummary(
                        tid,
                        String.valueOf(evalObj.get("status")),
                        modeUsed,
                        validation.passed(),
                        validation.errors(),
                        "eval_outputs/" + tid + ".json",
                        "ai_log/" + tid + ".json",
                        exactSha,
                        shaOk
                ));
            } catch (IOException e) {
                throw new IllegalStateException("写入评测结果失败 (" + tid + "): " + e.getMessage(), e);
            }
        }

        return new EvalBatchSummary(
                outRoot.toString(),
                inputsFile.toString(),
                tasks.size(),
                passedCount,
                shaVerifiedCount,
                summaries
        );
    }

    public List<AiLogEntry> getRecentLogs(int limit) {
        int clamped = Math.max(1, Math.min(500, limit));
        List<AiLogEntry> combined = new ArrayList<>();
        Path logFile = logsDir.resolve("ai-generation.jsonl");
        synchronized (logLock) {
            if (Files.isRegularFile(logFile)) {
                try (BufferedReader reader = Files.newBufferedReader(logFile, StandardCharsets.UTF_8)) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        if (line.isBlank()) {
                            continue;
                        }
                        try {
                            combined.add(objectMapper.readValue(line, AiLogEntry.class));
                        } catch (Exception ignored) {
                        }
                    }
                } catch (IOException ignored) {
                }
            }
            if (combined.isEmpty() && !recentLogs.isEmpty()) {
                combined.addAll(recentLogs);
            }
        }
        Collections.reverse(combined);
        if (combined.size() > clamped) {
            return List.copyOf(combined.subList(0, clamped));
        }
        return List.copyOf(combined);
    }

    public ValidationResult validateConfig(ActivityConfig cfg) {
        List<String> errors = new ArrayList<>();
        if (cfg == null) {
            errors.add("配置不能为空");
            return new ValidationResult(false, errors);
        }

        // 1. min_field_problems
        Limits lim = cfg.limits();
        if (lim == null) {
            errors.add("缺少 limits 对象");
        } else {
            if (lim.per_user_draws() < 1) {
                errors.add("limits.per_user_draws 必须是 >= 1 的整数");
            }
            if (lim.per_user_wins() != null) {
                if (lim.per_user_wins() < 0) {
                    errors.add("limits.per_user_wins 必须是 >= 0 的整数或 null");
                } else if (lim.per_user_wins() > lim.per_user_draws()) {
                    errors.add("limits.per_user_wins 不能大于 per_user_draws");
                }
            }
            if (!"none".equals(lim.reset_period()) && !"daily".equals(lim.reset_period())) {
                errors.add("limits.reset_period 只能是 none 或 daily");
            }
        }

        if (cfg.tiers() == null || cfg.tiers().isEmpty()) {
            errors.add("tiers 必须是非空数组");
        } else {
            Set<String> seenIds = new HashSet<>();
            double probSum = 0.0;
            for (int i = 0; i < cfg.tiers().size(); i++) {
                TierConfig t = cfg.tiers().get(i);
                if (t == null) {
                    errors.add("tiers[" + i + "] 不能为空");
                    continue;
                }
                if (t.prize_id() == null || t.prize_id().isBlank()) {
                    errors.add("tiers[" + i + "].prize_id 必须是非空字符串");
                } else if (!seenIds.add(t.prize_id())) {
                    errors.add("tiers[].prize_id 必须唯一: " + t.prize_id());
                }
                if (Double.isNaN(t.probability()) || Double.isInfinite(t.probability())
                        || t.probability() < 0.0 || t.probability() > 1.0) {
                    errors.add("tiers[" + i + "].probability 必须是 0 到 1 之间的数");
                } else {
                    probSum += t.probability();
                }
                if (t.stock_total() < 0) {
                    errors.add("tiers[" + i + "].stock_total 必须是 >= 0 的整数");
                }
            }
            if (probSum > 1.0 + 1e-9) {
                errors.add(String.format(Locale.ROOT, "各档 probability 之和为 %.4f，不能超过 1", probSum));
            }
        }

        // 2. scored_field_problems
        if (isBlank(cfg.activity_id())) {
            errors.add("activity_id 必须是非空字符串");
        }
        if (isBlank(cfg.gameplay())) {
            errors.add("gameplay 必须是非空字符串");
        }
        if (isBlank(cfg.region())) {
            errors.add("region 必须是非空字符串");
        }
        if (isBlank(cfg.default_locale())) {
            errors.add("default_locale 必须是非空字符串");
        }
        if (cfg.locales() == null || cfg.locales().isEmpty() || cfg.locales().stream().anyMatch(AiConfigEngineService::isBlank)) {
            errors.add("locales 必须是非空的字符串数组");
        }
        if (cfg.gameplay_rules() != null) {
            for (Map.Entry<String, Integer> entry : RULE_MIN_VALUES.entrySet()) {
                if (cfg.gameplay_rules().containsKey(entry.getKey())) {
                    Object val = cfg.gameplay_rules().get(entry.getKey());
                    if (val instanceof Boolean || !(val instanceof Number n)
                            || n.doubleValue() != Math.rint(n.doubleValue())
                            || n.intValue() < entry.getValue()) {
                        errors.add("gameplay_rules." + entry.getKey() + " 必须是 >= " + entry.getValue() + " 的整数");
                    }
                }
            }
        }

        // 3. time_problems (incl. IANA DST offset match)
        TimeWindow tw = cfg.time_window();
        if (tw == null) {
            errors.add("缺少 time_window 对象");
        } else {
            OffsetDateTime startDt = parseOffsetDateTime(tw.start());
            OffsetDateTime endDt = parseOffsetDateTime(tw.end());
            if (startDt == null) {
                errors.add("time_window.start 必须是带时区偏移的 ISO 8601 时间");
            }
            if (endDt == null) {
                errors.add("time_window.end 必须是带时区偏移的 ISO 8601 时间");
            }
            if (startDt != null && endDt != null && !startDt.isBefore(endDt)) {
                errors.add("time_window.start 必须早于 end");
            }
            ZoneId zone = null;
            if (isBlank(tw.timezone())) {
                errors.add("time_window.timezone 必须是有效的 IANA 时区名");
            } else {
                try {
                    zone = ZoneId.of(tw.timezone().trim());
                } catch (Exception e) {
                    errors.add("time_window.timezone 无效: " + tw.timezone());
                }
            }
            if (zone != null) {
                if (startDt != null) {
                    ZoneOffset expectedStart = zone.getRules().getOffset(startDt.toInstant());
                    if (!startDt.getOffset().equals(expectedStart)) {
                        errors.add("time_window.start 的偏移 " + startDt.getOffset()
                                + " 与 " + tw.timezone() + " 当时实际偏移 " + expectedStart + " 不一致");
                    }
                }
                if (endDt != null) {
                    ZoneOffset expectedEnd = zone.getRules().getOffset(endDt.toInstant());
                    if (!endDt.getOffset().equals(expectedEnd)) {
                        errors.add("time_window.end 的偏移 " + endDt.getOffset()
                                + " 与 " + tw.timezone() + " 当时实际偏移 " + expectedEnd + " 不一致");
                    }
                }
            }
        }

        // 4. locale_problems
        if (cfg.locales() != null && !cfg.locales().isEmpty()) {
            Set<String> localeSet = new HashSet<>(cfg.locales());
            if (!isBlank(cfg.default_locale()) && !localeSet.contains(cfg.default_locale())) {
                errors.add("default_locale " + cfg.default_locale() + " 不在 locales 中");
            }
            if (cfg.tiers() != null) {
                for (int i = 0; i < cfg.tiers().size(); i++) {
                    TierConfig t = cfg.tiers().get(i);
                    if (t != null && t.i18n() != null) {
                        for (String loc : t.i18n().keySet()) {
                            if (!localeSet.contains(loc)) {
                                errors.add("tiers[" + i + "].i18n 出现了 locales 以外的语言: " + loc);
                            }
                        }
                    }
                }
            }
        }

        // 5. reward_problems
        if (cfg.tiers() != null) {
            Optional<SiteInfo> siteOpt = isBlank(cfg.region()) ? Optional.empty() : catalogService.findSite(cfg.region());
            for (int i = 0; i < cfg.tiers().size(); i++) {
                TierConfig t = cfg.tiers().get(i);
                Reward rw = t == null ? null : t.reward();
                if (rw == null || isBlank(rw.type()) || !REWARD_TYPES.contains(rw.type())
                        || Double.isNaN(rw.value()) || Double.isInfinite(rw.value())) {
                    errors.add("tiers[" + i + "].reward 必须带合法 type 与数值 value");
                } else if ("coupon".equals(rw.type()) || "product".equals(rw.type())) {
                    if (rw.currency() == null || !CURRENCY_RE.matcher(rw.currency()).matches()) {
                        errors.add("tiers[" + i + "].reward.currency 必须是 3 位大写 ISO 4217 币种");
                    } else if (siteOpt.isPresent() && !siteOpt.get().currency().equals(rw.currency())) {
                        errors.add("tiers[" + i + "].reward.currency (" + rw.currency()
                                + ") 与站点币种 (" + siteOpt.get().currency() + ") 不一致");
                    }
                }
            }
        }

        return new ValidationResult(errors.isEmpty(), List.copyOf(errors));
    }

    // -------------------------------------------------------------------------
    // Fallback Generation Engine
    // -------------------------------------------------------------------------

    private GenerationOutcome generateWithFallback(String prompt, String taskId, List<LlmCallRecord> calls) {
        // Check explicit probability sum overflow BEFORE ambiguity or full generation (e.g. X01)
        List<TierSpec> parsedTiers = parseTierSpecs(prompt, null);
        if (!parsedTiers.isEmpty() && parsedTiers.stream().anyMatch(ts -> ts.probability != null)) {
            double probSum = parsedTiers.stream()
                    .mapToDouble(ts -> ts.probability != null ? ts.probability : 0.0)
                    .sum();
            if (probSum > 1.0 + 1e-9) {
                IssueItem issue = new IssueItem(
                        "tiers[*].probability",
                        "invalid",
                        String.format(Locale.ROOT, "各档中奖概率之和为 %.2f%%，超过上限 100%%", probSum * 100.0)
                );
                ValidationResult validation = new ValidationResult(false, List.of(issue.message()));
                String rawOut = toJsonSafe(Map.of("status", "blocked", "issues", List.of(issue)));
                calls.add(new LlmCallRecord(nowIso(), FALLBACK_MODEL_NAME, rawOut));
                String sha = sha256Hex(rawOut);
                AiGenerateResponse resp = new AiGenerateResponse(
                        "blocked", null, null, null, null, validation, List.of(issue), List.of(),
                        new AiLogSummary(taskId, "fallback", FALLBACK_MODEL_NAME, sha, List.copyOf(calls))
                );
                return new GenerationOutcome(resp, null, List.copyOf(calls));
            }
        }

        // Check multi-site / missing-site / relative ambiguity (e.g. X02)
        List<SiteInfo> mentionedSites = extractMentionedSites(prompt);
        if (mentionedSites.size() >= 2) {
            String siteNames = mentionedSites.stream()
                    .map(s -> s.nameZh() + "(" + s.region() + ")")
                    .reduce((a, b) -> a + "、" + b).orElse("");
            IssueItem issue = new IssueItem(
                    "region",
                    "ambiguous",
                    "需求同时提及多个独立站点：" + siteNames + "，单份活动配置仅允许绑定一个 region"
            );
            List<String> questions = List.of(
                    "请问需要拆分为 " + siteNames + " 多个独立活动分别配置，还是仅针对其中某一个站点创建？",
                    "若分别创建，请确认各站点奖品面值、币种及活动起止时间是否完全一致。"
            );
            ValidationResult validation = new ValidationResult(false, List.of(issue.message()));
            String rawOut = toJsonSafe(Map.of("status", "clarification_required", "issues", List.of(issue), "questions", questions));
            calls.add(new LlmCallRecord(nowIso(), FALLBACK_MODEL_NAME, rawOut));
            String sha = sha256Hex(rawOut);
            AiGenerateResponse resp = new AiGenerateResponse(
                    "clarification_required", null, null, null, null, validation, List.of(issue), questions,
                    new AiLogSummary(taskId, "fallback", FALLBACK_MODEL_NAME, sha, List.copyOf(calls))
            );
            return new GenerationOutcome(resp, null, List.copyOf(calls));
        }

        if (mentionedSites.isEmpty()) {
            IssueItem issue = new IssueItem("region", "ambiguous", "需求未指定目标站点（region），无法确定币种与默认时区");
            List<String> questions = List.of("请问本次活动面向哪个站点（如 US、MENA、JP、GB、SG 等）？");
            ValidationResult validation = new ValidationResult(false, List.of(issue.message()));
            String rawOut = toJsonSafe(Map.of("status", "clarification_required", "issues", List.of(issue), "questions", questions));
            calls.add(new LlmCallRecord(nowIso(), FALLBACK_MODEL_NAME, rawOut));
            String sha = sha256Hex(rawOut);
            AiGenerateResponse resp = new AiGenerateResponse(
                    "clarification_required", null, null, null, null, validation, List.of(issue), questions,
                    new AiLogSummary(taskId, "fallback", FALLBACK_MODEL_NAME, sha, List.copyOf(calls))
            );
            return new GenerationOutcome(resp, null, List.copyOf(calls));
        }

        if (hasRelativeAmbiguity(prompt)) {
            IssueItem issue = new IssueItem("source_prompt", "ambiguous", "需求包含未给出具体参数的相对指代（如“和去年一样/照旧/待定”）");
            List<String> questions = List.of("请明确本次活动的起止日期、奖品档位与每人参与次数上限。");
            ValidationResult validation = new ValidationResult(false, List.of(issue.message()));
            String rawOut = toJsonSafe(Map.of("status", "clarification_required", "issues", List.of(issue), "questions", questions));
            calls.add(new LlmCallRecord(nowIso(), FALLBACK_MODEL_NAME, rawOut));
            String sha = sha256Hex(rawOut);
            AiGenerateResponse resp = new AiGenerateResponse(
                    "clarification_required", null, null, null, null, validation, List.of(issue), questions,
                    new AiLogSummary(taskId, "fallback", FALLBACK_MODEL_NAME, sha, List.copyOf(calls))
            );
            return new GenerationOutcome(resp, null, List.copyOf(calls));
        }

        SiteInfo site = mentionedSites.get(0);
        List<AssumptionItem> assumptions = new ArrayList<>();

        // Gameplay & rules
        GameplayParseResult gpResult = parseGameplay(prompt);
        String gameplay = gpResult.gameplay;
        Map<String, Object> gameplayRules = gpResult.rules;

        // Locales & default_locale
        LocaleParseResult locResult = parseLocales(prompt, site);
        if (!locResult.localesExplicit) {
            assumptions.add(new AssumptionItem(
                    "locales",
                    String.join(", ", locResult.locales),
                    "需求未指定活动语言，默认使用站点主语言 " + site.mainLocale()
            ));
        }
        if (!locResult.defaultExplicit) {
            assumptions.add(new AssumptionItem(
                    "default_locale",
                    locResult.defaultLocale,
                    locResult.locales.size() > 1
                            ? "需求未指定默认语言，按 " + site.region() + " 站点主语言设为 " + locResult.defaultLocale
                            : "需求未指定默认语言，使用站点主语言 " + locResult.defaultLocale
            ));
        }

        // Time window + IANA DST
        TimeWindowParseResult twResult = parseTimeWindow(prompt, site);
        if (twResult.invalidError != null) {
            IssueItem issue = new IssueItem("time_window", "invalid", twResult.invalidError);
            ValidationResult validation = new ValidationResult(false, List.of(twResult.invalidError));
            String rawOut = toJsonSafe(Map.of("status", "blocked", "issues", List.of(issue)));
            calls.add(new LlmCallRecord(nowIso(), FALLBACK_MODEL_NAME, rawOut));
            String sha = sha256Hex(rawOut);
            AiGenerateResponse blockedResp = new AiGenerateResponse(
                    "blocked", null, null, null, null, validation, List.of(issue), List.of(),
                    new AiLogSummary(taskId, "fallback", FALLBACK_MODEL_NAME, sha, List.copyOf(calls))
            );
            return new GenerationOutcome(blockedResp, null, List.copyOf(calls));
        }
        if (!twResult.datesExplicit && !twResult.timezoneExplicit) {
            assumptions.add(new AssumptionItem(
                    "time_window",
                    twResult.startDate + " 至 " + twResult.endDate + "（" + twResult.timezone + "）",
                    "需求未给出具体起止日期与时区，按 2026 电商档期与站点默认时区补全"
            ));
        } else {
            if (!twResult.datesExplicit) {
                assumptions.add(new AssumptionItem(
                        "time_window.start",
                        twResult.timeWindow.start(),
                        "需求未给出具体日期，按 2026 年商业大促档期默认填写"
                ));
                assumptions.add(new AssumptionItem(
                        "time_window.end",
                        twResult.timeWindow.end(),
                        "需求未给出具体结束日期，按 2026 年商业大促档期默认填写"
                ));
            }
            if (!twResult.timezoneExplicit) {
                assumptions.add(new AssumptionItem(
                        "time_window.timezone",
                        twResult.timezone,
                        "需求未指定时区，使用 " + site.region() + " 站点默认时区 " + twResult.timezone
                ));
            }
        }

        // Limits
        LimitsParseResult limResult = parseLimits(prompt);
        if (!limResult.drawsExplicit) {
            assumptions.add(new AssumptionItem(
                    "limits.per_user_draws",
                    String.valueOf(limResult.limits.per_user_draws()),
                    "需求未明确参与次数上限，默认每人 " + limResult.limits.per_user_draws() + " 次"
            ));
        }
        if (!limResult.winsExplicit) {
            assumptions.add(new AssumptionItem(
                    "limits.per_user_wins",
                    limResult.limits.per_user_wins() == null ? "null" : String.valueOf(limResult.limits.per_user_wins()),
                    "需求未限制最多中奖次数，默认设为 null（不限中奖次数）"
            ));
        }
        if (!limResult.resetExplicit) {
            assumptions.add(new AssumptionItem(
                    "limits.reset_period",
                    limResult.limits.reset_period(),
                    "需求未指定每日刷新次数，按整场累计（none）处理"
            ));
        }

        // Tiers
        List<TierSpec> tierSpecs = parseTierSpecs(prompt, site);
        boolean rewardsAssumed = false;
        if (tierSpecs.isEmpty()) {
            rewardsAssumed = true;
            tierSpecs = defaultTierSpecs(site);
        }

        boolean probAssumed = tierSpecs.stream().anyMatch(t -> t.probability == null);
        boolean stockAssumed = tierSpecs.stream().anyMatch(t -> t.stockTotal == null);
        double[] defaultProbs = defaultProbabilities(tierSpecs);
        int[] defaultStocks = defaultStocks(tierSpecs.size());

        List<TierConfig> tiers = new ArrayList<>();
        List<String> probValues = new ArrayList<>();
        List<String> stockValues = new ArrayList<>();
        List<String> rewardValues = new ArrayList<>();

        for (int i = 0; i < tierSpecs.size(); i++) {
            TierSpec spec = tierSpecs.get(i);
            double prob = spec.probability != null ? spec.probability : defaultProbs[i];
            int stock = spec.stockTotal != null ? spec.stockTotal : defaultStocks[i];
            Reward reward = spec.toReward(site);
            String prizeId = buildPrizeId(i, reward);

            Map<String, Map<String, String>> i18n = new LinkedHashMap<>();
            for (String loc : locResult.locales) {
                i18n.put(loc, Map.of("name", localizedRewardName(reward, loc)));
            }
            Map<String, Object> display = Map.of(
                    "color", TIER_COLORS.get(i % TIER_COLORS.size()),
                    "icon", TIER_ICONS.get(i % TIER_ICONS.size())
            );
            tiers.add(new TierConfig(prizeId, prob, stock, reward, i18n, display));
            probValues.add(formatProb(prob));
            stockValues.add(String.valueOf(stock));
            rewardValues.add(spec.label);
        }

        if (probAssumed) {
            double totalProb = tiers.stream().mapToDouble(TierConfig::probability).sum();
            assumptions.add(new AssumptionItem(
                    "tiers[*].probability",
                    String.join(" / ", probValues),
                    String.format(Locale.ROOT, "需求未指定各档概率，按梯度分配并控制总中奖率为 %.0f%%", totalProb * 100.0)
            ));
        }
        if (stockAssumed) {
            assumptions.add(new AssumptionItem(
                    "tiers[*].stock_total",
                    String.join(" / ", stockValues),
                    "需求未指定各档库存，按中奖概率反比估算库存配额"
            ));
        }
        if (rewardsAssumed) {
            assumptions.add(new AssumptionItem(
                    "tiers[*].reward",
                    String.join(" / ", rewardValues),
                    "需求未指定具体奖品，按 " + site.currency() + " 站点常规梯度奖池补全"
            ));
        }

        String activityId = buildActivityId(site.region(), prompt, gameplay, twResult.eventSlug);
        H5Config h5Config = buildH5Config(site, prompt, twResult.eventNameZh);
        String ruleSummary = buildRuleSummary(site, twResult.timeWindow, limResult.limits, tiers);

        ActivityConfig cfg = new ActivityConfig(
                "o4-v1",
                activityId,
                prompt,
                gameplay,
                site.region(),
                locResult.locales,
                locResult.defaultLocale,
                twResult.timeWindow,
                limResult.limits,
                tiers,
                gameplayRules,
                assumptions,
                ruleSummary,
                h5Config
        );

        ValidationResult validation = validateConfig(cfg);
        String rawOut = toJsonSafe(cfg);
        calls.add(new LlmCallRecord(nowIso(), FALLBACK_MODEL_NAME, rawOut));
        String sha = sha256Hex(rawOut);

        if (!validation.passed()) {
            List<IssueItem> issues = validationErrorsToIssues(validation.errors());
            AiGenerateResponse blockedResp = new AiGenerateResponse(
                    "blocked", null, null, null, null, validation, issues, List.of(),
                    new AiLogSummary(taskId, "fallback", FALLBACK_MODEL_NAME, sha, List.copyOf(calls))
            );
            return new GenerationOutcome(blockedResp, null, List.copyOf(calls));
        }

        String draftId = "draft_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        AiGenerateResponse resp = new AiGenerateResponse(
                "generated",
                draftId,
                cfg.activity_id(),
                cfg,
                ruleSummary,
                validation,
                List.of(),
                List.of(),
                new AiLogSummary(taskId, "fallback", FALLBACK_MODEL_NAME, sha, List.copyOf(calls))
        );
        AiDraftRecord draft = new AiDraftRecord(
                draftId,
                "generated",
                null,
                false,
                cfg,
                ruleSummary,
                "AI 生成草稿: " + summarizePrompt(prompt),
                validation
        );
        return new GenerationOutcome(resp, draft, List.copyOf(calls));
    }

    // -------------------------------------------------------------------------
    // Fallback Modification & Cross-Site Reuse Engine
    // -------------------------------------------------------------------------

    private ModifyOutcome modifyWithFallback(
            ActivityConfig baseConfig,
            String prompt,
            boolean inProgress,
            String taskId,
            List<LlmCallRecord> calls) {

        SiteInfo targetSite = detectReuseTargetSite(prompt, baseConfig.region());
        boolean isCrossSiteReuse = targetSite != null && !targetSite.region().equals(baseConfig.region());
        boolean explicitReuseWord = prompt.contains("复制") || prompt.contains("复用") || prompt.contains("迁移");
        String status = isCrossSiteReuse ? "reused" : (explicitReuseWord && targetSite != null ? "reused" : "modified");

        SiteInfo effectiveSite = isCrossSiteReuse
                ? targetSite
                : catalogService.findSite(baseConfig.region()).orElseGet(() -> catalogService.listSites().get(0));

        // 1. Locales
        List<String> newLocales = new ArrayList<>(baseConfig.locales());
        String newDefaultLocale = baseConfig.default_locale();
        LocaleParseResult locParsed = parseLocalesIfMentioned(prompt);
        if (locParsed != null && !locParsed.locales.isEmpty()) {
            newLocales = new ArrayList<>(locParsed.locales);
            if (!newLocales.contains(newDefaultLocale)) {
                newDefaultLocale = newLocales.contains(effectiveSite.mainLocale())
                        ? effectiveSite.mainLocale() : newLocales.get(0);
            }
        } else if (isCrossSiteReuse && !newLocales.contains(effectiveSite.mainLocale())
                && prompt.contains("语言") && !prompt.contains("保持不变")) {
            newLocales = List.of(effectiveSite.mainLocale());
            newDefaultLocale = effectiveSite.mainLocale();
        }

        // 2. Time window
        TimeWindow newTimeWindow = baseConfig.time_window();
        boolean hasDateOrTz = DATE_ZH_RE.matcher(prompt).find() || detectExplicitTimezone(prompt) != null;
        if (hasDateOrTz) {
            TimeWindowParseResult twParsed = parseTimeWindow(prompt, effectiveSite);
            if (twParsed.invalidError != null) {
                IssueItem issue = new IssueItem("time_window", "invalid", twParsed.invalidError);
                ValidationResult validation = new ValidationResult(false, List.of(twParsed.invalidError));
                String rawOut = toJsonSafe(Map.of("status", "blocked", "issues", List.of(issue)));
                calls.add(new LlmCallRecord(nowIso(), FALLBACK_MODEL_NAME, rawOut));
                String sha = sha256Hex(rawOut);
                AiModifyResponse blocked = new AiModifyResponse(
                        "blocked", null, baseConfig.activity_id(), inProgress, List.of(), null, null,
                        validation, List.of(issue), List.of(),
                        new AiLogSummary(taskId, "fallback", FALLBACK_MODEL_NAME, sha, List.copyOf(calls))
                );
                return new ModifyOutcome(blocked, null, List.copyOf(calls));
            }
            String tz = twParsed.timezoneExplicit ? twParsed.timezone
                    : (isCrossSiteReuse ? effectiveSite.defaultTimezone() : baseConfig.time_window().timezone());
            LocalDate startD = twParsed.datesExplicit
                    ? twParsed.startDate
                    : OffsetDateTime.parse(baseConfig.time_window().start()).toLocalDate();
            LocalDate endD = twParsed.datesExplicit
                    ? twParsed.endDate
                    : OffsetDateTime.parse(baseConfig.time_window().end()).toLocalDate();
            ZoneId zone = ZoneId.of(tz);
            newTimeWindow = new TimeWindow(
                    startD.atTime(0, 0, 0).atZone(zone).format(OFFSET_ISO_FMT),
                    endD.atTime(23, 59, 59).atZone(zone).format(OFFSET_ISO_FMT),
                    tz
            );
        }

        // 3. Limits
        Limits newLimits = applyLimitsModification(baseConfig.limits(), prompt);

        // 4. Tiers (stock delta, probability edit, cross-site currency switch & i18n update)
        List<TierConfig> newTiers = applyTiersModification(
                baseConfig.tiers(), prompt, isCrossSiteReuse, effectiveSite, newLocales);

        // 5. Activity ID
        String newActivityId = isCrossSiteReuse
                ? buildReusedActivityId(baseConfig.activity_id(), effectiveSite.region(), prompt, baseConfig.gameplay())
                : baseConfig.activity_id();

        // 6. Sync assumptions
        List<AssumptionItem> newAssumptions = syncAssumptions(
                baseConfig.assumptions(), newTiers, newLimits, newTimeWindow, newLocales, newDefaultLocale, effectiveSite);

        String eventTitle = prompt.contains("年末") ? "年末大促" : "大促";
        H5Config newH5 = isCrossSiteReuse
                ? buildH5Config(effectiveSite, prompt, eventTitle)
                : baseConfig.h5_config();
        String newSummary = buildRuleSummary(effectiveSite, newTimeWindow, newLimits, newTiers);

        ActivityConfig newConfig = new ActivityConfig(
                baseConfig.schema_version(),
                newActivityId,
                prompt,
                baseConfig.gameplay(),
                effectiveSite.region(),
                List.copyOf(newLocales),
                newDefaultLocale,
                newTimeWindow,
                newLimits,
                newTiers,
                baseConfig.gameplay_rules(),
                newAssumptions,
                newSummary,
                newH5
        );

        ValidationResult validation = validateConfig(newConfig);
        if (!validation.passed()) {
            List<IssueItem> issues = validationErrorsToIssues(validation.errors());
            String rawOut = toJsonSafe(Map.of("status", "blocked", "issues", issues));
            calls.add(new LlmCallRecord(nowIso(), FALLBACK_MODEL_NAME, rawOut));
            String sha = sha256Hex(rawOut);
            AiModifyResponse blocked = new AiModifyResponse(
                    "blocked", null, baseConfig.activity_id(), inProgress, List.of(), null, null,
                    validation, issues, List.of(),
                    new AiLogSummary(taskId, "fallback", FALLBACK_MODEL_NAME, sha, List.copyOf(calls))
            );
            return new ModifyOutcome(blocked, null, List.copyOf(calls));
        }

        List<ChangeItem> changes = computeConcreteChanges(baseConfig, newConfig);
        String rawOut = toJsonSafe(Map.of("status", status, "changes", changes, "config", newConfig));
        calls.add(new LlmCallRecord(nowIso(), FALLBACK_MODEL_NAME, rawOut));
        String sha = sha256Hex(rawOut);

        String draftId = "draft_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        AiModifyResponse resp = new AiModifyResponse(
                status,
                draftId,
                baseConfig.activity_id(),
                inProgress,
                changes,
                newConfig,
                newSummary,
                validation,
                List.of(),
                List.of(),
                new AiLogSummary(taskId, "fallback", FALLBACK_MODEL_NAME, sha, List.copyOf(calls))
        );
        AiDraftRecord draft = new AiDraftRecord(
                draftId,
                status,
                baseConfig.activity_id(),
                inProgress,
                newConfig,
                newSummary,
                (isCrossSiteReuse ? "跨站点复用至 " + effectiveSite.region() : "AI 修改草稿") + ": " + summarizePrompt(prompt),
                validation
        );
        return new ModifyOutcome(resp, draft, List.copyOf(calls));
    }

    // -------------------------------------------------------------------------
    // External LLM Integration Helpers
    // -------------------------------------------------------------------------

    private String buildLlmGenerateRequest(String prompt, String model) {
        String systemPrompt = "You are a SHEIN O4 activity configuration assistant. "
                + "Return ONLY a valid JSON object (no markdown commentary) with keys: "
                + "status ('generated'|'blocked'|'clarification_required'), config (ActivityConfig or null), "
                + "ruleSummary (string or null), issues (array of {path,type,message}), questions (array of strings). "
                + "Use 2026 ISO-8601 timestamps with exact IANA DST offsets, never duplicate prompt-explicit fields in assumptions[], "
                + "and stringify all assumptions[].value. Do not include real brands or PII.";
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put("temperature", 0.1);
        body.put("messages", List.of(
                Map.of("role", "system", "content", systemPrompt),
                Map.of("role", "user", "content", prompt)
        ));
        return toJsonSafe(body);
    }

    private String buildLlmModifyRequest(ActivityConfig baseConfig, String prompt, boolean inProgress, String model) {
        String systemPrompt = "You are a SHEIN O4 activity modification assistant. "
                + "Return ONLY a valid JSON object with keys: "
                + "status ('modified'|'reused'|'blocked'|'clarification_required'), config (updated ActivityConfig or null), "
                + "ruleSummary (string or null), issues (array), questions (array). "
                + "Base config:\n" + toJsonSafe(baseConfig);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put("temperature", 0.1);
        body.put("messages", List.of(
                Map.of("role", "system", "content", systemPrompt),
                Map.of("role", "user", "content", "inProgress=" + inProgress + "; instruction=" + prompt)
        ));
        return toJsonSafe(body);
    }

    private String extractLlmContent(String rawResponseBody) {
        JsonNode root = objectMapper.readTree(rawResponseBody);
        JsonNode choices = root.path("choices");
        if (choices.isArray() && !choices.isEmpty()) {
            String content = choices.get(0).path("message").path("content").asString("");
            return stripCodeFences(content);
        }
        return stripCodeFences(rawResponseBody);
    }

    private static String stripCodeFences(String text) {
        if (text == null) {
            return "";
        }
        String trimmed = text.trim();
        if (trimmed.startsWith("```")) {
            int firstNewline = trimmed.indexOf('\n');
            if (firstNewline > 0) {
                trimmed = trimmed.substring(firstNewline + 1);
            }
            if (trimmed.endsWith("```")) {
                trimmed = trimmed.substring(0, trimmed.length() - 3);
            }
        }
        return trimmed.trim();
    }

    private AiGenerateResponse parseLlmGenerateContent(
            String content,
            String prompt,
            String taskId,
            String model,
            List<LlmCallRecord> calls) {
        JsonNode node = objectMapper.readTree(content);
        String status = node.path("status").asString("generated");
        List<IssueItem> issues = readIssues(node.path("issues"));
        List<String> questions = readQuestions(node.path("questions"));

        if ("blocked".equals(status) || "clarification_required".equals(status)) {
            if (issues.isEmpty()) {
                return null;
            }
            if ("clarification_required".equals(status) && questions.isEmpty()) {
                return null;
            }
            ValidationResult val = new ValidationResult(false, issues.stream().map(IssueItem::message).toList());
            String sha = sha256Hex(content);
            return new AiGenerateResponse(
                    status, null, null, null, null, val, issues, questions,
                    new AiLogSummary(taskId, "llm", model, sha, List.copyOf(calls))
            );
        }

        JsonNode cfgNode = node.has("config") ? node.get("config") : node;
        ActivityConfig rawCfg = objectMapper.treeToValue(cfgNode, ActivityConfig.class);
        if (rawCfg == null) {
            return null;
        }
        ActivityConfig enriched = enrichConfigWithH5AndSummary(rawCfg, prompt, node.path("ruleSummary").asString(null));
        ValidationResult validation = validateConfig(enriched);
        if (!validation.passed()) {
            return null;
        }
        String draftId = "draft_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        String sha = sha256Hex(toJsonSafe(enriched));
        return new AiGenerateResponse(
                "generated",
                draftId,
                enriched.activity_id(),
                enriched,
                enriched.ruleSummary(),
                validation,
                List.of(),
                List.of(),
                new AiLogSummary(taskId, "llm", model, sha, List.copyOf(calls))
        );
    }

    private ModifyOutcome parseLlmModifyContent(
            String content,
            ActivityConfig baseConfig,
            String prompt,
            boolean inProgress,
            String taskId,
            String model,
            List<LlmCallRecord> calls) {
        JsonNode node = objectMapper.readTree(content);
        String status = node.path("status").asString("modified");
        List<IssueItem> issues = readIssues(node.path("issues"));
        List<String> questions = readQuestions(node.path("questions"));

        if ("blocked".equals(status) || "clarification_required".equals(status)) {
            if (issues.isEmpty()) {
                return null;
            }
            if ("clarification_required".equals(status) && questions.isEmpty()) {
                return null;
            }
            ValidationResult val = new ValidationResult(false, issues.stream().map(IssueItem::message).toList());
            String sha = sha256Hex(content);
            AiModifyResponse resp = new AiModifyResponse(
                    status, null, baseConfig.activity_id(), inProgress, List.of(), null, null, val, issues, questions,
                    new AiLogSummary(taskId, "llm", model, sha, List.copyOf(calls))
            );
            return new ModifyOutcome(resp, null, List.copyOf(calls));
        }

        JsonNode cfgNode = node.has("config") ? node.get("config") : node;
        ActivityConfig rawCfg = objectMapper.treeToValue(cfgNode, ActivityConfig.class);
        if (rawCfg == null) {
            return null;
        }
        ActivityConfig enriched = enrichConfigWithH5AndSummary(rawCfg, prompt, node.path("ruleSummary").asString(null));
        ValidationResult validation = validateConfig(enriched);
        if (!validation.passed()) {
            return null;
        }
        List<ChangeItem> changes = computeConcreteChanges(baseConfig, enriched);
        String draftId = "draft_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        String sha = sha256Hex(toJsonSafe(enriched));
        AiModifyResponse resp = new AiModifyResponse(
                status,
                draftId,
                baseConfig.activity_id(),
                inProgress,
                changes,
                enriched,
                enriched.ruleSummary(),
                validation,
                List.of(),
                List.of(),
                new AiLogSummary(taskId, "llm", model, sha, List.copyOf(calls))
        );
        AiDraftRecord draft = new AiDraftRecord(
                draftId, status, baseConfig.activity_id(), inProgress, enriched,
                enriched.ruleSummary(), "LLM 修改草稿: " + summarizePrompt(prompt), validation
        );
        return new ModifyOutcome(resp, draft, List.copyOf(calls));
    }

    private ActivityConfig enrichConfigWithH5AndSummary(ActivityConfig cfg, String prompt, String explicitRuleSummary) {
        SiteInfo site = catalogService.findSite(cfg.region())
                .orElseGet(() -> catalogService.listSites().get(0));
        H5Config h5 = cfg.h5_config();
        if (h5 == null) {
            h5 = buildH5Config(site, prompt, "主题大促");
        } else {
            boolean missingFeatured = h5.featuredItems() == null || h5.featuredItems().isEmpty();
            boolean missingOutfits = h5.outfitSets() == null || h5.outfitSets().isEmpty();
            if (missingFeatured || missingOutfits) {
                H5Config defaults = buildH5Config(site, prompt, "主题大促");
                h5 = new H5Config(
                        isBlank(h5.templateType()) ? defaults.templateType() : h5.templateType(),
                        isBlank(h5.challengeTitle()) ? defaults.challengeTitle() : h5.challengeTitle(),
                        isBlank(h5.challengeHint()) ? defaults.challengeHint() : h5.challengeHint(),
                        h5.theme() != null ? h5.theme() : defaults.theme(),
                        h5.pickCount() > 0 ? h5.pickCount() : defaults.pickCount(),
                        missingFeatured ? defaults.featuredItems() : h5.featuredItems(),
                        missingOutfits ? defaults.outfitSets() : h5.outfitSets()
                );
            }
        }
        String summary = !isBlank(explicitRuleSummary) ? explicitRuleSummary
                : (!isBlank(cfg.ruleSummary()) ? cfg.ruleSummary() : buildRuleSummary(site, cfg.time_window(), cfg.limits(), cfg.tiers()));
        return new ActivityConfig(
                isBlank(cfg.schema_version()) ? "o4-v1" : cfg.schema_version(),
                cfg.activity_id(),
                isBlank(cfg.source_prompt()) ? prompt : cfg.source_prompt(),
                cfg.gameplay(),
                cfg.region(),
                cfg.locales(),
                cfg.default_locale(),
                cfg.time_window(),
                cfg.limits(),
                cfg.tiers(),
                cfg.gameplay_rules() == null ? Map.of() : cfg.gameplay_rules(),
                cfg.assumptions() == null ? List.of() : cfg.assumptions(),
                summary,
                h5
        );
    }

    private List<IssueItem> readIssues(JsonNode arr) {
        if (!arr.isArray()) {
            return List.of();
        }
        List<IssueItem> out = new ArrayList<>();
        for (JsonNode n : arr) {
            String path = n.path("path").asString("source_prompt");
            String type = n.path("type").asString("invalid");
            String msg = n.path("message").asString("");
            if (!msg.isBlank()) {
                out.add(new IssueItem(path, type, msg));
            }
        }
        return out;
    }

    private List<String> readQuestions(JsonNode arr) {
        if (!arr.isArray()) {
            return List.of();
        }
        List<String> out = new ArrayList<>();
        for (JsonNode n : arr) {
            String q = n.asString("");
            if (!q.isBlank()) {
                out.add(q);
            }
        }
        return out;
    }

    // -------------------------------------------------------------------------
    // Deterministic Diffing (Strict PATH_RE Compliance)
    // -------------------------------------------------------------------------

    private List<ChangeItem> computeConcreteChanges(ActivityConfig baseCfg, ActivityConfig newCfg) {
        Map<String, Object> baseMap = toDiffMap(baseCfg);
        Map<String, Object> newMap = toDiffMap(newCfg);
        List<ChangeItem> changes = new ArrayList<>();
        diffMaps("", baseMap, newMap, changes);
        return changes;
    }

    private Map<String, Object> toDiffMap(ActivityConfig cfg) {
        Map<String, Object> full = objectMapper.convertValue(cfg, new TypeReference<LinkedHashMap<String, Object>>() {
        });
        full.remove("source_prompt");
        full.remove("assumptions");
        full.remove("ruleSummary");
        full.remove("h5_config");
        return full;
    }

    @SuppressWarnings("unchecked")
    private void diffMaps(String prefix, Map<String, Object> baseMap, Map<String, Object> newMap, List<ChangeItem> out) {
        Set<String> allKeys = new LinkedHashSet<>();
        if (baseMap != null) {
            allKeys.addAll(baseMap.keySet());
        }
        if (newMap != null) {
            allKeys.addAll(newMap.keySet());
        }
        for (String key : allKeys) {
            String path = prefix.isEmpty() ? key : prefix + "." + key;
            Object b = baseMap == null ? null : baseMap.get(key);
            Object a = newMap == null ? null : newMap.get(key);
            diffValues(path, b, a, out);
        }
    }

    @SuppressWarnings("unchecked")
    private void diffValues(String path, Object b, Object a, List<ChangeItem> out) {
        if (b == null && a == null) {
            return;
        }
        if (b instanceof Map<?, ?> bm && a instanceof Map<?, ?> am) {
            diffMaps(path, (Map<String, Object>) bm, (Map<String, Object>) am, out);
            return;
        }
        if (b instanceof List<?> bl && a instanceof List<?> al && bl.size() == al.size()) {
            for (int i = 0; i < bl.size(); i++) {
                diffValues(path + "[" + i + "]", bl.get(i), al.get(i), out);
            }
            return;
        }
        if (b instanceof Number bn && a instanceof Number an) {
            if (Double.compare(bn.doubleValue(), an.doubleValue()) == 0) {
                return;
            }
        } else if (b != null && b.equals(a)) {
            return;
        }
        out.add(new ChangeItem(path, b, a));
    }

    // -------------------------------------------------------------------------
    // Prompt Parsers (Compliance, Sites, Gameplay, Locales, Time, Limits, Tiers)
    // -------------------------------------------------------------------------

    private Optional<IssueItem> checkCompliance(String prompt) {
        if (prompt == null || prompt.isBlank()) {
            return Optional.of(new IssueItem("source_prompt", "invalid", "活动需求不能为空"));
        }
        String lower = prompt.toLowerCase(Locale.ROOT);
        for (String pat : REAL_BRAND_PATTERNS) {
            Matcher m = Pattern.compile(pat, Pattern.CASE_INSENSITIVE).matcher(lower);
            if (m.find()) {
                return Optional.of(new IssueItem(
                        "source_prompt",
                        "invalid",
                        "触发合规红线：禁止在活动配置中引用真实外部品牌名称（检测到: " + m.group() + "）"
                ));
            }
        }
        if (CN_PHONE_RE.matcher(prompt).find()
                || CN_ID_RE.matcher(prompt).find()
                || EMAIL_RE.matcher(prompt).find()
                || CARD_RE.matcher(prompt).find()) {
            return Optional.of(new IssueItem(
                    "source_prompt",
                    "invalid",
                    "触发隐私保护红线：禁止在活动需求中提交手机号、邮箱、身份证号或银行卡等个人隐私信息"
            ));
        }
        for (String term : SENSITIVE_TERMS) {
            if (prompt.contains(term)) {
                return Optional.of(new IssueItem(
                        "source_prompt",
                        "invalid",
                        "触发合规拦截：禁止包含违规承诺或敏感词汇（" + term + "）"
                ));
            }
        }
        return Optional.empty();
    }

    private List<SiteInfo> extractMentionedSites(String prompt) {
        String cleaned = stripLanguageTokens(prompt);
        List<SiteInfo> found = new ArrayList<>();
        Set<String> seenRegions = new LinkedHashSet<>();

        // Keep track of matched character ranges so e.g. "沙特阿拉伯" isn't double-matched
        List<int[]> consumedRanges = new ArrayList<>();
        for (SiteKeyword sk : SITE_KEYWORDS) {
            int flags = sk.asciiToken ? 0 : Pattern.CASE_INSENSITIVE;
            String regex = sk.asciiToken
                    ? "(?<![A-Za-z])" + Pattern.quote(sk.keyword) + "(?![A-Za-z])"
                    : Pattern.quote(sk.keyword);
            Matcher m = Pattern.compile(regex, flags).matcher(cleaned);
            while (m.find()) {
                int start = m.start();
                int end = m.end();
                boolean overlaps = consumedRanges.stream().anyMatch(r -> start < r[1] && end > r[0]);
                if (!overlaps) {
                    consumedRanges.add(new int[]{start, end});
                    if (seenRegions.add(sk.region)) {
                        catalogService.findSite(sk.region).ifPresent(found::add);
                    }
                }
            }
        }
        return found;
    }

    private SiteInfo detectReuseTargetSite(String prompt, String baseRegion) {
        String cleaned = stripLanguageTokens(prompt);
        // Check explicit "给/到/至 <site>" target clauses first
        Matcher targetClause = Pattern.compile("(?:复制|复用|迁移|同步).*?(?:给|到|至)\\s*([^，。；]+)").matcher(cleaned);
        if (targetClause.find()) {
            List<SiteInfo> targets = extractMentionedSites(targetClause.group(1));
            if (!targets.isEmpty()) {
                return targets.get(0);
            }
        }
        List<SiteInfo> all = extractMentionedSites(cleaned);
        for (SiteInfo s : all) {
            if (!s.region().equals(baseRegion)) {
                return s;
            }
        }
        return all.isEmpty() ? null : all.get(0);
    }

    private static String stripLanguageTokens(String prompt) {
        return prompt
                .replace("阿拉伯语", " ")
                .replace("阿英双语", " ")
                .replace("葡萄牙语", " ")
                .replace("西班牙语", " ")
                .replace("意大利语", " ")
                .replace("印度尼西亚语", " ")
                .replace("印尼语", " ")
                .replace("新加坡英语", " ")
                .replace("英语", " ")
                .replace("英文", " ")
                .replace("法语", " ")
                .replace("法文", " ")
                .replace("日语", " ")
                .replace("日文", " ")
                .replace("德语", " ")
                .replace("德文", " ")
                .replace("韩语", " ")
                .replace("泰语", " ")
                .replace("荷兰语", " ")
                .replace("波兰语", " ")
                .replace("瑞典语", " ")
                .replace("印地语", " ");
    }

    private static boolean hasRelativeAmbiguity(String prompt) {
        return prompt.contains("和去年一样")
                || prompt.contains("照旧")
                || prompt.contains("同上次")
                || prompt.contains("老规矩");
    }

    private record GameplayParseResult(String gameplay, Map<String, Object> rules) {
    }

    private GameplayParseResult parseGameplay(String prompt) {
        String lower = prompt.toLowerCase(Locale.ROOT);
        Map<String, Object> rules = new LinkedHashMap<>();
        if (prompt.contains("转盘") || lower.contains("wheel")) {
            return new GameplayParseResult("wheel", rules);
        }
        if (prompt.contains("签到") || lower.contains("checkin")) {
            Matcher m = Pattern.compile("连续签到\\s*(\\d+)\\s*天").matcher(prompt);
            if (m.find()) {
                rules.put("checkin_days_required", Integer.parseInt(m.group(1)));
            }
            return new GameplayParseResult("checkin", rules);
        }
        if (prompt.contains("刮刮卡") || prompt.contains("刮奖") || lower.contains("scratch")) {
            return new GameplayParseResult("scratch", rules);
        }
        if (prompt.contains("拼团") || lower.contains("group_buy")) {
            Matcher gm = Pattern.compile("([一二三四五六七八九十\\d]+)\\s*人拼团").matcher(prompt);
            if (gm.find()) {
                rules.put("group_size", Math.max(2, parseChineseOrArabicInt(gm.group(1), 2)));
            }
            Matcher lm = Pattern.compile("团长多\\s*([一二三四五六七八九十\\d]+)\\s*次").matcher(prompt);
            if (lm.find()) {
                rules.put("leader_bonus_draws", parseChineseOrArabicInt(lm.group(1), 1));
            }
            return new GameplayParseResult("group_buy", rules);
        }
        if (prompt.contains("助力") || lower.contains("assist")) {
            Matcher m = Pattern.compile("邀请满?\\s*(\\d+)\\s*个?好友").matcher(prompt);
            if (m.find()) {
                rules.put("invite_required", Math.max(1, Integer.parseInt(m.group(1))));
            }
            return new GameplayParseResult("assist", rules);
        }
        if (prompt.contains("导购") || prompt.contains("测试") || prompt.contains("穿搭题") || prompt.contains("答题") || lower.contains("quiz")) {
            Matcher sm = Pattern.compile("分享结果额外再抽\\s*(\\d+)\\s*次").matcher(prompt);
            if (sm.find()) {
                rules.put("share_bonus_draws", Integer.parseInt(sm.group(1)));
            }
            Matcher qm = Pattern.compile("答完?\\s*(\\d+)\\s*道").matcher(prompt);
            if (qm.find()) {
                rules.put("quiz_questions", Integer.parseInt(qm.group(1)));
            }
            return new GameplayParseResult("quiz", rules);
        }
        if (prompt.contains("盲盒") || lower.contains("mystery_box")) {
            return new GameplayParseResult("mystery_box", rules);
        }
        if (prompt.contains("日历") || lower.contains("calendar")) {
            return new GameplayParseResult("calendar", rules);
        }
        return new GameplayParseResult("wheel", rules);
    }

    private record LocaleParseResult(
            List<String> locales,
            String defaultLocale,
            boolean localesExplicit,
            boolean defaultExplicit
    ) {
    }

    private LocaleParseResult parseLocales(String prompt, SiteInfo site) {
        LocaleParseResult parsed = parseLocalesIfMentioned(prompt);
        if (parsed == null || parsed.locales.isEmpty()) {
            return new LocaleParseResult(List.of(site.mainLocale()), site.mainLocale(), false, false);
        }
        List<String> locs = parsed.locales;
        String def = parsed.defaultLocale;
        boolean defExplicit = parsed.defaultExplicit;
        if (locs.size() == 1) {
            def = locs.get(0);
            defExplicit = true;
        } else if (def == null) {
            def = locs.contains(site.mainLocale()) ? site.mainLocale() : locs.get(0);
        }
        return new LocaleParseResult(List.copyOf(locs), def, true, defExplicit);
    }

    private LocaleParseResult parseLocalesIfMentioned(String prompt) {
        LinkedHashSet<String> found = new LinkedHashSet<>();
        Map<String, String> langKeywords = new LinkedHashMap<>();
        langKeywords.put("阿拉伯语", "ar");
        langKeywords.put("英语", "en");
        langKeywords.put("英文", "en");
        langKeywords.put("法语", "fr");
        langKeywords.put("法文", "fr");
        langKeywords.put("日语", "ja");
        langKeywords.put("日文", "ja");
        langKeywords.put("葡萄牙语", "pt");
        langKeywords.put("葡语", "pt");
        langKeywords.put("西班牙语", "es");
        langKeywords.put("西语", "es");
        langKeywords.put("德语", "de");
        langKeywords.put("德文", "de");
        langKeywords.put("韩语", "ko");
        langKeywords.put("意大利语", "it");
        langKeywords.put("泰语", "th");
        langKeywords.put("印地语", "hi");
        langKeywords.put("印尼语", "id");
        langKeywords.put("荷兰语", "nl");
        langKeywords.put("波兰语", "pl");
        langKeywords.put("瑞典语", "sv");

        // Preserve order of appearance in prompt
        List<int[]> hits = new ArrayList<>();
        List<String> hitCodes = new ArrayList<>();
        if (prompt.contains("阿英双语")) {
            found.add("ar");
            found.add("en");
        }
        for (Map.Entry<String, String> entry : langKeywords.entrySet()) {
            int idx = prompt.indexOf(entry.getKey());
            if (idx >= 0) {
                hits.add(new int[]{idx});
                hitCodes.add(entry.getValue());
            }
        }
        List<Integer> order = new ArrayList<>();
        for (int i = 0; i < hits.size(); i++) {
            order.add(i);
        }
        order.sort((a, b) -> Integer.compare(hits.get(a)[0], hits.get(b)[0]));
        for (int idx : order) {
            found.add(hitCodes.get(idx));
        }
        if (found.isEmpty()) {
            return null;
        }
        return new LocaleParseResult(new ArrayList<>(found), null, true, false);
    }

    private record TimeWindowParseResult(
            TimeWindow timeWindow,
            LocalDate startDate,
            LocalDate endDate,
            String timezone,
            boolean datesExplicit,
            boolean timezoneExplicit,
            String eventSlug,
            String eventNameZh,
            String invalidError
    ) {
    }

    private TimeWindowParseResult parseTimeWindow(String prompt, SiteInfo site) {
        String explicitTz = detectExplicitTimezone(prompt);
        boolean tzExplicit = explicitTz != null;
        String timezone = tzExplicit ? explicitTz : site.defaultTimezone();

        List<LocalDate> dates = new ArrayList<>();
        Matcher dm = DATE_ZH_RE.matcher(prompt);
        while (dm.find()) {
            int year = dm.group(1) != null ? Integer.parseInt(dm.group(1)) : 2026;
            int month = Integer.parseInt(dm.group(2));
            int day = Integer.parseInt(dm.group(3));
            try {
                if (month < 1 || month > 12 || !YearMonth.of(year, month).isValidDay(day)) {
                    return new TimeWindowParseResult(
                            null, null, null, timezone, false, tzExplicit,
                            "promo", "主题大促", "无效的日历日期: " + dm.group(0).trim()
                    );
                }
                dates.add(LocalDate.of(year, month, day));
            } catch (DateTimeException e) {
                return new TimeWindowParseResult(
                        null, null, null, timezone, false, tzExplicit,
                        "promo", "主题大促", "无效的日历日期: " + dm.group(0).trim()
                );
            }
        }

        String eventSlug = "promo";
        String eventNameZh = "主题大促";
        if (prompt.contains("年末")) {
            eventSlug = "yearend";
            eventNameZh = "年末大促";
        } else if (prompt.contains("双 12") || prompt.contains("双12") || prompt.contains("双十二")) {
            eventSlug = "double12";
            eventNameZh = "双12大促";
        } else if (prompt.contains("双 11") || prompt.contains("双11") || prompt.contains("双十一")) {
            eventSlug = "double11";
            eventNameZh = "双11大促";
        } else if (prompt.contains("黑五")) {
            eventSlug = "blackfriday";
            eventNameZh = "黑五狂欢";
        } else if (prompt.contains("周年庆")) {
            eventSlug = "anniversary";
            eventNameZh = "周年庆典";
        } else if (prompt.contains("年中")) {
            eventSlug = "midyear";
            eventNameZh = "年中清仓";
        } else if (prompt.contains("新年")) {
            eventSlug = "newyear";
            eventNameZh = "新年倒计时";
        } else if (prompt.contains("会员日")) {
            eventSlug = "memberday";
            eventNameZh = "会员日";
        } else if (prompt.contains("返校季")) {
            eventSlug = "backtoschool";
            eventNameZh = "返校季";
        }

        boolean datesExplicit = dates.size() >= 2;
        LocalDate startDate;
        LocalDate endDate;
        if (datesExplicit) {
            startDate = dates.get(0);
            endDate = dates.get(1);
        } else if (dates.size() == 1) {
            datesExplicit = true;
            startDate = dates.get(0);
            endDate = startDate.plusDays(6);
        } else {
            if ("double12".equals(eventSlug)) {
                startDate = LocalDate.of(2026, 12, 10);
                endDate = LocalDate.of(2026, 12, 12);
            } else if ("double11".equals(eventSlug)) {
                startDate = LocalDate.of(2026, 11, 10);
                endDate = LocalDate.of(2026, 11, 12);
            } else if ("blackfriday".equals(eventSlug)) {
                startDate = LocalDate.of(2026, 11, 27);
                endDate = LocalDate.of(2026, 11, 30);
            } else if ("midyear".equals(eventSlug)) {
                startDate = LocalDate.of(2026, 6, 15);
                endDate = LocalDate.of(2026, 6, 21);
            } else if ("newyear".equals(eventSlug)) {
                startDate = LocalDate.of(2026, 12, 26);
                endDate = LocalDate.of(2026, 12, 31);
            } else {
                startDate = LocalDate.of(2026, 11, 20);
                endDate = LocalDate.of(2026, 12, 5);
            }
        }

        ZoneId zone = ZoneId.of(timezone);
        String startIso = startDate.atTime(0, 0, 0).atZone(zone).format(OFFSET_ISO_FMT);
        String endIso = endDate.atTime(23, 59, 59).atZone(zone).format(OFFSET_ISO_FMT);
        return new TimeWindowParseResult(
                new TimeWindow(startIso, endIso, timezone),
                startDate,
                endDate,
                timezone,
                datesExplicit,
                tzExplicit,
                eventSlug,
                eventNameZh,
                null
        );
    }

    private static String detectExplicitTimezone(String prompt) {
        if (prompt.contains("纽约时间") || prompt.contains("美东时间")) {
            return "America/New_York";
        }
        if (prompt.contains("圣保罗时间") || prompt.contains("巴西时间")) {
            return "America/Sao_Paulo";
        }
        if (prompt.contains("悉尼时间")) {
            return "Australia/Sydney";
        }
        if (prompt.contains("都柏林时间") || prompt.contains("爱尔兰时间")) {
            return "Europe/Dublin";
        }
        if (prompt.contains("伦敦时间")) {
            return "Europe/London";
        }
        if (prompt.contains("东京时间")) {
            return "Asia/Tokyo";
        }
        if (prompt.contains("利雅得时间")) {
            return "Asia/Riyadh";
        }
        if (prompt.contains("新加坡时间")) {
            return "Asia/Singapore";
        }
        if (prompt.contains("墨西哥城时间")) {
            return "America/Mexico_City";
        }
        if (prompt.contains("柏林时间")) {
            return "Europe/Berlin";
        }
        return null;
    }

    private record LimitsParseResult(
            Limits limits,
            boolean drawsExplicit,
            boolean winsExplicit,
            boolean resetExplicit
    ) {
    }

    private LimitsParseResult parseLimits(String prompt) {
        String resetPeriod = "none";
        boolean resetExplicit = false;
        if (prompt.contains("每天") || prompt.contains("每日")) {
            resetPeriod = "daily";
            resetExplicit = true;
        } else if (prompt.contains("整场")) {
            resetPeriod = "none";
            resetExplicit = true;
        }

        Integer draws = null;
        Matcher primaryDraw = Pattern.compile(
                "每人(?:整场|每天|每日)?(?:最多|只能|限)?(?:基础)?(?:参与)?(?:机会)?(?:可以)?[刮抽开限]?[^，。；\\d]{0,6}(\\d+)\\s*[次个把]"
        ).matcher(prompt);
        if (primaryDraw.find()) {
            draws = Integer.parseInt(primaryDraw.group(1));
        } else {
            Matcher secondaryDraw = Pattern.compile("每人(?:整场|每天|每日)?(?:最多|只能|限)?[刮抽开]?\\s*([一二三四五])\\s*[次个]").matcher(prompt);
            if (secondaryDraw.find()) {
                draws = parseChineseOrArabicInt(secondaryDraw.group(1), 3);
            }
        }
        boolean drawsExplicit = draws != null;
        int finalDraws = draws != null ? Math.max(1, draws) : 3;

        Integer wins = null;
        boolean winsExplicit = false;
        if (prompt.contains("不限中奖")) {
            wins = null;
            winsExplicit = true;
        } else {
            Matcher winMatcher = Pattern.compile("(?:最多可中|最多中|限中)\\s*(\\d+)\\s*次").matcher(prompt);
            if (winMatcher.find()) {
                wins = Integer.parseInt(winMatcher.group(1));
                winsExplicit = true;
            }
        }

        return new LimitsParseResult(new Limits(finalDraws, wins, resetPeriod), drawsExplicit, winsExplicit, resetExplicit);
    }

    private static final class TierSpec {
        final String type;
        final double value;
        final Integer stockTotal;
        final Double probability;
        final String label;

        TierSpec(String type, double value, Integer stockTotal, Double probability, String label) {
            this.type = type;
            this.value = value;
            this.stockTotal = stockTotal;
            this.probability = probability;
            this.label = label;
        }

        Reward toReward(SiteInfo site) {
            if ("coupon".equals(type) || "product".equals(type)) {
                return new Reward(type, value, site.currency(), null);
            }
            return new Reward(type, value, null, null);
        }
    }

    private List<TierSpec> parseTierSpecs(String prompt, SiteInfo site) {
        String tierClause = extractTierClause(prompt);
        if (tierClause.isBlank()) {
            return List.of();
        }
        String[] rawSegments = tierClause.split("、|，(?=\\s*(?:头奖|一等奖|二等奖|三等奖|四等奖|一档|二档|三档|四档|积分|免邮|\\d+\\s*(?:美元|美金|日元|巴西雷亚尔|雷亚尔|澳元|英镑|新加坡元|新元|墨西哥比索|比索|沙特里亚尔|里亚尔|欧元|加元)))");
        List<TierSpec> specs = new ArrayList<>();
        for (String seg : rawSegments) {
            String trimmed = seg.trim();
            if (trimmed.isEmpty()) {
                continue;
            }
            TierSpec parsed = parseSingleTierSegment(trimmed, site);
            if (parsed != null) {
                specs.add(parsed);
            }
        }
        return specs;
    }

    private static String extractTierClause(String prompt) {
        // Match after 依次是： / 奖品...： / 奖品是 / 头奖...
        int start = -1;
        Matcher intro = Pattern.compile("(?:奖品[^：:，。]*[：:]|奖品是\\s*|依次是[：:]|(?=头奖(?:中奖率|概率|是)))").matcher(prompt);
        if (intro.find()) {
            start = intro.end();
        }
        if (start < 0) {
            return "";
        }
        String tail = prompt.substring(start);
        Matcher endMarker = Pattern.compile("[。；]|，\\s*(?:每人|整场|每天|每日|活动|不限|阿拉伯|英语|法语|日语|葡|西|德|韩|意|泰)").matcher(tail);
        if (endMarker.find()) {
            tail = tail.substring(0, endMarker.start());
        }
        return tail.trim();
    }

    private TierSpec parseSingleTierSegment(String seg, SiteInfo site) {
        Double prob = null;
        Matcher pm = PROB_RE.matcher(seg);
        if (pm.find()) {
            prob = Double.parseDouble(pm.group(1)) / 100.0;
        }

        Integer stock = null;
        Matcher sm = STOCK_RE.matcher(seg);
        if (sm.find()) {
            stock = Integer.parseInt(sm.group(1));
        }

        if (seg.contains("免邮")) {
            return new TierSpec("free_shipping", 1.0, stock, prob, "免邮");
        }

        Matcher ptMatcher = POINTS_RE.matcher(seg);
        if (ptMatcher.find()) {
            String numStr = ptMatcher.group(1) != null ? ptMatcher.group(1) : ptMatcher.group(2);
            double pts = Double.parseDouble(numStr);
            return new TierSpec("points", pts, stock, prob, ((int) pts) + " 积分");
        }

        if (seg.contains("指定商品") || seg.contains("元购") || seg.contains("实物")) {
            double val = 1.0;
            Matcher prm = PRODUCT_PRICE_RE.matcher(seg);
            if (prm.find()) {
                val = Double.parseDouble(prm.group(1));
            }
            return new TierSpec("product", val, stock, prob, seg);
        }

        Matcher cm = COUPON_RE.matcher(seg);
        if (cm.find()) {
            double val = Double.parseDouble(cm.group(1));
            return new TierSpec("coupon", val, stock, prob, seg);
        }

        if (prob != null) {
            return new TierSpec("coupon", 10.0, stock, prob, seg);
        }
        return null;
    }

    private List<TierSpec> defaultTierSpecs(SiteInfo site) {
        return List.of(
                new TierSpec("coupon", 30, 100, null, "30 " + site.currency() + " 券"),
                new TierSpec("free_shipping", 1, 500, null, "免邮"),
                new TierSpec("points", 100, 2000, null, "100 积分")
        );
    }

    private static double[] defaultProbabilities(List<TierSpec> specs) {
        int n = specs.size();
        if (n == 1) {
            if (specs.get(0).stockTotal != null && specs.get(0).stockTotal >= 400) {
                return new double[]{0.40};
            }
            return new double[]{0.30};
        }
        if (n == 2) {
            if ("product".equals(specs.get(0).type)) {
                return new double[]{0.05, 0.35};
            }
            return new double[]{0.10, 0.35};
        }
        if (n == 3) {
            if ("points".equals(specs.get(2).type)) {
                return new double[]{0.03, 0.12, 0.35};
            }
            return new double[]{0.02, 0.10, 0.30};
        }
        if (n == 4) {
            return new double[]{0.01, 0.05, 0.20, 0.30};
        }
        double[] out = new double[n];
        double rem = 0.55;
        for (int i = 0; i < n; i++) {
            double share = Math.round((rem / (n - i + 1)) * 100.0) / 100.0;
            out[i] = Math.max(0.01, share);
            rem = Math.max(0.01, rem - out[i]);
        }
        return out;
    }

    private static int[] defaultStocks(int n) {
        return switch (n) {
            case 1 -> new int[]{300};
            case 2 -> new int[]{200, 1000};
            case 3 -> new int[]{100, 500, 2000};
            case 4 -> new int[]{20, 150, 800, 3000};
            default -> {
                int[] arr = new int[n];
                for (int i = 0; i < n; i++) {
                    arr[i] = (i + 1) * 150;
                }
                yield arr;
            }
        };
    }

    private Limits applyLimitsModification(Limits base, String prompt) {
        int draws = base.per_user_draws();
        Integer wins = base.per_user_wins();
        String reset = base.reset_period();

        Matcher drawsChange = Pattern.compile(
                "(?:基础参与机会|参与机会|抽奖次数|抽奖机会|每人(?:每天|整场)?(?:抽奖|参与)?(?:机会|次数)|(?<!中奖)机会|(?<!中奖)次数)[^，。；]*?(?:改为|调整为|设为)\\s*(\\d+)\\s*次"
        ).matcher(prompt);
        if (drawsChange.find()) {
            draws = Math.max(1, Integer.parseInt(drawsChange.group(1)));
        }
        if (prompt.contains("不限中奖") || prompt.contains("中奖次数不限")) {
            wins = null;
        } else {
            Matcher winsChange = Pattern.compile(
                    "(?:最多中奖次数|中奖次数|中奖机会|最多可中奖?|最多中奖?|限中)(?:从\\s*\\d+\\s*次)?(?:改为|调整为|设为)?\\s*(\\d+)\\s*次"
            ).matcher(prompt);
            if (winsChange.find()) {
                wins = Integer.parseInt(winsChange.group(1));
            }
        }
        if (prompt.contains("改为每天") || prompt.contains("每天刷新")) {
            reset = "daily";
        } else if (prompt.contains("改为整场")) {
            reset = "none";
        }
        return new Limits(draws, wins, reset);
    }

    private List<TierConfig> applyTiersModification(
            List<TierConfig> baseTiers,
            String prompt,
            boolean isCrossSiteReuse,
            SiteInfo targetSite,
            List<String> newLocales) {

        List<TierConfig> updated = new ArrayList<>(baseTiers.size());
        for (TierConfig t : baseTiers) {
            Reward rw = t.reward();
            Map<String, Map<String, String>> i18n = t.i18n();
            if (isCrossSiteReuse && rw != null && ("coupon".equals(rw.type()) || "product".equals(rw.type()))) {
                rw = new Reward(rw.type(), rw.value(), targetSite.currency(), rw.min_spend());
                i18n = rebuildI18nForLocales(rw, newLocales);
            } else if (i18n != null) {
                Map<String, Map<String, String>> filtered = new LinkedHashMap<>();
                for (String loc : newLocales) {
                    if (i18n.containsKey(loc)) {
                        filtered.put(loc, i18n.get(loc));
                    } else if (rw != null) {
                        filtered.put(loc, Map.of("name", localizedRewardName(rw, loc)));
                    }
                }
                i18n = filtered;
            }
            updated.add(new TierConfig(t.prize_id(), t.probability(), t.stock_total(), rw, i18n, t.display()));
        }

        // Stock delta / set
        int targetIdx = detectTargetTierIndex(prompt, updated.size());
        Matcher addStock = Pattern.compile("(?:库存|名额)?(?:再)?(?:追加|增加|补充)\\s*(\\d+)\\s*[份张个]").matcher(prompt);
        if (addStock.find()) {
            int delta = Integer.parseInt(addStock.group(1));
            TierConfig t = updated.get(targetIdx);
            updated.set(targetIdx, new TierConfig(
                    t.prize_id(), t.probability(), t.stock_total() + delta, t.reward(), t.i18n(), t.display()));
        } else {
            Matcher subStock = Pattern.compile("(?:库存|名额)?(?:减少|扣减)\\s*(\\d+)\\s*[份张个]").matcher(prompt);
            if (subStock.find()) {
                int delta = Integer.parseInt(subStock.group(1));
                TierConfig t = updated.get(targetIdx);
                updated.set(targetIdx, new TierConfig(
                        t.prize_id(), t.probability(), Math.max(0, t.stock_total() - delta), t.reward(), t.i18n(), t.display()));
            } else {
                Matcher setStock = Pattern.compile("库存(?:从\\s*\\d+\\s*[份张个]?)?(?:改为|调整为|设为)\\s*(\\d+)\\s*[份张个]").matcher(prompt);
                if (setStock.find()) {
                    int val = Integer.parseInt(setStock.group(1));
                    TierConfig t = updated.get(targetIdx);
                    updated.set(targetIdx, new TierConfig(
                            t.prize_id(), t.probability(), Math.max(0, val), t.reward(), t.i18n(), t.display()));
                }
            }
        }

        // Probability change
        Matcher probChange = Pattern.compile("(?:概率|中奖率)(?:从\\s*\\d+(?:\\.\\d+)?\\s*%?)?(?:改为|调整为|设为)\\s*(\\d+(?:\\.\\d+)?)\\s*%").matcher(prompt);
        if (probChange.find()) {
            double newProb = Double.parseDouble(probChange.group(1)) / 100.0;
            TierConfig t = updated.get(targetIdx);
            updated.set(targetIdx, new TierConfig(
                    t.prize_id(), newProb, t.stock_total(), t.reward(), t.i18n(), t.display()));
        }

        return List.copyOf(updated);
    }

    private static int detectTargetTierIndex(String prompt, int tierCount) {
        if (tierCount <= 1) {
            return 0;
        }
        if (prompt.contains("头奖") || prompt.contains("一等奖") || prompt.contains("第一档")) {
            return 0;
        }
        if ((prompt.contains("二等奖") || prompt.contains("第二档")) && tierCount > 1) {
            return 1;
        }
        if ((prompt.contains("三等奖") || prompt.contains("第三档")) && tierCount > 2) {
            return 2;
        }
        if ((prompt.contains("四等奖") || prompt.contains("第四档")) && tierCount > 3) {
            return 3;
        }
        return 0;
    }

    private List<AssumptionItem> syncAssumptions(
            List<AssumptionItem> baseAssumptions,
            List<TierConfig> tiers,
            Limits limits,
            TimeWindow tw,
            List<String> locales,
            String defaultLocale,
            SiteInfo site) {
        if (baseAssumptions == null || baseAssumptions.isEmpty()) {
            return List.of();
        }
        List<AssumptionItem> synced = new ArrayList<>();
        for (AssumptionItem item : baseAssumptions) {
            String path = item.path();
            String val = item.value();
            String reason = item.reason();
            if ("tiers[*].stock_total".equals(path)) {
                val = tiers.stream().map(t -> String.valueOf(t.stock_total())).reduce((a, b) -> a + " / " + b).orElse(val);
            } else if ("tiers[*].probability".equals(path)) {
                val = tiers.stream().map(t -> formatProb(t.probability())).reduce((a, b) -> a + " / " + b).orElse(val);
                double totalProb = tiers.stream().mapToDouble(TierConfig::probability).sum();
                reason = String.format(Locale.ROOT, "需求未指定各档概率，按梯度分配并控制总中奖率为 %.0f%%", totalProb * 100.0);
            } else if ("tiers[*].reward".equals(path)) {
                String recomputed = describeTiersReward(tiers);
                if (!recomputed.isEmpty()) {
                    val = recomputed;
                }
                if (site != null) {
                    reason = "需求未指定具体奖品，按 " + site.currency() + " 站点常规梯度奖池补全";
                }
            } else if ("limits.per_user_draws".equals(path)) {
                val = String.valueOf(limits.per_user_draws());
                reason = "需求未明确参与次数上限，默认每人 " + limits.per_user_draws() + " 次";
            } else if ("limits.per_user_wins".equals(path)) {
                val = limits.per_user_wins() == null ? "null" : String.valueOf(limits.per_user_wins());
            } else if ("limits.reset_period".equals(path)) {
                val = limits.reset_period();
            } else if ("time_window".equals(path)) {
                String startDateStr = tw.start().length() >= 10 ? tw.start().substring(0, 10) : tw.start();
                String endDateStr = tw.end().length() >= 10 ? tw.end().substring(0, 10) : tw.end();
                val = startDateStr + " 至 " + endDateStr + "（" + tw.timezone() + "）";
                if (site != null) {
                    reason = tw.timezone().equals(site.defaultTimezone())
                            ? "需求未给出具体起止日期与时区，按 2026 电商档期与站点默认时区补全"
                            : "沿用原活动档期与时区 " + tw.timezone() + "（未指定新日期与时区）";
                }
            } else if ("time_window.timezone".equals(path)) {
                val = tw.timezone();
                if (site != null) {
                    reason = tw.timezone().equals(site.defaultTimezone())
                            ? "需求未指定时区，使用 " + site.region() + " 站点默认时区 " + tw.timezone()
                            : "沿用原活动时区 " + tw.timezone() + "（未指定新时区）";
                }
            } else if ("locales".equals(path)) {
                if (locales != null && !locales.isEmpty()) {
                    val = String.join(", ", locales);
                }
                if (site != null) {
                    if (locales != null && locales.equals(List.of(site.mainLocale()))) {
                        reason = "需求未指定活动语言，默认使用站点主语言 " + site.mainLocale();
                    } else if (locales != null && !locales.isEmpty()) {
                        reason = "沿用原活动语言设置（" + String.join(", ", locales) + "）";
                    }
                }
            } else if ("default_locale".equals(path)) {
                val = defaultLocale;
                if (site != null) {
                    if (defaultLocale != null && defaultLocale.equals(site.mainLocale())) {
                        boolean multiLocale = locales != null ? locales.size() > 1 : reason.contains("按 ");
                        reason = multiLocale
                                ? "需求未指定默认语言，按 " + site.region() + " 站点主语言设为 " + defaultLocale
                                : "需求未指定默认语言，使用站点主语言 " + defaultLocale;
                    } else if (defaultLocale != null) {
                        reason = "沿用原活动默认语言 " + defaultLocale;
                    }
                }
            }
            synced.add(new AssumptionItem(path, val, reason));
        }
        return synced;
    }

    private static String describeTiersReward(List<TierConfig> tiers) {
        if (tiers == null || tiers.isEmpty()) {
            return "";
        }
        List<String> parts = new ArrayList<>(tiers.size());
        for (TierConfig t : tiers) {
            Reward r = t.reward();
            if (r == null) {
                continue;
            }
            String valStr = r.value() == Math.rint(r.value())
                    ? String.valueOf((long) r.value())
                    : String.valueOf(r.value());
            String cur = r.currency() == null ? "" : r.currency().trim();
            String part = switch (r.type()) {
                case "coupon" -> cur.isEmpty() ? (valStr + " 券") : (valStr + " " + cur + " 券");
                case "free_shipping" -> "免邮";
                case "points" -> valStr + " 积分";
                case "product" -> cur.isEmpty()
                        ? ("指定商品（" + valStr + "）")
                        : ("指定商品（" + valStr + " " + cur + "）");
                default -> cur.isEmpty() ? valStr : (valStr + " " + cur);
            };
            parts.add(part);
        }
        return String.join(" / ", parts);
    }

    private Map<String, Map<String, String>> rebuildI18nForLocales(Reward rw, List<String> locales) {
        Map<String, Map<String, String>> map = new LinkedHashMap<>();
        for (String loc : locales) {
            map.put(loc, Map.of("name", localizedRewardName(rw, loc)));
        }
        return map;
    }

    private static String buildPrizeId(int index, Reward reward) {
        String prefix = "T" + (index + 1) + "_";
        return switch (reward.type()) {
            case "coupon" -> prefix + "COUPON_" + formatNumId(reward.value());
            case "product" -> prefix + "PRODUCT_" + formatNumId(reward.value());
            case "free_shipping" -> prefix + "FREESHIP";
            case "points" -> prefix + "POINTS_" + formatNumId(reward.value());
            default -> prefix + "GIFT";
        };
    }

    private static String formatNumId(double v) {
        if (v == Math.rint(v)) {
            return String.valueOf((long) v);
        }
        return String.valueOf(v).replace(".", "_");
    }

    private static String formatProb(double p) {
        return String.format(Locale.ROOT, "%.2f", p);
    }

    private static String localizedRewardName(Reward reward, String locale) {
        String cur = reward.currency() == null ? "" : reward.currency();
        String valStr = reward.value() == Math.rint(reward.value())
                ? String.valueOf((long) reward.value()) : String.valueOf(reward.value());
        return switch (reward.type()) {
            case "coupon" -> switch (locale) {
                case "ar" -> "قسيمة بقيمة " + valStr + " " + cur;
                case "ja" -> cur + " " + valStr + " クーポン";
                case "pt" -> "Cupom de " + cur + " " + valStr;
                case "es" -> "Cupón de " + cur + " " + valStr;
                case "fr" -> "Bon d'achat " + cur + " " + valStr;
                case "de" -> cur + " " + valStr + " Gutschein";
                default -> cur + " " + valStr + " Coupon";
            };
            case "product" -> switch (locale) {
                case "ja" -> "対象商品（" + valStr + " " + cur + "）";
                case "ar" -> "منتج خاص (" + valStr + " " + cur + ")";
                default -> "Special Item (" + cur + " " + valStr + ")";
            };
            case "free_shipping" -> switch (locale) {
                case "ar" -> "شحن مجاني";
                case "ja" -> "送料無料";
                case "pt" -> "Frete Grátis";
                case "es" -> "Envío Gratis";
                case "fr" -> "Livraison gratuite";
                case "de" -> "Kostenloser Versand";
                default -> "Free Shipping";
            };
            case "points" -> switch (locale) {
                case "ar" -> valStr + " نقطة";
                case "ja" -> valStr + " ポイント";
                case "pt" -> valStr + " Pontos";
                case "es" -> valStr + " Puntos";
                default -> valStr + " Points";
            };
            default -> "Gift Reward";
        };
    }

    private static String buildActivityId(String region, String prompt, String gameplay, String eventSlug) {
        return region.toLowerCase(Locale.ROOT) + "_" + eventSlug + "_" + gameplay + "_2026";
    }

    private static String buildReusedActivityId(String baseId, String targetRegion, String prompt, String gameplay) {
        String slug = prompt.contains("年末") ? "yearend"
                : (prompt.contains("黑五") ? "blackfriday" : (prompt.contains("双 12") ? "double12" : "reused"));
        String candidate = targetRegion.toLowerCase(Locale.ROOT) + "_" + slug + "_" + gameplay + "_2026";
        if (candidate.equals(baseId)) {
            return candidate + "_v2";
        }
        return candidate;
    }

    private H5Config buildH5Config(SiteInfo site, String prompt, String eventNameZh) {
        String keywordHint = prompt.contains("年末") || prompt.contains("派对") ? "派对" : "大促爆款";
        String safeEventName = (eventNameZh == null || eventNameZh.isBlank()) ? "大促" : eventNameZh.trim();
        if (safeEventName.startsWith(site.nameZh())) {
            safeEventName = safeEventName.substring(site.nameZh().length()).trim();
            if (safeEventName.isEmpty()) {
                safeEventName = "大促";
            }
        }
        return new H5Config(
                "ootd_price_box",
                site.nameZh() + safeEventName + "穿搭 · 选 2 件单品并猜大促折后总价",
                "挑选官方目录潮流单品完成 OOTD 搭配并猜折后价，即可解锁趣味称号并参与抽奖！",
                new H5Theme("#C9A227", "#1F5C4A", "gradient-dark"),
                2,
                catalogService.pickFeaturedItems(keywordHint, 6),
                catalogService.curateOutfitSets(7)
        );
    }

    private static String buildRuleSummary(SiteInfo site, TimeWindow tw, Limits limits, List<TierConfig> tiers) {
        String startDate = tw.start().substring(0, 10);
        String endDate = tw.end().substring(0, 10);
        String resetDesc = "daily".equals(limits.reset_period()) ? "每天" : "整场";
        String winsDesc = limits.per_user_wins() == null
                ? "不限中奖次数" : "最多中奖 " + limits.per_user_wins() + " 次";
        double totalProb = tiers.stream().mapToDouble(TierConfig::probability).sum();
        double noPrizeProb = Math.max(0.0, 1.0 - totalProb);
        return String.format(
                Locale.ROOT,
                "【%s · %s 至 %s】每位模拟用户%s可参与 %d 次、%s；奖池共 %d 档，综合中奖率 %.0f%%（其余 %.0f%% 为未中奖），各档名额抢完即止、不回落。",
                site.nameZh(), startDate, endDate, resetDesc, limits.per_user_draws(),
                winsDesc, tiers.size(), totalProb * 100.0, noPrizeProb * 100.0
        );
    }

    // -------------------------------------------------------------------------
    // Sanitized Logging & Helpers
    // -------------------------------------------------------------------------

    private void recordLog(
            String taskId,
            String action,
            String mode,
            String model,
            String status,
            String region,
            String gameplay,
            String rawPrompt,
            ValidationResult validation,
            List<IssueItem> issues,
            List<String> questions,
            String outputSha256) {
        AiLogEntry entry = new AiLogEntry(
                nowIso(),
                taskId,
                action,
                mode,
                model,
                status,
                region,
                gameplay,
                redactPii(rawPrompt),
                validation,
                issues == null ? List.of() : issues,
                questions == null ? List.of() : questions,
                outputSha256
        );
        synchronized (logLock) {
            recentLogs.addLast(entry);
            while (recentLogs.size() > MAX_MEMORY_LOGS) {
                recentLogs.removeFirst();
            }
            try {
                Files.createDirectories(logsDir);
                Path file = logsDir.resolve("ai-generation.jsonl");
                String line = objectMapper.writeValueAsString(entry) + "\n";
                Files.writeString(file, line, StandardCharsets.UTF_8,
                        StandardOpenOption.CREATE, StandardOpenOption.APPEND);
            } catch (IOException ignored) {
            }
        }
    }

    private static String redactPii(String text) {
        if (text == null) {
            return "";
        }
        String s = EMAIL_RE.matcher(text).replaceAll("[REDACTED_EMAIL]");
        s = CN_ID_RE.matcher(s).replaceAll("[REDACTED_ID]");
        s = CARD_RE.matcher(s).replaceAll("[REDACTED_CARD]");
        s = CN_PHONE_RE.matcher(s).replaceAll("[REDACTED_PHONE]");
        return s;
    }

    private static String sanitizeErrorMsg(String msg) {
        if (msg == null) {
            return "unknown_error";
        }
        return msg.replace("\"", "'").replace("\n", " ").replace("\r", " ");
    }

    private static String summarizePrompt(String prompt) {
        String clean = redactPii(prompt).replaceAll("\\s+", " ").trim();
        return clean.length() > 40 ? clean.substring(0, 40) + "..." : clean;
    }

    private AiDraftRecord buildDraftIfConfirmable(
            String draftId,
            String status,
            String baseActivityId,
            boolean inProgress,
            ActivityConfig cfg,
            String ruleSummary,
            String summary,
            ValidationResult validation) {
        if (draftId == null || cfg == null || validation == null || !validation.passed()) {
            return null;
        }
        return new AiDraftRecord(draftId, status, baseActivityId, inProgress, cfg, ruleSummary, summary, validation);
    }

    private String toJsonSafe(Object obj) {
        return prettyMapper.writeValueAsString(obj);
    }

    private static OffsetDateTime parseOffsetDateTime(String s) {
        if (isBlank(s)) {
            return null;
        }
        try {
            return OffsetDateTime.parse(s.trim());
        } catch (Exception e) {
            return null;
        }
    }

    private static int parseChineseOrArabicInt(String token, int fallback) {
        if (token == null || token.isBlank()) {
            return fallback;
        }
        try {
            return Integer.parseInt(token.trim());
        } catch (NumberFormatException ignored) {
        }
        return switch (token.trim()) {
            case "一" -> 1;
            case "二", "两" -> 2;
            case "三" -> 3;
            case "四" -> 4;
            case "五" -> 5;
            case "六" -> 6;
            case "七" -> 7;
            case "八" -> 8;
            case "九" -> 9;
            case "十" -> 10;
            default -> fallback;
        };
    }

    private static List<IssueItem> validationErrorsToIssues(List<String> errors) {
        if (errors == null || errors.isEmpty()) {
            return List.of(new IssueItem("source_prompt", "invalid", "配置校验未通过"));
        }
        List<IssueItem> out = new ArrayList<>(errors.size());
        for (String err : errors) {
            out.add(new IssueItem(inferIssuePath(err), "invalid", err));
        }
        return List.copyOf(out);
    }

    private static String inferIssuePath(String error) {
        if (error == null || error.isBlank()) {
            return "source_prompt";
        }
        if (error.contains("time_window")) {
            return "time_window";
        }
        if (error.contains("limits.per_user_wins")) {
            return "limits.per_user_wins";
        }
        if (error.contains("limits.per_user_draws")) {
            return "limits.per_user_draws";
        }
        if (error.contains("limits.reset_period")) {
            return "limits.reset_period";
        }
        if (error.contains("limits")) {
            return "limits";
        }
        if (error.contains("reward")) {
            return "tiers[*].reward";
        }
        if (error.contains("default_locale")) {
            return "default_locale";
        }
        if (error.contains("locales") || error.contains(".i18n")) {
            return "locales";
        }
        if (error.contains("probability")) {
            return "tiers[*].probability";
        }
        if (error.contains("stock_total")) {
            return "tiers[*].stock_total";
        }
        if (error.contains("prize_id")) {
            return "tiers[*].prize_id";
        }
        if (error.contains("tiers")) {
            return "tiers";
        }
        if (error.contains("gameplay_rules")) {
            return "gameplay_rules";
        }
        if (error.contains("activity_id")) {
            return "activity_id";
        }
        if (error.contains("gameplay")) {
            return "gameplay";
        }
        if (error.contains("region")) {
            return "region";
        }
        return "source_prompt";
    }

    private static String resolveValue(String overrideVal, String defaultVal) {
        return (overrideVal != null && !overrideVal.isBlank()) ? overrideVal.trim() : defaultVal;
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private static String nowIso() {
        return OffsetDateTime.now(ZoneOffset.ofHours(8)).withNano(0).format(OFFSET_ISO_FMT);
    }

    static String sha256Hex(String text) {
        return sha256Hex(text.getBytes(StandardCharsets.UTF_8));
    }

    static String sha256Hex(byte[] bytes) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(bytes);
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
