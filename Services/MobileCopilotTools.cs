using Microsoft.EntityFrameworkCore;
using MiniMobile.Data;
using MiniMobile.Models;
using VinaCore.Core.Copilot;

namespace MiniMobile.Services;

internal static class MobileCopilotArgHelper
{
    public static string? GetArg(IReadOnlyDictionary<string, object?> args, params string[] keys)
    {
        foreach (var k in keys)
        {
            if (args.TryGetValue(k, out var val) && val is not null)
            {
                var s = val.ToString()?.Trim();
                if (!string.IsNullOrWhiteSpace(s)) return s;
            }
        }
        return null;
    }
}

public sealed class CheckDeviceMdmStatusTool(IServiceScopeFactory scopeFactory) : IVinaCopilotTool
{
    public string Name => "check_device_mdm_status";
    public string DisplayName => "Kiểm tra trạng thái thiết bị MDM & Token";
    public string Description => "Tra cứu danh sách thiết bị field mobile đăng ký MDM, trạng thái ACTIVE/LOCKED/REVOKED và push token.";
    public CopilotAccessMode AccessMode => CopilotAccessMode.ReadOnly;
    public IReadOnlyList<string> AllowedRoles => ["QL Vận hành App", "CSKH Mobile", "Admin"];
    public IReadOnlyList<string> VietnameseKeywords =>
    [
        "mdm", "thiet bi", "device", "token", "push token",
        "check device", "trang thai thiet bi", "khoa may", "iphone", "ipad", "android"
    ];
    public IReadOnlyList<VinaCopilotParameter> Parameters =>
    [
        new("dealerCode", "string", "Mã đại lý cần lọc", false),
        new("platform", "string", "Nền tảng (IOS/ANDROID/IPADOS)", false),
        new("query", "string", "Từ khóa tìm kiếm", false)
    ];

    public async Task<CopilotToolResult> ExecuteAsync(
        IReadOnlyDictionary<string, object?> arguments,
        CopilotActorContext actor,
        CancellationToken ct = default)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var queryText = MobileCopilotArgHelper.GetArg(arguments, "query") ?? string.Empty;
        var dealer = MobileCopilotArgHelper.GetArg(arguments, "dealerCode");
        var platform = MobileCopilotArgHelper.GetArg(arguments, "platform");

        var devices = await db.MobDevices.AsNoTracking().OrderByDescending(d => d.Id).ToListAsync(ct);
        if (!string.IsNullOrWhiteSpace(dealer))
            devices = devices.Where(d => d.DealerCode.Contains(dealer, StringComparison.OrdinalIgnoreCase)).ToList();
        if (!string.IsNullOrWhiteSpace(platform))
            devices = devices.Where(d => d.Platform.Equals(platform, StringComparison.OrdinalIgnoreCase)).ToList();

        var norm = VinaVietnameseIntentRouter.Normalize(queryText);
        if (norm.Contains("locked") || norm.Contains("khoa"))
            devices = devices.Where(d => d.MdmStatus is "LOCKED" or "REVOKED").ToList();

        var active = devices.Count(d => d.MdmStatus == "ACTIVE");
        var locked = devices.Count(d => d.MdmStatus is "LOCKED" or "REVOKED");
        var withToken = devices.Count(d => !string.IsNullOrWhiteSpace(d.PushToken));

        var rows = devices.Take(10).Select(d => (IReadOnlyList<string>)
        [
            d.DeviceId,
            $"{d.DeviceModel} ({d.Platform})",
            d.DealerCode,
            d.AppVersion,
            d.MdmStatus,
            string.IsNullOrWhiteSpace(d.PushToken) ? "Thiếu token" : "Đã cấp token"
        ]).ToList();

        return new CopilotToolResult(
            Summary: $"Hệ thống MDM ghi nhận {devices.Count} thiết bị ({active} ACTIVE, {locked} LOCKED/REVOKED, {withToken} có Push Token hợp lệ).",
            Table: new CopilotTableData("Trạng thái Thiết bị MDM & Push Token", ["Device ID", "Thiết bị", "Đại lý", "App", "MDM", "Token"], rows),
            ExportLinks:
            [
                new CopilotExportLink("Xuất Excel Mobile Ops", "xlsx", "/api/v1/export/mobile.xlsx"),
                new CopilotExportLink("In PDF Mobile Ops", "pdf", "/api/v1/export/mobile.pdf")
            ]);
    }
}

