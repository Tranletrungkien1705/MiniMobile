using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using MiniMobile.Controllers;
using MiniMobile.Data;
using MiniMobile.Models;
using Xunit;

namespace MiniMobile.Tests;

public class Phase2FWorkflowTests
{
    private sealed class TestDbScope : IDisposable
    {
        public SqliteConnection Connection { get; }
        public AppDbContext Db { get; }

        public TestDbScope()
        {
            Connection = new SqliteConnection("DataSource=:memory:");
            Connection.Open();
            var opts = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(Connection).Options;
            Db = new AppDbContext(opts);
            Seeder.Initialize(Db);
        }

        public void Dispose()
        {
            Db.Dispose();
            Connection.Dispose();
        }
    }

    [Fact]
    public async Task ConvertAppointmentToRo_LocksDuplicateConversionAndLinksAppNo()
    {
        using var scope = new TestDbScope();
        var ops = new MobileOpsController(scope.Db);
        var app = await scope.Db.SerApps.FirstAsync(a => a.AppStatus == "2");

        var first = Assert.IsType<OkObjectResult>(await ops.ConvertAppointmentToRo(app.AppNo));
        var json = JsonSerializer.Serialize(first.Value);
        Assert.Contains("RO-", json);

        var refreshed = await scope.Db.SerApps.FirstAsync(a => a.Id == app.Id);
        Assert.Equal("3", refreshed.AppStatus);
        Assert.False(string.IsNullOrWhiteSpace(refreshed.ConvertedRONo));

        var ro = await scope.Db.SerRos.FirstAsync(r => r.RONo == refreshed.ConvertedRONo);
        Assert.Equal(app.AppNo, ro.AppNo);

        // Second conversion attempt MUST be rejected
        Assert.IsType<BadRequestObjectResult>(await ops.ConvertAppointmentToRo(app.AppNo));
    }

    [Fact]
    public async Task AdvanceRepairOrder_UpdatesGarageAndAwardsLoyaltyOnCompletion()
    {
        using var scope = new TestDbScope();
        var ops = new MobileOpsController(scope.Db);

        var card = await scope.Db.CrdCards.FirstAsync(c => c.CardStatus == "ACTIVE" && !string.IsNullOrEmpty(c.PlateNo));
        var ptsBefore = card.PointAvail;

        var createRes = Assert.IsType<OkObjectResult>(await ops.CreateRepairOrder(new SerRoEntity
        {
            CustomerName = card.CustomerName,
            CustomerMobile = card.CustomerMobile,
            PlateNo = card.PlateNo,
            VIN = card.VIN,
            ModelCode = card.ModelCode,
            Price = 2_000_000,
            VAT = 10,
            StatusCode = "CRE"
        }));
        using var createDoc = JsonDocument.Parse(JsonSerializer.Serialize(createRes.Value));
        var roid = createDoc.RootElement.GetProperty("item").GetProperty("ROID").GetString()!;

        // Backwards or staying CRE rejected
        Assert.IsType<BadRequestObjectResult>(await ops.AdvanceRepairOrder(roid, new StatusUpdateDto("CRE")));

        Assert.IsType<OkObjectResult>(await ops.AdvanceRepairOrder(roid, new StatusUpdateDto("INGA")));
        Assert.IsType<OkObjectResult>(await ops.AdvanceRepairOrder(roid, new StatusUpdateDto("FNS")));

        var updatedCard = await scope.Db.CrdCards.FirstAsync(c => c.CardNo == card.CardNo);
        Assert.True(updatedCard.PointAvail > ptsBefore);

        var updatedRo = await scope.Db.SerRos.FirstAsync(r => r.ROID == roid);
        Assert.True(updatedRo.LoyaltyPointsEarned > 0);

        Assert.IsType<OkObjectResult>(await ops.AdvanceRepairOrder(roid, new StatusUpdateDto("PAID")));
        // PAID RO cannot be advanced further
        Assert.IsType<BadRequestObjectResult>(await ops.AdvanceRepairOrder(roid, null));
    }

    [Fact]
    public async Task CustomerGarage_MultiVehicleTimelineAndRecallDetectionWork()
    {
        using var scope = new TestDbScope();
        var ops = new MobileOpsController(scope.Db);

        var addRes = Assert.IsType<OkObjectResult>(await ops.CreateGarageVehicle(new CustomerVehicleEntity
        {
            CustomerName = "Trần Thị Test",
            CustomerMobile = "0909888777",
            PlateNo = "30K-777.88",
            VIN = "KMHREC880000123",
            ModelCode = "SANTAFE",
            OdometerKm = 12000
        }));
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(addRes.Value));
        Assert.True(doc.RootElement.GetProperty("item").GetProperty("RecallFlag").GetBoolean());

