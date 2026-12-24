using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using MiniMobile.Data;
using Xunit;

namespace MiniMobile.Tests;

public sealed class MobilePlatformWebFactory : WebApplicationFactory<Program>, IDisposable
{
    private readonly string _dbPath = Path.Combine(Path.GetTempPath(), $"minimobile_plat_{Guid.NewGuid():N}.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:DefaultConnection", $"Data Source={_dbPath}");
        builder.ConfigureTestServices(services =>
        {
            services.AddAuthentication(options =>
            {
                options.DefaultAuthenticateScheme = MobileRoleAuthHandler.SchemeName;
                options.DefaultChallengeScheme = MobileRoleAuthHandler.SchemeName;
                options.DefaultScheme = MobileRoleAuthHandler.SchemeName;
            }).AddScheme<AuthenticationSchemeOptions, MobileRoleAuthHandler>(MobileRoleAuthHandler.SchemeName, _ => { });
        });
    }

    public HttpClient CreateRoleClient(params string[] roles)
    {
        var client = CreateClient();
        if (roles.Length > 0)
        {
            client.DefaultRequestHeaders.Add(MobileRoleAuthHandler.HeaderName, string.Join(",", roles));
        }
        return client;
    }

    public new void Dispose()
    {
        base.Dispose();
        SqliteConnection.ClearAllPools();
        if (File.Exists(_dbPath))
        {
            try { File.Delete(_dbPath); } catch { }
        }
    }
}

public sealed class MobileRoleAuthHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "MobileRoleTest";
    public const string HeaderName = "X-Test-Roles";

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Headers.TryGetValue(HeaderName, out var rawRoles) || string.IsNullOrWhiteSpace(rawRoles))
            return Task.FromResult(AuthenticateResult.NoResult());

        var roles = rawRoles.ToString().Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var claims = new List<Claim>
        {
            new("sub", $"mob-{string.Join("-", roles)}"),
            new("name", "Mobile Ops Operator"),
            new("email", "ops@hyundaime.vn")
        };
        foreach (var r in roles) claims.Add(new Claim("role", r));

        var identity = new ClaimsIdentity(claims, SchemeName, "name", "role");
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName)));
    }
}

public sealed class PlatformCopilotAndConsentTests : IClassFixture<MobilePlatformWebFactory>
{
    private readonly MobilePlatformWebFactory _factory;

