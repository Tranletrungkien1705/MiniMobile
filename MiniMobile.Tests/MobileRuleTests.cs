using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using MiniMobile.Controllers;
using MiniMobile.Data;
using MiniMobile.Models;
using MiniMobile.Services;
using Xunit;

namespace MiniMobile.Tests;

/// <summary>Luật tiền, điểm và trạng thái chứng từ: mỗi lỗi đã sửa có một kiểm tra.</summary>
public sealed class MobileRuleTests : IDisposable
{
    private readonly SqliteConnection _conn = new("DataSource=:memory:");
    private readonly AppDbContext _db;
    private readonly MobileOpsController _ops;
    private readonly MobilePlatformController _plat;

    public MobileRuleTests()
    {
        _conn.Open();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_conn).Options);
        Seeder.Initialize(_db);
        _ops = new MobileOpsController(_db);
        _plat = new MobilePlatformController(_db, new MobileExportService(_db));
    }

    public void Dispose()
    {
        _db.Dispose();
        _conn.Dispose();
    }

    private static JsonElement Json(IActionResult result) =>
        JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(result).Value);

    private Task<CrdCardEntity> CardAsync() => _db.CrdCards.FirstAsync(c => c.CardStatus == "ACTIVE" && c.PlateNo != null && c.PlateNo != "");

    private async Task<string> NewRoAsync(CrdCardEntity card, double price = 2_000_000) =>
        Json(await _ops.CreateRepairOrder(new SerRoEntity { CustomerName = card.CustomerName, CustomerMobile = card.CustomerMobile, PlateNo = card.PlateNo, Price = price, VAT = 10 }))
            .GetProperty("item").GetProperty("ROID").GetString()!;

    [Fact]
    public async Task Appointment_IsConfirmedOnce()
    {
        var ctrl = new AppointmentServiceController(_db);
        var app = await _db.SerApps.FirstAsync(a => a.AppStatus == "1");
        Assert.IsType<OkObjectResult>(await ctrl.ConfirmServiceApp(app.AppNo));
        Assert.IsType<BadRequestObjectResult>(await ctrl.ConfirmServiceApp(app.AppNo));
    }

    [Fact]
    public async Task Points_AreNeverNegativeOrRecordedTwice()
    {
        var card = await CardAsync();
        var before = card.PointAvail;
        Assert.IsType<BadRequestObjectResult>(await _ops.AddCardPoints(card.CardNo, new AddPointsDto(-999_999, "A-1", null, 0)));
        Assert.IsType<OkObjectResult>(await _ops.AddCardPoints(card.CardNo, new AddPointsDto(100, "A-1", null, 0)));
        Assert.IsType<BadRequestObjectResult>(await _ops.AddCardPoints(card.CardNo, new AddPointsDto(100, "A-1", null, 0)));
        Assert.IsType<BadRequestObjectResult>(await _ops.RedeemCardPoints(card.CardNo, new RedeemPointsDto(10, "R-1", null, 50_000_000)));
        Assert.IsType<OkObjectResult>(await _ops.RedeemCardPoints(card.CardNo, new RedeemPointsDto(10, null, null, 0)));
        Assert.IsType<BadRequestObjectResult>(await _ops.RedeemCardPoints(card.CardNo, new RedeemPointsDto(10, null, null, 0)));
        Assert.Equal(before + 90, (await _db.CrdCards.AsNoTracking().FirstAsync(c => c.Id == card.Id)).PointAvail);
    }

    [Fact]
    public async Task StatusScreen_EarnsPointsAndPaidDate_AndVoidTakesPointsBack()
    {
        var card = await CardAsync();
        var before = card.PointAvail;
        var paid = await NewRoAsync(card);
        Assert.IsType<OkObjectResult>(await _ops.UpdateRepairOrderStatus(paid, new StatusUpdateDto("PAID")));
        var ro = await _db.SerRos.AsNoTracking().FirstAsync(r => r.ROID == paid);
        Assert.True(ro.LoyaltyPointsEarned > 0 && ro.PaidAt != null && ro.ProgressPct == 100);
        await Assert.ThrowsAsync<MobileRuleException>(() => _ops.DeleteRepairOrder(paid));
        _db.ChangeTracker.Clear();

        var delivered = await NewRoAsync(card);
        Assert.IsType<OkObjectResult>(await _ops.UpdateRepairOrderStatus(delivered, new StatusUpdateDto("FNS")));
        Assert.IsType<OkObjectResult>(await _plat.VoidRepairOrder(delivered, new MobilePlatformController.VoidRoDto("Nhập nhầm")));
        Assert.Equal(before + ro.LoyaltyPointsEarned, (await _db.CrdCards.AsNoTracking().FirstAsync(c => c.Id == card.Id)).PointAvail);
    }

    [Fact]
    public async Task NewRepairOrder_StartsAtReception()
    {
        Assert.IsType<BadRequestObjectResult>(await _ops.CreateRepairOrder(new SerRoEntity { CustomerName = "A", PlateNo = "30A-1", StatusCode = "PAID" }));
        Assert.IsType<BadRequestObjectResult>(await _ops.CreateRepairOrder(new SerRoEntity { CustomerName = "A", PlateNo = "30A-1", Price = -5 }));
    }

    [Fact]
    public async Task ApprovedSupplement_SurvivesLaterLineChanges()
    {
        var roid = await NewRoAsync(await CardAsync());
        await _plat.AddRoDetail(roid, new SerRoDetailEntity { ItemName = "Dầu", Qty = 1, UnitPrice = 900_000 });
        var sup = Json(await _plat.CreateSupplement(roid, new SerRoSupplementEntity { Description = "Lọc gió", Amount = 400_000 })).GetProperty("item").GetProperty("Id").GetInt32();
        await _plat.DecideSupplement(sup, new MobilePlatformController.DecisionDto("APPROVED"));
        await _plat.AddRoDetail(roid, new SerRoDetailEntity { ItemName = "Công", Qty = 1, UnitPrice = 100_000 });
        Assert.Equal(1_400_000, (await _db.SerRos.AsNoTracking().FirstAsync(r => r.ROID == roid)).Price);
        Assert.IsType<BadRequestObjectResult>(await _plat.AddRoDetail(roid, new SerRoDetailEntity { ItemName = "Giảm quá", Qty = 1, UnitPrice = 1000, DiscountPct = 150 }));
    }

    [Fact]
    public async Task Claim_CannotExceedRequestOrReopen()
    {
        var card = await CardAsync();
        var roid = await NewRoAsync(card);
        var ro = await _db.SerRos.AsNoTracking().FirstAsync(r => r.ROID == roid);
        var id = Json(await _ops.CreateWarrantyClaim(new SerWarrantyClaimEntity { ROID = roid, RONo = ro.RONo, ClaimType = "INSURANCE", IssueDescription = "Va chạm", ClaimAmount = 1_000_000 })).GetProperty("item").GetProperty("Id").GetInt32();
        await Assert.ThrowsAsync<MobileRuleException>(() => _ops.UpdateWarrantyClaimStatus(id, new WarrantyStatusDto("APPROVED", 9_000_000)));
        _db.ChangeTracker.Clear();
        Assert.IsType<OkObjectResult>(await _ops.UpdateWarrantyClaimStatus(id, new WarrantyStatusDto("REJECTED", null)));
        await Assert.ThrowsAsync<MobileRuleException>(() => _ops.UpdateWarrantyClaimStatus(id, new WarrantyStatusDto("SETTLED", 1_000_000)));
    }

    [Fact]
    public async Task Campaign_CountsRealPeople_AndIsSentOnce()
    {
        var id = Json(await _ops.CreatePushCampaign(new PushCampaignEntity { Title = "Kiểm tra", TargetSegment = "PLATINUM" })).GetProperty("item").GetProperty("Id").GetInt32();
        var sent = Json(await _ops.SendPushCampaign(id)).GetProperty("item");
        var real = await _db.CrdCards.Where(c => c.CardStatus == "ACTIVE" && c.CardType == "PLATINUM" && c.CustomerMobile != null).Select(c => c.CustomerMobile).Distinct().CountAsync();
        Assert.Equal(real, sent.GetProperty("SentCount").GetInt32());
        Assert.Equal(0, sent.GetProperty("OpenedCount").GetInt32());
        Assert.IsType<BadRequestObjectResult>(await _ops.SendPushCampaign(id));
        // Vào hàng chờ chưa phải là đã gửi; chỉ thành SENT khi sự kiện được xác nhận
        Assert.Equal("QUEUED", sent.GetProperty("Status").GetString());
        var code = sent.GetProperty("CampaignCode").GetString();
        var ob = await _db.SysWebhookOutboxes.AsNoTracking().FirstAsync(o => o.TargetKey == code);
        _db.ChangeTracker.Clear();
        Assert.IsType<OkObjectResult>(await _plat.DispatchOutbox(ob.Id));
        Assert.Equal("SENT", (await _db.PushCampaigns.AsNoTracking().FirstAsync(c => c.Id == id)).Status);
    }

    [Fact]
    public async Task ClosedRegistration_KeepsItsStatus()
    {
        var reg = await _db.ReqMemberRegisters.FirstAsync(r => r.ReqMemberRegisterStatus == "FINISH");
        reg.ReqMemberRegisterStatus = "PENDING";
        await Assert.ThrowsAsync<MobileRuleException>(() => _db.SaveChangesAsync());
    }

    [Fact]
    public async Task DuplicateNumbersAreRefused_AndDeletedNumbersDoNotBlockNewOnes()
    {
        var deal = new DlsDealCustomerEntity { CustomerName = "Khách", ModelCode = "TUCSON" };
        var a = Json(await _ops.CreateDeal(deal)).GetProperty("item");
        await _ops.CreateDeal(deal);
        await _ops.DeleteDeal(a.GetProperty("Id").GetInt32());
        Assert.IsType<OkObjectResult>(await _ops.CreateDeal(deal));
        var last = await _db.DlsDealCustomers.AsNoTracking().OrderByDescending(x => x.Id).FirstAsync();
        await Assert.ThrowsAsync<MobileRuleException>(() => _ops.CreateDeal(new DlsDealCustomerEntity { CustomerName = "Khách", ModelCode = "TUCSON", DealNo = last.DealNo }));
    }
}