        var timeline = Assert.IsType<OkObjectResult>(await ops.GarageTimeline("RLUA241BBN0001001"));
        var tlJson = JsonSerializer.Serialize(timeline.Value);
        Assert.Contains("30K-888.66", tlJson); // Sibling vehicle for CUS1001
    }

    [Fact]
    public async Task LoyaltyBenefitAndRedeem_EnforceExpiryAndQuota()
    {
        using var scope = new TestDbScope();
        var ops = new MobileOpsController(scope.Db);

        var goldCard = await scope.Db.CrdCards.FirstAsync(c => c.CardType == "GOLD" && c.CardStatus == "ACTIVE");
        var prog = new MstProgramEntity
        {
            ProgramCode = "PRM-QUOTA-1",
            ProgramName = "Tặng 1 lần cân chỉnh góc đặt bánh xe",
            CardType = "GOLD",
            ModelCode = "ALL",
            Qty = 1,
            FlagActive = "1",
            EffDateStart = DateTime.Today.AddDays(-1).ToString("yyyy-MM-dd"),
            EffDateEnd = DateTime.Today.AddMonths(3).ToString("yyyy-MM-dd")
        };
        scope.Db.MstPrograms.Add(prog);
        await scope.Db.SaveChangesAsync();

        // 1st benefit use succeeds
        Assert.IsType<OkObjectResult>(await ops.UseBenefit(new UseBenefitDto(goldCard.CardNo, prog.ProgramCode, 1, "REF-1", "HTC.HN01")));
        // 2nd benefit use exceeds Qty=1 quota -> BadRequest
        Assert.IsType<BadRequestObjectResult>(await ops.UseBenefit(new UseBenefitDto(goldCard.CardNo, prog.ProgramCode, 1, "REF-2", "HTC.HN01")));

        // Expired card cannot redeem points
        goldCard.EffDateEnd = DateTime.Today.AddDays(-2).ToString("yyyy-MM-dd");
        await scope.Db.SaveChangesAsync();
        Assert.IsType<BadRequestObjectResult>(await ops.RedeemCardPoints(goldCard.CardNo, new RedeemPointsDto(10, "R-EXP", "HTC.HN01", 10000)));
    }

    [Fact]
    public async Task PushCampaignAndMasterDealersAdvisors_CrudAndDispatchWork()
    {
        using var scope = new TestDbScope();
        var ops = new MobileOpsController(scope.Db);

        var createdCmp = Assert.IsType<OkObjectResult>(await ops.CreatePushCampaign(new PushCampaignEntity
        {
            CampaignCode = "CMP-TEST-01",
            Title = "Chiến dịch kiểm tra lốp",
            Channel = "ZALO_ZNS",
            TargetSegment = "DUE_MAINTENANCE"
        }));
        using var cmpDoc = JsonDocument.Parse(JsonSerializer.Serialize(createdCmp.Value));
        var cmpId = cmpDoc.RootElement.GetProperty("item").GetProperty("Id").GetInt32();

        var sent = Assert.IsType<OkObjectResult>(await ops.SendPushCampaign(cmpId));
        var sentJson = JsonSerializer.Serialize(sent.Value);
        Assert.Contains("\"Status\":\"QUEUED\"", sentJson); // mới vào hàng chờ, chưa gửi

        Assert.IsType<OkObjectResult>(await ops.SaveDealer(new MstDealerEntity
        {
            DealerCode = "HTC.TEST01", DealerName = "Hyundai Test 3S", ProvinceName = "Hà Nội", ServiceBaysCount = 8, SlotsPerHour = 3
        }));
        Assert.IsType<OkObjectResult>(await ops.SaveAdvisor(new MstServiceAdvisorEntity
        {
            AdvisorCode = "CVDV99", FullName = "Lê Văn Test", DealerCode = "HTC.TEST01"
        }));
        var pickers = Assert.IsType<OkObjectResult>(await ops.GetPickers());
        var pJson = JsonSerializer.Serialize(pickers.Value);
        Assert.Contains("HTC.TEST01", pJson);
        Assert.Contains("CVDV99", pJson);
    }
}