public sealed class ListOfflineSyncConflictsTool(IServiceScopeFactory scopeFactory) : IVinaCopilotTool
{
    public string Name => "list_offline_sync_conflicts";
    public string DisplayName => "Danh sách xung đột đồng bộ Offline";
    public string Description => "Tra cứu hàng đợi xung đột đồng bộ offline (Mob_SyncConflictQueue) đang mở hoặc đã xử lý.";
    public CopilotAccessMode AccessMode => CopilotAccessMode.ReadOnly;
    public IReadOnlyList<string> AllowedRoles => ["QL Vận hành App", "CSKH Mobile", "Admin"];
    public IReadOnlyList<string> VietnameseKeywords =>
    [
        "xung dot", "dong bo", "offline", "sync conflict", "loi dong bo",
        "sync queue", "hang doi dong bo", "conflict"
    ];
    public IReadOnlyList<VinaCopilotParameter> Parameters =>
    [
        new("status", "string", "Trạng thái (OPEN/RESOLVED_SERVER/MERGED)", false),
        new("query", "string", "Yêu cầu gốc", false)
    ];

    public async Task<CopilotToolResult> ExecuteAsync(
        IReadOnlyDictionary<string, object?> arguments,
        CopilotActorContext actor,
        CancellationToken ct = default)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var status = MobileCopilotArgHelper.GetArg(arguments, "status");
        var list = await db.MobSyncConflicts.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync(ct);
        if (!string.IsNullOrWhiteSpace(status))
            list = list.Where(x => x.ConflictStatus.Equals(status, StringComparison.OrdinalIgnoreCase)).ToList();

        var openCount = list.Count(x => x.ConflictStatus == "OPEN");
        var rows = list.Take(10).Select(x => (IReadOnlyList<string>)
        [
            x.ConflictCode,
            x.DeviceId,
            x.DealerCode,
            $"{x.EntityName}:{x.RecordKey}",
            $"v{x.ClientVersion} vs v{x.ServerVersion}",
            x.ConflictStatus
        ]).ToList();

        return new CopilotToolResult(
            Summary: list.Count == 0
                ? "Không có xung đột đồng bộ offline nào."
                : $"Hàng đợi đồng bộ offline có {openCount} xung đột đang mở (OPEN) trên tổng {list.Count} bản ghi.",
            Table: new CopilotTableData("Hàng đợi Xung đột Đồng bộ Offline", ["Mã", "Thiết bị", "Đại lý", "Đối tượng", "Phiên bản", "Trạng thái"], rows),
            ExportLinks:
            [
                new CopilotExportLink("Xuất Excel Audit Sync", "xlsx", "/api/v1/bi/sync-audit/export.xlsx"),
                new CopilotExportLink("In PDF Audit Sync", "pdf", "/api/v1/bi/sync-audit/export.pdf")
            ]);
    }
}

public sealed class CreatePushCampaignDraftTool(IServiceScopeFactory scopeFactory) : IVinaCopilotTool
{
    public string Name => "create_push_campaign_draft";
    public string DisplayName => "Tạo chiến dịch Push / Zalo ZNS";
    public string Description => "Khởi tạo chiến dịch Push Notification / Zalo ZNS nhắm phân khúc khách hàng và ghi Outbox (qua Confirm Card).";
    public CopilotAccessMode AccessMode => CopilotAccessMode.Mutating;
    public IReadOnlyList<string> AllowedRoles => ["QL Vận hành App", "Admin"];
    public IReadOnlyList<string> VietnameseKeywords =>
    [
        "chien dich", "push", "zalo zns", "thong bao", "gui push",
        "create push", "push campaign", "tao chien dich"
    ];
    public IReadOnlyList<VinaCopilotParameter> Parameters =>
    [
        new("title", "string", "Tiêu đề chiến dịch Push", true),
        new("channel", "string", "Kênh gửi (PUSH/ZALO_ZNS/SMS)", false),
        new("targetSegment", "string", "Phân khúc (ALL/PLATINUM/DUE_MAINTENANCE/RECALL)", false),
        new("query", "string", "Nội dung gốc", false)
    ];

