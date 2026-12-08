using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using MiniMobile.Data;
using MiniMobile.Services;
using Serilog;
using VinaCore.Core;
using VinaCore.Core.Copilot;

// Bật chế độ tương thích DateTime cho Npgsql (Neon/Postgres) & giữ nguyên claim type gốc của MiniSSO
AppContext.SetSwitch("Npgsql.EnableLegacyTimestampBehavior", true);
JwtSecurityTokenHandler.DefaultMapInboundClaims = false;

FleetObs.ConfigureLogger("minimobile");
var builder = WebApplication.CreateBuilder(args);
builder.Host.UseSerilog();
builder.WebHost.UseUrls($"http://0.0.0.0:{Environment.GetEnvironmentVariable("PORT") ?? "8080"}");

// Định danh: TIN token do MiniSSO cấp (OIDC). Authority → tự nạp discovery + JWKS để xác thực RS256.
var ssoAuthority = Environment.GetEnvironmentVariable("SSO_AUTHORITY") ?? "https://minisso.onrender.com";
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
    });
builder.Services.AddAuthorization();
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
        return new CopilotActorContext(
            UserId: "mobile-cskh",
            Email: null,
            FullName: "CSKH Mobile",
            Roles: ["CSKH Mobile"],
            IpAddress: http.Connection.RemoteIpAddress?.ToString());
    };
});

builder.Services.AddDbContext<AppDbContext>(o =>
{
    if (DbUtil.IsPostgres(connStr)) o.UseNpgsql(DbUtil.ToNpgsql(connStr));
    else o.UseSqlite(connStr);
});

// MVC Controllers giữ nguyên PascalCase cho hợp đồng JSON 1:1 của HTC Mobile WebAPI
builder.Services.AddControllers()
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

// Khởi tạo DB: Postgres chạy nền (không block /healthz cold-start Render), SQLite chạy đồng bộ + MigrateSqliteAuto
if (DbUtil.IsPostgres(connStr))
{
    _ = Task.Run(() =>
    {
        try
        {
            using var scope = app.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            Seeder.Initialize(db);
        }
        catch (Exception ex)
        {
            Log.Error(ex, "PostgreSQL background initialization failed.");
        }
    });
}
else
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    Seeder.Initialize(db);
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
app.UseAuthentication();
app.UseAuthorization();

/// <summary>Endpoint kiểm tra tình trạng sống (health check) cho hạ tầng Render/Docker.</summary>
app.MapGet("/healthz", () => "ok");

/// <summary>Đăng nhập BFF: đổi email/mật khẩu lấy access token từ MiniSSO (Resource Owner Password).</summary>
app.MapPost("/api/auth/login", async (LoginDto dto, IHttpClientFactory hf) =>
{
    var http = hf.CreateClient();
    var form = new FormUrlEncodedContent(new Dictionary<string, string>
    {
        ["grant_type"] = "password",
        ["client_id"] = "fleet-service",
        ["client_secret"] = "service-secret-demo",
        ["username"] = dto.Email ?? "",
        ["password"] = dto.Password ?? "",
        ["scope"] = "openid profile email roles"
    });
    var resp = await http.PostAsync($"{ssoAuthority}/oauth/token", form);
    var body = await resp.Content.ReadAsStringAsync();
    return Results.Content(body, "application/json", null, (int)resp.StatusCode);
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
app.MapGet("/api/home", async (ClaimsPrincipal u, IHttpClientFactory hf) =>
{
    var http = hf.CreateClient();
    http.Timeout = TimeSpan.FromSeconds(12);
    // Widget "live" thật: tổng tồn kho từ MiniWMS (fallback nếu dịch vụ đang ngủ).
    int? stock = null;
    try
    {
        using var r = await http.GetAsync("https://miniwms.onrender.com/api/balance");
        if (r.IsSuccessStatusCode)
        {
            using var doc = System.Text.Json.JsonDocument.Parse(await r.Content.ReadAsStringAsync());
            stock = doc.RootElement.EnumerateArray().Sum(x => x.GetProperty("qty").GetInt32());
        }
    }
    catch { }

    return Results.Ok(new
    {
        greeting = $"Chào {u.FindFirstValue("name")}",
        tenant = u.FindFirstValue("tenant"),
        widgets = new object[]
        {
            new { title = "Tồn kho (MiniWMS)", value = stock?.ToString("N0") ?? "—", unit = "sản phẩm", icon = "box-seam", live = stock != null },
            new { title = "Đơn hàng chờ xử lý", value = "3", unit = "đơn", icon = "cart", live = false },
            new { title = "Thông báo mới", value = "2", unit = "", icon = "bell", live = false }
        },
        modules = new object[]
        {
            new { name = "Đơn hàng", icon = "cart", url = "https://minidms.onrender.com" },
            new { name = "Kho", icon = "hdd-stack", url = "https://miniwms.onrender.com" },
            new { name = "Bán xe", icon = "car-front", url = "https://minishowroom.onrender.com" },
            new { name = "Dịch vụ", icon = "tools", url = "https://miniservice-hytf.onrender.com" },
            new { name = "Bảo hiểm", icon = "shield-shaded", url = "https://miniinsurance.onrender.com" },
            new { name = "Truy xuất", icon = "diagram-3", url = "https://minitrace.onrender.com" }
        }
    });
}).RequireAuthorization();

app.MapControllers();
app.UseVinaCorePlatform();
app.MapFallbackToFile("index.html");

app.Run();

public partial class Program { }

/// <summary>DTO thông tin đăng nhập qua BFF MiniSSO.</summary>
/// <param name="Email">Email tài khoản MiniSSO.</param>
/// <param name="Password">Mật khẩu tài khoản.</param>
record LoginDto(string? Email, string? Password);