/// <summary>Bấm đúp cùng lúc qua HTTP chỉ ghi một lần; lỗi luật trả 400 kèm câu tiếng Việt.</summary>
public sealed class MobileRuleHttpTests(MobilePlatformWebFactory factory) : IClassFixture<MobilePlatformWebFactory>
{
    [Theory]
    [InlineData("https://minimobile-v2.onrender.com", true)]
    [InlineData("https://ke-la.onrender.com", false)]
    [InlineData("http://minimobile-v2.onrender.com", false)]
    public async Task Cors_ChiNhanHostCuaApp(string origin, bool allowed)
    {
        using var client = factory.CreateClient();
        using var req = new HttpRequestMessage(HttpMethod.Get, "/healthz");
        req.Headers.Add("Origin", origin);
        using var res = await client.SendAsync(req);
        Assert.Equal(allowed, res.Headers.Contains("Access-Control-Allow-Origin"));
    }

    [Fact]
    public async Task ParallelRedeem_TakesPointsOnce()
    {
        using var admin = factory.CreateRoleClient("Admin");
        var card = (await (await admin.PostAsJsonAsync("/api/ops/cards", new { CustomerName = "Khách bấm đúp", PointAvail = 500 })).Content.ReadFromJsonAsync<JsonElement>()).GetProperty("item").GetProperty("CardNo").GetString();
        var calls = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => admin.PutAsJsonAsync($"/api/ops/cards/{card}/redeem-points", new { Points = 100, RefCode = "DUP-1" })));
        Assert.Equal(1, calls.Count(r => r.StatusCode == HttpStatusCode.OK));
        Assert.Equal(4, calls.Count(r => r.StatusCode == HttpStatusCode.BadRequest));

        var delete = await admin.DeleteAsync($"/api/ops/cards/{card}");
        Assert.Equal(HttpStatusCode.BadRequest, delete.StatusCode);
        Assert.Contains("còn điểm", await delete.Content.ReadAsStringAsync());
    }
}