    public async Task<CopilotToolResult> ExecuteAsync(
        IReadOnlyDictionary<string, object?> arguments,
        CopilotActorContext actor,
        CancellationToken ct = default)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var queryText = MobileCopilotArgHelper.GetArg(arguments, "query") ?? string.Empty;
        var norm = VinaVietnameseIntentRouter.Normalize(queryText);

        var title = MobileCopilotArgHelper.GetArg(arguments, "title")
            ?? (norm.Contains("bao duong") ? "Nhắc lịch bảo dưỡng định kỳ Hyundai Me"
                : norm.Contains("recall") ? "Thông báo chiến dịch kiểm tra kỹ thuật Recall"
                : "Ưu đãi dịch vụ Hyundai Me 2026");

        var channel = MobileCopilotArgHelper.GetArg(arguments, "channel")
            ?? (norm.Contains("zalo") || norm.Contains("zns") ? "ZALO_ZNS"
                : norm.Contains("sms") ? "SMS" : "PUSH");

        var segment = MobileCopilotArgHelper.GetArg(arguments, "targetSegment")
            ?? (norm.Contains("platinum") ? "PLATINUM"
                : norm.Contains("recall") ? "RECALL"
                : norm.Contains("bao duong") ? "DUE_MAINTENANCE" : "ALL");

        var seq = await db.PushCampaigns.AsNoTracking().CountAsync(ct) + 1;
        var code = $"CMP-{DateTime.Now:yyyyMM}-{seq:D3}";
        while (await db.PushCampaigns.AnyAsync(c => c.CampaignCode == code, ct))
        {
            seq++;
            code = $"CMP-{DateTime.Now:yyyyMM}-{seq:D3}";
        }

        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var campaign = new PushCampaignEntity
        {
            CampaignCode = code,
            Title = title,
            Channel = channel.ToUpperInvariant(),
            TargetSegment = segment.ToUpperInvariant(),
            BodyPreview = string.IsNullOrWhiteSpace(queryText) ? title : queryText,
            Status = "DRAFT",
            CreatedAt = now
        };
        db.PushCampaigns.Add(campaign);

        db.SysWebhookOutboxes.Add(new SysWebhookOutboxEntity
        {
            EventCode = $"OUT-{code}",
            EventType = "PUSH_CAMPAIGN_DRAFT",
            TargetChannel = campaign.Channel == "ZALO_ZNS" ? "ZALO_ZNS" : "HYUNDAIME_PUSH",
            TargetKey = code,
            PayloadJson = $"{{\"campaignCode\":\"{code}\",\"segment\":\"{campaign.TargetSegment}\"}}",
            Status = "PENDING",
            CreatedAt = now
        });

        db.SysAuditLogs.Add(new SysAuditLogEntity
        {
            Actor = actor.FullName ?? actor.UserId,
            Action = "CREATE_PUSH_CAMPAIGN",
            EntityType = "Mkt_PushCampaign",
            EntityKey = code,
            Summary = $"Tạo chiến dịch {code} ({campaign.Channel} / {campaign.TargetSegment}) qua FieldMobileCopilot",
            CreatedAt = now
        });

        await db.SaveChangesAsync(ct);

        return new CopilotToolResult(
            Summary: $"Đã tạo bản nháp chiến dịch {code}: \"{campaign.Title}\" trên kênh {campaign.Channel} (Phân khúc {campaign.TargetSegment}) và xếp hàng Webhook Outbox.",
            Table: new CopilotTableData("Chiến dịch Push / ZNS vừa tạo", ["Mã", "Tiêu đề", "Kênh", "Phân khúc", "Trạng thái"],
            [[code, campaign.Title, campaign.Channel, campaign.TargetSegment, campaign.Status]]),
            ExportLinks:
            [
                new CopilotExportLink("Xuất Excel Mobile Ops", "xlsx", "/api/v1/export/mobile.xlsx"),
                new CopilotExportLink("In PDF Mobile Ops", "pdf", "/api/v1/export/mobile.pdf")
            ],
            EntityCode: code);
    }
}

