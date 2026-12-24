using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using MiniMobile.Data;
using MiniMobile.Services;
using Serilog;
using VinaCore.Core;
using VinaCore.Core.Auth;
using VinaCore.Core.Copilot;

// Bật chế độ tương thích DateTime cho Npgsql (Neon/Postgres) & giữ nguyên claim type gốc của MiniSSO
AppContext.SetSwitch("Npgsql.EnableLegacyTimestampBehavior", true);
JwtSecurityTokenHandler.DefaultMapInboundClaims = false;

FleetObs.ConfigureLogger("minimobile");
var builder = WebApplication.CreateBuilder(args);
builder.Host.UseSerilog();
builder.WebHost.UseUrls($"http://0.0.0.0:{Environment.GetEnvironmentVariable("PORT") ?? "8080"}");

// Định danh: TIN token do MiniSSO cấp (OIDC). Authority → tự nạp discovery + JWKS để xác thực RS256.
var ssoAuthority = Environment.GetEnvironmentVariable("SSO_AUTHORITY") ?? "https://minisso-pw2f.onrender.com";
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(o =>
    {
        o.Authority = ssoAuthority;
        o.RequireHttpsMetadata = ssoAuthority.StartsWith("https");
        o.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = ssoAuthority,
            ValidateAudience = false, // BFF chấp mọi client của IdP
            ValidateLifetime = true,
            NameClaimType = "name",
            RoleClaimType = "role"
        };
        o.Events = new JwtBearerEvents
        {
            OnMessageReceived = ctx =>
            {
                var auth = ctx.Request.Headers.Authorization.ToString();
                if (string.IsNullOrWhiteSpace(auth) && string.IsNullOrEmpty(ctx.Token)
                    && ctx.Request.Cookies.TryGetValue("vc_access_token", out var cookieToken)
                    && !string.IsNullOrWhiteSpace(cookieToken))
                {
                    ctx.Token = cookieToken;
                }
                return Task.CompletedTask;
            }
        };
    });
builder.Services.AddAuthorization(options =>
{
    options.FallbackPolicy = new AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser()
        .Build();
});
builder.Services.AddCors(options =>
{
    options.AddPolicy("VinaCoreCors", policy =>
    {
        policy.SetIsOriginAllowed(origin =>
        {
            if (!Uri.TryCreate(origin, UriKind.Absolute, out var uri)) return false;
            // Không app nào gọi chéo sang đây kèm cookie: chỉ nhận đúng host của app; localhost cho máy phát triển.
            if (uri.Host is "localhost" or "127.0.0.1") return !builder.Environment.IsProduction();
            return uri.Scheme == Uri.UriSchemeHttps && uri.Host == "minimobile-v2.onrender.com";
        })
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials();
    });
});
builder.Services.AddHttpClient();
// Hỗ trợ cả PostgreSQL (Neon/Render qua CONNECTION_STRING) và SQLite fallback
var connStr = Environment.GetEnvironmentVariable("CONNECTION_STRING")
    ?? builder.Configuration.GetConnectionString("DefaultConnection")
    ?? Environment.GetEnvironmentVariable("ConnectionStrings__DefaultConnection")
    ?? "Data Source=minimobile.db";

builder.Services.AddFleetObs();
builder.Services.AddScoped<IMobileExportService, MobileExportService>();
builder.Services.AddHttpContextAccessor();
builder.Services.AddSingleton<IVinaCopilotTool, CheckDeviceMdmStatusTool>();
builder.Services.AddSingleton<IVinaCopilotTool, ListOfflineSyncConflictsTool>();
builder.Services.AddSingleton<IVinaCopilotTool, CreatePushCampaignDraftTool>();
builder.Services.AddSingleton<IVinaCopilotTool, GetDealerMobileKpiTool>();
builder.Services.AddVinaCorePlatform(opts =>
{
    opts.ConnectionString = connStr;
    opts.SystemCode = "MiniMobile";
    // Các POST này chỉ xuất tệp, không ghi dữ liệu.
    opts.ReadOnlyPostPaths = ["/api/v1/export/table.xlsx", "/api/v1/export/table.pdf"];
    opts.Persona = new VinaCopilotPersona(
        BotName: "FieldMobileCopilot",
        SystemCode: "MiniMobile",
        RoleTitle: "Trợ lý Vận hành App · QL Vận hành App & CSKH Mobile",
        WelcomeMessage: "Xin chào! Tôi là FieldMobileCopilot của Hyundai Me / MiniMobile. Tôi có thể kiểm tra thiết bị MDM & Token, xem xung đột đồng bộ offline, KPI đại lý mobile hoặc tạo chiến dịch Push/ZNS (qua Thẻ Xác Nhận).",
        SuggestedPrompts:
        [
            "Kiểm tra trạng thái thiết bị MDM và push token",
            "Danh sách xung đột đồng bộ offline đang mở",
            "Xem KPI vận hành mobile các đại lý",
            "Tạo chiến dịch Push nhắc bảo dưỡng qua Zalo ZNS"
        ],
        SystemInstruction: "Ưu tiên kiểm tra thiết bị MDM, xung đột đồng bộ offline, KPI đại lý mobile hoặc tạo chiến dịch Push/ZNS (chỉ QL Vận hành App/Admin).");
    opts.ResolveActor = http =>
    {
        if (http.User.Identity?.IsAuthenticated == true)
        {
            return VinaCopilotEndpoints.DefaultResolveActor(http, null);
        }
        // Lớp chặn thứ hai sau FallbackPolicy: chưa đăng nhập thì không mang vai nghiệp vụ nào.
        return new CopilotActorContext(
            UserId: "guest",
            Email: null,
            FullName: "Khách truy cập",
            Roles: ["Guest"],
            IpAddress: http.Connection.RemoteIpAddress?.ToString());
    };
});

