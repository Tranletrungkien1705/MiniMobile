using System.Diagnostics;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniMobile.Data;
using MiniMobile.Models;
using MiniMobile.Services;

namespace MiniMobile.Controllers;

/// <summary>
/// API Wave 2-3 &amp; Mobile Platform Enterprise:
/// - Field Sales/Service Mobile Gateway + Idempotency + Telemetry
/// - Device Registry &amp; MDM Tokens + Push Outbox Queue
/// - Offline Sync Conflict Queue + App Releases &amp; Crash Telemetry Analytics
/// - Dealer Mobile KPI Console
/// - Workshop RO Details / Supplements / QC Checklist / Void / VOC Tickets
/// - Loyalty Maker-Checker Point Adjust / Point Reversal / FEFO Point Lots / Rank Eval Engine
/// - Showroom 360° Catalog CRUD / Test Drive / Quotation (EV 0% LPTB NĐ 51/2025)
/// - Remaining Masters CRUD (Provinces, Services, Parts, Params, Recalls, RankPolicies, AuditLogs)
/// - 10 BI Reports + Excel/PDF Export
/// </summary>
[ApiController]
[Authorize]
public class MobilePlatformController(AppDbContext db, IMobileExportService exportSvc) : ControllerBase
{
    private static string NowStr() => DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");

    /// <summary>Người đang đăng nhập; tên gửi trong nội dung yêu cầu không được dùng để ghi nhật ký hay duyệt.</summary>
    private string? SignedInName => User?.Identity?.IsAuthenticated == true
        ? User.FindFirst("name")?.Value ?? User.FindFirst("email")?.Value ?? User.Identity.Name
        : null;

    private void Audit(string actor, string action, string entityType, string entityKey, string summary)
    {
        db.SysAuditLogs.Add(new SysAuditLogEntity
        {
            Actor = SignedInName ?? actor,
            Action = action,
            EntityType = entityType,
            EntityKey = entityKey,
            Summary = summary,
            CreatedAt = NowStr()
        });
    }

    // =========================================================================
    // 1. FIELD SALES / SERVICE MOBILE API GATEWAY
    // =========================================================================

    [HttpGet("/api/v1/mobile-gateway/logs")]
    public async Task<IActionResult> ListGatewayLogs([FromQuery] string? dealerCode = null)
    {
        var items = await db.SysGatewayCallLogs.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        if (!string.IsNullOrWhiteSpace(dealerCode))
            items = items.Where(x => string.Equals(x.DealerCode, dealerCode.Trim(), StringComparison.OrdinalIgnoreCase)).ToList();
        var avgLatency = items.Count > 0 ? Math.Round(items.Average(x => x.LatencyMs), 1) : 0;
        var successRate = items.Count > 0 ? Math.Round(items.Count(x => x.HttpStatus < 400) * 100.0 / items.Count, 1) : 100.0;
        return Ok(new { summary = new { totalCalls = items.Count, avgLatencyMs = avgLatency, successRatePct = successRate }, items });
    }

    [HttpPost("/api/v1/mobile-gateway/field-checkin")]
    public async Task<IActionResult> FieldCheckin([FromBody] FieldCheckinDto dto)
    {
        var sw = Stopwatch.StartNew();
        if (string.IsNullOrWhiteSpace(dto.PlateNo))
            return BadRequest(new { error = "Cần nhập Biển số xe để tiếp nhận nhanh tại xưởng." });

        var plate = dto.PlateNo.Trim().ToUpperInvariant();
        var dealer = string.IsNullOrWhiteSpace(dto.DealerCode) ? "HTC.HN01" : dto.DealerCode.Trim().ToUpperInvariant();
        var device = await db.MobDevices.FirstOrDefaultAsync(d => d.DeviceId == dto.DeviceId);
        if (device != null)
        {
            if (device.MdmStatus == "REVOKED" || device.MdmStatus == "LOCKED")
                return StatusCode(403, new { error = $"Thiết bị {device.DeviceId} đang bị khóa MDM ({device.MdmStatus})." });
            device.LastSeenAt = NowStr();
        }

        var seq = await db.SysGatewayCallLogs.AsNoTracking().CountAsync() + 1;
        sw.Stop();
        var log = new SysGatewayCallLogEntity
        {
            TraceId = $"GW-TR-{9000 + seq}",
            Endpoint = "/api/v1/mobile-gateway/field-checkin",
            Method = "POST",
            DealerCode = dealer,
            DeviceId = dto.DeviceId ?? "FIELD-APP",
            IdempotencyKey = dto.IdempotencyKey,
            HttpStatus = 200,
            LatencyMs = (int)Math.Max(18, sw.ElapsedMilliseconds + 15),
            PayloadSummary = $"Check-in xe {plate} · CVDV {dto.AdvisorCode ?? "CVDV01"} · KM {dto.OdometerKm}",
            CalledAt = NowStr()
        };
        db.SysGatewayCallLogs.Add(log);
        await db.SaveChangesAsync();

        var app = await db.SerApps.AsNoTracking()
            .Where(a => a.PlateNo != null && a.PlateNo.ToUpper() == plate && (a.AppStatus == "1" || a.AppStatus == "2"))
            .OrderByDescending(a => a.Id)
            .FirstOrDefaultAsync();
        var recall = await db.CustomerVehicles.AsNoTracking()
            .Where(v => v.PlateNo.ToUpper() == plate && v.RecallFlag)
            .Select(v => v.RecallNote)
            .FirstOrDefaultAsync();

        return Ok(new
        {
            message = $"Gateway đã ghi nhận Check-in {plate} ({log.TraceId})",
            trace = log,
            matchedAppointment = app?.AppNo,
            recallWarning = recall
        });
    }

    [HttpPost("/api/v1/mobile-gateway/field-capture")]
    public async Task<IActionResult> FieldCapture([FromBody] FieldCaptureDto dto)
    {
        var sw = Stopwatch.StartNew();
        if (string.IsNullOrWhiteSpace(dto.CustomerName) || string.IsNullOrWhiteSpace(dto.ModelCode))
            return BadRequest(new { error = "Cần nhập Tên khách hàng và Mã dòng xe." });

        var idemKey = string.IsNullOrWhiteSpace(dto.IdempotencyKey) ? Request.Headers["Idempotency-Key"].FirstOrDefault() : dto.IdempotencyKey;
        if (!string.IsNullOrWhiteSpace(idemKey))
        {
            var prev = await db.SysGatewayCallLogs.AsNoTracking().FirstOrDefaultAsync(x => x.IdempotencyKey == idemKey);
            if (prev != null)
                return Ok(new { message = $"Idempotent replay ({prev.TraceId})", deduplicated = true, trace = prev });
        }

        var seqTd = await db.CrmTestDrives.AsNoTracking().CountAsync() + 1;
        var td = new CrmTestDriveEntity
        {
            BookingNo = $"TD-{DateTime.Now:yyyy}-{seqTd:D3}",
            CustomerName = dto.CustomerName.Trim(),
            CustomerMobile = dto.CustomerMobile?.Trim(),
            ModelCode = dto.ModelCode.Trim().ToUpperInvariant(),
            ModelName = dto.ModelCode.Trim().ToUpperInvariant(),
            DealerCode = string.IsNullOrWhiteSpace(dto.DealerCode) ? "HTC.HN01" : dto.DealerCode.Trim().ToUpperInvariant(),
            PreferredDate = DateTime.Today.AddDays(1).ToString("yyyy-MM-dd"),
            PreferredTime = "10:00",
            Status = "NEW",
            Note = $"Tiếp nhận từ Mobile Gateway ({dto.Channel ?? "SALES_APP"})",
            CreatedAt = NowStr()
        };
        db.CrmTestDrives.Add(td);

        sw.Stop();
        var seqLog = await db.SysGatewayCallLogs.AsNoTracking().CountAsync() + 1;
        var log = new SysGatewayCallLogEntity
        {
            TraceId = $"GW-TR-{9000 + seqLog}",
            Endpoint = "/api/v1/mobile-gateway/field-capture",
            Method = "POST",
            DealerCode = td.DealerCode,
            DeviceId = dto.DeviceId ?? "SALES-TABLET",
            IdempotencyKey = idemKey,
            HttpStatus = 200,
            LatencyMs = (int)Math.Max(22, sw.ElapsedMilliseconds + 18),
            PayloadSummary = $"Field Capture Lead {td.CustomerName} - {td.ModelCode} ({td.BookingNo})",
            CalledAt = NowStr()
        };
        db.SysGatewayCallLogs.Add(log);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã tiếp nhận Lead thực địa {td.BookingNo}", deduplicated = false, testDrive = td, trace = log });
    }

    // =========================================================================
    // 2. DEVICE REGISTRY & MDM TOKENS + OUTBOX QUEUE
    // =========================================================================

