// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.model;

import com.o4.ootd.model.ActivityModels.ActivityConfig;

import java.util.List;
import java.util.Map;

/**
 * AI 配置引擎、生命周期草稿、审计日志与批量评测 DTO 定义。
 */
public final class AiModels {

    private AiModels() {
    }

    public record ValidationResult(
            boolean passed,
            List<String> errors
    ) {
    }

    public record IssueItem(
            String path,
            String type,
            String message
    ) {
    }

    public record ChangeItem(
            String path,
            Object before,
            Object after
    ) {
    }

    public record ManualEditItem(
            String path,
            String reason
    ) {
    }

    public record LlmCallRecord(
            String called_at,
            String model,
            String raw_output
    ) {
    }

    public record AiLogSummary(
            String task_id,
            String mode,
            String model,
            String output_sha256,
            List<LlmCallRecord> calls
    ) {
    }

    public record AiGenerateResponse(
            String status,
            String draftId,
            String activityId,
            ActivityConfig config,
            String ruleSummary,
            ValidationResult validation,
            List<IssueItem> issues,
            List<String> questions,
            AiLogSummary aiLog
    ) {
    }

    public record AiModifyResponse(
            String status,
            String draftId,
            String baseActivityId,
            boolean inProgress,
            List<ChangeItem> changes,
            ActivityConfig config,
            String ruleSummary,
            ValidationResult validation,
            List<IssueItem> issues,
            List<String> questions,
            AiLogSummary aiLog
    ) {
    }

    public record AiDraftRecord(
            String draftId,
            String status,
            String baseActivityId,
            boolean inProgress,
            ActivityConfig config,
            String ruleSummary,
            String summary,
            ValidationResult validation
    ) {
    }

    public record AiLogEntry(
            String timestamp,
            String task_id,
            String action,
            String mode,
            String model,
            String status,
            String region,
            String gameplay,
            String prompt,
            ValidationResult validation,
            List<IssueItem> issues,
            List<String> questions,
            String output_sha256
    ) {
    }

    public record EvalTaskSummary(
            String task_id,
            String status,
            String mode,
            boolean validation_passed,
            List<String> validation_errors,
            String output_file,
            String log_file,
            String output_sha256,
            boolean sha256_verified
    ) {
    }

    public record EvalBatchSummary(
            String outDir,
            String inputsPath,
            int totalTasks,
            int passedCount,
            int sha256VerifiedCount,
            List<EvalTaskSummary> results
    ) {
    }

    public record EvalInputTask(
            String task_id,
            String input_text,
            String base_task,
            Boolean in_progress,
            Map<String, Object> extra
    ) {
    }
}