public sealed class GetDealerMobileKpiTool(IServiceScopeFactory scopeFactory) : IVinaCopilotTool
{
    public string Name => "get_dealer_mobile_kpi";
    public string DisplayName => "KPI Vận hành Mobile theo Đại lý";
    public string Description => "Tổng hợp thiết bị MDM hoạt động, lịch hẹn mobile, tỷ lệ show-up, doanh thu RO, CSAT và xung đột đồng bộ theo Đại lý.";
    public CopilotAccessMode AccessMode => CopilotAccessMode.ReadOnly;
    public IReadOnlyList<string> AllowedRoles => ["QL Vận hành App", "CSKH Mobile", "Admin"];
    public IReadOnlyList<string> VietnameseKeywords =>
    [
        "kpi dai ly", "dealer kpi", "dealer mobile", "csat", "show-up",
        "hieu suat dai ly", "tong hop mobile", "kpi"
    ];
    public IReadOnlyList<VinaCopilotParameter> Parameters =>
    [
        new("dealerCode", "string", "Mã đại lý cần lọc", false),
        new("query", "string", "Yêu cầu gốc", false)
    ];

    public async Task<CopilotToolResult> ExecuteAsync(
        IReadOnlyDictionary<string, object?> arguments,
        CopilotActorContext actor,
        CancellationToken ct = default)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var dealerFilter = MobileCopilotArgHelper.GetArg(arguments, "dealerCode");
        var dealers = await db.MstDealers.AsNoTracking().OrderBy(d => d.DealerCode).ToListAsync(ct);
        if (!string.IsNullOrWhiteSpace(dealerFilter))
            dealers = dealers.Where(d => d.DealerCode.Contains(dealerFilter, StringComparison.OrdinalIgnoreCase)).ToList();

        var apps = await db.SerApps.AsNoTracking().ToListAsync(ct);
        var ros = await db.SerRos.AsNoTracking().Where(r => r.DeletionStatus != "1").ToListAsync(ct);
        var devs = await db.MobDevices.AsNoTracking().ToListAsync(ct);
        var csats = await db.SerCsatReviews.AsNoTracking().ToListAsync(ct);
        var syncs = await db.MobSyncConflicts.AsNoTracking().ToListAsync(ct);

        var rows = new List<IReadOnlyList<string>>();
        decimal totalRev = 0m;
        int totalBookings = 0;

        foreach (var d in dealers.Take(10))
        {
            var dApps = apps.Where(a => a.DealerCode == d.DealerCode).ToList();
            var dRos = ros.Where(r => r.DealerCode == d.DealerCode).ToList();
            var dDevs = devs.Where(x => x.DealerCode == d.DealerCode).ToList();
            var dCsat = csats.Where(c => c.DealerCode == d.DealerCode).ToList();
            var openSync = syncs.Count(s => s.DealerCode == d.DealerCode && s.ConflictStatus == "OPEN");
            var rev = (decimal)dRos.Sum(r => Math.Round(HtcMobileGuards.CalcCustomerServiceFee(r), 0));
            var avgCsat = dCsat.Count > 0 ? Math.Round(dCsat.Average(c => c.Rating), 2) : (double?)null;

            totalRev += rev;
            totalBookings += dApps.Count;

            rows.Add(
            [
                d.DealerCode,
                d.DealerName,
                $"{dDevs.Count(x => x.MdmStatus == "ACTIVE")}/{dDevs.Count}",
                dApps.Count.ToString(),
                dRos.Count.ToString(),
                $"{rev:N0} đ",
                avgCsat is null ? "Chưa có" : $"{avgCsat:0.##} ★",
                openSync.ToString()
            ]);
        }

        return new CopilotToolResult(
            Summary: $"KPI Mobile ({dealers.Count} đại lý): Tổng {totalBookings} lịch hẹn mobile, Doanh thu RO {totalRev:N0} đ, Thiết bị MDM hoạt động {devs.Count(x => x.MdmStatus == "ACTIVE")}/{devs.Count}.",
            Table: new CopilotTableData("Dealer Mobile KPI Console", ["Mã ĐL", "Tên Đại lý", "MDM Active", "Hẹn App", "Lệnh RO", "Doanh thu RO", "CSAT", "Sync lỗi"], rows),
            ExportLinks:
            [
                new CopilotExportLink("Xuất Excel Lịch hẹn BI", "xlsx", "/api/v1/bi/appointments/export.xlsx"),
                new CopilotExportLink("In PDF Lịch hẹn BI", "pdf", "/api/v1/bi/appointments/export.pdf")
            ]);
    }
}