builder.Services.AddDbContext<AppDbContext>(o =>
{
    if (DbUtil.IsPostgres(connStr)) o.UseNpgsql(DbUtil.ToNpgsql(connStr));
    else o.UseSqlite(connStr);
});

// MVC Controllers giữ nguyên PascalCase cho hợp đồng JSON 1:1 của HTC Mobile WebAPI + khóa AuthorizeFilter toàn cục
builder.Services.AddControllers(options =>
{
    options.Filters.Add(new AuthorizeFilter());
    options.Filters.Add(new MobileRuleFilter());
})
    .AddJsonOptions(o =>
    {
        o.JsonSerializerOptions.PropertyNamingPolicy = null;
        o.JsonSerializerOptions.PropertyNameCaseInsensitive = true;
    });

var app = builder.Build();

var fwd = new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto
};
fwd.KnownNetworks.Clear();
fwd.KnownProxies.Clear();
app.UseForwardedHeaders(fwd);

static void EnsureMediaAssetsTable(AppDbContext db, bool isPostgres)
{
    var sql = isPostgres
        ? """
          CREATE TABLE IF NOT EXISTS "MediaAssets" (
              "Id" uuid PRIMARY KEY,
              "FileName" varchar(260) NOT NULL,
              "ContentType" varchar(100) NOT NULL,
              "Data" bytea NOT NULL,
              "SizeBytes" bigint NOT NULL DEFAULT 0,
              "EntityType" varchar(60) NOT NULL DEFAULT 'showroom',
              "EntityKey" varchar(100) NOT NULL DEFAULT '',
              "Title" varchar(200) NOT NULL DEFAULT '',
              "UploadedBy" varchar(120) NOT NULL DEFAULT 'system',
              "CreatedAtUtc" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
          """
        : """
          CREATE TABLE IF NOT EXISTS "MediaAssets" (
              "Id" TEXT PRIMARY KEY,
              "FileName" TEXT NOT NULL,
              "ContentType" TEXT NOT NULL,
              "Data" BLOB NOT NULL,
              "SizeBytes" INTEGER NOT NULL DEFAULT 0,
              "EntityType" TEXT NOT NULL DEFAULT 'showroom',
              "EntityKey" TEXT NOT NULL DEFAULT '',
              "Title" TEXT NOT NULL DEFAULT '',
              "UploadedBy" TEXT NOT NULL DEFAULT 'system',
              "CreatedAtUtc" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
          """;
    db.Database.ExecuteSqlRaw(sql);
    try
    {
        db.Database.ExecuteSqlRaw(isPostgres
            ? """ALTER TABLE "MediaAssets" ADD COLUMN IF NOT EXISTS "ExternalUrl" varchar(600);"""
            : """ALTER TABLE "MediaAssets" ADD COLUMN "ExternalUrl" TEXT;""");
    }
    catch (Exception ex) { System.Diagnostics.Trace.TraceWarning("[VinaCore] Suppressed error: {0}", ex.Message); }
}

static async Task InitDatabaseAsync(IServiceProvider services, string connStr)
{
    using var scope = services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    // Bản cũ và bản mới chạy chồng lúc deploy: chỉ một bản được tạo bảng và nạp dữ liệu mẫu.
    await using var startupLock = await VinaCore.Core.Data.VinaSafeMigrator.LockStartupAsync(connStr, "minimobile");
    Seeder.Initialize(db);
    EnsureMediaAssetsTable(db, DbUtil.IsPostgres(connStr));
}

// Khởi tạo DB: Postgres chạy nền (không block /healthz cold-start Render), SQLite chạy đồng bộ + MigrateSqliteAuto
if (DbUtil.IsPostgres(connStr))
{
    _ = Task.Run(async () =>
    {
        try
        {
            await InitDatabaseAsync(app.Services, connStr);
        }
        catch (Exception ex)
        {
            Log.Error(ex, "PostgreSQL background initialization failed.");
        }
    });
}
else
{
    await InitDatabaseAsync(app.Services, connStr);
}

app.UseFleetObs();
FleetObs.ReportLicense(ssoAuthority, "minimobile");
app.Use(async (ctx, next) =>
{
    if (ctx.Request.Path.Equals("/index.html", StringComparison.OrdinalIgnoreCase))
    {
        ctx.Response.Redirect("/" + ctx.Request.QueryString.Value, permanent: true);
        return;
    }
    await next();
});
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseCors("VinaCoreCors");
app.UseAuthentication();
app.UseAuthorization();
app.Use(AccountGate.InvokeAsync);