    [HttpGet("/api/v1/mobile/devices")]
    public async Task<IActionResult> ListDevices([FromQuery] string? q = null, [FromQuery] string? platform = null)
    {
        var items = await db.MobDevices.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        if (!string.IsNullOrWhiteSpace(platform))
            items = items.Where(x => string.Equals(x.Platform, platform.Trim(), StringComparison.OrdinalIgnoreCase)).ToList();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            items = items.Where(x =>
                x.DeviceId.Contains(term, StringComparison.OrdinalIgnoreCase)
                || (x.UserCode?.Contains(term, StringComparison.OrdinalIgnoreCase) ?? false)
                || x.DeviceModel.Contains(term, StringComparison.OrdinalIgnoreCase)
                || x.DealerCode.Contains(term, StringComparison.OrdinalIgnoreCase)).ToList();
        }
        return Ok(new { itemCount = items.Count, activeCount = items.Count(x => x.MdmStatus == "ACTIVE"), items });
    }

    [HttpPost("/api/v1/mobile/devices")]
    public async Task<IActionResult> RegisterDevice([FromBody] MobDeviceRegistryEntity input)
    {
        if (string.IsNullOrWhiteSpace(input.DeviceId))
            return BadRequest(new { error = "Cần nhập DeviceId thiết bị." });

        var devId = input.DeviceId.Trim().ToUpperInvariant();
        var now = NowStr();
        var existing = await db.MobDevices.FirstOrDefaultAsync(x => x.DeviceId.ToUpper() == devId);
        if (existing != null)
        {
            existing.UserCode = input.UserCode?.Trim() ?? existing.UserCode;
            existing.DealerCode = string.IsNullOrWhiteSpace(input.DealerCode) ? existing.DealerCode : input.DealerCode.Trim().ToUpperInvariant();
            existing.Platform = string.IsNullOrWhiteSpace(input.Platform) ? existing.Platform : input.Platform.Trim().ToUpperInvariant();
            existing.OsVersion = string.IsNullOrWhiteSpace(input.OsVersion) ? existing.OsVersion : input.OsVersion.Trim();
            existing.AppVersion = string.IsNullOrWhiteSpace(input.AppVersion) ? existing.AppVersion : input.AppVersion.Trim();
            existing.DeviceModel = string.IsNullOrWhiteSpace(input.DeviceModel) ? existing.DeviceModel : input.DeviceModel.Trim();
            existing.PushToken = input.PushToken?.Trim() ?? existing.PushToken;
            existing.LastSeenAt = now;
            await db.SaveChangesAsync();
            return Ok(new { message = $"Đã cập nhật thiết bị {existing.DeviceId}", item = existing });
        }

        input.DeviceId = devId;
        input.Platform = string.IsNullOrWhiteSpace(input.Platform) ? "IOS" : input.Platform.Trim().ToUpperInvariant();
        input.DealerCode = string.IsNullOrWhiteSpace(input.DealerCode) ? "HTC.HN01" : input.DealerCode.Trim().ToUpperInvariant();
        input.MdmStatus = "ACTIVE";
        input.RegisteredAt = now;
        input.LastSeenAt = now;
        if (string.IsNullOrWhiteSpace(input.PushToken)) input.PushToken = $"tk_{devId.ToLowerInvariant()}";
        db.MobDevices.Add(input);
        Audit(input.UserCode ?? "MDM", "REGISTER_DEVICE", "Mob_DeviceRegistry", devId, $"Đăng ký thiết bị {input.DeviceModel} ({input.Platform})");
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã đăng ký thiết bị {devId}", item = input });
    }

    [HttpPost("/api/v1/mobile/devices/{id:int}/heartbeat")]
    public async Task<IActionResult> DeviceHeartbeat(int id)
    {
        var dev = await db.MobDevices.FirstOrDefaultAsync(x => x.Id == id);
        if (dev == null) return NotFound(new { error = $"Không tìm thấy thiết bị #{id}" });
        dev.LastSeenAt = NowStr();
        await db.SaveChangesAsync();
        return Ok(new { message = $"Heartbeat OK: {dev.DeviceId}", item = dev });
    }

    [HttpPut("/api/v1/mobile/devices/{id:int}/mdm-status")]
    public async Task<IActionResult> UpdateDeviceMdmStatus(int id, [FromBody] MdmStatusDto dto)
    {
        var dev = await db.MobDevices.FirstOrDefaultAsync(x => x.Id == id);
        if (dev == null) return NotFound(new { error = $"Không tìm thấy thiết bị #{id}" });
        var st = (dto.MdmStatus ?? "").Trim().ToUpperInvariant();
        if (st is not ("ACTIVE" or "LOCKED" or "REVOKED"))
            return BadRequest(new { error = "Trạng thái MDM chỉ nhận ACTIVE / LOCKED / REVOKED." });
        dev.MdmStatus = st;
        Audit("MDM Admin", $"MDM_{st}", "Mob_DeviceRegistry", dev.DeviceId, $"Chuyển trạng thái MDM → {st}");
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã chuyển thiết bị {dev.DeviceId} → {st}", item = dev });
    }

    [HttpDelete("/api/v1/mobile/devices/{id:int}")]
    public async Task<IActionResult> DeleteDevice(int id)
    {
        var dev = await db.MobDevices.FirstOrDefaultAsync(x => x.Id == id);
        if (dev == null) return NotFound(new { error = $"Không tìm thấy thiết bị #{id}" });
        db.MobDevices.Remove(dev);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã gỡ thiết bị {dev.DeviceId}", id });
    }

    [HttpGet("/api/v1/mobile/outbox")]
    public async Task<IActionResult> ListOutbox() =>
        Ok(new { items = await db.SysWebhookOutboxes.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync() });

    [HttpPost("/api/v1/mobile/outbox/{id:int}/dispatch")]
    public async Task<IActionResult> DispatchOutbox(int id)
    {
        var ob = await db.SysWebhookOutboxes.FirstOrDefaultAsync(x => x.Id == id);
        if (ob == null) return NotFound(new { error = $"Không tìm thấy Outbox #{id}" });
        ob.Status = "SENT";
        ob.RetryCount++;
        ob.SentAt = NowStr();
        if (ob.EventType == "PUSH_CAMPAIGN" && await db.PushCampaigns.FirstOrDefaultAsync(c => c.CampaignCode == ob.TargetKey) is { Status: "QUEUED" } cmp)
        {
            cmp.Status = "SENT";
            cmp.SentAt = ob.SentAt;
        }
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã đánh dấu sự kiện {ob.EventCode} là đã gửi qua {ob.TargetChannel} (chưa nối cổng gửi tự động)", item = ob });
    }

    // =========================================================================
    // 3. OFFLINE SYNC CONFLICT QUEUE
    // =========================================================================

    [HttpGet("/api/v1/mobile/sync-conflicts")]
    public async Task<IActionResult> ListSyncConflicts([FromQuery] string? status = null)
    {
        var items = await db.MobSyncConflicts.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        if (!string.IsNullOrWhiteSpace(status))
            items = items.Where(x => string.Equals(x.ConflictStatus, status.Trim(), StringComparison.OrdinalIgnoreCase)).ToList();
        return Ok(new { openCount = items.Count(x => x.ConflictStatus == "OPEN"), items });
    }

    [HttpPost("/api/v1/mobile/sync-conflicts")]
    public async Task<IActionResult> SubmitOfflineSync([FromBody] MobSyncConflictEntity input)
    {
        if (string.IsNullOrWhiteSpace(input.RecordKey) || string.IsNullOrWhiteSpace(input.DeviceId))
            return BadRequest(new { error = "Cần nhập DeviceId và RecordKey đồng bộ." });
        var seq = await db.MobSyncConflicts.AsNoTracking().CountAsync() + 1;
        var entity = new MobSyncConflictEntity
        {
            ConflictCode = string.IsNullOrWhiteSpace(input.ConflictCode) ? $"SYNC-CF-{seq:D3}" : input.ConflictCode.Trim().ToUpperInvariant(),
            DeviceId = input.DeviceId.Trim().ToUpperInvariant(),
            UserCode = input.UserCode ?? "CVDV01",
            DealerCode = string.IsNullOrWhiteSpace(input.DealerCode) ? "HTC.HN01" : input.DealerCode.Trim(),
            EntityName = string.IsNullOrWhiteSpace(input.EntityName) ? "Ser_RO" : input.EntityName.Trim(),
            RecordKey = input.RecordKey.Trim(),
            ClientVersion = Math.Max(1, input.ClientVersion),
            ServerVersion = Math.Max(input.ClientVersion + 1, input.ServerVersion),
            ClientPayloadJson = string.IsNullOrWhiteSpace(input.ClientPayloadJson) ? "{}" : input.ClientPayloadJson,
            ServerPayloadJson = string.IsNullOrWhiteSpace(input.ServerPayloadJson) ? "{\"serverPriority\":true}" : input.ServerPayloadJson,
            ConflictStatus = "OPEN",
            CreatedAt = NowStr()
        };
        db.MobSyncConflicts.Add(entity);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Phát hiện xung đột đồng bộ {entity.ConflictCode} ({entity.EntityName})", item = entity });
    }

    [HttpPost("/api/v1/mobile/sync-conflicts/{id:int}/resolve")]
    public async Task<IActionResult> ResolveSyncConflict(int id, [FromBody] ResolveConflictDto dto)
    {
        var row = await db.MobSyncConflicts.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy xung đột #{id}" });
        var mode = (dto.Resolution ?? "RESOLVED_SERVER").Trim().ToUpperInvariant();
        if (mode is not ("RESOLVED_CLIENT" or "RESOLVED_SERVER" or "MERGED"))
            return BadRequest(new { error = "Chế độ xử lý chỉ nhận RESOLVED_CLIENT / RESOLVED_SERVER / MERGED." });
        row.ConflictStatus = mode;
        row.ResolvedBy = SignedInName ?? (string.IsNullOrWhiteSpace(dto.ResolvedBy) ? "Admin HQ" : dto.ResolvedBy.Trim());
        row.ResolvedAt = NowStr();
        Audit(row.ResolvedBy, "RESOLVE_SYNC_CONFLICT", "Mob_SyncConflictQueue", row.ConflictCode, $"Xử lý xung đột {row.RecordKey} theo {mode}");
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã xử lý xung đột {row.ConflictCode} → {mode}", item = row });
    }

    // =========================================================================
    // 4. APP VERSION ROLLOUT & CRASH / TELEMETRY ANALYTICS
    // =========================================================================

    [HttpGet("/api/v1/mobile/releases")]
    public async Task<IActionResult> ListReleases() =>
        Ok(new { items = await db.MobAppReleases.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync() });

    [HttpPost("/api/v1/mobile/releases")]
    public async Task<IActionResult> CreateRelease([FromBody] MobAppReleaseEntity input)
    {
        if (string.IsNullOrWhiteSpace(input.VersionName))
            return BadRequest(new { error = "Cần nhập Số phiên bản ứng dụng." });
        input.Platform = string.IsNullOrWhiteSpace(input.Platform) ? "IOS" : input.Platform.Trim().ToUpperInvariant();
        input.ReleaseStage = string.IsNullOrWhiteSpace(input.ReleaseStage) ? "BETA" : input.ReleaseStage.Trim().ToUpperInvariant();
        input.RolloutPercent = Math.Clamp(input.RolloutPercent <= 0 ? 10 : input.RolloutPercent, 1, 100);
        input.PublishedAt = NowStr();
        db.MobAppReleases.Add(input);
        Audit("Release Ops", "CREATE_APP_RELEASE", "Mob_AppRelease", $"{input.Platform}:{input.VersionName}", $"Phát hành {input.Platform} v{input.VersionName} ({input.RolloutPercent}%)");
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã tạo bản phát hành {input.Platform} v{input.VersionName}", item = input });
    }

    [HttpPut("/api/v1/mobile/releases/{id:int}")]
    public async Task<IActionResult> UpdateRelease(int id, [FromBody] UpdateReleaseDto dto)
    {
        var row = await db.MobAppReleases.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy release #{id}" });
        if (dto.RolloutPercent.HasValue) row.RolloutPercent = Math.Clamp(dto.RolloutPercent.Value, 0, 100);
        if (!string.IsNullOrWhiteSpace(dto.ReleaseStage)) row.ReleaseStage = dto.ReleaseStage.Trim().ToUpperInvariant();
        if (dto.ForceUpdateFlag.HasValue) row.ForceUpdateFlag = dto.ForceUpdateFlag.Value;
        Audit("Release Ops", "UPDATE_APP_RELEASE", "Mob_AppRelease", $"{row.Platform}:{row.VersionName}", $"Rollout={row.RolloutPercent}%, Stage={row.ReleaseStage}, Force={row.ForceUpdateFlag}");
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã cập nhật {row.Platform} v{row.VersionName} ({row.RolloutPercent}% · {row.ReleaseStage})", item = row });
    }

    [HttpGet("/api/v1/mobile/telemetry")]
    public async Task<IActionResult> ListTelemetry()
    {
        var items = await db.MobCrashTelemetries.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        var openCrashes = items.Where(x => x.Status == "OPEN").Sum(x => x.Occurrences);
        var avgLatency = items.Count > 0 ? Math.Round(items.Average(x => x.LatencyMs), 0) : 0;
        return Ok(new { summary = new { totalEvents = items.Count, openCrashes, avgLatencyMs = avgLatency }, items });
    }

    [HttpPost("/api/v1/mobile/telemetry")]
    public async Task<IActionResult> RecordTelemetry([FromBody] MobCrashTelemetryEntity input)
    {
        if (string.IsNullOrWhiteSpace(input.ErrorSummary) || string.IsNullOrWhiteSpace(input.ScreenName))
            return BadRequest(new { error = "Cần nhập ScreenName và ErrorSummary." });
        var seq = await db.MobCrashTelemetries.AsNoTracking().CountAsync() + 1;
        input.EventCode = string.IsNullOrWhiteSpace(input.EventCode) ? $"CR-{DateTime.Now:yyyy}-{seq:D3}" : input.EventCode.Trim().ToUpperInvariant();
        input.Status = "OPEN";
        input.ReportedAt = NowStr();
        db.MobCrashTelemetries.Add(input);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã ghi nhận telemetry {input.EventCode}", item = input });
    }

    [HttpPost("/api/v1/mobile/telemetry/{id:int}/resolve")]
    public async Task<IActionResult> ResolveTelemetry(int id)
    {
        var row = await db.MobCrashTelemetries.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy sự cố #{id}" });
        row.Status = "RESOLVED";
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã đánh dấu xử lý sự cố {row.EventCode}", item = row });
    }

    // =========================================================================
    // 5. DEALER MOBILE KPI CONSOLE
    // =========================================================================

    [HttpGet("/api/v1/mobile/dealer-kpi-console")]
    public async Task<IActionResult> GetDealerKpiConsole()
    {
        var dealers = await db.MstDealers.AsNoTracking().OrderBy(d => d.DealerCode).ToListAsync();
        var apps = await db.SerApps.AsNoTracking().ToListAsync();
        var ros = await db.SerRos.AsNoTracking().Where(r => r.DeletionStatus != "1").ToListAsync();
        var devs = await db.MobDevices.AsNoTracking().ToListAsync();
        var vocs = await db.SerVocTickets.AsNoTracking().ToListAsync();
        var csats = await db.SerCsatReviews.AsNoTracking().ToListAsync();
        var syncs = await db.MobSyncConflicts.AsNoTracking().ToListAsync();

        var rows = dealers.Select(d =>
        {
            var dApps = apps.Where(a => a.DealerCode == d.DealerCode).ToList();
            var dRos = ros.Where(r => r.DealerCode == d.DealerCode).ToList();
            var dDevs = devs.Where(x => x.DealerCode == d.DealerCode).ToList();
            var dCsat = csats.Where(c => c.DealerCode == d.DealerCode).ToList();
            var dVocs = vocs.Where(v => v.DealerCode == d.DealerCode && v.Status != "RESOLVED").Count();
            var openSync = syncs.Count(s => s.DealerCode == d.DealerCode && s.ConflictStatus == "OPEN");
            var rev = dRos.Sum(r => Math.Round(HtcMobileGuards.CalcCustomerServiceFee(r), 0));
            var checkedIn = dApps.Count(a => a.AppStatus == "3");
            var showUpPct = dApps.Count > 0 ? Math.Round(checkedIn * 100.0 / dApps.Count, 1) : (double?)null;
            var avgCsat = dCsat.Count > 0 ? Math.Round(dCsat.Average(c => c.Rating), 2) : (double?)null;
            return new
            {
                d.DealerCode,
                d.DealerName,
                d.ProvinceName,
                ActiveDevices = dDevs.Count(x => x.MdmStatus == "ACTIVE"),
                TotalDevices = dDevs.Count,
                MobileBookings = dApps.Count,
                ShowUpPct = showUpPct,
                RepairOrders = dRos.Count,
                RoRevenueVnd = rev,
                AvgCsat = avgCsat,
                OpenVocTickets = dVocs,
                OpenSyncConflicts = openSync
            };
        }).ToList();

        return Ok(new { items = rows });
    }

    // =========================================================================
    // 6. WORKSHOP DEPTH (RO DETAILS, SUPPLEMENTS, QC CHECKLIST, VOID, VOC)
    // =========================================================================

    [HttpGet("/api/v1/workshop/ro/{roid}/details")]
    public async Task<IActionResult> ListRoDetails(string roid)
    {
        var items = await db.SerRoDetails.AsNoTracking().Where(d => d.ROID == roid).OrderBy(d => d.Id).ToListAsync();
        var sups = await db.SerRoSupplements.AsNoTracking().Where(s => s.ROID == roid).OrderByDescending(s => s.Id).ToListAsync();
        var qc = await db.SerRoQcChecklists.AsNoTracking().Where(q => q.ROID == roid).OrderByDescending(q => q.Id).FirstOrDefaultAsync();
        return Ok(new { details = items, totalDetailsAmount = items.Sum(x => x.LineTotal), supplements = sups, qc });
    }

    [HttpPost("/api/v1/workshop/ro/{roid}/details")]
    public async Task<IActionResult> AddRoDetail(string roid, [FromBody] SerRoDetailEntity input)
    {
        var ro = await db.SerRos.FirstOrDefaultAsync(r => r.ROID == roid);
        if (ro == null) return NotFound(new { error = $"Không tìm thấy ROID={roid}" });
        if (ro.StatusCode is "PAID" or "VOIDED")
            return BadRequest(new { error = $"RO đã khóa sổ ({ro.StatusCode}), không thể thêm hạng mục." });
        if (string.IsNullOrWhiteSpace(input.ItemName) || input.UnitPrice <= 0)
            return BadRequest(new { error = "Cần nhập Tên hạng mục và Đơn giá > 0." });
        if (input.DiscountPct is < 0 or > 100 || input.VatRate is < 0 or > 100 || input.Qty < 0)
            return BadRequest(new { error = "Giảm giá và VAT phải từ 0 đến 100%, số lượng không được âm." });

        var vat = input.VatRate > 0 ? input.VatRate : 10;
        var qty = input.Qty > 0 ? input.Qty : 1;
        var net = input.UnitPrice * (decimal)qty * (decimal)(1.0 - input.DiscountPct / 100.0);
        var lineTotal = Math.Round(net * (decimal)(1.0 + vat / 100.0), 0);
        var row = new SerRoDetailEntity
        {
            ROID = ro.ROID,
            RONo = ro.RONo,
            LineType = string.IsNullOrWhiteSpace(input.LineType) ? "LABOR" : input.LineType.Trim().ToUpperInvariant(),
            ItemCode = string.IsNullOrWhiteSpace(input.ItemCode) ? "CUSTOM" : input.ItemCode.Trim().ToUpperInvariant(),
            ItemName = input.ItemName.Trim(),
            Qty = qty,
            UnitPrice = input.UnitPrice,
            DiscountPct = input.DiscountPct,
            VatRate = vat,
            LineTotal = lineTotal,
            FlagActive = "1"
        };
        db.SerRoDetails.Add(row);
        await db.SaveChangesAsync();

        await RecalcRoPriceAsync(ro);
        return Ok(new { message = $"Đã thêm dòng {row.LineType}: {row.ItemName}", item = row, updatedRoPrice = ro.Price });
    }

    /// <summary>Tiền lệnh = các hạng mục còn lại + phát sinh khách đã duyệt (trước VAT).</summary>
    private async Task RecalcRoPriceAsync(SerRoEntity ro)
    {
        var rows = await db.SerRoDetails.AsNoTracking().Where(d => d.ROID == ro.ROID).ToListAsync();
        var extra = await db.SerRoSupplements.AsNoTracking().Where(s => s.ROID == ro.ROID && s.ApprovalStatus == "APPROVED").ToListAsync();
        var sum = rows.Sum(d => d.UnitPrice * (decimal)d.Qty * (decimal)(1.0 - d.DiscountPct / 100.0)) + extra.Sum(s => s.Amount);
        ro.Price = (double)Math.Round(sum, 0);
        ro.Quantity = 1;
        ro.Factor = 1;
        ro.LogLUDateTime = NowStr();
        await db.SaveChangesAsync();
    }

    [HttpDelete("/api/v1/workshop/ro-details/{id:int}")]
    public async Task<IActionResult> DeleteRoDetail(int id)
    {
        var row = await db.SerRoDetails.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy dòng #{id}" });

        var ro = await db.SerRos.FirstOrDefaultAsync(r => r.ROID == row.ROID);
        if (ro != null && ro.StatusCode is "PAID" or "VOIDED")
            return BadRequest(new { error = $"RO đã khóa sổ ({ro.StatusCode}), không thể xóa hạng mục." });

        db.SerRoDetails.Remove(row);
        await db.SaveChangesAsync();

        if (ro != null) await RecalcRoPriceAsync(ro);

        return Ok(new { message = "Đã xóa hạng mục chi tiết RO", id, updatedRoPrice = ro?.Price });
    }

    [HttpGet("/api/v1/workshop/supplements")]
    public async Task<IActionResult> ListSupplements() =>
        Ok(new { items = await db.SerRoSupplements.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync() });

    [HttpPost("/api/v1/workshop/ro/{roid}/supplements")]
    public async Task<IActionResult> CreateSupplement(string roid, [FromBody] SerRoSupplementEntity input)
    {
        var ro = await db.SerRos.FirstOrDefaultAsync(r => r.ROID == roid);
        if (ro == null) return NotFound(new { error = $"Không tìm thấy ROID={roid}" });
        if (string.IsNullOrWhiteSpace(input.Description) || input.Amount <= 0)
            return BadRequest(new { error = "Cần nhập Mô tả phát sinh và Số tiền > 0." });
        var seq = await db.SerRoSupplements.AsNoTracking().CountAsync() + 1;
        var sup = new SerRoSupplementEntity
        {
            SupplementNo = $"SUP-{DateTime.Now:yyyy}-{seq:D3}",
            ROID = ro.ROID,
            RONo = ro.RONo,
            Description = input.Description.Trim(),
            Amount = input.Amount,
            PhotoUrl = input.PhotoUrl,
            ApprovalStatus = "PENDING",
            CreatedBy = string.IsNullOrWhiteSpace(input.CreatedBy) ? (ro.CreatorCode ?? "CVDV01") : input.CreatedBy.Trim(),
            CreatedAt = NowStr()
        };
        db.SerRoSupplements.Add(sup);
        db.SysWebhookOutboxes.Add(new SysWebhookOutboxEntity
        {
            EventCode = $"OUT-{sup.SupplementNo}",
            EventType = "SUPPLEMENT_APPROVAL_REQ",
            TargetChannel = "HYUNDAIME_PUSH",
            TargetKey = ro.RONo,
            PayloadJson = $"{{\"supplementNo\":\"{sup.SupplementNo}\",\"amount\":{sup.Amount}}}",
            Status = "PENDING",
            CreatedAt = NowStr()
        });
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã gửi báo giá phát sinh {sup.SupplementNo} chờ khách duyệt", item = sup });
    }

    [HttpPost("/api/v1/workshop/supplements/{id:int}/decision")]
    public async Task<IActionResult> DecideSupplement(int id, [FromBody] DecisionDto dto)
    {
        var sup = await db.SerRoSupplements.FirstOrDefaultAsync(x => x.Id == id);
        if (sup == null) return NotFound(new { error = $"Không tìm thấy phiếu phát sinh #{id}" });
        if (!string.Equals(sup.ApprovalStatus, "PENDING", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { error = $"Phiếu phát sinh {sup.SupplementNo} đã quyết định ({sup.ApprovalStatus})." });
        var st = (dto.Decision ?? "APPROVED").Trim().ToUpperInvariant();
        if (st is not ("APPROVED" or "REJECTED"))
            return BadRequest(new { error = "Quyết định phải là APPROVED hoặc REJECTED." });
        sup.ApprovalStatus = st;
        if (st == "APPROVED")
        {
            sup.ApprovedByCustomerAt = NowStr();
            var ro = await db.SerRos.FirstOrDefaultAsync(r => r.ROID == sup.ROID);
            if (ro == null || ro.StatusCode is "PAID" or "VOIDED")
                return BadRequest(new { error = $"Lệnh {sup.RONo} đã khóa sổ, không cộng thêm phát sinh được." });
            {
                ro.Price += (double)sup.Amount;
                ro.LogLUDateTime = NowStr();
            }
        }
        await db.SaveChangesAsync();
        return Ok(new { message = $"Báo giá phát sinh {sup.SupplementNo} → {st}", item = sup });
    }

    [HttpPost("/api/v1/workshop/ro/{roid}/qc")]
    public async Task<IActionResult> SaveQcChecklist(string roid, [FromBody] SerRoQcChecklistEntity input)
    {
        var ro = await db.SerRos.FirstOrDefaultAsync(r => r.ROID == roid);
        if (ro == null) return NotFound(new { error = $"Không tìm thấy ROID={roid}" });
        if (ro.StatusCode is "PAID" or "VOIDED")
            return BadRequest(new { error = $"RO đã khóa sổ ({ro.StatusCode}), không thể cập nhật biên bản QC." });
        var pass = input.TorqueCheckOk && input.TirePressureOk && input.EngineBayCleanOk && input.NoDtcFaultOk && !string.Equals(input.QcResult, "FAIL", StringComparison.OrdinalIgnoreCase);
        var qc = new SerRoQcChecklistEntity
        {
            ROID = ro.ROID,
            RONo = ro.RONo,
            TorqueCheckOk = input.TorqueCheckOk,
            TirePressureOk = input.TirePressureOk,
            EngineBayCleanOk = input.EngineBayCleanOk,
            NoDtcFaultOk = input.NoDtcFaultOk,
            InspectorName = string.IsNullOrWhiteSpace(input.InspectorName) ? "KTV Trưởng QC" : input.InspectorName.Trim(),
            QcResult = pass ? "PASS" : "FAIL",
            Note = input.Note?.Trim(),
            InspectedAt = NowStr()
        };
        db.SerRoQcChecklists.Add(qc);
        ro.StatusCode = pass ? "CEND" : "INGA";
        ro.ProgressPct = pass ? 85 : 45;
        if (pass) ro.CompletedAt = NowStr();
        ro.LogLUDateTime = NowStr();
        Audit(qc.InspectorName, "QC_CHECKLIST", "Ser_RO", ro.RONo, $"QC {qc.QcResult}: {qc.Note}");
        await db.SaveChangesAsync();
        return Ok(new { message = $"Biên bản QC {ro.RONo}: {qc.QcResult}", qc, statusCode = ro.StatusCode });
    }

    [HttpPost("/api/v1/workshop/ro/{roid}/void")]
    public async Task<IActionResult> VoidRepairOrder(string roid, [FromBody] VoidRoDto dto)
    {
        var ro = await db.SerRos.FirstOrDefaultAsync(r => r.ROID == roid);
        if (ro == null) return NotFound(new { error = $"Không tìm thấy ROID={roid}" });
        if (ro.StatusCode == "PAID")
            return BadRequest(new { error = "Không được hủy lệnh RO đã thanh toán (PAID). Hãy thực hiện đảo điểm/hóa đơn điều chỉnh." });
        if (string.IsNullOrWhiteSpace(dto.Reason))
            return BadRequest(new { error = "Bắt buộc nhập Lý do hủy RO." });
        if (ro.StatusCode == "VOIDED")
            return BadRequest(new { error = $"Lệnh {ro.RONo} đã hủy trước đó." });
        if (ro.LoyaltyPointsEarned > 0)
        {
            var earned = await db.CrdCardTransactions.FirstOrDefaultAsync(t => t.RefCode == ro.RONo && t.DealPointType == "SERVICE" && t.DeletionStatus != "1");
            var reversed = earned == null ? null : await ReversePoints(earned.AutoId);
            if (reversed is BadRequestObjectResult) return reversed;
        }
        ro.DeletionStatus = "1";
        ro.DeletionTime = NowStr();
        ro.StatusCode = "VOIDED";
        ro.CusRequest = $"{ro.CusRequest} [VOID: {dto.Reason.Trim()}]";
        ro.LogLUDateTime = NowStr();
        Audit(dto.Actor ?? "Quản đốc Xưởng", "VOID_RO", "Ser_RO", ro.RONo, dto.Reason.Trim());
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã hủy (Void) lệnh {ro.RONo}", ro });
    }

    [HttpGet("/api/v1/workshop/voc-tickets")]
    public async Task<IActionResult> ListVocTickets() =>
        Ok(new { items = await db.SerVocTickets.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync() });

    [HttpPost("/api/v1/workshop/voc-tickets/{id:int}/resolve")]
    public async Task<IActionResult> ResolveVocTicket(int id, [FromBody] ResolveVocDto dto)
    {
        var row = await db.SerVocTickets.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy Ticket VOC #{id}" });
        if (string.IsNullOrWhiteSpace(dto.ResolutionNote))
            return BadRequest(new { error = "Cần nhập Phương án xử lý khiếu nại." });
        row.RootCause = string.IsNullOrWhiteSpace(dto.RootCause) ? row.RootCause : dto.RootCause.Trim();
        row.ResolutionNote = dto.ResolutionNote.Trim();
        row.Status = "RESOLVED";
        row.ResolvedAt = NowStr();
        Audit("CSKH Lead", "RESOLVE_VOC", "Ser_VocTicket", row.TicketNo, row.ResolutionNote);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã đóng Ticket VOC {row.TicketNo}", item = row });
    }

    // =========================================================================
    // 7. LOYALTY DEPTH (MAKER-CHECKER ADJUST, REVERSE, POINT LOTS, RANK EVAL)
    // =========================================================================

    [HttpGet("/api/v1/loyalty/point-adjust")]
    public async Task<IActionResult> ListPointAdjustRequests() =>
        Ok(new { items = await db.CrdPointAdjustRequests.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync() });

    [HttpPost("/api/v1/loyalty/point-adjust")]
    public async Task<IActionResult> CreatePointAdjust([FromBody] CrdPointAdjustReqEntity input)
    {
        if (string.IsNullOrWhiteSpace(input.CardNo) || input.PointsDelta == 0 || string.IsNullOrWhiteSpace(input.Reason))
            return BadRequest(new { error = "Cần nhập Số thẻ, Số điểm điều chỉnh khác 0 và Lý do." });
        var cardUpper = input.CardNo.Trim().ToUpperInvariant();
        var card = await db.CrdCards.AsNoTracking().FirstOrDefaultAsync(c => c.CardNo.ToUpper() == cardUpper);
        if (card == null) return NotFound(new { error = $"Không tìm thấy thẻ {input.CardNo}" });

        var seq = await db.CrdPointAdjustRequests.AsNoTracking().CountAsync() + 1;
        var req = new CrdPointAdjustReqEntity
        {
            RequestCode = $"ADJ-{DateTime.Now:yyyy}-{seq:D3}",
            CardNo = card.CardNo,
            CustomerName = card.CustomerName,
            PointsDelta = input.PointsDelta,
            Reason = input.Reason.Trim(),
            MakerName = SignedInName ?? (string.IsNullOrWhiteSpace(input.MakerName) ? "CVDV01" : input.MakerName.Trim()),
            Status = "PENDING_APPROVAL",
            CreatedAt = NowStr()
        };
        db.CrdPointAdjustRequests.Add(req);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã lập phiếu {req.RequestCode} chờ Checker phê duyệt", item = req });
    }

    [HttpPost("/api/v1/loyalty/point-adjust/{id:int}/decision")]
    public async Task<IActionResult> DecidePointAdjust(int id, [FromBody] DecisionDto dto)
    {
        var req = await db.CrdPointAdjustRequests.FirstOrDefaultAsync(x => x.Id == id);
        if (req == null) return NotFound(new { error = $"Không tìm thấy phiếu #{id}" });
        if (req.Status != "PENDING_APPROVAL")
            return BadRequest(new { error = $"Phiếu {req.RequestCode} đã quyết định ({req.Status})." });

        var st = (dto.Decision ?? "APPROVED").Trim().ToUpperInvariant();
        if (st is not ("APPROVED" or "REJECTED"))
            return BadRequest(new { error = "Quyết định chỉ nhận APPROVED / REJECTED." });

        if (st == "APPROVED" && SignedInName != null && string.Equals(SignedInName, req.MakerName, StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { error = "Người lập phiếu không được tự duyệt phiếu của mình." });

        req.Status = st;
        req.CheckerName = SignedInName ?? (string.IsNullOrWhiteSpace(dto.Actor) ? "CRM Manager" : dto.Actor.Trim());
        req.DecidedAt = NowStr();

        if (st == "APPROVED")
        {
            var card = await db.CrdCards.FirstOrDefaultAsync(c => c.CardNo == req.CardNo);
            if (card != null)
            {
                if (card.PointAvail + req.PointsDelta < 0)
                    return BadRequest(new { error = "Không thể trừ vượt quá số điểm khả dụng hiện có." });
                card.PointAvail += req.PointsDelta;
                if (req.PointsDelta > 0)
                {
                    card.PointTotal += req.PointsDelta;
                    card.PointsInThePeriod += req.PointsDelta;
                }
                card.LogLUDateTime = NowStr();

                var txCount = await db.CrdCardTransactions.AsNoTracking().CountAsync() + 1;
                db.CrdCardTransactions.Add(new CrdCardTransactionEntity
                {
                    AutoId = $"ADJTX{DateTime.Now:yyMMdd}{txCount:D3}",
                    RefCode = req.RequestCode,
                    DealPointType = "MANUAL_ADJUST",
                    CardNo = card.CardNo,
                    CardType = card.CardType,
                    CardTypeName = card.CardTypeName,
                    PointChTotal = req.PointsDelta,
                    AmountChTotal = req.PointsDelta * 1000,
                    CustomerCode = card.CustomerCode,
                    CustomerName = card.CustomerName,
                    PlateNo = card.PlateNo,
                    VIN = card.VIN,
                    TradeMarkCode = "HYUNDAI",
                    ModelCode = card.ModelCode,
                    ModelName = card.ModelName,
                    CreateDateTime = NowStr(),
                    LogLUDateTime = NowStr(),
                    DeletionStatus = "0",
                    DealerCode = card.DealerCode,
                    MemberNo = card.MemberNo,
                    AmountChAfter = card.Balance,
                    PointChRankTotal = Math.Max(0, req.PointsDelta),
                    PointExpiryDTime = DateTime.Now.AddYears(1).ToString("yyyy-MM-dd 23:59:59")
                });
            }
        }
        Audit(req.CheckerName, $"MAKER_CHECKER_{st}", "Crd_PointAdjustRequest", req.RequestCode, $"{req.CardNo}: {req.PointsDelta:+#;-#;0} điểm");
        await db.SaveChangesAsync();
        return Ok(new { message = $"Phiếu {req.RequestCode} đã {st}", item = req });
    }

    [HttpGet("/api/v1/loyalty/point-lots")]
    public async Task<IActionResult> ListPointLots() =>
        Ok(new { items = await db.CrdPointLots.AsNoTracking().OrderBy(x => x.ExpiresAt).ToListAsync() });

    [HttpPost("/api/v1/loyalty/points/reverse/{autoId}")]
    public async Task<IActionResult> ReversePoints(string autoId)
    {
        var orig = await db.CrdCardTransactions.FirstOrDefaultAsync(t => t.AutoId == autoId && t.DeletionStatus != "1");
        if (orig == null) return NotFound(new { error = $"Không tìm thấy giao dịch điểm {autoId}" });
        if (orig.DealPointType == "POINT_REVERSAL" || orig.PointChTotal == 0)
            return BadRequest(new { error = "Chỉ đảo được giao dịch cộng hoặc trừ điểm gốc." });
        var revRef = $"REV-{orig.AutoId}";
        if (await db.CrdCardTransactions.AnyAsync(t => t.RefCode == revRef && t.DealPointType == "POINT_REVERSAL"))
            return BadRequest(new { error = $"Giao dịch {autoId} đã được đảo bút toán trước đó." });

        var card = await db.CrdCards.FirstOrDefaultAsync(c => c.CardNo == orig.CardNo);
        if (card == null) return NotFound(new { error = $"Không tìm thấy thẻ {orig.CardNo}" });

        var delta = -orig.PointChTotal;
        if (card.PointAvail + delta < 0)
            return BadRequest(new { error = $"Điểm khả dụng hiện tại ({card.PointAvail}) không đủ để đảo giao dịch +{orig.PointChTotal}." });

        card.PointAvail += delta;
        card.PointsInThePeriod = Math.Max(0, card.PointsInThePeriod + delta);
        card.LogLUDateTime = NowStr();

        var seq = await db.CrdCardTransactions.AsNoTracking().CountAsync() + 1;
        var revTx = new CrdCardTransactionEntity
        {
            AutoId = $"RV{DateTime.Now:yyyyMMddHHmm}{seq:D3}",
            RefCode = revRef,
            DealPointType = "POINT_REVERSAL",
            CardNo = card.CardNo,
            CardType = card.CardType,
            CardTypeName = card.CardTypeName,
            PointChTotal = delta,
            AmountChTotal = delta * 1000,
            CustomerCode = card.CustomerCode,
            CustomerName = card.CustomerName,
            PlateNo = card.PlateNo,
            VIN = card.VIN,
            TradeMarkCode = "HYUNDAI",
            ModelCode = card.ModelCode,
            ModelName = card.ModelName,
            CreateDateTime = NowStr(),
            LogLUDateTime = NowStr(),
            DeletionStatus = "0",
            DealerCode = card.DealerCode,
            MemberNo = card.MemberNo,
            PointChRankTotal = 0
        };
        db.CrdCardTransactions.Add(revTx);
        Audit("Loyalty Ops", "POINT_REVERSAL", "Crd_CardTransaction", orig.AutoId, $"Đảo {delta} điểm trên thẻ {card.CardNo}");
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã đảo giao dịch {orig.AutoId} ({delta:+#;-#;0} điểm)", card, reversal = revTx });
    }

    [HttpPost("/api/v1/loyalty/rank-eval/run")]
    public async Task<IActionResult> RunRankEvaluation()
    {
        var policies = await db.MstRankPolicies.AsNoTracking().ToListAsync();
        var cards = await db.CrdCards.Where(c => c.CardStatus == "ACTIVE").ToListAsync();
        var calcs = await db.CrdCardCalcRanks.ToListAsync();
        int upgraded = 0, evaluated = 0;

        foreach (var card in cards)
        {
            evaluated++;
            var cur = (card.CardType ?? "SILVER").ToUpperInvariant();
            var pol = policies.FirstOrDefault(p => string.Equals(p.CardType, cur, StringComparison.OrdinalIgnoreCase)) ?? policies.FirstOrDefault();
            var nextExpect = cur;
            var action = "KEEP";
            if (cur == "SILVER" && (card.PointsInThePeriod >= (pol?.PointUpBegin ?? 600) || card.QtyVisitAvail >= (pol?.QtyVisitUpBegin ?? 2)))
            {
                nextExpect = "GOLD";
                action = "UP";
                card.CardType = "GOLD";
                card.CardTypeName = "Hạng Vàng";
                upgraded++;
            }
            else if (cur == "GOLD" && (card.PointsInThePeriod >= (pol?.PointUpBegin ?? 1200) || card.QtyVisitAvail >= (pol?.QtyVisitUpBegin ?? 4)))
            {
                nextExpect = "PLATINUM";
                action = "UP";
                card.CardType = "PLATINUM";
                card.CardTypeName = "Hạng Bạch Kim";
                upgraded++;
            }
            else if (pol != null && card.PointsInThePeriod < pol.PointKeepBegin && card.QtyVisitAvail < pol.QtyVisitKeepBegin)
            {
                action = "DOWN";
                nextExpect = cur == "PLATINUM" ? "GOLD" : "SILVER";
            }

            var calc = calcs.FirstOrDefault(x => x.CardNo == card.CardNo);
            if (calc != null)
            {
                calc.CardType = card.CardType;
                calc.CardTypeName = card.CardTypeName;
                calc.PointCardRank = card.PointsInThePeriod;
                calc.QtyVisitAvail = card.QtyVisitAvail;
                calc.CardTypeUseExpect = nextExpect;
                calc.RankActionType = action;
                calc.LogLUDateTime = NowStr();
            }
        }
        Audit("Rank Engine", "RUN_RANK_EVAL", "Crd_Card_CalcRank", "BATCH", $"Đánh giá {evaluated} thẻ, nâng hạng {upgraded} thẻ");
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã xét hạng {evaluated} thẻ hội viên ({upgraded} thẻ được nâng hạng)", evaluated, upgraded });
    }

    // =========================================================================
    // 8. SHOWROOM 360° CATALOG CRUD, TEST DRIVES & EV 0% LPTB QUOTATIONS
    // =========================================================================

    [HttpGet("/api/v1/showroom/test-drives")]
    public async Task<IActionResult> ListTestDrives() =>
        Ok(new { items = await db.CrmTestDrives.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync() });

    [HttpPost("/api/v1/showroom/test-drives")]
    public async Task<IActionResult> CreateTestDrive([FromBody] CrmTestDriveEntity input)
    {
        if (string.IsNullOrWhiteSpace(input.CustomerName) || string.IsNullOrWhiteSpace(input.ModelCode))
            return BadRequest(new { error = "Cần nhập Tên khách hàng và Dòng xe lái thử." });
        var seq = await db.CrmTestDrives.AsNoTracking().CountAsync() + 1;
        var entity = new CrmTestDriveEntity
        {
            BookingNo = $"TD-{DateTime.Now:yyyy}-{seq:D3}",
            CustomerName = input.CustomerName.Trim(),
            CustomerMobile = input.CustomerMobile?.Trim(),
            DriverLicenseNo = input.DriverLicenseNo?.Trim(),
            ModelCode = input.ModelCode.Trim().ToUpperInvariant(),
            ModelName = string.IsNullOrWhiteSpace(input.ModelName) ? input.ModelCode.Trim() : input.ModelName.Trim(),
            DealerCode = string.IsNullOrWhiteSpace(input.DealerCode) ? "HTC.HN01" : input.DealerCode.Trim(),
            PreferredDate = string.IsNullOrWhiteSpace(input.PreferredDate) ? DateTime.Today.AddDays(1).ToString("yyyy-MM-dd") : input.PreferredDate.Trim(),
            PreferredTime = string.IsNullOrWhiteSpace(input.PreferredTime) ? "09:30" : input.PreferredTime.Trim(),
            Status = "NEW",
            Note = input.Note?.Trim(),
            CreatedAt = NowStr()
        };
        db.CrmTestDrives.Add(entity);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã đặt lịch lái thử {entity.BookingNo} ({entity.ModelName})", item = entity });
    }

    [HttpPut("/api/v1/showroom/test-drives/{id:int}/status")]
    public async Task<IActionResult> UpdateTestDriveStatus(int id, [FromBody] DecisionDto dto)
    {
        var row = await db.CrmTestDrives.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy lịch lái thử #{id}" });
        var st = (dto.Decision ?? "CONFIRMED").Trim().ToUpperInvariant();
        if (st is not ("NEW" or "CONFIRMED" or "COMPLETED" or "CANCELED"))
            return BadRequest(new { error = "Trạng thái không hợp lệ." });
        row.Status = st;
        await db.SaveChangesAsync();
        return Ok(new { message = $"Lịch lái thử {row.BookingNo} → {st}", item = row });
    }

    [HttpGet("/api/v1/showroom/quotations")]
    public async Task<IActionResult> ListQuotations() =>
        Ok(new { items = await db.CrmQuotations.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync() });

    [HttpPost("/api/v1/showroom/quotations")]
    public async Task<IActionResult> CreateQuotation([FromBody] CreateQuotationDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.CustomerName))
            return BadRequest(new { error = "Cần nhập Tên khách hàng nhận báo giá." });
        var ver = await db.HtcWebVersions.AsNoTracking().FirstOrDefaultAsync(v => v.Id == dto.VersionId);
        if (ver == null) return NotFound(new { error = "Không tìm thấy phiên bản xe." });
        var car = await db.HtcWebProducts.AsNoTracking().FirstOrDefaultAsync(c => c.Id == ver.CarId);
        var area = await db.HtcWebLocationDiscounts.AsNoTracking().FirstOrDefaultAsync(a => a.Id == dto.AreaId)
            ?? await db.HtcWebLocationDiscounts.AsNoTracking().FirstOrDefaultAsync();
        var otherSum = await db.HtcWebPriceOptions.AsNoTracking().Where(f => f.FlagActive == 1).SumAsync(f => (double)f.FeeValue);

        var fuel = (car?.FuelType ?? (car?.ModelCode == "IONIQ5" ? "BEV" : "ICE")).ToUpperInvariant();
        var stampRate = fuel == "BEV" ? 0 : (area?.StampDuty ?? 10);
        var stampAmt = Math.Round(ver.Price * stampRate / 100m, 0);
        var regFee = area?.RegistrationFee ?? 1000000m;
        var onRoad = ver.Price + stampAmt + regFee + (decimal)otherSum;

        var seq = await db.CrmQuotations.AsNoTracking().CountAsync() + 1;
        var qt = new CrmQuotationEntity
        {
            QuoteNo = $"QT-{DateTime.Now:yyyy}-{seq:D3}",
            CustomerName = dto.CustomerName.Trim(),
            CustomerMobile = dto.CustomerMobile?.Trim(),
            ModelCode = car?.ModelCode ?? "HYUNDAI",
            VersionName = ver.VersionName ?? "Hyundai",
            FuelType = fuel,
            ProvinceName = area?.Name ?? "Hà Nội",
            ListPrice = ver.Price,
            StampDutyRate = stampRate,
            StampDutyAmount = stampAmt,
            RegistrationFee = regFee,
            OtherFeesTotal = (decimal)otherSum,
            OnRoadTotal = onRoad,
            PromoNote = fuel == "BEV" ? "Miễn 100% LPTB xe điện BEV theo NĐ 51/2025/NĐ-CP" : dto.PromoNote?.Trim(),
            Status = "SENT",
            DealerCode = string.IsNullOrWhiteSpace(dto.DealerCode) ? "HTC.HN01" : dto.DealerCode.Trim(),
            CreatedAt = NowStr()
        };
        db.CrmQuotations.Add(qt);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã lưu báo giá {qt.QuoteNo} (LPTB {stampRate}% = {stampAmt:N0} đ)", item = qt });
    }

    [HttpPost("/api/v1/showroom/cars")]
    public async Task<IActionResult> SaveShowroomCar([FromBody] HtcWebProductEntity input)
    {
        if (string.IsNullOrWhiteSpace(input.ModelCode) || string.IsNullOrWhiteSpace(input.Name))
            return BadRequest(new { error = "Cần nhập Mã dòng xe và Tên xe." });
        var now = NowStr();
        if (input.Id > 0)
        {
            var row = await db.HtcWebProducts.FirstOrDefaultAsync(x => x.Id == input.Id);
            if (row == null) return NotFound(new { error = $"Không tìm thấy dòng xe #{input.Id}" });
            row.Name = input.Name.Trim();
            row.CategoryName = input.CategoryName?.Trim() ?? row.CategoryName;
            row.Slogan = input.Slogan?.Trim() ?? row.Slogan;
            row.Image = input.Image?.Trim() ?? row.Image;
            row.Catalog = input.Catalog?.Trim() ?? row.Catalog;
            row.FuelType = string.IsNullOrWhiteSpace(input.FuelType) ? row.FuelType : input.FuelType.Trim().ToUpperInvariant();
            row.HasTestDrive = input.HasTestDrive;
            row.FlagActive = input.FlagActive;
            row.LogLUDateTime = now;
            await db.SaveChangesAsync();
            return Ok(new { message = $"Đã cập nhật dòng xe {row.Name}", item = row });
        }
        input.ModelCode = input.ModelCode.Trim().ToUpperInvariant();
        if (await db.HtcWebProducts.AnyAsync(x => x.ModelCode == input.ModelCode && x.DeletionStatus != 1))
            return BadRequest(new { error = $"Mã dòng xe {input.ModelCode} đã tồn tại." });
        input.FuelType = string.IsNullOrWhiteSpace(input.FuelType) ? "ICE" : input.FuelType.Trim().ToUpperInvariant();
        input.CreateDateTime = now;
        input.LogLUDateTime = now;
        input.FlagActive = 1;
        db.HtcWebProducts.Add(input);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã thêm dòng xe {input.Name}", item = input });
    }

    [HttpPost("/api/v1/showroom/versions")]
    public async Task<IActionResult> SaveShowroomVersion([FromBody] HtcWebVersionEntity input)
    {
        if (input.CarId <= 0 || string.IsNullOrWhiteSpace(input.VersionName) || input.Price <= 0)
            return BadRequest(new { error = "Cần chọn Dòng xe, Tên phiên bản và Giá niêm yết > 0." });
        var now = NowStr();
        if (input.Id > 0)
        {
            var row = await db.HtcWebVersions.FirstOrDefaultAsync(x => x.Id == input.Id);
            if (row == null) return NotFound(new { error = $"Không tìm thấy phiên bản #{input.Id}" });
            row.VersionName = input.VersionName.Trim();
            row.Price = input.Price;
            row.Capacity = input.Capacity;
            row.Gear = input.Gear?.Trim();
            row.LogLUDateTime = now;
            await db.SaveChangesAsync();
            return Ok(new { message = $"Đã cập nhật phiên bản {row.VersionName}", item = row });
        }
        input.Unit = "VNĐ";
        input.FlagActive = 1;
        input.LogLUDateTime = now;
        db.HtcWebVersions.Add(input);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã thêm phiên bản {input.VersionName}", item = input });
    }

    [HttpPost("/api/v1/showroom/tablet-news")]
    public async Task<IActionResult> SaveTabletNews([FromBody] HtcTabletNewsEntity input)
    {
        if (string.IsNullOrWhiteSpace(input.Title))
            return BadRequest(new { error = "Cần nhập Tiêu đề tin Tablet." });
        var now = NowStr();
        if (input.Id > 0)
        {
            var row = await db.HtcTabletNews.FirstOrDefaultAsync(x => x.Id == input.Id);
            if (row == null) return NotFound(new { error = $"Không tìm thấy tin Tablet #{input.Id}" });
            row.Title = input.Title.Trim();
            row.Type = input.Type?.Trim() ?? row.Type;
            row.Description = input.Description?.Trim();
            row.DealerCode = input.DealerCode?.Trim() ?? row.DealerCode;
            row.FlagActive = input.FlagActive;
            row.LogLUDateTime = now;
            await db.SaveChangesAsync();
            return Ok(new { message = "Đã cập nhật tin Tablet", item = row });
        }
        input.CreateDateTime = now;
        input.LogLUDateTime = now;
        input.FlagActive = 1;
        input.TypeId = 10;
        input.Type = string.IsNullOrWhiteSpace(input.Type) ? "Tài liệu Tablet" : input.Type.Trim();
        input.DealerCode = string.IsNullOrWhiteSpace(input.DealerCode) ? "HTC" : input.DealerCode.Trim();
        input.DealerName = "Hyundai Thành Công";
        db.HtcTabletNews.Add(input);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã thêm tin Showroom Tablet", item = input });
    }

    // =========================================================================
    // 9. REMAINING MASTER DATA CRUD + AUDIT LOGS
    // =========================================================================

    [HttpGet("/api/v1/masters/provinces")]
    public async Task<IActionResult> ListProvinces() => Ok(new { items = await db.MstProvinces.AsNoTracking().OrderBy(x => x.ProvinceCode).ToListAsync() });

    [HttpPost("/api/v1/masters/provinces")]
    public async Task<IActionResult> SaveProvince([FromBody] MstProvinceEntity input)
    {
        if (string.IsNullOrWhiteSpace(input.ProvinceCode) || string.IsNullOrWhiteSpace(input.ProvinceName))
            return BadRequest(new { error = "Cần nhập Mã tỉnh và Tên tỉnh/TP." });
        if (input.Id > 0)
        {
            var row = await db.MstProvinces.FirstOrDefaultAsync(x => x.Id == input.Id);
            if (row == null) return NotFound();
            row.ProvinceName = input.ProvinceName.Trim();
            row.RegionCode = input.RegionCode;
            row.StampDutyRate = input.StampDutyRate;
            row.RegistrationFee = input.RegistrationFee;
            row.FlagActive = input.FlagActive;
            await db.SaveChangesAsync();
            return Ok(new { message = "Đã cập nhật tỉnh/thành", item = row });
        }
        db.MstProvinces.Add(input);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã thêm {input.ProvinceName}", item = input });
    }

    [HttpGet("/api/v1/masters/services")]
    public async Task<IActionResult> ListServices() => Ok(new { items = await db.MstServiceCatalogs.AsNoTracking().OrderBy(x => x.SerID).ToListAsync() });

    [HttpPost("/api/v1/masters/services")]
    public async Task<IActionResult> SaveService([FromBody] MstServiceCatalogEntity input)
    {
        if (string.IsNullOrWhiteSpace(input.SerID) || string.IsNullOrWhiteSpace(input.ServiceName))
            return BadRequest(new { error = "Cần nhập Mã dịch vụ và Tên dịch vụ." });
        if (input.Id > 0)
        {
            var row = await db.MstServiceCatalogs.FirstOrDefaultAsync(x => x.Id == input.Id);
            if (row == null) return NotFound();
            row.ServiceName = input.ServiceName.Trim();
            row.ROType = input.ROType;
            row.StandardHours = input.StandardHours;
            row.LaborUnitPrice = input.LaborUnitPrice;
            row.FlagActive = input.FlagActive;
            await db.SaveChangesAsync();
            return Ok(new { message = "Đã cập nhật danh mục dịch vụ", item = row });
        }
        input.SerID = input.SerID.Trim().ToUpperInvariant();
        db.MstServiceCatalogs.Add(input);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã thêm dịch vụ {input.SerID}", item = input });
    }

    [HttpGet("/api/v1/masters/parts")]
    public async Task<IActionResult> ListParts() => Ok(new { items = await db.MstPartCatalogs.AsNoTracking().OrderBy(x => x.PartID).ToListAsync() });

    [HttpPost("/api/v1/masters/parts")]
    public async Task<IActionResult> SavePart([FromBody] MstPartCatalogEntity input)
    {
        if (string.IsNullOrWhiteSpace(input.PartID) || string.IsNullOrWhiteSpace(input.PartName))
            return BadRequest(new { error = "Cần nhập Mã phụ tùng và Tên phụ tùng." });
        if (input.Id > 0)
        {
            var row = await db.MstPartCatalogs.FirstOrDefaultAsync(x => x.Id == input.Id);
            if (row == null) return NotFound();
            row.PartName = input.PartName.Trim();
            row.PartGroup = input.PartGroup;
            row.UnitPrice = input.UnitPrice;
            row.MinStockThreshold = input.MinStockThreshold;
            row.FlagActive = input.FlagActive;
            await db.SaveChangesAsync();
            return Ok(new { message = "Đã cập nhật phụ tùng", item = row });
        }
        input.PartID = input.PartID.Trim().ToUpperInvariant();
        db.MstPartCatalogs.Add(input);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã thêm phụ tùng {input.PartID}", item = input });
    }

    [HttpGet("/api/v1/masters/params")]
    public async Task<IActionResult> ListParams() => Ok(new { items = await db.MstParams.AsNoTracking().OrderBy(x => x.ParamCode).ToListAsync() });

    [HttpPost("/api/v1/masters/params")]
    public async Task<IActionResult> SaveParam([FromBody] MstParamEntity input)
    {
        if (string.IsNullOrWhiteSpace(input.ParamCode) || string.IsNullOrWhiteSpace(input.ParamValue))
            return BadRequest(new { error = "Cần nhập ParamCode và ParamValue." });
        var code = input.ParamCode.Trim().ToUpperInvariant();
        var existing = await db.MstParams.FirstOrDefaultAsync(x => x.ParamCode.ToUpper() == code);
        if (existing != null)
        {
            existing.ParamValue = input.ParamValue.Trim();
            existing.Description = input.Description?.Trim() ?? existing.Description;
            existing.FlagActive = input.FlagActive;
            Audit("Config Admin", "UPDATE_PARAM", "Mst_Param", code, $"{code}={existing.ParamValue}");
            await db.SaveChangesAsync();
            return Ok(new { message = $"Đã cập nhật tham số {code}", item = existing });
        }
        input.ParamCode = code;
        db.MstParams.Add(input);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã thêm tham số {code}", item = input });
    }

    [HttpGet("/api/v1/masters/recalls")]
    public async Task<IActionResult> ListRecalls() => Ok(new { items = await db.MstRecallCampaigns.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync() });

    [HttpPost("/api/v1/masters/recalls")]
    public async Task<IActionResult> SaveRecall([FromBody] MstRecallCampaignEntity input)
    {
        if (string.IsNullOrWhiteSpace(input.CampaignCode) || string.IsNullOrWhiteSpace(input.Title))
            return BadRequest(new { error = "Cần nhập Mã chiến dịch Recall và Tiêu đề." });
        if (input.Id > 0)
        {
            var row = await db.MstRecallCampaigns.FirstOrDefaultAsync(x => x.Id == input.Id);
            if (row == null) return NotFound();
            row.Title = input.Title.Trim();
            row.ModelCode = input.ModelCode.Trim().ToUpperInvariant();
            row.FixDescription = input.FixDescription?.Trim() ?? row.FixDescription;
            row.FlagActive = input.FlagActive;
            await db.SaveChangesAsync();
            return Ok(new { message = "Đã cập nhật chiến dịch Recall", item = row });
        }
        input.CampaignCode = input.CampaignCode.Trim().ToUpperInvariant();
        db.MstRecallCampaigns.Add(input);
        await db.SaveChangesAsync();
        return Ok(new { message = $"Đã thêm chiến dịch Recall {input.CampaignCode}", item = input });
    }

    [HttpGet("/api/v1/masters/audit-logs")]
    public async Task<IActionResult> ListAuditLogs() => Ok(new { items = await db.SysAuditLogs.AsNoTracking().OrderByDescending(x => x.Id).Take(200).ToListAsync() });

    // =========================================================================
    // 10. 10 ENTERPRISE BI REPORTS + EXCEL / PDF EXPORT
    // =========================================================================

    [HttpGet("/api/v1/bi/{reportKey}")]
    public async Task<IActionResult> GetBiReport(string reportKey)
    {
        var bi = await BuildBiReportAsync(reportKey);
        if (bi == null) return NotFound(new { error = $"Không tồn tại báo cáo BI '{reportKey}'" });
        return Ok(bi);
    }

    [HttpGet("/api/v1/bi/{reportKey}/export.{ext}")]
    public async Task<IActionResult> ExportBiReport(string reportKey, string ext)
    {
        var bi = await BuildBiReportAsync(reportKey);
        if (bi == null) return NotFound(new { error = $"Không tồn tại báo cáo BI '{reportKey}'" });

        var cols = bi.Columns.Select(c => new TableColumnDto { Key = c.Key, Label = c.Label, Align = c.Align }).ToList();
        var jsonRows = bi.Rows.Select(r => JsonSerializer.SerializeToElement(r)).ToList();
        var req = new TableExportRequest
        {
            Title = bi.Title,
            Subtitle = bi.Subtitle,
            FileName = $"MiniMobile-BI-{reportKey}",
            Columns = cols,
            Rows = jsonRows
        };

        if (string.Equals(ext, "pdf", StringComparison.OrdinalIgnoreCase))
            return File(exportSvc.ExportTablePdf(req), "application/pdf", $"MiniMobile-BI-{reportKey}.pdf");
        if (string.Equals(ext, "xlsx", StringComparison.OrdinalIgnoreCase))
            return File(exportSvc.ExportTableExcel(req), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", $"MiniMobile-BI-{reportKey}.xlsx");
        return BadRequest(new { error = "Định dạng phải là xlsx hoặc pdf." });
    }

    public sealed record BiCol(string Key, string Label, string Align = "");
    public sealed record BiReportPayload(string Key, string Title, string Subtitle, List<object> Kpis, List<BiCol> Columns, List<Dictionary<string, object?>> Rows);

    private async Task<BiReportPayload?> BuildBiReportAsync(string reportKey)
    {
        var key = (reportKey ?? "").Trim().ToLowerInvariant();
        if (key == "appointments")
        {
            var apps = await db.SerApps.AsNoTracking().ToListAsync();
            var dealers = await db.MstDealers.AsNoTracking().ToListAsync();
            var rows = dealers.Select(d =>
            {
                var list = apps.Where(a => a.DealerCode == d.DealerCode).ToList();
                var checkedIn = list.Count(a => a.AppStatus == "3");
                var confirmed = list.Count(a => a.AppStatus == "2");
                var canceled = list.Count(a => a.AppStatus == "0");
                var showUp = list.Count > 0 ? Math.Round(checkedIn * 100.0 / list.Count, 1) : 0;
                return new Dictionary<string, object?>
                {
                    ["DealerCode"] = d.DealerCode,
                    ["DealerName"] = d.DealerName,
                    ["Total"] = list.Count,
                    ["Confirmed"] = confirmed,
                    ["CheckedIn"] = checkedIn,
                    ["Canceled"] = canceled,
                    ["ShowUpPct"] = $"{showUp}%"
                };
            }).ToList();
            return new BiReportPayload(key, "1. Hiệu suất Đặt hẹn & Chuyển đổi Xưởng", "Show-up rate theo từng Đại lý Hyundai 3S",
                [new { label = "Tổng lịch hẹn", val = apps.Count }, new { label = "Đã Check-in RO", val = apps.Count(a => a.AppStatus == "3") }, new { label = "Đã XN", val = apps.Count(a => a.AppStatus == "2") }],
                [new("DealerCode", "Mã ĐL"), new("DealerName", "Tên đại lý"), new("Total", "Tổng hẹn", "right"), new("Confirmed", "Đã XN", "right"), new("CheckedIn", "Check-in RO", "right"), new("Canceled", "Đã hủy", "right"), new("ShowUpPct", "Show-up %", "right")],
                rows);
        }
        if (key == "workshop-revenue")
        {
            var ros = await db.SerRos.AsNoTracking().Where(r => r.DeletionStatus != "1").ToListAsync();
            var grp = ros.GroupBy(r => r.ROType).Select(g => new Dictionary<string, object?>
            {
                ["ROType"] = g.Key,
                ["Count"] = g.Count(),
                ["PaidCount"] = g.Count(x => x.StatusCode == "PAID" || x.StatusCode == "FNS"),
                ["ReRepair"] = g.Count(x => x.IsReRepair == "1"),
                ["GrossRevenue"] = g.Sum(x => Math.Round((x.Price * x.Quantity * x.Factor) * (1 + x.VAT / 100.0), 0)),
                ["CustomerPay"] = g.Sum(x => Math.Round(HtcMobileGuards.CalcCustomerServiceFee(x), 0))
            }).ToList();
            return new BiReportPayload(key, "2. Doanh thu Dịch vụ Xưởng & Cơ cấu ROType", "Phân tích BDD / SCC / SCD / SCS",
                [new { label = "Tổng RO", val = ros.Count }, new { label = "Tổng thu KH", val = ros.Sum(r => Math.Round(HtcMobileGuards.CalcCustomerServiceFee(r), 0)) }],
                [new("ROType", "Loại RO"), new("Count", "Số lượng", "right"), new("PaidCount", "Hoàn tất", "right"), new("ReRepair", "Làm lại", "right"), new("GrossRevenue", "Doanh thu gộp", "right"), new("CustomerPay", "Khách tự trả", "right")],
                grp);
        }
        if (key == "workshop-sla")
        {
            var ros = await db.SerRos.AsNoTracking().Where(r => r.DeletionStatus != "1").ToListAsync();
            var rows = ros.Select(r => new Dictionary<string, object?>
            {
                ["RONo"] = r.RONo,
                ["PlateNo"] = r.PlateNo,
                ["DealerCode"] = r.DealerCode,
                ["StatusCode"] = r.StatusCode,
                ["ProgressPct"] = $"{r.ProgressPct}%",
                ["PlanedDelivery"] = r.PlanedDeliveryDateTime,
                ["ActualDelivery"] = string.IsNullOrWhiteSpace(r.ActualDeliveryDate) ? "Đang xử lý" : r.ActualDeliveryDate
            }).ToList();
            return new BiReportPayload(key, "3. SLA Tiến độ Xưởng & Điểm nghẽn", "Theo dõi thời gian lưu xưởng từng lệnh RO",
                [new { label = "Đang sửa (INGA)", val = ros.Count(r => r.StatusCode == "INGA") }, new { label = "Hoàn tất/PAID", val = ros.Count(r => r.StatusCode is "FNS" or "PAID") }],
                [new("RONo", "Số RO"), new("PlateNo", "Biển số"), new("DealerCode", "Đại lý"), new("StatusCode", "Trạng thái"), new("ProgressPct", "Tiến độ", "right"), new("PlanedDelivery", "Dự kiến giao"), new("ActualDelivery", "Giao thực tế")],
                rows);
        }
        if (key == "warranty-aging")
        {
            var claims = await db.SerWarrantyClaims.AsNoTracking().ToListAsync();
            var rows = claims.Select(c => new Dictionary<string, object?>
            {
                ["ClaimNo"] = c.ClaimNo,
                ["ClaimType"] = c.ClaimType,
                ["RONo"] = c.RONo,
                ["PlateNo"] = c.PlateNo,
                ["ClaimAmount"] = c.ClaimAmount,
                ["ApprovedAmount"] = c.ApprovedAmount,
                ["Variance"] = c.ClaimAmount - c.ApprovedAmount,
                ["Status"] = c.Status
            }).ToList();
            return new BiReportPayload(key, "4. Thẩm định & Công nợ Bảo hành / Bảo hiểm", "Đối soát giá trị đề nghị vs phê duyệt",
                [new { label = "Tổng đề nghị", val = claims.Sum(c => c.ClaimAmount) }, new { label = "Đã duyệt", val = claims.Sum(c => c.ApprovedAmount) }],
                [new("ClaimNo", "Số hồ sơ"), new("ClaimType", "Loại"), new("RONo", "Số RO"), new("PlateNo", "Biển số"), new("ClaimAmount", "Đề nghị", "right"), new("ApprovedAmount", "Đã duyệt", "right"), new("Variance", "Chênh lệch", "right"), new("Status", "Trạng thái")],
                rows);
        }
        if (key == "retention")
        {
            var garage = await db.CustomerVehicles.AsNoTracking().ToListAsync();
            var rows = garage.Select(v => new Dictionary<string, object?>
            {
                ["VIN"] = v.VIN,
                ["PlateNo"] = v.PlateNo,
                ["CustomerName"] = v.CustomerName,
                ["ModelCode"] = v.ModelCode,
                ["OdometerKm"] = v.OdometerKm,
                ["NextMaintenanceDate"] = v.NextMaintenanceDate,
                ["RecallAlert"] = v.RecallFlag ? "CÓ TRIỆU HỒI" : "An toàn"
            }).ToList();
            return new BiReportPayload(key, "5. Giữ chân Khách hàng & Nhắc Bảo dưỡng", "Theo dõi lịch bảo dưỡng tiếp theo & cảnh báo triệu hồi",
                [new { label = "Tổng xe Garage", val = garage.Count }, new { label = "Xe thuộc diện Recall", val = garage.Count(v => v.RecallFlag) }],
                [new("VIN", "Số VIN"), new("PlateNo", "Biển số"), new("CustomerName", "Chủ xe"), new("ModelCode", "Dòng xe"), new("OdometerKm", "Số KM", "right"), new("NextMaintenanceDate", "Ngày nhắc BD"), new("RecallAlert", "Recall")],
                rows);
        }
        if (key == "loyalty-liability")
        {
            var cards = await db.CrdCards.AsNoTracking().ToListAsync();
            var unitParam = await db.MstParams.AsNoTracking().FirstOrDefaultAsync(p => p.ParamCode == "UNITPOINTTOMONEY");
            var unit = double.TryParse(unitParam?.ParamValue, out var u) ? u : 1000.0;
            var rows = cards.Select(c => new Dictionary<string, object?>
            {
                ["CardNo"] = c.CardNo,
                ["CardType"] = c.CardType,
                ["CustomerName"] = c.CustomerName,
                ["PointAvail"] = c.PointAvail,
                ["LiabilityVnd"] = c.PointAvail * unit,
                ["EffDateEnd"] = c.EffDateEnd,
                ["CardStatus"] = c.CardStatus
            }).ToList();
            return new BiReportPayload(key, "6. Kinh tế Điểm thưởng & Nợ phải trả Loyalty", $"Định giá quy đổi: {unit:N0} đ/điểm",
                [new { label = "Tổng điểm khả dụng", val = cards.Sum(c => c.PointAvail) }, new { label = "Nợ phải trả (VNĐ)", val = cards.Sum(c => c.PointAvail * unit) }],
                [new("CardNo", "Số thẻ"), new("CardType", "Hạng"), new("CustomerName", "Hội viên"), new("PointAvail", "Điểm khả dụng", "right"), new("LiabilityVnd", "Nợ quy đổi (đ)", "right"), new("EffDateEnd", "Hết hạn"), new("CardStatus", "Trạng thái")],
                rows);
        }
        if (key == "rank-migration")
        {
            var calcs = await db.CrdCardCalcRanks.AsNoTracking().ToListAsync();
            var rows = calcs.Select(r => new Dictionary<string, object?>
            {
                ["MemberNo"] = r.MemberNo,
                ["CardNo"] = r.CardNo,
                ["CurrentTier"] = r.CardType,
                ["ExpectTier"] = r.CardTypeUseExpect,
                ["Action"] = HtcMobileGuards.CalcRankActionType(r),
                ["PointCardRank"] = r.PointCardRank,
                ["PointUpBegin"] = r.PointUpBegin
            }).ToList();
            return new BiReportPayload(key, "7. Dự báo Biến động Hạng thẻ (UP/KEEP/DOWN)", "Ma trận chuyển dịch theo Mst_RankPolicy",
                [new { label = "Sắp lên hạng", val = rows.Count(r => (string?)r["Action"] == "UP") }, new { label = "Có nguy cơ tụt", val = rows.Count(r => (string?)r["Action"] == "DOWN") }],
                [new("MemberNo", "Mã HV"), new("CardNo", "Số thẻ"), new("CurrentTier", "Hạng hiện tại"), new("ExpectTier", "Dự kiến"), new("Action", "Biến động"), new("PointCardRank", "Điểm kỳ", "right"), new("PointUpBegin", "Ngưỡng lên", "right")],
                rows);
        }
        if (key == "csat-voc")
        {
            var csats = await db.SerCsatReviews.AsNoTracking().ToListAsync();
            var vocs = await db.SerVocTickets.AsNoTracking().ToListAsync();
            var rows = csats.Select(c => new Dictionary<string, object?>
            {
                ["ReviewNo"] = c.ReviewNo,
                ["RONo"] = c.RONo,
                ["DealerCode"] = c.DealerCode,
                ["AdvisorName"] = c.AdvisorName,
                ["Rating"] = c.Rating,
                ["ServiceSpeed"] = c.ServiceSpeed,
                ["FeedbackNote"] = c.FeedbackNote
            }).ToList();
            return new BiReportPayload(key, "8. Chất lượng Dịch vụ CSAT & Ticket Khiếu nại VOC", "Giám sát cảnh báo Ticket SLA 4h cho đánh giá <= 3 sao",
                [new { label = "CSAT Trung bình", val = csats.Count > 0 ? Math.Round(csats.Average(c => c.Rating), 2) : 5 }, new { label = "Ticket VOC", val = vocs.Count }],
                [new("ReviewNo", "Mã CSAT"), new("RONo", "Số RO"), new("DealerCode", "Đại lý"), new("AdvisorName", "CVDV"), new("Rating", "Điểm sao", "right"), new("ServiceSpeed", "Tiến độ"), new("FeedbackNote", "Nhận xét")],
                rows);
        }
        if (key == "showroom-funnel")
        {
            var drives = await db.CrmTestDrives.AsNoTracking().ToListAsync();
            var quotes = await db.CrmQuotations.AsNoTracking().ToListAsync();
            var deals = await db.DlsDealCustomers.AsNoTracking().ToListAsync();
            var rows = quotes.Select(q => new Dictionary<string, object?>
            {
                ["QuoteNo"] = q.QuoteNo,
                ["CustomerName"] = q.CustomerName,
                ["ModelCode"] = q.ModelCode,
                ["FuelType"] = q.FuelType,
                ["ProvinceName"] = q.ProvinceName,
                ["StampDutyRate"] = $"{q.StampDutyRate}%",
                ["OnRoadTotal"] = q.OnRoadTotal,
                ["Status"] = q.Status
            }).ToList();
            return new BiReportPayload(key, "9. Phễu Showroom 360°, Lái thử & Báo giá 0% LPTB EV", "Theo dõi từ Lái thử -> Báo giá -> Hợp đồng bán xe",
                [new { label = "Lịch Lái thử", val = drives.Count }, new { label = "Báo giá lưu", val = quotes.Count }, new { label = "HĐ Bán xe", val = deals.Count }],
                [new("QuoteNo", "Số BG"), new("CustomerName", "Khách hàng"), new("ModelCode", "Dòng xe"), new("FuelType", "Nhiên liệu"), new("ProvinceName", "Tỉnh/TP"), new("StampDutyRate", "LPTB %", "right"), new("OnRoadTotal", "Giá lăn bánh", "right"), new("Status", "Trạng thái")],
                rows);
        }
        if (key == "sync-audit")
        {
            var logs = await db.SysGatewayCallLogs.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
            var outbox = await db.SysWebhookOutboxes.AsNoTracking().ToListAsync();
            var rows = logs.Select(l => new Dictionary<string, object?>
            {
                ["TraceId"] = l.TraceId,
                ["Endpoint"] = l.Endpoint,
                ["DealerCode"] = l.DealerCode,
                ["DeviceId"] = l.DeviceId,
                ["HttpStatus"] = l.HttpStatus,
                ["LatencyMs"] = l.LatencyMs,
                ["PayloadSummary"] = l.PayloadSummary,
                ["CalledAt"] = l.CalledAt
            }).ToList();
            return new BiReportPayload(key, "10. Kiểm toán Mobile Gateway, Outbox & Sức khỏe Tích hợp", "Log truy vết API Gateway & độ trễ thực địa",
                [new { label = "Log Gateway", val = logs.Count }, new { label = "Webhook Outbox", val = outbox.Count }],
                [new("TraceId", "Trace"), new("Endpoint", "API Endpoint"), new("DealerCode", "Đại lý"), new("DeviceId", "Thiết bị"), new("HttpStatus", "HTTP", "right"), new("LatencyMs", "Latency (ms)", "right"), new("PayloadSummary", "Nội dung"), new("CalledAt", "Thời điểm")],
                rows);
        }
        return null;
    }

    // DTOs
    public record FieldCheckinDto(string? PlateNo, string? DealerCode, string? DeviceId, string? AdvisorCode, int OdometerKm, string? IdempotencyKey);
    public record FieldCaptureDto(string? CustomerName, string? CustomerMobile, string? ModelCode, string? DealerCode, string? DeviceId, string? Channel, string? IdempotencyKey);
    public record MdmStatusDto(string? MdmStatus);
    public record ResolveConflictDto(string? Resolution, string? ResolvedBy);
    public record UpdateReleaseDto(int? RolloutPercent, string? ReleaseStage, bool? ForceUpdateFlag);
    public record DecisionDto(string? Decision, string? Actor = null);
    public record VoidRoDto(string? Reason, string? Actor = null);
    public record ResolveVocDto(string? RootCause, string? ResolutionNote);
    public record CreateQuotationDto(string? CustomerName, string? CustomerMobile, int VersionId, int AreaId, string? DealerCode, string? PromoNote);
}