    public PlatformCopilotAndConsentTests(MobilePlatformWebFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task ConsentEndpoints_EnforceTier1_AndPersist()
    {
        using var client = _factory.CreateRoleClient("Member");

        var policyResp = await client.GetAsync("/api/v1/consent/policy");
        Assert.Equal(HttpStatusCode.OK, policyResp.StatusCode);

        var badResp = await client.PostAsJsonAsync("/api/v1/consent/accept", new
        {
            email = "ops@hyundaime.vn",
            fullName = "Hội viên Hyundai Me",
            consentProfileAndLogin = false
        });
        Assert.Equal(HttpStatusCode.BadRequest, badResp.StatusCode);

        var okResp = await client.PostAsJsonAsync("/api/v1/consent/accept", new
        {
            email = "ops@hyundaime.vn",
            fullName = "Hội viên Hyundai Me",
            role = "Member",
            systemCode = "MiniMobile",
            consentProfileAndLogin = true,
            consentPreferencesAndAiHistory = true
        });
        Assert.Equal(HttpStatusCode.OK, okResp.StatusCode);
        Assert.Contains("2026.1", await okResp.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task FieldMobileCopilot_EnforcesRbac_ReadOnlyTools_AndConfirmBeforeWritePush()
    {
        using var cskhClient = _factory.CreateRoleClient("CSKH Mobile");
        using var opsLeadClient = _factory.CreateRoleClient("QL Vận hành App");

        // 1. Meta & MDM + Offline Sync + Dealer Mobile KPI
        var metaResp = await cskhClient.GetAsync("/api/v1/copilot/meta");
        Assert.Equal(HttpStatusCode.OK, metaResp.StatusCode);
        var meta = await metaResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("FieldMobileCopilot", meta.GetProperty("persona").GetProperty("botName").GetString());

        var mdmResp = await cskhClient.PostAsJsonAsync("/api/v1/copilot/chat", new { message = "Kiểm tra trạng thái thiết bị MDM và push token" });
        Assert.Equal(HttpStatusCode.OK, mdmResp.StatusCode);
        var mdmJson = await mdmResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("check_device_mdm_status", mdmJson.GetProperty("toolExecuted").GetString());

        var syncResp = await cskhClient.PostAsJsonAsync("/api/v1/copilot/chat", new { message = "Danh sách xung đột đồng bộ offline đang mở" });
        Assert.Equal(HttpStatusCode.OK, syncResp.StatusCode);
        var syncJson = await syncResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("list_offline_sync_conflicts", syncJson.GetProperty("toolExecuted").GetString());

        var kpiResp = await cskhClient.PostAsJsonAsync("/api/v1/copilot/chat", new { message = "Xem KPI vận hành mobile các đại lý" });
        Assert.Equal(HttpStatusCode.OK, kpiResp.StatusCode);
        var kpiJson = await kpiResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("get_dealer_mobile_kpi", kpiJson.GetProperty("toolExecuted").GetString());

        // 2. RBAC blocks CSKH Mobile from creating push campaign, while QL Vận hành App succeeds with Confirm Card
        var deniedPush = await cskhClient.PostAsJsonAsync("/api/v1/copilot/chat", new { message = "Tạo chiến dịch Push nhắc bảo dưỡng qua Zalo ZNS" });
        Assert.Equal(HttpStatusCode.Forbidden, deniedPush.StatusCode);

        int pushBefore;
        using (var scope = _factory.Services.CreateScope())
        {
            pushBefore = await scope.ServiceProvider.GetRequiredService<AppDbContext>().PushCampaigns.CountAsync();
        }

        var draftPush = await opsLeadClient.PostAsJsonAsync("/api/v1/copilot/chat", new { message = "Tạo chiến dịch Push nhắc bảo dưỡng qua Zalo ZNS" });
        Assert.Equal(HttpStatusCode.OK, draftPush.StatusCode);
        var draftJson = await draftPush.Content.ReadFromJsonAsync<JsonElement>();
        var actionId = draftJson.GetProperty("pendingAction").GetProperty("actionId").GetString()!;

        using (var scope = _factory.Services.CreateScope())
        {
            Assert.Equal(pushBefore, await scope.ServiceProvider.GetRequiredService<AppDbContext>().PushCampaigns.CountAsync());
        }

        var confResp = await opsLeadClient.PostAsync($"/api/v1/copilot/confirm/{actionId}", null);
        Assert.Equal(HttpStatusCode.OK, confResp.StatusCode);
        var confJson = await confResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("create_push_campaign_draft", confJson.GetProperty("toolExecuted").GetString());
        Assert.StartsWith("CMP-", confJson.GetProperty("entityCode").GetString());

        using (var scope = _factory.Services.CreateScope())
        {
            Assert.Equal(pushBefore + 1, await scope.ServiceProvider.GetRequiredService<AppDbContext>().PushCampaigns.CountAsync());
        }
    }

    [Fact]
    public async Task AnonymousRequests_AreBlockedWith401_OnMobileApiAndExport_WhileHealthAndAuthAllowAnonymous()
    {
        using var anonClient = _factory.CreateClient();
        using var authClient = _factory.CreateRoleClient("Admin");

        Assert.Equal(HttpStatusCode.OK, (await anonClient.GetAsync("/healthz")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anonClient.GetAsync("/health")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anonClient.GetAsync("/api/auth/config")).StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.GetAsync("/api/AppointmentService/ServiceApps")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.DeleteAsync("/api/Membership/ReqMemberRegister/TEST-001")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.GetAsync("/api/v1/export/mobile.xlsx")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.GetAsync("/api/ops/dashboard")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.GetAsync("/api/v1/mobile/devices")).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await authClient.GetAsync("/api/AppointmentService/ServiceApps")).StatusCode);
    }

    [Fact]
    public async Task Copilot_KhachChuaDangNhap_KhongDocKhongGhiDuocGi()
    {
        using var guest = _factory.CreateRoleClient();
        using var staff = _factory.CreateRoleClient("QL Vận hành App");
        var meta = await guest.GetFromJsonAsync<JsonElement>("/api/v1/copilot/meta");
        Assert.False(meta.GetProperty("authenticated").GetBoolean());
        Assert.Empty(meta.GetProperty("allowedTools").EnumerateArray());
        foreach (var message in new[] { "Kiểm tra trạng thái thiết bị MDM và push token", "Danh sách xung đột đồng bộ offline đang mở", "Xem KPI vận hành mobile các đại lý", "Tạo chiến dịch Push nhắc bảo dưỡng qua Zalo ZNS" })
        {
            var resp = await guest.PostAsJsonAsync("/api/v1/copilot/chat", new { message, role = "Admin" });
            Assert.Equal(HttpStatusCode.Unauthorized, resp.StatusCode);
            // App chặn khách trước khi tới Copilot, nên thân trả về phải rỗng.
            Assert.Equal("", await resp.Content.ReadAsStringAsync());
        }
        foreach (var path in new[] { "apis", "history", "audit" })
            Assert.Equal(HttpStatusCode.Unauthorized, (await guest.GetAsync($"/api/v1/copilot/{path}")).StatusCode);

        // Khách không xác nhận hay hủy hộ được thẻ của người đúng vai; người đó vẫn dùng bình thường.
        var draft = await staff.PostAsJsonAsync("/api/v1/copilot/chat", new { message = "Tạo chiến dịch Push nhắc bảo dưỡng qua Zalo ZNS" });
        Assert.Equal(HttpStatusCode.OK, draft.StatusCode);
        var id = (await draft.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("pendingAction").GetProperty("actionId").GetString();
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.PostAsync($"/api/v1/copilot/confirm/{id}", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.PostAsync($"/api/v1/copilot/cancel/{id}", null)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await staff.PostAsync($"/api/v1/copilot/cancel/{id}", null)).StatusCode);
    }
}