/// <summary>Endpoint kiểm tra tình trạng sống (health check) cho hạ tầng Render/Docker.</summary>
app.MapGet("/healthz", () => "ok").AllowAnonymous();
app.MapGet("/health", () => Results.Ok(new { status = "ok", app = "minimobile" })).AllowAnonymous();

app.MapGet("/api/auth/config", () => Results.Ok(new { app = "minimobile", ssoAuthority })).AllowAnonymous();

app.MapVinaSsoAuthEndpoints(o =>
{
    o.Authority = ssoAuthority;
    o.LegacyPasswordClientSecret = Environment.GetEnvironmentVariable("SSO_CLIENT_SECRET") ?? string.Empty;
});

/// <summary>Trả hồ sơ người dùng hiện tại từ JWT claims đã xác thực qua MiniSSO.</summary>
app.MapGet("/api/me", (ClaimsPrincipal u) => Results.Ok(new
{
    sub = u.FindFirstValue("sub"),
    name = u.FindFirstValue("name"),
    email = u.FindFirstValue("email"),
    tenant = u.FindFirstValue("tenant"),
    roles = u.FindAll("role").Select(c => c.Value)
})).RequireAuthorization();

/// <summary>Màn hình chính mobile (BFF): tổng hợp chỉ số trực tiếp từ hệ sinh thái fleet và các module điều hướng.</summary>
int? wmsStock = null;
var wmsStockAskedAt = DateTime.MinValue;
app.MapGet("/api/home", async (ClaimsPrincipal u, AppDbContext db, IHttpClientFactory hf, CancellationToken ct) =>
{
    var wmsBaseUrl = (Environment.GetEnvironmentVariable("MINIWMS_URL") ?? "https://miniwms-iegk.onrender.com").TrimEnd('/');
    // Không chờ MiniWMS: trả số đọc được gần nhất, làm mới ở nền tối đa mỗi 5 phút.
    var stock = wmsStock;
    if (DateTime.UtcNow - wmsStockAskedAt > TimeSpan.FromMinutes(5))
    {
        wmsStockAskedAt = DateTime.UtcNow;
        _ = Task.Run(async () =>
        {
            try
            {
                using var http = hf.CreateClient();
                http.Timeout = TimeSpan.FromSeconds(60);
                using var doc = System.Text.Json.JsonDocument.Parse(await http.GetStringAsync($"{wmsBaseUrl}/api/balance"));
                wmsStock = doc.RootElement.EnumerateArray().Sum(x => x.GetProperty("qty").GetInt32());
            }
            catch (Exception ex) { System.Diagnostics.Trace.TraceWarning("[VinaCore] Suppressed error: {0}", ex.Message); }
        });
    }

    var pendingAppointments = await db.SerApps.AsNoTracking().CountAsync(x => x.AppStatus == "1", ct);
    var pendingMemberships = await db.ReqMemberRegisters.AsNoTracking().CountAsync(x => x.ReqMemberRegisterStatus == "PENDING", ct);

    return Results.Ok(new
    {
        greeting = $"Chào {u.FindFirstValue("name")}",
        tenant = u.FindFirstValue("tenant"),
        widgets = new object[]
        {
            new { title = "Tồn kho (MiniWMS)", value = stock?.ToString("N0") ?? "—", unit = "sản phẩm", icon = "box-seam", live = stock != null },
            new { title = "Lịch hẹn chờ xác nhận", value = pendingAppointments.ToString("N0"), unit = "lịch hẹn", icon = "cart", live = true },
            new { title = "Hồ sơ hội viên chờ duyệt", value = pendingMemberships.ToString("N0"), unit = "hồ sơ", icon = "bell", live = true }
        },
        modules = new object[]
        {
            new { name = "Đơn hàng", icon = "cart", url = "https://minidms-v2.onrender.com" },
            new { name = "Kho", icon = "hdd-stack", url = wmsBaseUrl },
            new { name = "Bán xe", icon = "car-front", url = "https://minishowroom-b4f4.onrender.com" },
            new { name = "Dịch vụ", icon = "tools", url = "https://miniservice-ev12.onrender.com" },
            new { name = "Bảo hiểm", icon = "shield-shaded", url = "https://miniinsurance-n1vy.onrender.com" },
            new { name = "Truy xuất", icon = "diagram-3", url = "https://minitrace-pfb4.onrender.com" }
        }
    });
}).RequireAuthorization();

app.MapControllers();
app.UseVinaCorePlatform();
app.MapFallbackToFile("/service-ops/{**rest}", "index.html").AllowAnonymous();
app.MapFallbackToFile("/membership/{**rest}", "index.html").AllowAnonymous();
app.MapFallbackToFile("/loyalty/{**rest}", "index.html").AllowAnonymous();
app.MapFallbackToFile("index.html").AllowAnonymous();

app.Run();

public partial class Program { }
